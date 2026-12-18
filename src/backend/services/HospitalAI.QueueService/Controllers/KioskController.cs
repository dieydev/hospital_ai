using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using HospitalAI.Domain.Entities;
using HospitalAI.Infrastructure.Data;
using HospitalAI.Infrastructure.Services;
using HospitalAI.QueueService.Hubs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace HospitalAI.QueueService.Controllers;

/// <summary>
/// API chuyên biệt cho Trạm Kiosk Tự Phục Vụ tại Sảnh Bệnh viện:
/// - Quét QR Check-in Khám mới & Tái khám (có kiểm tra giờ VN, lịch sử EMR, Cổng viện phí)
/// - Quét QR CCCD gắn chip / nhập tay lấy STT trực tiếp (Walk-in + Luật KBCB 15/2023/QH15)
/// - Quét QR quay lại phòng khám đọc kết quả Cận lâm sàng (CLS)
/// - Theo dõi trạng thái thanh toán hóa đơn VietQR/VNPay theo thời gian thực
/// </summary>
[ApiController]
[Route("api/kiosk")]
public class KioskController : ControllerBase
{
    private readonly HospitalDbContext _dbContext;
    private readonly IQueueService _queueService;
    private readonly IHubContext<QueueHub> _hubContext;
    private readonly IConfiguration? _configuration;
    private readonly Func<DateTime> _vnNowProvider;

    private const decimal DefaultExamFee = 150000m;

    [ActivatorUtilitiesConstructor]
    public KioskController(
        HospitalDbContext dbContext,
        IQueueService queueService,
        IHubContext<QueueHub> hubContext,
        IConfiguration? configuration = null)
        : this(dbContext, queueService, hubContext, configuration, null)
    {
    }

    public KioskController(
        HospitalDbContext dbContext,
        IQueueService queueService,
        IHubContext<QueueHub> hubContext,
        IConfiguration? configuration,
        Func<DateTime>? vnNowProvider)
    {
        _dbContext = dbContext;
        _queueService = queueService;
        _hubContext = hubContext;
        _configuration = configuration;
        _vnNowProvider = vnNowProvider ?? AppointmentsController.GetVietnamNow;
    }

    private (bool Allowed, bool IsStaffSession, KioskTerminalInfoDto? Terminal) ValidateKioskAccess()
    {
        var request = HttpContext?.Request;
        return KioskTerminalValidator.ValidateRequest(request, User, _configuration);
    }

    private UnauthorizedObjectResult BuildUnauthorizedTerminalResult() =>
        Unauthorized(new
        {
            message = "Trạm Kiosk chưa được xác thực hợp lệ. Vui lòng ghép đôi thiết bị Kiosk (X-Kiosk-Terminal-Id / X-Kiosk-Terminal-Secret) hoặc đăng nhập tài khoản Nhân viên Tiếp nhận."
        });

    [HttpGet("terminals")]
    [AllowAnonymous]
    public IActionResult GetTerminals()
    {
        return Ok(KioskTerminalValidator.GetPublicTerminalList(_configuration));
    }

    [HttpGet("board")]
    [AllowAnonymous]
    public async Task<IActionResult> GetPublicBoard(
        [FromQuery] Guid? departmentId,
        [FromQuery] string? queueType,
        [FromQuery] bool includeMaskedNames = true)
    {
        var (allowed, isStaffSession, _) = ValidateKioskAccess();
        if (!allowed) return BuildUnauthorizedTerminalResult();

        var tickets = await _queueService.GetTodayQueueTicketsAsync(departmentId, null);
        if (!string.IsNullOrWhiteSpace(queueType) && !string.Equals(queueType, "ALL", StringComparison.OrdinalIgnoreCase))
        {
            tickets = tickets
                .Where(t => string.Equals(t.QueueType, queueType, StringComparison.OrdinalIgnoreCase))
                .ToList();
        }

        // Bảo vệ PII ở màn hình sảnh công cộng: Chỉ Staff có JWT mới xem tên đầy đủ khi cần đối soát; trạm Kiosk công cộng che bớt tên
        if (!isStaffSession && includeMaskedNames)
        {
            foreach (var t in tickets)
            {
                t.PatientName = KioskTerminalValidator.MaskPersonName(t.PatientName);
            }
        }

        return Ok(tickets);
    }

    [HttpPost("parse-scan")]
    [AllowAnonymous]
    public IActionResult ParseScan([FromBody] KioskParseRequestDto dto)
    {
        var (allowed, _, _) = ValidateKioskAccess();
        if (!allowed) return BuildUnauthorizedTerminalResult();

        return Ok(KioskQrParser.Parse(dto?.RawCode));
    }

