using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using HospitalAI.Infrastructure.Data;
using HospitalAI.Infrastructure.Services;
using HospitalAI.QueueService.Hubs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using System;
using System.Security.Claims;
using System.Threading.Tasks;

namespace HospitalAI.QueueService.Controllers;

[ApiController]
[Route("api/queue")]
public class QueueController : ControllerBase
{
    private readonly IQueueService _queueService;
    private readonly IHubContext<QueueHub> _hubContext;
    private readonly HospitalDbContext? _dbContext;
    private readonly Microsoft.Extensions.Configuration.IConfiguration? _configuration;

    public QueueController(
        IQueueService queueService,
        IHubContext<QueueHub> hubContext,
        HospitalDbContext? dbContext = null,
        Microsoft.Extensions.Configuration.IConfiguration? configuration = null)
    {
        _queueService = queueService;
        _hubContext = hubContext;
        _dbContext = dbContext;
        _configuration = configuration;
    }

    private bool IsStaff()
    {
        return User.IsInRole("Admin") || User.IsInRole("Doctor") || User.IsInRole("Receptionist") ||
               User.IsInRole("Triage") || User.IsInRole("Pharmacy") || User.IsInRole("Nurse") || User.IsInRole("Cashier");
    }

    public sealed record CreateDepartmentDto(string DepartmentName, string? Location, string? RoomType);

    /// <summary>
    /// Lấy danh sách các Khoa/Phòng khám (Công khai cho màn hình sảnh và đặt lịch)
    /// </summary>
    [HttpGet("departments")]
    [AllowAnonymous]
    public async Task<IActionResult> GetDepartments()
    {
        var result = await _queueService.GetDepartmentsAsync();
        return Ok(result);
    }

    /// <summary>
    /// Thêm Khoa/Phòng khám mới vào CSDL (Chỉ Admin)
    /// </summary>
    [HttpPost("departments")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> CreateDepartment([FromBody] CreateDepartmentDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto?.DepartmentName))
        {
            return BadRequest(new { message = "Tên Khoa/Phòng khám không được để trống." });
        }
        if (_dbContext == null)
        {
            return StatusCode(503, new { message = "CSDL chưa sẵn sàng." });
        }

        var cleanName = dto.DepartmentName.Trim();
        var exists = await _dbContext.Departments.AnyAsync(d => d.DepartmentName.ToLower() == cleanName.ToLower());
        if (exists)
        {
            return Conflict(new { message = $"Khoa/Phòng khám '{cleanName}' đã tồn tại." });
        }

        var dept = new HospitalAI.Domain.Entities.Department
        {
            Id = Guid.NewGuid(),
            DepartmentName = cleanName,
            Location = string.IsNullOrWhiteSpace(dto.Location) ? "Tầng 1 - Khu Khám bệnh" : dto.Location.Trim(),
            RoomType = string.IsNullOrWhiteSpace(dto.RoomType) ? "Clinical" : dto.RoomType.Trim()
        };
        _dbContext.Departments.Add(dept);
        await _dbContext.SaveChangesAsync();

