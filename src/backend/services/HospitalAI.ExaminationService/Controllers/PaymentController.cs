using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System;
using HospitalAI.Infrastructure.Data;
using HospitalAI.Infrastructure.Services;
using System.Linq;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace HospitalAI.ExaminationService.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class PaymentController : ControllerBase
    {
        private readonly IPaymentService _paymentService;
        private readonly HospitalDbContext _dbContext;
        private readonly IConfiguration? _configuration;
        private readonly ILogger<PaymentController>? _logger;
        private readonly Func<DateTimeOffset>? _utcNowProvider;
        private readonly IPaymentRealtimeNotifier? _realtimeNotifier;
        private readonly ISepayTransactionSyncService? _sepaySyncService;

        private static readonly JsonSerializerOptions WebhookJsonOptions = new()
        {
            PropertyNameCaseInsensitive = true
        };

        public PaymentController(
            IPaymentService paymentService,
            HospitalDbContext dbContext,
            IConfiguration? configuration = null,
            ILogger<PaymentController>? logger = null,
            Func<DateTimeOffset>? utcNowProvider = null,
            IPaymentRealtimeNotifier? realtimeNotifier = null,
            ISepayTransactionSyncService? sepaySyncService = null)
        {
            _paymentService = paymentService;
            _dbContext = dbContext;
            _configuration = configuration;
            _logger = logger;
            _utcNowProvider = utcNowProvider;
            _realtimeNotifier = realtimeNotifier;
            _sepaySyncService = sepaySyncService;
        }

        [HttpGet("qr-config")]
        [AllowAnonymous]
        public IActionResult GetPublicQrConfig()
        {
            var options = PaymentQrHelper.ResolveOptions(_configuration);
            return Ok(new PaymentQrPublicConfigDto
            {
                Environment = options.Environment,
                IsSandbox = options.IsSandbox,
                BankCode = options.BankCode,
                BankBin = options.BankBin,
                AccountNumber = options.EffectiveQrAccountNumber,
                SubAccount = options.SubAccount,
                QrUseSubAccount = options.QrUseSubAccount,
                AccountName = options.AccountName,
                PaymentPrefix = options.PaymentPrefix,
                IsConfigured = options.HasValidQrConfig,
                SepayApiSyncEnabled = options.HasApiToken,
                VnpayEnabled = VnpayConfig.IsConfigured(_configuration),
                VnpayIsSandbox = VnpayConfig.IsSandbox(_configuration)
            });
        }

        private bool IsStaffUser()
        {
            return User.IsInRole("Admin") || User.IsInRole("Doctor") || User.IsInRole("Receptionist") ||
                   User.IsInRole("Nurse") || User.IsInRole("Cashier") || User.IsInRole("Triage");
        }

        private string? ResolveSafeReturnUrl(string? requestedReturnUrl)
        {
            var defaultReturnUrl = _configuration?["Vnpay:ReturnUrl"];
            if (string.IsNullOrWhiteSpace(requestedReturnUrl))
            {
                return defaultReturnUrl;
            }

            if (!Uri.TryCreate(requestedReturnUrl.Trim(), UriKind.Absolute, out var uri))
            {
                return defaultReturnUrl;
            }

            if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
            {
                return defaultReturnUrl;
            }

            // Allowlist lấy từ cấu hình (Vnpay:AllowedReturnHosts) + host của Vnpay:ReturnUrl. Không dùng wildcard
            // (ví dụ *.vercel.app) vì bất kỳ ai cũng có thể đăng ký subdomain đó để tạo Open Redirect.
            var allowedHosts = (_configuration?.GetSection("Vnpay:AllowedReturnHosts").Get<string[]>() ?? Array.Empty<string>())
                .Concat((_configuration?["Vnpay:AllowedReturnHostsCsv"] ?? string.Empty)
                    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                .ToList();
            if (Uri.TryCreate(defaultReturnUrl, UriKind.Absolute, out var defaultUri))
            {
                allowedHosts.Add(defaultUri.Host);
            }
            allowedHosts.Add("localhost");
            allowedHosts.Add("127.0.0.1");

            var isAllowed = allowedHosts.Any(h => string.Equals(h, uri.Host, StringComparison.OrdinalIgnoreCase));

            return isAllowed ? uri.ToString() : defaultReturnUrl;
        }

        [HttpPost("create-payment-url")]
        [AllowAnonymous]
        public async Task<IActionResult> CreatePaymentUrl([FromBody] PaymentInformationModel model)
        {
            var isStaff = IsStaffUser();
            var isAuthenticatedUser = User?.Identity?.IsAuthenticated == true;
            var (isKioskAuthorized, _, _) = KioskTerminalValidator.ValidateRequest(Request, User, _configuration);

            // Chặn người dùng ẩn danh bên ngoài lạm dụng khóa merchant ký URL VNPay hoặc tạo Open Redirect
            if (!isAuthenticatedUser && !isKioskAuthorized)
            {
                return Unauthorized(new { message = "Vui lòng đăng nhập hoặc kết nối qua Trạm Kiosk hợp lệ để tạo liên kết thanh toán VNPay." });
            }

            if (!VnpayConfig.IsConfigured(_configuration))
            {
                return StatusCode(503, new { message = "Cổng VNPay chưa được cấu hình Merchant. Vui lòng thanh toán bằng VietQR hoặc tại quầy." });
            }

            if (string.IsNullOrWhiteSpace(model.OrderId))
            {
                return BadRequest(new { message = "Mã đơn hàng hoặc hóa đơn không được để trống." });
            }

            // Chống Open Redirect: Chỉ giữ ReturnUrl thuộc danh sách tên miền cho phép
            model.ReturnUrl = ResolveSafeReturnUrl(model.ReturnUrl);
            if (string.IsNullOrWhiteSpace(model.ReturnUrl) ||
                !Uri.TryCreate(model.ReturnUrl, UriKind.Absolute, out _))
            {
                return StatusCode(503, new { message = "Cổng VNPay chưa cấu hình ReturnUrl hợp lệ." });
            }

            // Chỉ chấp nhận BillingId/AppointmentId (GUID) do Backend cấp. Không tạo URL VNPay cho mã tự sinh phía Client
            // (ví dụ "LH...") vì số tiền không gắn với hóa đơn nào và IPN không thể đối soát.
            if (!Guid.TryParse(model.OrderId, out Guid orderGuid))
            {
                return BadRequest(new { message = "Mã hóa đơn không hợp lệ. Vui lòng dùng mã hóa đơn do hệ thống cấp." });
            }

            var billing = await _dbContext.Billings
                .Include(b => b.Patient)
                .FirstOrDefaultAsync(b => b.Id == orderGuid);

            if (billing != null)
            {
                if (billing.Status == "Cancelled")
                {
                    return BadRequest(new { message = "Hóa đơn viện phí này đã bị hủy, không thể thanh toán." });
                }

                if (billing.Status == "Paid")
                {
                    return BadRequest(new { message = "Hóa đơn viện phí này đã được thanh toán trước đó." });
                }

                // IDOR Protection: Bệnh nhân chỉ được thanh toán hóa đơn của chính mình; Staff/Kiosk hợp lệ được phép
                if (!isStaff && !isKioskAuthorized)
                {
                    var currentUserId = User?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                    if (billing.Patient == null || !billing.Patient.UserId.HasValue || billing.Patient.UserId.Value.ToString() != currentUserId)
                    {
                        return Forbid();
                    }
                }

                // Ghi đè số tiền và nội dung bằng dữ liệu thực tế từ CSDL (Chống Price Tampering)
                model.Amount = (double)billing.TotalAmount;
                var displayCode = PaymentQrHelper.ResolveFallbackDisplayCode(billing);
                model.OrderDescription = $"Thanh toan vien phi {displayCode}";

                var ipAddress = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1";
                var url = _paymentService.CreatePaymentUrl(model, ipAddress);
                return Ok(new { Url = url, Amount = billing.TotalAmount, BillingId = billing.Id, PaymentCode = displayCode });
            }

            // Nếu OrderId là Guid của Appointment đặt khám trực tuyến -> tìm hoặc tạo 1 hóa đơn Registration duy nhất
            var appointment = await _dbContext.Appointments
                .Include(a => a.Patient)
                .FirstOrDefaultAsync(a => a.Id == orderGuid);

            if (appointment == null)
            {
                return NotFound(new { message = "Không tìm thấy hóa đơn hoặc lịch hẹn cần thanh toán." });
            }

            if (!isStaff && !isKioskAuthorized)
            {
                var currentUserId = User?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                var currentPhone = User?.FindFirst(ClaimTypes.Name)?.Value;
                var isAptOwner = appointment.Patient != null && (
                    (appointment.Patient.UserId.HasValue && appointment.Patient.UserId.Value.ToString() == currentUserId) ||
                    (!string.IsNullOrWhiteSpace(currentPhone) && appointment.Patient.EmergencyContactPhone == currentPhone));
                if (!isAptOwner)
                {
                    return Forbid();
                }
            }

            if (string.Equals(appointment.Status, "Cancelled", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new { message = "Lịch hẹn đã bị hủy, không thể khởi tạo thanh toán." });
            }

            var sepayOpts = PaymentQrHelper.ResolveOptions(_configuration);
            // Backend là nguồn xác định số tiền: không tạo hóa đơn từ số tiền Client gửi lên.
            // Hóa đơn Registration chỉ tồn tại khi lịch đã được định giá (Gói khám/Tái khám) hoặc Sàng lọc đã phân khoa.
            var aptBilling = await _dbContext.Billings
                .Where(b => b.AppointmentId == appointment.Id && b.BillingType == "Registration" && b.Status != "Cancelled")
                .OrderByDescending(b => b.CreatedAt)
                .FirstOrDefaultAsync();

            if (aptBilling == null)
            {
                return Conflict(new { message = "Lịch hẹn chưa được chốt viện phí. Nhân viên Sàng lọc sẽ phân khoa và xác định mức phí trước khi thanh toán." });
            }

            if (aptBilling.Status == "Paid")
            {
                return BadRequest(new { message = "Hóa đơn cho lịch hẹn này đã được thanh toán trước đó." });
            }

            model.OrderId = aptBilling.Id.ToString();
            model.Amount = (double)aptBilling.TotalAmount;
            var aptPayCode = PaymentQrHelper.ResolveFallbackDisplayCode(aptBilling, sepayOpts.PaymentPrefix);
            model.OrderDescription = $"Thanh toan vien phi {aptPayCode}";

            var clientIp = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1";
            var aptPayUrl = _paymentService.CreatePaymentUrl(model, clientIp);
            return Ok(new { Url = aptPayUrl, Amount = aptBilling.TotalAmount, BillingId = aptBilling.Id, PaymentCode = aptPayCode });
        }

        [HttpGet("vnpay-return")]
        public async Task<IActionResult> PaymentCallback()
        {
            if (!VnpayConfig.IsConfigured(_configuration))
            {
                return StatusCode(503, new { Message = "Cổng VNPay chưa được cấu hình Merchant hợp lệ.", Success = false });
            }

            var dict = Request.Query.ToDictionary(q => q.Key, q => q.Value.ToString());
            if (!_paymentService.ValidateSignature(dict))
            {
                return BadRequest(new { Message = "Chữ ký số VNPay không hợp lệ hoặc đã bị can thiệp", Success = false });
            }

            var vnp_ResponseCode = Request.Query["vnp_ResponseCode"].ToString();
            var vnp_TxnRef = Request.Query["vnp_TxnRef"].ToString();

            if (!long.TryParse(Request.Query["vnp_Amount"], out long rawPaidAmount))
            {
                return BadRequest(new { Message = "Số tiền thanh toán phản hồi không hợp lệ", Success = false });
            }

            decimal actualPaidAmount = rawPaidAmount / 100m;

            if (vnp_ResponseCode != "00")
            {
                return BadRequest(new { Message = "Thanh toán thất bại hoặc bị hủy bởi người dùng", Success = false });
            }

            if (!Guid.TryParse(vnp_TxnRef, out Guid billingId))
            {
                return BadRequest(new { Message = "Mã tham chiếu hóa đơn VNPay không hợp lệ.", Success = false });
            }

            // Chỉ gạch nợ từ Return URL khi đang ở Sandbox và bật cờ Vnpay:SettleOnReturnInSandbox=true.
            // Trong Production, tuyệt đối KHÔNG đánh dấu Paid chỉ dựa vào Return URL trình duyệt; phải đợi VNPay IPN server-to-server.
            if (VnpayConfig.AllowSettleOnReturn(_configuration))
            {
                var settle = await BillingSettlementService.SettleVnPayAsync(
                    _dbContext,
                    billingId,
                    actualPaidAmount,
                    vnp_TxnRef,
                    Request.Query["vnp_TransactionNo"].ToString());

                if (settle.Code == SettlementOutcomeCode.NotFound)
                    return NotFound(new { Message = "Không tìm thấy hóa đơn tương ứng với giao dịch", Success = false });
                if (settle.Code == SettlementOutcomeCode.Cancelled)
                    return BadRequest(new { Message = "Hóa đơn đã bị hủy trước đó, không thể ghi nhận thanh toán.", Success = false });
                if (settle.Code == SettlementOutcomeCode.InvalidAmount)
                    return BadRequest(new { Message = "Cảnh báo gian lận: Số tiền thực trả không khớp tổng tiền hóa đơn!", PaidAmount = actualPaidAmount, Success = false });
                if (settle.Code == SettlementOutcomeCode.Replay)
                    return BadRequest(new { Message = "Cảnh báo gian lận: Mã giao dịch VNPay đã được sử dụng trước đó (Replay Attack).", Success = false });
                if (settle.Code == SettlementOutcomeCode.Success && settle.Billing != null && _realtimeNotifier != null)
                {
                    await _realtimeNotifier.NotifyBillingUpdatedAsync(
                        settle.Billing.Id, settle.Billing.Status, settle.Billing.PaymentCode,
                        settle.Billing.AppointmentId, settle.Billing.PaymentMethod, settle.Billing.TransactionRef);
                }
                if (settle.Code == SettlementOutcomeCode.AlreadyPaid || settle.Code == SettlementOutcomeCode.Success)
                {
                    return Ok(new { Message = "Thanh toán thành công", OrderId = vnp_TxnRef, Success = true, PendingIpn = false, Status = "Paid", BillingId = billingId });
                }
            }

            var dbBilling = await _dbContext.Billings
                .AsNoTracking()
                .FirstOrDefaultAsync(b => b.Id == billingId);

            if (dbBilling == null)
            {
                return NotFound(new { Message = "Không tìm thấy hóa đơn tương ứng với giao dịch", Success = false });
            }
            if (dbBilling.Status == "Cancelled")
            {
                return BadRequest(new { Message = "Hóa đơn đã bị hủy, không thể ghi nhận thanh toán.", Success = false });
            }
            if (actualPaidAmount != dbBilling.TotalAmount)
            {
                return BadRequest(new { Message = "Cảnh báo gian lận: Số tiền phản hồi không khớp tổng tiền hóa đơn!", PaidAmount = actualPaidAmount, Success = false });
            }

            if (dbBilling.Status == "Paid")
            {
                return Ok(new { Message = "Thanh toán thành công", OrderId = vnp_TxnRef, Success = true, PendingIpn = false, Status = "Paid", BillingId = billingId });
            }

            return Accepted(new
            {
                Message = "Đã tiếp nhận phản hồi từ VNPay. Hệ thống đang chờ xác nhận IPN chính thức từ máy chủ VNPay.",
                OrderId = vnp_TxnRef,
                BillingId = billingId,
                Status = dbBilling.Status,
                Success = false,
                PendingIpn = true
            });
        }

        /// <summary>
        /// VNPay Server-to-Server IPN Webhook (Đảm bảo cập nhật giao dịch ngay cả khi người dùng đóng trình duyệt)
        /// </summary>
        [HttpGet("vnpay-ipn")]
        [AllowAnonymous]
        public async Task<IActionResult> PaymentIpn()
        {
            if (!VnpayConfig.IsConfigured(_configuration))
            {
                return Ok(new { RspCode = "99", Message = "Gateway not configured" });
            }

            var dict = Request.Query.ToDictionary(q => q.Key, q => q.Value.ToString());
            if (!_paymentService.ValidateSignature(dict))
            {
                return Ok(new { RspCode = "97", Message = "Invalid Signature" });
            }

            var vnp_ResponseCode = Request.Query["vnp_ResponseCode"].ToString();
            var vnp_TxnRef = Request.Query["vnp_TxnRef"].ToString();

            if (!long.TryParse(Request.Query["vnp_Amount"], out long rawPaidAmount))
            {
                return Ok(new { RspCode = "04", Message = "Invalid Amount" });
            }

            decimal actualPaidAmount = rawPaidAmount / 100m;

            if (!Guid.TryParse(vnp_TxnRef, out Guid billingId))
            {
                return Ok(new { RspCode = "01", Message = "Order not found" });
            }

            if (vnp_ResponseCode != "00")
            {
                var exists = await _dbContext.Billings.AsNoTracking().AnyAsync(b => b.Id == billingId);
                if (!exists) return Ok(new { RspCode = "01", Message = "Order not found" });
                return Ok(new { RspCode = "00", Message = "Confirm Success (Payment Failed at Gate)" });
            }

            var settle = await BillingSettlementService.SettleVnPayAsync(
                _dbContext,
                billingId,
                actualPaidAmount,
                vnp_TxnRef,
                Request.Query["vnp_TransactionNo"].ToString());

            if (settle.Code == SettlementOutcomeCode.Success && settle.Billing != null && _realtimeNotifier != null)
            {
                await _realtimeNotifier.NotifyBillingUpdatedAsync(
                    settle.Billing.Id, settle.Billing.Status, settle.Billing.PaymentCode,
                    settle.Billing.AppointmentId, settle.Billing.PaymentMethod, settle.Billing.TransactionRef);
            }

            return settle.Code switch
            {
                SettlementOutcomeCode.NotFound => Ok(new { RspCode = "01", Message = "Order not found" }),
                SettlementOutcomeCode.AlreadyPaid or SettlementOutcomeCode.Replay or SettlementOutcomeCode.Cancelled => Ok(new { RspCode = "02", Message = "Order already confirmed" }),
                SettlementOutcomeCode.InvalidAmount => Ok(new { RspCode = "04", Message = "Invalid amount" }),
                _ => Ok(new { RspCode = "00", Message = "Confirm Success" })
            };
        }

        /// <summary>
        /// SePay Webhook tự động xác nhận thanh toán chuyển khoản VietQR (hỗ trợ cả SePay CLI Sandbox và HTTPS Production).
        /// Xác thực HMAC-SHA256 trên raw body gốc theo X-SePay-Signature và X-SePay-Timestamp.
        /// </summary>
        [HttpPost("sepay-webhook")]
        [AllowAnonymous]
        public async Task<IActionResult> ReceiveSepayWebhook()
        {
            var options = PaymentQrHelper.ResolveOptions(_configuration);
            var liveErrors = PaymentQrHelper.ValidateLiveConfiguration(options);
            if (liveErrors.Count > 0)
            {
                _logger?.LogError("SePay webhook rejected because Live configuration is incomplete.");
                return StatusCode(503, new { success = false, message = "Cấu hình SePay Live chưa hoàn chỉnh." });
            }

            Request.EnableBuffering();
            byte[] rawBytes;
            using (var ms = new MemoryStream())
            {
                await Request.Body.CopyToAsync(ms);
                rawBytes = ms.ToArray();
            }

            if (Request.Body.CanSeek)
            {
                Request.Body.Position = 0;
            }

            var signatureHeader = Request.Headers["X-SePay-Signature"].FirstOrDefault();
            var timestampHeader = Request.Headers["X-SePay-Timestamp"].FirstOrDefault();

            var authCheck = BillingSettlementService.VerifySepayHmacSignature(
                signatureHeader,
                timestampHeader,
                rawBytes,
                options,
                _utcNowProvider?.Invoke());

            if (!authCheck.IsValid)
            {
                _logger?.LogWarning("SePay webhook rejected with status {StatusCode}: {Reason}", authCheck.HttpStatusCode, authCheck.ErrorMessage);
                return StatusCode(authCheck.HttpStatusCode, new { success = false, message = authCheck.ErrorMessage });
            }

            SepayWebhookPayloadDto? payload;
            try
            {
                payload = JsonSerializer.Deserialize<SepayWebhookPayloadDto>(rawBytes, WebhookJsonOptions);
            }
            catch (JsonException)
            {
                return BadRequest(new { success = false, message = "Payload JSON không hợp lệ." });
            }

            if (payload == null || payload.Id <= 0)
            {
                return BadRequest(new { success = false, message = "Thiếu thông tin định danh giao dịch SePay." });
            }

            var result = await BillingSettlementService.ProcessSepayWebhookAsync(
                _dbContext,
                payload,
                authCheck.TimestampSeconds,
                options);

            if (result.Code == SettlementOutcomeCode.DatabaseFailure)
            {
                _logger?.LogError("SePay webhook persistence failed for txn {SepayTxnId}: {Message}", payload.Id, result.Message);
                return StatusCode(500, new { success = false, message = result.Message });
            }

            if (result.Code == SettlementOutcomeCode.InvalidReference)
            {
                return BadRequest(new { success = false, message = result.Message });
            }

            _logger?.LogInformation(
                "SePay webhook handled for txn {SepayTxnId} with status {ProcessingStatus}",
                payload.Id,
                result.ProcessingStatus ?? result.Code.ToString());

            if (_realtimeNotifier != null &&
                result.Billing != null &&
                (result.Code == SettlementOutcomeCode.Success || result.Code == SettlementOutcomeCode.DiscrepancyRecorded))
            {
                await _realtimeNotifier.NotifyBillingUpdatedAsync(
                    result.Billing.Id,
                    result.Billing.Status,
                    result.Billing.PaymentCode,
                    result.Billing.AppointmentId,
                    result.Billing.PaymentMethod,
                    result.Billing.TransactionRef);
            }

            return Ok(new
            {
                success = true,
                status = result.ProcessingStatus ?? result.Code.ToString(),
                billingId = result.Billing?.Id,
                paymentCode = result.Billing?.PaymentCode
            });
        }

        /// <summary>
        /// Đồng bộ trực tiếp các giao dịch chuyển khoản VietQR thật từ SePay UserAPI (my.sepay.vn) về localhost/mạng nội bộ.
        /// Hữu ích khi chạy trên localhost không có domain công khai/ngrok hoặc muốn kiểm tra khớp lệnh tức thì.
        /// </summary>
        [HttpPost("sepay-sync")]
        [Authorize(Roles = "Cashier,Receptionist,Patient")]
        public async Task<IActionResult> SyncSepayTransactions([FromBody] SepaySyncRequestDto? request = null)
        {
            var options = PaymentQrHelper.ResolveOptions(_configuration);

            if (request?.BillingId != null && request.BillingId.Value != Guid.Empty)
            {
                var targetBilling = await _dbContext.Billings
                    .Include(b => b.Patient)
                    .AsNoTracking()
                    .FirstOrDefaultAsync(b => b.Id == request.BillingId.Value);

                if (targetBilling == null)
                {
                    return NotFound(new { success = false, message = "Không tìm thấy hóa đơn viện phí cần kiểm tra." });
                }

                if (!IsStaffUser())
                {
                    var currentUserId = User.FindFirstValue(ClaimTypes.NameIdentifier);
                    var isOwner = targetBilling.Patient != null &&
                                  targetBilling.Patient.UserId.HasValue &&
                                  Guid.TryParse(currentUserId, out var parsedUid) &&
                                  targetBilling.Patient.UserId.Value == parsedUid;
                    if (!isOwner)
                    {
                        return Forbid();
                    }
                }
                else if (User.IsInRole("Receptionist") && !User.IsInRole("Cashier"))
                {
                    if (!string.Equals(targetBilling.BillingType, "Registration", StringComparison.OrdinalIgnoreCase))
                    {
                        return Forbid();
                    }
                }
            }
            else if (!User.IsInRole("Cashier") && !User.IsInRole("Receptionist"))
            {
                return Forbid();
            }

            if (!options.HasApiToken || _sepaySyncService == null)
            {
                return StatusCode(503, new
                {
                    success = false,
                    message = "Chưa cấu hình SEPAY_API_TOKEN trên máy chủ để tự kéo giao dịch từ SePay. Vui lòng thêm SEPAY_API_TOKEN vào .env hoặc kết nối Webhook qua HTTPS/Tunnel."
                });
            }

            var syncResult = await _sepaySyncService.SyncRecentTransactionsAsync(
                _dbContext,
                options,
                _realtimeNotifier,
                bypassCooldown: true,
                HttpContext.RequestAborted);

            if (request?.BillingId != null && request.BillingId.Value != Guid.Empty)
            {
                var updated = await _dbContext.Billings
                    .AsNoTracking()
                    .FirstOrDefaultAsync(b => b.Id == request.BillingId.Value);

                if (updated != null)
                {
                    return Ok(new
                    {
                        success = true,
                        billingId = updated.Id,
                        status = updated.Status,
                        paymentCode = PaymentQrHelper.ResolveFallbackDisplayCode(updated, options.PaymentPrefix),
                        transactionRef = updated.TransactionRef,
                        discrepancyNote = updated.DiscrepancyNote,
                        matchedProcessedCount = syncResult.MatchedProcessedCount,
                        message = updated.Status == "Paid"
                            ? $"Đã xác nhận thanh toán thật từ SePay (Ref: {updated.TransactionRef})."
                            : (syncResult.Message ?? "Chưa phát hiện giao dịch chuyển khoản khớp hóa đơn này.")
                    });
                }
            }

            return Ok(new
            {
                success = true,
                matchedProcessedCount = syncResult.MatchedProcessedCount,
                fetchedCount = syncResult.FetchedCount,
                message = syncResult.Message ?? "Đã kiểm tra danh sách giao dịch SePay."
            });
        }
    }
}