    [HttpPost("checkin")]
    [AllowAnonymous]
    public async Task<IActionResult> CheckIn([FromBody] KioskCheckInRequestDto request)
    {
        var (allowed, isStaffSession, terminal) = ValidateKioskAccess();
        if (!allowed) return BuildUnauthorizedTerminalResult();

        if (string.IsNullOrWhiteSpace(request.QrCodeOrCode))
        {
            return BadRequest(new { message = "Vui lòng quét mã QR hoặc nhập mã tiếp nhận hợp lệ." });
        }

        var terminalId = request.TerminalId ?? terminal?.TerminalId ?? "KIOSK-LOCAL";
        var parsed = KioskQrParser.Parse(request.QrCodeOrCode);

        // 0. Nếu là Giấy hẹn tái khám điện tử (HEN-...), ưu tiên kiểm tra trực tiếp trên bảng Examinations trong SQL
        if (!string.IsNullOrWhiteSpace(parsed.PreviousRecordCode) &&
            parsed.PreviousRecordCode.StartsWith("HEN-", StringComparison.OrdinalIgnoreCase))
        {
            var directFollowUpExam = await FindFollowUpExaminationAsync(parsed);
            if (directFollowUpExam?.Patient != null)
            {
                return await ProcessFollowUpExamCheckInAsync(directFollowUpExam, parsed, isStaffSession, terminalId);
            }

            return NotFound(new KioskCheckInResponseDto
            {
                Outcome = "NOT_FOUND",
                Message = $"Không tìm thấy giấy hẹn tái khám hợp lệ khớp với mã \"{parsed.PreviousRecordCode}\".",
                ParsedQr = parsed,
                TerminalId = terminalId
            });
        }

        // 1. Tìm Lịch hẹn (Appointment) trong SQL Server trước
        var dbApt = await FindAppointmentInSqlAsync(request.QrCodeOrCode.Trim(), parsed);
        if (dbApt != null)
        {
            return await ProcessDbAppointmentCheckInAsync(dbApt, parsed, isStaffSession, terminalId);
        }

        // 2. Fallback: Tìm trong cache lịch hẹn đồng bộ (những lịch hẹn App mẫu)
        var cachedApt = AppointmentsController.LookupCachedAppointment(request.QrCodeOrCode.Trim());
        if (cachedApt != null)
        {
            return await ProcessCachedAppointmentCheckInAsync(cachedApt, parsed, isStaffSession, terminalId);
        }

        // 3. Tra cứu trong danh sách Phiếu hàng chờ (QueueTickets) đã được Quầy tiếp nhận cấp hôm nay
        var existingTicket = await FindTodayTicketInSqlAsync(parsed);
        if (existingTicket != null)
        {
            var unpaidReg = await FindUnpaidBillingAsync(existingTicket.PatientId, "Registration", existingTicket.AppointmentId);
            var billSummary = unpaidReg != null ? BuildBillingSummary(unpaidReg, unpaidReg.Patient, _configuration) : null;
            var msg = billSummary != null
                ? $"Xác nhận số thứ tự #{existingTicket.SequenceNumber} cho {existingTicket.PatientName} tại {existingTicket.DepartmentName}. Quý khách còn hóa đơn {billSummary.BillingCode} ({billSummary.Amount:N0} VNĐ), vui lòng thanh toán tại Quầy Thu ngân."
                : $"Xác nhận số thứ tự #{existingTicket.SequenceNumber} cho {existingTicket.PatientName} tại {existingTicket.DepartmentName}.";

            return Ok(new KioskCheckInResponseDto
            {
                Outcome = "ALREADY_CHECKED_IN",
                Message = msg,
                VisitType = existingTicket.VisitType ?? "New",
                Ticket = existingTicket,
                UnpaidBilling = billSummary,
                ParsedQr = parsed,
                TerminalId = terminalId
            });
        }

        // 4. Tra cứu theo Giấy hẹn Tái khám điện tử (FollowUpAppointmentCode: HEN-...) từ bảng Examinations
        var followUpExam = await FindFollowUpExaminationAsync(parsed);
        if (followUpExam?.Patient != null)
        {
            return await ProcessFollowUpExamCheckInAsync(followUpExam, parsed, isStaffSession, terminalId);
        }

        // 5. Không tìm thấy bất kỳ hồ sơ/lịch hẹn nào -> Trả 404 rõ ràng, tuyệt đối không tự gán bệnh nhân khác
        return NotFound(new KioskCheckInResponseDto
        {
            Outcome = "NOT_FOUND",
            Message = $"Không tìm thấy thông tin lịch hẹn hoặc phiếu tiếp nhận nào khớp với mã \"{request.QrCodeOrCode.Trim()}\" trong ngày hôm nay.",
            ParsedQr = parsed,
            TerminalId = terminalId
        });
    }

    [HttpPost("walkin-issue")]
    [AllowAnonymous]
    public async Task<IActionResult> IssueWalkIn([FromBody] KioskWalkInRequestDto dto)
    {
        var (allowed, _, terminal) = ValidateKioskAccess();
        if (!allowed) return BuildUnauthorizedTerminalResult();

        if (string.IsNullOrWhiteSpace(dto.FullName) || string.IsNullOrWhiteSpace(dto.IdentityCardNumber))
        {
            return BadRequest(new { message = "Vui lòng cung cấp đầy đủ Họ tên và Số CCCD/Định danh." });
        }

        var cleanCccd = dto.IdentityCardNumber.Trim();
        if (!cleanCccd.All(char.IsDigit) || cleanCccd.Length < 9 || cleanCccd.Length > 12)
        {
            return BadRequest(new { message = "Số CCCD/CMND không hợp lệ (phải gồm 9 đến 12 chữ số)." });
        }

        var dept = await _dbContext.Departments.FirstOrDefaultAsync(d => d.Id == dto.DepartmentId)
                   ?? await _dbContext.Departments.FirstOrDefaultAsync();
        if (dept == null)
        {
            return BadRequest(new { message = "Hệ thống chưa cấu hình danh mục Khoa/Phòng khám." });
        }

        // Tìm bệnh nhân hiện hữu theo CCCD (chống trùng hồ sơ)
        var patient = await _dbContext.Patients
            .FirstOrDefaultAsync(p => p.IdentityCardNumber == cleanCccd);

        var isReturningPatient = false;
        if (patient == null)
        {
            var newCode = $"BN{DateTime.UtcNow.Year}{Random.Shared.Next(100000, 999999)}";
            while (await _dbContext.Patients.AnyAsync(p => p.PatientCode == newCode))
            {
                newCode = $"BN{DateTime.UtcNow.Year}{Random.Shared.Next(100000, 999999)}";
            }

            patient = new Patient
            {
                Id = Guid.NewGuid(),
                PatientCode = newCode,
                FullName = dto.FullName.Trim(),
                Gender = string.IsNullOrWhiteSpace(dto.Gender) ? "Nam" : dto.Gender.Trim(),
                DateOfBirth = dto.DateOfBirth ?? DateTime.UtcNow.AddYears(-30),
                IdentityCardNumber = cleanCccd,
                HealthInsuranceNumber = string.IsNullOrWhiteSpace(dto.HealthInsuranceNumber) ? null : dto.HealthInsuranceNumber.Trim().ToUpperInvariant(),
                Address = string.IsNullOrWhiteSpace(dto.Address) ? "Đăng ký trực tiếp tại Kiosk Sảnh" : dto.Address.Trim(),
                EmergencyContactPhone = string.IsNullOrWhiteSpace(dto.PhoneNumber) ? null : dto.PhoneNumber.Trim(),
                CreatedAt = DateTime.UtcNow
            };
            _dbContext.Patients.Add(patient);
            await _dbContext.SaveChangesAsync();
        }
        else
        {
            // Walk-in trực tiếp chỉ gắn FollowUp nếu thực sự có giấy hẹn tái khám còn hạn <= 45 ngày chưa sử dụng
            var vnTodayCutoff = _vnNowProvider().Date.AddDays(-45);
            var activeFollowUpExams = await _dbContext.Examinations
                .AsNoTracking()
                .Where(e => e.PatientId == patient.Id
                    && e.Status != "Đã hủy"
                    && e.ExaminationDate >= vnTodayCutoff
                    && !string.IsNullOrWhiteSpace(e.FollowUpAppointmentCode))
                .OrderByDescending(e => e.ExaminationDate)
                .ThenByDescending(e => e.CreatedAt)
                .ToListAsync();

            if (activeFollowUpExams.Count > 0)
            {
                var latestFollowUp = activeFollowUpExams[0];
                var alreadyConsumed = await _dbContext.Examinations.AnyAsync(e =>
                    e.PatientId == patient.Id
                    && e.Id != latestFollowUp.Id
                    && e.Status != "Đã hủy"
                    && (e.PreviousRecordCode == latestFollowUp.ExaminationCode
                        || (latestFollowUp.FollowUpAppointmentCode != null && e.PreviousRecordCode == latestFollowUp.FollowUpAppointmentCode)));
                isReturningPatient = !alreadyConsumed;
            }

            var changed = false;
            if (!string.IsNullOrWhiteSpace(dto.HealthInsuranceNumber) && string.IsNullOrWhiteSpace(patient.HealthInsuranceNumber))
            {
                patient.HealthInsuranceNumber = dto.HealthInsuranceNumber.Trim().ToUpperInvariant();
                changed = true;
            }
            if (!string.IsNullOrWhiteSpace(dto.PhoneNumber) && string.IsNullOrWhiteSpace(patient.EmergencyContactPhone))
            {
                patient.EmergencyContactPhone = dto.PhoneNumber.Trim();
                changed = true;
            }
            if (changed) await _dbContext.SaveChangesAsync();
        }

        var visitType = isReturningPatient ? "FollowUp" : "New";
        var sepayOptions = PaymentQrHelper.ResolveOptions(_configuration);

        // Cách 1 + Phương án A:
        // - Nếu chưa qua Sàng lọc (WaitForTriage = true): Kiosk cấp STT tiếp đón chờ Sàng lọc phân khoa, chưa sinh hóa đơn trước.
        // - Nếu đã xác định chuyên khoa thu ngân (WaitForTriage = false): Kiosk tạo tối đa 1 hóa đơn Registration theo đúng giá khoa đẩy sang Thu ngân.
        KioskBillingSummaryDto? billingSummary = null;
        if (string.IsNullOrWhiteSpace(patient.HealthInsuranceNumber) && !dto.WaitForTriage)
        {
            var deptFee = DepartmentFeeCatalog.ResolveDepartmentFee(dept.DepartmentName);
            var regBill = await BillingSettlementService.GetOrCreateRegistrationBillingAsync(
                _dbContext,
                patient.Id,
                null,
                deptFee,
                $"Phí khám chuyên khoa - {dept.DepartmentName}",
                sepayOptions);

            if (regBill.Status == "Unpaid")
            {
                billingSummary = BuildBillingSummary(regBill, patient, _configuration);
            }
        }

        var issuedTicket = await _queueService.IssueQueueTicketAsync(new IssueQueueTicketDto
        {
            PatientId = patient.Id,
            DepartmentId = dept.Id,
            VisitType = visitType,
            QueueType = "Exam",
            IsPregnant = dto.IsPregnant,
            IsDisabled = dto.IsDisabled,
            HasRevolutionaryMerit = dto.HasRevolutionaryMerit
        });

        await BroadcastQueueSignalsAsync("NewPatientInQueue", issuedTicket);

        var successMsg = billingSummary != null
            ? $"Cấp số thứ tự #{issuedTicket.SequenceNumber} thành công cho {issuedTicket.PatientName} tại {issuedTicket.DepartmentName}. Vui lòng thanh toán hóa đơn {billingSummary.BillingCode} ({billingSummary.Amount:N0} VNĐ) tại Quầy Thu ngân."
            : (dto.WaitForTriage && string.IsNullOrWhiteSpace(patient.HealthInsuranceNumber))
                ? $"Cấp số thứ tự #{issuedTicket.SequenceNumber} thành công cho {issuedTicket.PatientName}. Mời quý khách qua Bàn Sàng Lọc (Triage) để phân chuyên khoa và chốt hóa đơn tại Quầy Thu ngân."
                : $"Cấp số thứ tự thành công #{issuedTicket.SequenceNumber} cho bệnh nhân {issuedTicket.PatientName} tại {issuedTicket.DepartmentName}.";

        return Ok(new KioskCheckInResponseDto
        {
            Outcome = "SUCCESS",
            Message = successMsg,
            VisitType = visitType,
            Ticket = issuedTicket,
            UnpaidBilling = billingSummary,
            TerminalId = dto.TerminalId ?? terminal?.TerminalId ?? "KIOSK-SANH-A-01"
        });
    }