        return Ok(new DepartmentDto
        {
            Id = dept.Id,
            DepartmentName = dept.DepartmentName,
            Location = dept.Location,
            RoomType = dept.RoomType
        });
    }

    /// <summary>
    /// Lấy danh sách hàng chờ trong ngày (Yêu cầu xác thực; bệnh nhân chỉ thấy đầy đủ vé của chính mình, vé khác được ẩn danh PII)
    /// </summary>
    [HttpGet]
    [Authorize]
    public async Task<IActionResult> GetTodayQueue([FromQuery] Guid? departmentId, [FromQuery] string? status)
    {
        var result = await _queueService.GetTodayQueueTicketsAsync(departmentId, status);

        if (!IsStaff())
        {
            Guid? currentPatientId = null;
            var currentUserId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (_dbContext != null && Guid.TryParse(currentUserId, out var userGuid))
            {
                var ownPatient = await _dbContext.Patients
                    .AsNoTracking()
                    .FirstOrDefaultAsync(p => p.UserId == userGuid);
                currentPatientId = ownPatient?.Id;
            }

            foreach (var ticket in result)
            {
                if (!currentPatientId.HasValue || ticket.PatientId != currentPatientId.Value)
                {
                    ticket.PatientName = KioskTerminalValidator.MaskPersonName(ticket.PatientName);
                    ticket.PatientCode = string.Empty;
                    ticket.IdentityCardNumber = "***";
                    ticket.HealthInsuranceNumber = null;
                    ticket.UnpaidBillingId = null;
                    ticket.UnpaidAmount = 0;
                }
            }
        }

        return Ok(result);
    }

    /// <summary>
    /// Tiếp nhận & Cấp số thứ tự hàng chờ mới cho bệnh nhân
    /// </summary>
    [HttpPost("issue")]
    [Authorize(Roles = "Admin,Receptionist,Triage,Nurse,Doctor,Patient")]
    public async Task<IActionResult> IssueTicket([FromBody] IssueQueueTicketDto dto)
    {
        try
        {
            // BẢO VỆ CHỐNG GIẢ MẠO CẤP CỨU (Anti-Tampering & Least Privilege):
            // Các trường IsEmergencyConfirmed, EmergencyConfirmedBy, EmergencyConfirmedAt TUYỆT ĐỐI không được tin client.
            // Danh tính người xác nhận bắt buộc phải được kiểm tra từ JWT Claims và quyền Backend (chỉ Triage hoặc Doctor).
            if (dto.IsEmergencyConfirmed == true || string.Equals(dto.Priority, "Emergency", StringComparison.OrdinalIgnoreCase))
            {
                var isClinicalStaff = User.IsInRole("Triage") || User.IsInRole("Doctor");
                if (isClinicalStaff && !string.IsNullOrWhiteSpace(dto.EmergencyReason))
                {
                    var staffRole = User.IsInRole("Doctor") ? "Bác sĩ lâm sàng" : "Nhân viên sàng lọc y tế";
                    var staffName = User.FindFirst("name")?.Value 
                                    ?? User.FindFirst(ClaimTypes.Name)?.Value 
                                    ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value 
                                    ?? "Cán bộ y tế chuyên môn";

                    dto.IsEmergencyConfirmed = true;
                    dto.EmergencyConfirmedBy = $"{staffRole} - {staffName}";
                    dto.EmergencyConfirmedAt = DateTime.UtcNow; // Server timestamp, không dùng client timestamp
                    dto.Priority = "Emergency";
                }
                else
                {
                    // Người dùng không có vai trò Triage/Doctor hoặc không có lý do chuyên môn -> Thu hồi toàn bộ cờ cấp cứu
                    dto.IsEmergencyConfirmed = false;
                    dto.EmergencyConfirmedBy = null;
                    dto.EmergencyConfirmedAt = null;
                    dto.EmergencyReason = null;
                    dto.Priority = "Normal";
                }
            }
            else
            {
                // Không phải trường hợp cấp cứu: xóa sạch các trường xác nhận để ngăn client gửi giá trị rác
                dto.IsEmergencyConfirmed = false;
                dto.EmergencyConfirmedBy = null;
                dto.EmergencyConfirmedAt = null;
            }

            if (!IsStaff() && _dbContext != null)
            {
                var callerUserId = User.FindFirstValue(ClaimTypes.NameIdentifier);
                var patientOwned = await _dbContext.Patients
                    .AsNoTracking()
                    .AnyAsync(p => p.Id == dto.PatientId && p.UserId.HasValue && p.UserId.Value.ToString() == callerUserId);
                if (!patientOwned)
                {
                    return Forbid();
                }
                dto.PaymentStatus = "PendingTriage";
            }

            // Chỉ Nhân viên y tế mới có thể yêu cầu tạo hóa đơn công khám; bệnh nhân tự gọi không được chốt phí/trạng thái
            if (_dbContext != null &&
                IsStaff() &&
                string.Equals(dto.PaymentStatus, "Unpaid", StringComparison.OrdinalIgnoreCase) &&
                dto.IsEmergencyConfirmed != true)
            {
                var patientEntity = await _dbContext.Patients.AsNoTracking().FirstOrDefaultAsync(p => p.Id == dto.PatientId);
                if (patientEntity != null && string.IsNullOrWhiteSpace(patientEntity.HealthInsuranceNumber))
                {
                    var deptEntity = await _dbContext.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == dto.DepartmentId);
                    var deptFee = DepartmentFeeCatalog.ResolveDepartmentFee(deptEntity?.DepartmentName);
                    await BillingSettlementService.GetOrCreateRegistrationBillingAsync(
                        _dbContext,
                        dto.PatientId,
                        dto.AppointmentId,
                        deptFee,
                        $"Phí khám chuyên khoa - {deptEntity?.DepartmentName ?? "Khám bệnh"}",
                        PaymentQrHelper.ResolveOptions(_configuration));
                }
            }

            var result = await _queueService.IssueQueueTicketAsync(dto);

            // Bắn tín hiệu SignalR thời gian thực (Staff nhận đầy đủ, Public/Patient được ẩn danh PII)
            try
            {
                Guid? ownerUserId = null;
                if (_dbContext != null)
                {
                    ownerUserId = await _dbContext.Patients
                        .AsNoTracking()
                        .Where(p => p.Id == result.PatientId)
                        .Select(p => p.UserId)
                        .FirstOrDefaultAsync();
                }
                await QueueHub.BroadcastTicketAsync(_hubContext, result, ownerUserId, "NewPatientInQueue", "ReceiveQueueUpdate", "ReceiveGlobalQueueUpdate");
            }
            catch (Exception hubEx)
            {
                Console.WriteLine($"[SignalR Warning] IssueTicket broadcast failed: {hubEx.Message}");
            }

            return Ok(result);
        }
        catch (Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Cập nhật trạng thái phiếu hàng chờ (Chỉ dành cho Bác sĩ, Tiếp nhận, Sàng lọc, Nhân viên Y tế và Quản trị)
    /// </summary>
    [HttpPut("{ticketId:guid}/status")]
    [Authorize(Roles = "Doctor,Receptionist,Triage,Nurse,Admin")]
    public async Task<IActionResult> UpdateStatus(Guid ticketId, [FromBody] UpdateQueueStatusDto dto)
    {
        if (ticketId == Guid.Empty)
            return BadRequest(new { message = "Mã phiếu hàng chờ không hợp lệ." });

        try
        {
            var result = await _queueService.UpdateQueueTicketStatusAsync(ticketId, dto.Status);

            try
            {
                Guid? ownerUserId = null;
                if (_dbContext != null)
                {
                    ownerUserId = await _dbContext.Patients
                        .AsNoTracking()
                        .Where(p => p.Id == result.PatientId)
                        .Select(p => p.UserId)
                        .FirstOrDefaultAsync();
                }
                await QueueHub.BroadcastTicketAsync(_hubContext, result, ownerUserId, "ReceiveQueueStatusChanged", "ReceiveGlobalQueueUpdate");
            }
            catch (Exception hubEx)
            {
                Console.WriteLine($"[SignalR Warning] UpdateStatus broadcast failed: {hubEx.Message}");
            }

            return Ok(result);
        }
        catch (Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Gọi loa mời bệnh nhân tiếp theo vào khám (Bác sĩ, Nhân viên Y tế và Quản trị viên theo lưu đồ)
    /// </summary>
    [HttpPost("departments/{departmentId:guid}/call-next")]
    [Authorize(Roles = "Doctor,Nurse,Admin")]
    public async Task<IActionResult> CallNext(Guid departmentId)
    {
        if (departmentId == Guid.Empty)
            return BadRequest(new { message = "Mã chuyên khoa không hợp lệ." });

        var result = await _queueService.CallNextPatientAsync(departmentId);
        if (result == null)
            return NotFound(new { message = "Không có bệnh nhân nào đang chờ trong phòng khám này." });

        try
        {
            Guid? ownerUserId = null;
            if (_dbContext != null)
            {
                ownerUserId = await _dbContext.Patients
                    .AsNoTracking()
                    .Where(p => p.Id == result.PatientId)
                    .Select(p => p.UserId)
                    .FirstOrDefaultAsync();
            }
            await QueueHub.BroadcastTicketAsync(_hubContext, result, ownerUserId, "ReceiveCallingPatient", "ReceiveGlobalQueueUpdate");
        }
        catch (Exception hubEx)
        {
            Console.WriteLine($"[SignalR Warning] CallNext broadcast failed: {hubEx.Message}");
        }

        return Ok(result);
    }

    /// <summary>
    /// Nhân viên Sàng lọc (Triage), Nhân viên Y tế, Bác sĩ hoặc Admin phân chuyên khoa chính thức & tự động chốt hóa đơn công khám theo đúng chuyên khoa (Cách 1).
    /// </summary>
    [HttpPut("{ticketId:guid}/triage-route")]
    [Authorize(Roles = "Triage,Nurse,Doctor,Admin")]
    public async Task<IActionResult> TriageRoute(Guid ticketId, [FromBody] TriageRouteTicketDto dto)
    {
        if (ticketId == Guid.Empty)
            return BadRequest(new { message = "Mã phiếu hàng chờ không hợp lệ." });

        try
        {
            var canConfirmEmergency = User.IsInRole("Triage") || User.IsInRole("Doctor");
            var confirmedByStaff = User.FindFirst("name")?.Value
                ?? User.FindFirst(ClaimTypes.Name)?.Value
                ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? "Nhân viên Sàng lọc";

            var updatedTicket = await _queueService.RouteTicketAfterTriageAsync(
                ticketId,
                dto,
                confirmedByStaff,
                canConfirmEmergency);

            Guid? billingId = updatedTicket.UnpaidBillingId;
            string? paymentCode = null;
            decimal billingAmount = updatedTicket.UnpaidAmount;
            string paymentStatus = updatedTicket.PaymentStatus;
            string billingAction = "WaivedBhytOrEmergency";
            string? warning = null;

            if (_dbContext != null)
            {
                var patientEntity = await _dbContext.Patients
                    .AsNoTracking()
                    .FirstOrDefaultAsync(p => p.Id == updatedTicket.PatientId);

                var hasBhyt = patientEntity != null && !string.IsNullOrWhiteSpace(patientEntity.HealthInsuranceNumber);
                var isEmergency = string.Equals(updatedTicket.Priority, "Emergency", StringComparison.OrdinalIgnoreCase);
                var deptFee = DepartmentFeeCatalog.ResolveDepartmentFee(updatedTicket.DepartmentName);
                var options = PaymentQrHelper.ResolveOptions(_configuration);

                var assignment = await BillingSettlementService.TriageAssignOrUpdateRegistrationBillingAsync(
                    _dbContext,
                    updatedTicket.PatientId,
                    updatedTicket.AppointmentId,
                    deptFee,
                    updatedTicket.DepartmentName,
                    hasBhyt || isEmergency,
                    options);

                billingAction = assignment.Action;
                warning = assignment.DiscrepancyWarning;

                if (assignment.Billing != null)
                {
                    billingId = assignment.Billing.Id;
                    paymentCode = PaymentQrHelper.ResolveFallbackDisplayCode(assignment.Billing, options.PaymentPrefix);
                    billingAmount = assignment.Billing.TotalAmount;
                    paymentStatus = assignment.Billing.Status == "Cancelled"
                        ? (hasBhyt ? "InsuranceWaived" : "PendingTriage")
                        : assignment.Billing.Status;
                    updatedTicket.PaymentStatus = paymentStatus;
                    updatedTicket.UnpaidBillingId = assignment.Billing.Status == "Unpaid" ? assignment.Billing.Id : null;
                    updatedTicket.UnpaidAmount = assignment.Billing.Status == "Unpaid" ? assignment.Billing.TotalAmount : 0m;
                }
            }

            try
            {
                Guid? ownerUserId = null;
                if (_dbContext != null)
                {
                    ownerUserId = await _dbContext.Patients
                        .AsNoTracking()
                        .Where(p => p.Id == updatedTicket.PatientId)
                        .Select(p => p.UserId)
                        .FirstOrDefaultAsync();
                }
                await QueueHub.BroadcastTicketAsync(_hubContext, updatedTicket, ownerUserId, "ReceiveQueueUpdate", "ReceiveGlobalQueueUpdate");
            }
            catch (Exception hubEx)
            {
                Console.WriteLine($"[SignalR Warning] TriageRoute broadcast failed: {hubEx.Message}");
            }

            var message = billingAction switch
            {
                "Created" => $"Đã phân chuyên khoa {updatedTicket.DepartmentName} (STT #{updatedTicket.SequenceNumber}) và chốt hóa đơn {paymentCode} ({billingAmount:N0} VNĐ) sang Quầy Thu ngân.",
                "UpdatedUnpaid" => $"Đã cập nhật chuyên khoa {updatedTicket.DepartmentName} (STT #{updatedTicket.SequenceNumber}) và điều chỉnh hóa đơn {paymentCode} thành {billingAmount:N0} VNĐ.",
                "KeptExistingPaid" => warning ?? $"Đã phân chuyên khoa {updatedTicket.DepartmentName} (STT #{updatedTicket.SequenceNumber}). Hóa đơn đã thanh toán trước đó được giữ nguyên.",
                _ => $"Đã phân chuyên khoa {updatedTicket.DepartmentName} (STT #{updatedTicket.SequenceNumber}). Miễn thu tạm ứng trước (BHYT/Cấp cứu)."
            };

            return Ok(new TriageRouteResultDto
            {
                Ticket = updatedTicket,
                BillingId = billingId,
                PaymentCode = paymentCode,
                BillingAmount = billingAmount,
                PaymentStatus = paymentStatus,
                BillingAction = billingAction,
                DiscrepancyWarning = warning,
                Message = message
            });
        }
        catch (KeyNotFoundException notFoundEx)
        {
            return NotFound(new { message = notFoundEx.Message });
        }
        catch (ArgumentException argEx)
        {
            return BadRequest(new { message = argEx.Message });
        }
        catch (InvalidOperationException opEx)
        {
            return Conflict(new { message = opEx.Message });
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"[QueueController.TriageRoute Error] {ex}");
            return StatusCode(500, new { message = "Đã xảy ra lỗi hệ thống khi xử lý phân luồng sàng lọc." });
        }
    }

    public sealed record InternalPaymentSettledDto(
        Guid BillingId,
        string Status,
        string? PaymentCode,
        Guid? AppointmentId,
        string? PaymentMethod,
        string? TransactionRef,
        DateTime UpdatedAt);

    /// <summary>
    /// Nhận thông báo nội bộ từ ExaminationService (SePay Webhook / VNPay IPN / Thu ngân)
    /// đã xác thực HMAC-SHA256 để phát tín hiệu SignalR realtime tới các màn hình đang mở.
    /// </summary>
    [HttpPost("internal/payment-settled")]
    [AllowAnonymous]
    public async Task<IActionResult> ReceiveInternalPaymentSettled()
    {
        Request.EnableBuffering();
        string rawBody;
        using (var reader = new System.IO.StreamReader(Request.Body, System.Text.Encoding.UTF8, leaveOpen: true))
        {
            rawBody = await reader.ReadToEndAsync();
        }
        if (Request.Body.CanSeek) Request.Body.Position = 0;

        var ts = Request.Headers["X-Internal-Timestamp"].ToString();
        var sig = Request.Headers["X-Internal-Signature"].ToString();
        if (!ServiceHostExtensions.VerifyInternalHmac(_configuration, ts, sig, rawBody))
        {
            return Unauthorized(new { message = "Chữ ký dịch vụ nội bộ không hợp lệ." });
        }

        InternalPaymentSettledDto? dto;
        try
        {
            dto = System.Text.Json.JsonSerializer.Deserialize<InternalPaymentSettledDto>(
                rawBody,
                new System.Text.Json.JsonSerializerOptions { PropertyNameCaseInsensitive = true });
        }
        catch
        {
            return BadRequest(new { message = "Payload nội bộ không hợp lệ." });
        }

        if (dto == null || dto.BillingId == Guid.Empty)
        {
            return BadRequest(new { message = "Thiếu BillingId." });
        }

        try
        {
            var staffClients = _hubContext?.Clients?.Group(QueueHub.StaffGroupName);
            if (staffClients != null)
            {
                await staffClients.SendAsync("ReceiveBillingStatusChanged", dto);
                await staffClients.SendAsync("ReceiveGlobalQueueUpdate", new
                {
                    type = "BillingUpdated",
                    billingId = dto.BillingId,
                    status = dto.Status,
                    paymentCode = dto.PaymentCode,
                    appointmentId = dto.AppointmentId
                });
            }

            var minimalBillingSignal = new
            {
                type = "BillingUpdated",
                billingId = dto.BillingId,
                status = dto.Status,
                appointmentId = dto.AppointmentId
            };
            var publicClients = _hubContext?.Clients?.Group(QueueHub.PublicGroupName);
            if (publicClients != null)
            {
                await publicClients.SendAsync("ReceiveBillingStatusChanged", minimalBillingSignal);
                await publicClients.SendAsync("ReceiveGlobalQueueUpdate", minimalBillingSignal);
            }
        }
        catch (Exception hubEx)
        {
            Console.WriteLine($"[SignalR Warning] Internal payment broadcast failed: {hubEx.Message}");
        }

        return Ok(new { ok = true });
    }

    /// <summary>
    /// Nhân viên lâm sàng (Bác sĩ, Nhân viên Y tế, Tiếp nhận, Sàng lọc, Admin) xác nhận BN quay lại phòng khám đọc kết quả CLS.
    /// </summary>
    [HttpPost("cls-return")]
    [Authorize(Roles = "Doctor,Nurse,Receptionist,Triage,Admin")]
    public async Task<IActionResult> MarkClsReturn([FromBody] KioskClsReturnRequestDto request)
    {
        if (_dbContext == null)
        {
            return BadRequest(new { message = "Dịch vụ hàng chờ chưa sẵn sàng kết nối CSDL." });
        }

        var (statusCode, payload) = await KioskController.ExecuteClsReturnAsync(
            _dbContext,
            _queueService,
            _hubContext,
            _configuration,
            request);

        return statusCode switch
        {
            400 => BadRequest(payload),
            404 => NotFound(payload),
            _ => Ok(payload)
        };
    }
}