    [HttpPost("cls-return")]
    [AllowAnonymous]
    public async Task<IActionResult> ProcessClsReturn([FromBody] KioskClsReturnRequestDto request)
    {
        var (allowed, _, _) = ValidateKioskAccess();
        if (!allowed) return BuildUnauthorizedTerminalResult();

        var (statusCode, payload) = await ExecuteClsReturnAsync(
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

    internal static async Task<(int StatusCode, KioskClsReturnResponseDto Payload)> ExecuteClsReturnAsync(
        HospitalDbContext dbContext,
        IQueueService queueService,
        IHubContext<QueueHub> hubContext,
        IConfiguration? configuration,
        KioskClsReturnRequestDto? request)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.QrCodeOrCode))
        {
            return (400, new KioskClsReturnResponseDto
            {
                Outcome = "NOT_FOUND",
                Message = "Vui lòng quét mã QR hoặc nhập mã bệnh nhân / STT."
            });
        }

        var parsed = KioskQrParser.Parse(request.QrCodeOrCode);
        var patient = await FindPatientByLookupInDbAsync(dbContext, parsed);
        if (patient == null)
        {
            var ticketBySeq = await FindTodayTicketInDbAsync(dbContext, queueService, parsed);
            if (ticketBySeq != null)
            {
                patient = await dbContext.Patients.FirstOrDefaultAsync(p => p.Id == ticketBySeq.PatientId);
            }
        }

        if (patient == null)
        {
            return (404, new KioskClsReturnResponseDto
            {
                Outcome = "NOT_FOUND",
                Message = $"Không tìm thấy hồ sơ bệnh nhân với mã \"{request.QrCodeOrCode.Trim()}\"."
            });
        }

        // Kiểm tra hóa đơn Cận lâm sàng chưa thanh toán (nếu có -> nhắc qua Quầy Thu ngân, Kiosk không thu trực tiếp)
        var unpaidClsBill = await FindUnpaidBillingInDbAsync(dbContext, patient.Id, "ServiceOrder");
        if (unpaidClsBill != null)
        {
            var summary = BuildBillingSummary(unpaidClsBill, patient, configuration);
            return (200, new KioskClsReturnResponseDto
            {
                Outcome = "UNPAID_CLS",
                Message = $"Quý khách còn hóa đơn Cận lâm sàng {summary.BillingCode} ({summary.Amount:N0} VNĐ) chưa thanh toán. Vui lòng thanh toán tại Quầy Thu ngân.",
                UnpaidBilling = summary
            });
        }

        // Tìm lượt khám gần nhất có chỉ định CLS (bỏ qua lượt đã hủy)
        var exam = await dbContext.Examinations
            .Include(e => e.ServiceOrderDetails)
            .Where(e => e.PatientId == patient.Id && e.Status != "Đã hủy")
            .OrderByDescending(e => e.ExaminationDate)
            .ThenByDescending(e => e.CreatedAt)
            .FirstOrDefaultAsync();

        var serviceOrders = exam != null
            ? await dbContext.ServiceOrders.Include(s => s.Results).Where(s => s.ExaminationId == exam.Id).ToListAsync()
            : new List<ServiceOrder>();

        var items = new List<KioskClsServiceItemDto>();
        if (exam != null)
        {
            foreach (var d in exam.ServiceOrderDetails)
            {
                items.Add(new KioskClsServiceItemDto
                {
                    ServiceName = d.ServiceName,
                    Category = d.ServiceCategory,
                    Status = d.Status,
                    ResultSummary = d.Result
                });
            }
        }

        foreach (var so in serviceOrders)
        {
            if (items.Any(i => string.Equals(i.ServiceName, so.ServiceName, StringComparison.OrdinalIgnoreCase))) continue;
            var latestResult = so.Results.OrderByDescending(r => r.ApprovalTime).FirstOrDefault();
            items.Add(new KioskClsServiceItemDto
            {
                ServiceName = so.ServiceName,
                Category = "Cận lâm sàng",
                Status = so.Results.Count > 0 ? "Đã có kết quả" : so.Status,
                ResultSummary = latestResult?.ImageConclusion ?? latestResult?.MeasuredValue
            });
        }

        if (items.Count == 0)
        {
            return (404, new KioskClsReturnResponseDto
            {
                Outcome = "NOT_FOUND",
                Message = $"Bệnh nhân {patient.FullName} ({patient.PatientCode}) chưa có chỉ định Cận lâm sàng nào cần đọc kết quả.",
                ExaminationCode = exam?.ExaminationCode
            });
        }

        static bool IsCompletedStatus(KioskClsServiceItemDto s)
        {
            var st = (s.Status ?? string.Empty).Trim().ToLowerInvariant();
            return st.Contains("đã có") || st.Contains("completed") || st.Contains("hoàn") || st.Contains("đã trả");
        }

        var completedCount = items.Count(IsCompletedStatus);
        var pendingCount = items.Count - completedCount;

        if (completedCount == 0)
        {
            return (200, new KioskClsReturnResponseDto
            {
                Outcome = "PENDING_RESULTS",
                Message = $"Các dịch vụ Cận lâm sàng của {patient.FullName} đang chờ Kỹ thuật viên thực hiện ({pendingCount} dịch vụ chưa có kết quả).",
                ExaminationCode = exam?.ExaminationCode,
                CompletedCount = 0,
                PendingCount = pendingCount,
                ServiceItems = items
            });
        }

        // Tìm hoặc cấp phiếu hàng chờ hôm nay (theo giờ Việt Nam GMT+7) để chuyển sang Hàng đợi ưu tiên Đọc KQ CLS
        var vnStartUtc = DateTime.UtcNow.AddHours(7).Date.AddHours(-7);
        var vnEndUtc = vnStartUtc.AddDays(1);
        var todayTicket = await dbContext.QueueTickets
            .Where(q => q.PatientId == patient.Id && q.CreatedAt >= vnStartUtc && q.CreatedAt < vnEndUtc)
            .OrderByDescending(q => q.CreatedAt)
            .FirstOrDefaultAsync();

        QueueTicketDto updatedTicket;
        if (todayTicket != null)
        {
            updatedTicket = await queueService.MarkTicketAsParaclinicalReturnAsync(todayTicket.Id, exam?.ExaminationCode);
        }
        else
        {
            var targetDept = await ResolveDepartmentByNameInDbAsync(dbContext, exam?.DepartmentName);
            var issued = await queueService.IssueQueueTicketAsync(new IssueQueueTicketDto
            {
                PatientId = patient.Id,
                DepartmentId = targetDept.Id,
                VisitType = string.IsNullOrWhiteSpace(exam?.PreviousRecordCode) ? "New" : "FollowUp",
                QueueType = "ParaclinicalResult",
                PreviousRecordCode = exam?.ExaminationCode
            });
            updatedTicket = await queueService.MarkTicketAsParaclinicalReturnAsync(issued.Id, exam?.ExaminationCode);
        }

        await BroadcastQueueSignalsInDbAsync(dbContext, hubContext, "ReceiveGlobalQueueUpdate", updatedTicket);

        return (200, new KioskClsReturnResponseDto
        {
            Outcome = "SUCCESS",
            Message = $"Đã xác nhận {completedCount}/{items.Count} kết quả CLS cho {patient.FullName}. Xếp vào Hàng đợi Ưu tiên Đọc kết quả #{updatedTicket.SequenceNumber} tại {updatedTicket.DepartmentName}.",
            ExaminationCode = exam?.ExaminationCode,
            Ticket = updatedTicket,
            CompletedCount = completedCount,
            PendingCount = pendingCount,
            ServiceItems = items
        });
    }

    [HttpGet("billing/{billingId:guid}/status")]
    [AllowAnonymous]
    public async Task<IActionResult> GetBillingStatus(Guid billingId)
    {
        var (allowed, _, _) = ValidateKioskAccess();
        if (!allowed) return BuildUnauthorizedTerminalResult();

        if (billingId == Guid.Empty) return BadRequest(new { message = "Mã hóa đơn không hợp lệ." });

        var billing = await _dbContext.Billings
            .Include(b => b.Patient)
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == billingId);

        if (billing == null) return NotFound(new { message = "Không tìm thấy hóa đơn." });

        return Ok(BuildBillingSummary(billing, billing.Patient, _configuration));
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Private Single-Purpose Helpers
    // ─────────────────────────────────────────────────────────────────────────────

    private async Task<IActionResult> ProcessDbAppointmentCheckInAsync(
        Appointment dbApt,
        KioskQrParseResultDto parsed,
        bool isStaffSession,
        string terminalId)
    {
        var aptDateStr = dbApt.AppointmentDate.ToString("yyyy-MM-dd");
        if (string.Equals(dbApt.Status, "Cancelled", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new KioskCheckInResponseDto
            {
                Outcome = "REJECTED",
                Message = "Lịch hẹn này đã bị hủy trước đó, không thể check-in.",
                ParsedQr = parsed,
                TerminalId = terminalId
            });
        }

        var dateCheckError = ValidateAppointmentWindow(dbApt.AppointmentDate, aptDateStr, isStaffSession);
        if (dateCheckError != null)
        {
            return BadRequest(new KioskCheckInResponseDto
            {
                Outcome = "REJECTED",
                Message = dateCheckError,
                ParsedQr = parsed,
                TerminalId = terminalId
            });
        }

        var patient = dbApt.Patient;
        if (patient == null)
        {
            return NotFound(new KioskCheckInResponseDto
            {
                Outcome = "NOT_FOUND",
                Message = "Lịch hẹn không gắn với hồ sơ bệnh nhân hợp lệ.",
                ParsedQr = parsed,
                TerminalId = terminalId
            });
        }

        var visitType = DetectVisitType(dbApt.Symptoms, parsed);
        var prevExam = visitType == "FollowUp" ? await GetLatestExamSummaryAsync(patient.Id) : null;
        var dept = dbApt.Schedule?.Department
                   ?? await ResolveDepartmentByNameAsync(prevExam?.DepartmentName);

        // Chỉ đọc hóa đơn nếu Sàng lọc đã chốt trước đó; tuyệt đối không tự tạo hóa đơn trước bước Sàng lọc.
        KioskBillingSummaryDto? billingSummary = null;

        var existingRegBill = await _dbContext.Billings
            .Include(b => b.Patient)
            .AsNoTracking()
            .Where(b => b.BillingType == "Registration"
                && b.Status != "Cancelled"
                && (b.AppointmentId == dbApt.Id || (!b.AppointmentId.HasValue && b.PatientId == patient.Id && b.CreatedAt >= DateTime.UtcNow.Date.AddDays(-1))))
            .OrderByDescending(b => b.CreatedAt)
            .FirstOrDefaultAsync();

        if (existingRegBill != null && existingRegBill.Status == "Unpaid")
        {
            billingSummary = BuildBillingSummary(existingRegBill, patient, _configuration);
        }

        var isAlreadyCheckedIn = string.Equals(dbApt.Status, "CheckedIn", StringComparison.OrdinalIgnoreCase);

        var ticket = await _queueService.IssueQueueTicketAsync(new IssueQueueTicketDto
        {
            PatientId = patient.Id,
            DepartmentId = dept.Id,
            AppointmentId = dbApt.Id,
            VisitType = visitType,
            QueueType = "Exam",
            PreviousRecordCode = prevExam?.ExaminationCode ?? parsed.PreviousRecordCode
        });

        if (!isAlreadyCheckedIn &&
            !string.Equals(dbApt.Status, "Completed", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(dbApt.Status, "Cancelled", StringComparison.OrdinalIgnoreCase))
        {
            dbApt.Status = "CheckedIn";
            await _dbContext.SaveChangesAsync();
            AppointmentsController.MarkCachedAppointmentCheckedIn(dbApt.Id.ToString());
        }

        await BroadcastQueueSignalsAsync("ReceiveAppointmentCheckedIn", ticket);

        var checkInMsg = isAlreadyCheckedIn
            ? $"Bệnh nhân {ticket.PatientName} đã check-in trước đó. Số thứ tự hiện tại: #{ticket.SequenceNumber}."
            : $"Check-in thành công! Số thứ tự của {ticket.PatientName} là #{ticket.SequenceNumber} tại {ticket.DepartmentName}.";
        if (billingSummary != null)
        {
            checkInMsg += $" Quý khách còn hóa đơn {billingSummary.BillingCode} ({billingSummary.Amount:N0} VNĐ), vui lòng thanh toán tại Quầy Thu ngân.";
        }
        else if (existingRegBill == null && string.IsNullOrWhiteSpace(patient.HealthInsuranceNumber))
        {
            checkInMsg += " Vui lòng qua Bàn Sàng Lọc (Triage) để đo sinh hiệu, phân đúng chuyên khoa và chốt hóa đơn tại Quầy Thu ngân.";
        }

        return Ok(new KioskCheckInResponseDto
        {
            Outcome = isAlreadyCheckedIn ? "ALREADY_CHECKED_IN" : "SUCCESS",
            Message = checkInMsg,
            VisitType = visitType,
            Ticket = ticket,
            UnpaidBilling = billingSummary,
            PreviousExam = prevExam,
            ParsedQr = parsed,
            TerminalId = terminalId
        });
    }

    private async Task<IActionResult> ProcessCachedAppointmentCheckInAsync(
        OnlineAppointmentItem cachedApt,
        KioskQrParseResultDto parsed,
        bool isStaffSession,
        string terminalId)
    {
        if (string.Equals(cachedApt.Status, "Cancelled", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "Lịch hẹn này đã bị hủy trước đó." });
        }

        if (DateTime.TryParse(cachedApt.AppointmentDate, out var aptDate))
        {
            var err = ValidateAppointmentWindow(aptDate, cachedApt.AppointmentDate, isStaffSession);
            if (err != null) return BadRequest(new { message = err });
        }

        var patient = await FindOrCreatePatientFromCachedAppointmentAsync(cachedApt);
        var dept = await ResolveDepartmentByNameAsync(cachedApt.DepartmentName);
        Guid? aptGuid = Guid.TryParse(cachedApt.Id, out var g) ? g : null;

        var unpaidBill = await FindUnpaidBillingAsync(patient.Id, "Registration", aptGuid);
        var billingSummary = unpaidBill != null ? BuildBillingSummary(unpaidBill, patient, _configuration) : null;
        var visitType = string.Equals(cachedApt.AppointmentType, "FollowUp", StringComparison.OrdinalIgnoreCase)
            ? "FollowUp"
            : DetectVisitType(cachedApt.SymptomsReason, parsed);

        var prevExam = visitType == "FollowUp" ? await GetLatestExamSummaryAsync(patient.Id) : null;

        var ticket = await _queueService.IssueQueueTicketAsync(new IssueQueueTicketDto
        {
            PatientId = patient.Id,
            DepartmentId = dept.Id,
            AppointmentId = aptGuid,
            VisitType = visitType,
            QueueType = "Exam",
            PreviousRecordCode = cachedApt.PreviousRecordCode ?? prevExam?.ExaminationCode
        });

        AppointmentsController.MarkCachedAppointmentCheckedIn(cachedApt.Id);
        await BroadcastQueueSignalsAsync("ReceiveAppointmentCheckedIn", ticket);

        var cachedMsg = $"Check-in thành công cho {ticket.PatientName}! STT #{ticket.SequenceNumber} - {ticket.DepartmentName}.";
        if (billingSummary != null)
        {
            cachedMsg += $" Vui lòng thanh toán hóa đơn {billingSummary.BillingCode} ({billingSummary.Amount:N0} VNĐ) tại Quầy Thu ngân.";
        }

        return Ok(new KioskCheckInResponseDto
        {
            Outcome = "SUCCESS",
            Message = cachedMsg,
            VisitType = visitType,
            Ticket = ticket,
            UnpaidBilling = billingSummary,
            PreviousExam = prevExam,
            ParsedQr = parsed,
            TerminalId = terminalId
        });
    }

    private async Task<IActionResult> ProcessFollowUpExamCheckInAsync(
        Examination followUpExam,
        KioskQrParseResultDto parsed,
        bool isStaffSession,
        string terminalId)
    {
        var patient = followUpExam.Patient!;
        var prevSummary = new KioskPreviousExamSummaryDto
        {
            ExaminationCode = followUpExam.ExaminationCode,
            ExaminationDate = followUpExam.ExaminationDate.ToString("yyyy-MM-dd"),
            DepartmentName = followUpExam.DepartmentName,
            ICD10Code = followUpExam.ICD10Code,
            ICD10Name = followUpExam.ICD10Name,
            Assessment = followUpExam.Assessment,
            FollowUpAppointmentCode = followUpExam.FollowUpAppointmentCode
        };

        if (string.Equals(followUpExam.Status, "Đã hủy", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new KioskCheckInResponseDto
            {
                Outcome = "REJECTED",
                Message = $"Hồ sơ/Giấy hẹn {followUpExam.FollowUpAppointmentCode} đã bị hủy, không đủ điều kiện tái khám.",
                PreviousExam = prevSummary,
                ParsedQr = parsed,
                TerminalId = terminalId
            });
        }

        // Kiểm tra chống sử dụng lặp lại cùng 1 giấy hẹn HEN-... đã tạo lượt khám mới
        var consumingExam = await _dbContext.Examinations
            .AsNoTracking()
            .Where(e => e.Id != followUpExam.Id && e.PatientId == patient.Id && e.Status != "Đã hủy")
            .Where(e => e.PreviousRecordCode == followUpExam.ExaminationCode ||
                        (followUpExam.FollowUpAppointmentCode != null && e.PreviousRecordCode == followUpExam.FollowUpAppointmentCode))
            .OrderByDescending(e => e.CreatedAt)
            .FirstOrDefaultAsync();

        if (consumingExam != null)
        {
            return BadRequest(new KioskCheckInResponseDto
            {
                Outcome = "REJECTED",
                Message = $"Giấy hẹn tái khám {followUpExam.FollowUpAppointmentCode} đã được sử dụng cho lượt khám {consumingExam.ExaminationCode}. Vui lòng đăng ký lượt khám mới hoặc liên hệ Quầy Tiếp nhận.",
                PreviousExam = prevSummary,
                ParsedQr = parsed,
                TerminalId = terminalId
            });
        }

        var vnNow = _vnNowProvider();
        var daysSinceLastExam = (vnNow.Date - followUpExam.ExaminationDate.Date).TotalDays;
        if (daysSinceLastExam > 45)
        {
            return BadRequest(new KioskCheckInResponseDto
            {
                Outcome = "REJECTED",
                Message = $"Giấy hẹn tái khám {followUpExam.FollowUpAppointmentCode} đã quá thời hạn 45 ngày kể từ ngày khám {followUpExam.ExaminationDate:dd/MM/yyyy}. Vui lòng liên hệ Quầy Tiếp nhận để xác minh hoặc đăng ký khám mới.",
                PreviousExam = prevSummary,
                ParsedQr = parsed,
                TerminalId = terminalId
            });
        }

        if (DateTime.TryParse(followUpExam.FollowUpAppointment, out var scheduledDueDate) &&
            scheduledDueDate.Date < vnNow.Date.AddDays(-7))
        {
            return BadRequest(new KioskCheckInResponseDto
            {
                Outcome = "REJECTED",
                Message = $"Giấy hẹn tái khám {followUpExam.FollowUpAppointmentCode} (ngày hẹn {scheduledDueDate:dd/MM/yyyy}) đã quá hạn tiếp nhận tự động. Vui lòng liên hệ Quầy Tiếp nhận.",
                PreviousExam = prevSummary,
                ParsedQr = parsed,
                TerminalId = terminalId
            });
        }

        if (!isStaffSession && (vnNow.Hour > 17 || (vnNow.Hour == 17 && vnNow.Minute > 30)))
        {
            return BadRequest(new KioskCheckInResponseDto
            {
                Outcome = "REJECTED",
                Message = "Kiosk đã hết giờ tiếp nhận tự động trong ngày (sau 17:30). Quý khách vui lòng đến Quầy Tiếp nhận trực tiếp để được hỗ trợ!",
                PreviousExam = prevSummary,
                ParsedQr = parsed,
                TerminalId = terminalId
            });
        }

        // Kiểm tra phiếu hàng chờ trong ngày hôm nay cho cùng giấy hẹn (tránh cấp STT trùng)
        var todayTickets = await _queueService.GetTodayQueueTicketsAsync(null, null);
        var todayTicketForPatient = todayTickets
            .Where(t => t.PatientId == patient.Id && t.CreatedAt >= followUpExam.CreatedAt.AddSeconds(-1))
            .OrderByDescending(t => t.CreatedAt)
            .FirstOrDefault();

        var unpaidBill = await FindUnpaidBillingAsync(patient.Id, "Registration");
        var billingSummary = unpaidBill != null ? BuildBillingSummary(unpaidBill, patient, _configuration) : null;

        if (todayTicketForPatient != null)
        {
            if (string.Equals(todayTicketForPatient.Status, "Finished", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new KioskCheckInResponseDto
                {
                    Outcome = "REJECTED",
                    Message = $"Giấy hẹn tái khám {followUpExam.FollowUpAppointmentCode} đã hoàn tất tiếp nhận trong lượt STT #{todayTicketForPatient.SequenceNumber}. Vui lòng đăng ký lượt khám mới nếu cần khám tiếp.",
                    PreviousExam = prevSummary,
                    ParsedQr = parsed,
                    TerminalId = terminalId
                });
            }

            var dupMsg = billingSummary != null
                ? $"Xác nhận số thứ tự tái khám #{todayTicketForPatient.SequenceNumber} cho {todayTicketForPatient.PatientName}. Vui lòng thanh toán hóa đơn {billingSummary.BillingCode} ({billingSummary.Amount:N0} VNĐ) tại Quầy Thu ngân."
                : $"Bệnh nhân {todayTicketForPatient.PatientName} đã check-in tái khám trước đó với STT #{todayTicketForPatient.SequenceNumber} tại {todayTicketForPatient.DepartmentName}.";

            return Ok(new KioskCheckInResponseDto
            {
                Outcome = "ALREADY_CHECKED_IN",
                Message = dupMsg,
                VisitType = todayTicketForPatient.VisitType ?? "FollowUp",
                Ticket = todayTicketForPatient,
                UnpaidBilling = billingSummary,
                PreviousExam = prevSummary,
                ParsedQr = parsed,
                TerminalId = terminalId
            });
        }

        var dept = await ResolveDepartmentByNameAsync(followUpExam.DepartmentName);
        var ticket = await _queueService.IssueQueueTicketAsync(new IssueQueueTicketDto
        {
            PatientId = patient.Id,
            DepartmentId = dept.Id,
            VisitType = "FollowUp",
            QueueType = "Exam",
            PreviousRecordCode = followUpExam.ExaminationCode
        });

        await BroadcastQueueSignalsAsync("NewPatientInQueue", ticket);

        var followUpMsg = $"Tiếp nhận Tái khám thành công theo giấy hẹn {followUpExam.FollowUpAppointmentCode}! STT #{ticket.SequenceNumber} tại {ticket.DepartmentName}.";
        if (billingSummary != null)
        {
            followUpMsg += $" Vui lòng thanh toán hóa đơn {billingSummary.BillingCode} ({billingSummary.Amount:N0} VNĐ) tại Quầy Thu ngân.";
        }

        return Ok(new KioskCheckInResponseDto
        {
            Outcome = "SUCCESS",
            Message = followUpMsg,
            VisitType = "FollowUp",
            Ticket = ticket,
            UnpaidBilling = billingSummary,
            PreviousExam = prevSummary,
            ParsedQr = parsed,
            TerminalId = terminalId
        });
    }

    private string? ValidateAppointmentWindow(DateTime aptDate, string aptDateLabel, bool isStaffSession)
    {
        var vnNow = _vnNowProvider();
        var todayVn = vnNow.Date;

        if (aptDate.Date > todayVn)
        {
            return $"Chưa đến ngày khám hẹn ({aptDateLabel}). Quý khách chỉ có thể check-in tại Kiosk vào đúng ngày khám đã đăng ký!";
        }

        if (aptDate.Date < todayVn)
        {
            return $"Lịch hẹn ngày {aptDateLabel} đã quá hạn tiếp nhận. Quý khách vui lòng liên hệ Quầy Tiếp nhận để được cấp lại lịch.";
        }

        if (!isStaffSession && (vnNow.Hour > 17 || (vnNow.Hour == 17 && vnNow.Minute > 30)))
        {
            return "Kiosk đã hết giờ tiếp nhận tự động trong ngày (sau 17:30). Quý khách vui lòng đến quầy Tiếp nhận trực tiếp để được hỗ trợ!";
        }

        return null;
    }

    private async Task<Appointment?> FindAppointmentInSqlAsync(string rawInput, KioskQrParseResultDto parsed)
    {
        var keys = new[] { parsed.AppointmentId, parsed.LookupKey, rawInput }
            .Where(k => !string.IsNullOrWhiteSpace(k))
            .Select(k => k!.Trim())
            .Distinct()
            .ToList();

        foreach (var key in keys)
        {
            if (Guid.TryParse(key, out var guid))
            {
                var byId = await _dbContext.Appointments
                    .Include(a => a.Patient)
                    .Include(a => a.Schedule)
                    .ThenInclude(s => s!.Department)
                    .FirstOrDefaultAsync(a => a.Id == guid);
                if (byId != null) return byId;
            }
        }

        var todayVn = _vnNowProvider().Date;
        var patient = await FindPatientByLookupAsync(parsed);
        if (patient == null) return null;

        return await _dbContext.Appointments
            .Include(a => a.Patient)
            .Include(a => a.Schedule)
            .ThenInclude(s => s!.Department)
            .Where(a => a.PatientId == patient.Id && a.Status != "Cancelled")
            .OrderByDescending(a => a.AppointmentDate.Date == todayVn)
            .ThenByDescending(a => a.AppointmentDate)
            .FirstOrDefaultAsync();
    }

    private Task<Patient?> FindPatientByLookupAsync(KioskQrParseResultDto parsed) =>
        FindPatientByLookupInDbAsync(_dbContext, parsed);

    internal static async Task<Patient?> FindPatientByLookupInDbAsync(HospitalDbContext dbContext, KioskQrParseResultDto parsed)
    {
        var keys = new[] { parsed.PatientCode, parsed.IdentityCardNumber, parsed.LookupKey }
            .Where(k => !string.IsNullOrWhiteSpace(k))
            .Select(k => k!.Trim())
            .Distinct()
            .ToList();

        foreach (var k in keys)
        {
            var p = await dbContext.Patients
                .Include(pt => pt.User)
                .FirstOrDefaultAsync(pt =>
                    pt.PatientCode == k ||
                    pt.IdentityCardNumber == k ||
                    pt.HealthInsuranceNumber == k ||
                    pt.EmergencyContactPhone == k ||
                    (pt.User != null && pt.User.PhoneNumber == k));
            if (p != null) return p;
        }

        return null;
    }

    private Task<QueueTicketDto?> FindTodayTicketInSqlAsync(KioskQrParseResultDto parsed) =>
        FindTodayTicketInDbAsync(_dbContext, _queueService, parsed);

    internal static async Task<QueueTicketDto?> FindTodayTicketInDbAsync(
        HospitalDbContext dbContext,
        IQueueService queueService,
        KioskQrParseResultDto parsed)
    {
        var todayTickets = await queueService.GetTodayQueueTicketsAsync(null, null);

        if (Guid.TryParse(parsed.AppointmentId, out var parsedAptOrTicketGuid))
        {
            var directMatch = todayTickets.FirstOrDefault(t =>
                t.Id == parsedAptOrTicketGuid || t.AppointmentId == parsedAptOrTicketGuid);
            if (directMatch != null) return directMatch;
        }

        var key = (parsed.PatientCode ?? parsed.LookupKey ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(key)) return null;

        if (Guid.TryParse(key, out var ticketGuid))
        {
            var byGuid = todayTickets.FirstOrDefault(t => t.Id == ticketGuid);
            if (byGuid != null) return byGuid;
        }

        var byCodeOrSeq = todayTickets.FirstOrDefault(t =>
            string.Equals(t.PatientCode, key, StringComparison.OrdinalIgnoreCase) ||
            (int.TryParse(key, out var seq) && key.Length <= 4 && t.SequenceNumber == seq));

        if (byCodeOrSeq != null) return byCodeOrSeq;

        var patient = await FindPatientByLookupInDbAsync(dbContext, parsed);
        if (patient != null)
        {
            return todayTickets.FirstOrDefault(t => t.PatientId == patient.Id);
        }

        return null;
    }

    private async Task<Examination?> FindFollowUpExaminationAsync(KioskQrParseResultDto parsed)
    {
        var followCode = parsed.PreviousRecordCode ?? (parsed.LookupKey.StartsWith("HEN-", StringComparison.OrdinalIgnoreCase) ? parsed.LookupKey.ToUpperInvariant() : null);
        if (!string.IsNullOrWhiteSpace(followCode))
        {
            var byCode = await _dbContext.Examinations
                .Include(e => e.Patient)
                .AsNoTracking()
                .Where(e => e.FollowUpAppointmentCode == followCode && e.Status != "Đã hủy")
                .OrderByDescending(e => e.CreatedAt)
                .FirstOrDefaultAsync();
            if (byCode != null) return byCode;
        }
        return null;
    }

    private async Task<Patient> FindOrCreatePatientFromCachedAppointmentAsync(OnlineAppointmentItem cached)
    {
        var existing = await _dbContext.Patients.FirstOrDefaultAsync(p =>
            (!string.IsNullOrEmpty(cached.PatientCode) && p.PatientCode == cached.PatientCode) ||
            (!string.IsNullOrEmpty(cached.IdentityCardNumber) && p.IdentityCardNumber == cached.IdentityCardNumber) ||
            (!string.IsNullOrEmpty(cached.PatientPhone) && p.EmergencyContactPhone == cached.PatientPhone));

        if (existing != null) return existing;

        var cccd = !string.IsNullOrWhiteSpace(cached.IdentityCardNumber)
            ? cached.IdentityCardNumber.Trim()
            : $"KS{DateTime.UtcNow.Ticks % 10000000000L:D10}";

        var pNew = new Patient
        {
            Id = Guid.NewGuid(),
            PatientCode = string.IsNullOrWhiteSpace(cached.PatientCode) ? $"BN{DateTime.UtcNow.Year}{Random.Shared.Next(100000, 999999)}" : cached.PatientCode,
            FullName = cached.PatientName,
            Gender = string.IsNullOrWhiteSpace(cached.PatientGender) ? "Nam" : cached.PatientGender,
            DateOfBirth = DateTime.UtcNow.AddYears(-Math.Max(1, cached.PatientAge)),
            IdentityCardNumber = cccd,
            Address = "Đặt lịch trực tuyến App",
            EmergencyContactPhone = cached.PatientPhone,
            CreatedAt = DateTime.UtcNow
        };
        _dbContext.Patients.Add(pNew);
        await _dbContext.SaveChangesAsync();
        return pNew;
    }

    private Task<Billing?> FindUnpaidBillingAsync(Guid patientId, string billingType, Guid? appointmentId = null) =>
        FindUnpaidBillingInDbAsync(_dbContext, patientId, billingType, appointmentId);

    internal static async Task<Billing?> FindUnpaidBillingInDbAsync(
        HospitalDbContext dbContext,
        Guid patientId,
        string billingType,
        Guid? appointmentId = null)
    {
        if (appointmentId.HasValue && appointmentId.Value != Guid.Empty)
        {
            var aptBill = await dbContext.Billings
                .Include(b => b.Patient)
                .Where(b => b.AppointmentId == appointmentId.Value
                    && b.BillingType == billingType
                    && b.Status == "Unpaid")
                .OrderByDescending(b => b.CreatedAt)
                .FirstOrDefaultAsync();
            if (aptBill != null) return aptBill;
        }

        var cutoff = DateTime.UtcNow.Date.AddDays(-1);
        return await dbContext.Billings
            .Include(b => b.Patient)
            .Where(b => b.PatientId == patientId
                && b.BillingType == billingType
                && b.Status == "Unpaid"
                && b.CreatedAt >= cutoff)
            .OrderByDescending(b => b.CreatedAt)
            .FirstOrDefaultAsync();
    }

    private async Task<KioskPreviousExamSummaryDto?> GetLatestExamSummaryAsync(Guid patientId)
    {
        var exam = await _dbContext.Examinations
            .AsNoTracking()
            .Where(e => e.PatientId == patientId)
            .OrderByDescending(e => e.ExaminationDate)
            .FirstOrDefaultAsync();

        if (exam == null) return null;

        return new KioskPreviousExamSummaryDto
        {
            ExaminationCode = exam.ExaminationCode,
            ExaminationDate = exam.ExaminationDate.ToString("yyyy-MM-dd"),
            DepartmentName = exam.DepartmentName,
            ICD10Code = exam.ICD10Code,
            ICD10Name = exam.ICD10Name,
            Assessment = exam.Assessment,
            FollowUpAppointmentCode = exam.FollowUpAppointmentCode
        };
    }

    private Task<Department> ResolveDepartmentByNameAsync(string? deptName) =>
        ResolveDepartmentByNameInDbAsync(_dbContext, deptName);

    internal static async Task<Department> ResolveDepartmentByNameInDbAsync(HospitalDbContext dbContext, string? deptName)
    {
        var departments = await dbContext.Departments.ToListAsync();
        if (!string.IsNullOrWhiteSpace(deptName))
        {
            var matched = departments.FirstOrDefault(d =>
                d.DepartmentName.Contains(deptName.Trim(), StringComparison.OrdinalIgnoreCase) ||
                deptName.Contains(d.DepartmentName, StringComparison.OrdinalIgnoreCase));
            if (matched != null) return matched;
        }

        if (departments.Count > 0) return departments[0];

        var fallback = new Department
        {
            Id = Guid.NewGuid(),
            DepartmentName = string.IsNullOrWhiteSpace(deptName) ? "Khoa Nội Tổng Hợp" : deptName.Trim(),
            Location = "Phòng 102 - Tầng 1",
            RoomType = "Clinical"
        };
        dbContext.Departments.Add(fallback);
        await dbContext.SaveChangesAsync();
        return fallback;
    }

    private static string DetectVisitType(string? symptoms, KioskQrParseResultDto parsed)
    {
        if (string.Equals(parsed.AppointmentType, "FollowUp", StringComparison.OrdinalIgnoreCase)) return "FollowUp";
        if (!string.IsNullOrWhiteSpace(symptoms) && symptoms.Contains("tái khám", StringComparison.OrdinalIgnoreCase)) return "FollowUp";
        return "New";
    }

    private static KioskBillingSummaryDto BuildBillingSummary(Billing billing, Patient? patient, IConfiguration? configuration = null)
    {
        var options = PaymentQrHelper.ResolveOptions(configuration);
        var paymentCode = PaymentQrHelper.ResolveFallbackDisplayCode(billing, options.PaymentPrefix);
        return new KioskBillingSummaryDto
        {
            BillingId = billing.Id,
            BillingCode = paymentCode,
            BillingType = billing.BillingType,
            Amount = billing.TotalAmount,
            Status = billing.Status,
            PatientName = patient?.FullName ?? string.Empty,
            PatientCode = patient?.PatientCode ?? string.Empty,
            Description = billing.BillingType == "ServiceOrder" ? "Thanh toán chỉ định Cận lâm sàng tại Quầy Thu ngân" : "Phí khám ban đầu (Thanh toán tại Quầy Thu ngân)",
            // Phương án A: Kiosk chỉ đọc trạng thái hóa đơn, không hiển thị chức năng thanh toán trực tiếp
            VietQrPayload = string.Empty,
            CreatedAt = billing.CreatedAt
        };
    }

    private Task BroadcastQueueSignalsAsync(string primaryEvent, QueueTicketDto ticket) =>
        BroadcastQueueSignalsInDbAsync(_dbContext, _hubContext, primaryEvent, ticket);

    internal static async Task BroadcastQueueSignalsInDbAsync(
        HospitalDbContext dbContext,
        IHubContext<QueueHub> hubContext,
        string primaryEvent,
        QueueTicketDto ticket)
    {
        try
        {
            var ownerUserId = await dbContext.Patients
                .AsNoTracking()
                .Where(p => p.Id == ticket.PatientId)
                .Select(p => p.UserId)
                .FirstOrDefaultAsync();
            await QueueHub.BroadcastTicketAsync(hubContext, ticket, ownerUserId, primaryEvent, "ReceiveQueueUpdate", "ReceiveGlobalQueueUpdate");
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[Kiosk SignalR Warning] {ex.Message}");
        }
    }
}
