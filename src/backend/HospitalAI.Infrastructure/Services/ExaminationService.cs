using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using HospitalAI.Domain.Entities;
using HospitalAI.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;

namespace HospitalAI.Infrastructure.Services;

public class ExaminationService : IExaminationService
{
    private readonly HospitalDbContext _context;
    private readonly IFcmNotificationService? _fcmService;
    private readonly Microsoft.Extensions.Configuration.IConfiguration? _configuration;
    private readonly IPasswordHasher _passwordHasher;
    private static readonly System.Threading.SemaphoreSlim _examCodeLock = new(1, 1);
    private const string DevFallbackSigningKey = "DEV_LOCAL_SMARTCA_KEY_DO_NOT_USE_IN_PROD";

    private sealed record SignOtpEntry(string Code, DateTime ExpiresAtUtc, DateTime SentAtUtc);
    private sealed record SignPinAttemptEntry(int FailedCount, DateTime? LockedUntilUtc);
    private static readonly ConcurrentDictionary<string, SignOtpEntry> _signOtpStore = new();
    private static readonly ConcurrentDictionary<string, SignPinAttemptEntry> _signAttemptStore = new();

    public ExaminationService(
        HospitalDbContext context,
        IFcmNotificationService? fcmService = null,
        Microsoft.Extensions.Configuration.IConfiguration? configuration = null,
        IPasswordHasher? passwordHasher = null)
    {
        _context = context;
        _fcmService = fcmService;
        _configuration = configuration;
        _passwordHasher = passwordHasher ?? new PasswordHasher();
    }

    private string ResolveSigningSecretKey()
    {
        var configured = _configuration?["DigitalSignature:SecretKey"]
                         ?? Environment.GetEnvironmentVariable("DIGITAL_SIGNATURE_SECRET");
        if (!string.IsNullOrWhiteSpace(configured))
        {
            return configured;
        }

        var env = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT");
        var isProduction = string.Equals(env, "Production", StringComparison.OrdinalIgnoreCase);
        if (isProduction)
        {
            throw new InvalidOperationException("Chưa cấu hình DigitalSignature:SecretKey trong môi trường Production.");
        }

        return DevFallbackSigningKey;
    }

    public async Task<List<ExaminationDto>> GetExaminationsAsync(string? search, Guid? patientId, DateTime? date)
    {
        var query = _context.Examinations
            .Include(e => e.Patient)
            .Include(e => e.Doctor)
            .Include(e => e.PrescriptionDetails)
            .Include(e => e.ServiceOrderDetails)
            .AsNoTracking();

        if (patientId.HasValue && patientId.Value != Guid.Empty)
        {
            query = query.Where(e => e.PatientId == patientId.Value);
        }

        if (date.HasValue)
        {
            var targetDate = date.Value.Date;
            query = query.Where(e => e.ExaminationDate.Date == targetDate);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var keyword = search.Trim().ToLower();
            query = query.Where(e =>
                e.ExaminationCode.ToLower().Contains(keyword) ||
                (e.PreviousRecordCode != null && e.PreviousRecordCode.ToLower().Contains(keyword)) ||
                (e.FollowUpAppointmentCode != null && e.FollowUpAppointmentCode.ToLower().Contains(keyword)) ||
                e.ICD10Code.ToLower().Contains(keyword) ||
                e.ICD10Name.ToLower().Contains(keyword) ||
                (e.Patient != null && (
                    e.Patient.FullName.ToLower().Contains(keyword) ||
                    e.Patient.PatientCode.ToLower().Contains(keyword) ||
                    e.Patient.IdentityCardNumber.ToLower().Contains(keyword)
                ))
            );
        }

        var list = await query
            .OrderByDescending(e => e.ExaminationDate)
            .ToListAsync();

        var staffMap = await ResolveStaffProfilesAsync(list.Select(e => e.DoctorId));
        return list.Select(e => MapToDto(e, staffMap.GetValueOrDefault(e.DoctorId))).ToList();
    }

    public async Task<ExaminationDto?> GetExaminationByIdAsync(Guid id)
    {
        var exam = await _context.Examinations
            .Include(e => e.Patient)
            .Include(e => e.Doctor)
            .Include(e => e.PrescriptionDetails)
            .Include(e => e.ServiceOrderDetails)
            .FirstOrDefaultAsync(e => e.Id == id);

        if (exam == null) return null;
        var staffMap = await ResolveStaffProfilesAsync(new[] { exam.DoctorId });
        return MapToDto(exam, staffMap.GetValueOrDefault(exam.DoctorId));
    }

    public async Task<ExaminationDto> CreateExaminationAsync(CreateExaminationDto dto)
    {
        var patient = await _context.Patients.FindAsync(dto.PatientId);
        if (patient == null)
            throw new KeyNotFoundException($"Không tìm thấy bệnh nhân với ID {dto.PatientId}");

        var doctor = await _context.Users.FindAsync(dto.DoctorId);
        var doctorStaff = (await ResolveStaffProfilesAsync(new[] { dto.DoctorId })).GetValueOrDefault(dto.DoctorId);

        await _examCodeLock.WaitAsync();
        Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction? tx = null;
        try
        {
            if (_context.Database.IsRelational())
            {
                tx = await _context.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);
            }

            var datePrefix = $"LK{DateTime.UtcNow:yyyyMMdd}-";
            var lastExam = await _context.Examinations
                .Where(e => e.ExaminationCode.StartsWith(datePrefix))
                .OrderByDescending(e => e.ExaminationCode)
                .Select(e => e.ExaminationCode)
                .FirstOrDefaultAsync();

            var nextNum = 1;
            if (!string.IsNullOrEmpty(lastExam) && lastExam.Length > datePrefix.Length)
            {
                var suffix = lastExam.Substring(datePrefix.Length);
                if (int.TryParse(suffix, out var parsed))
                {
                    nextNum = parsed + 1;
                }
            }

            var examCode = $"{datePrefix}{nextNum:D4}";

            var resolvedFacilityCode = string.IsNullOrWhiteSpace(dto.FacilityCode)
                ? HospitalIdentityDefaults.FacilityCode
                : dto.FacilityCode.Trim();
            var resolvedFacilityName = HospitalIdentityDefaults.FacilityName;
            var examStatus = string.IsNullOrWhiteSpace(dto.Status) ? "Hoàn thành" : dto.Status;
            var resolvedFollowUpCode = await ResolveOrGenerateFollowUpCodeAsync(
                patient,
                examStatus,
                dto.FollowUpAppointment,
                dto.FollowUpAppointmentCode,
                dto.NextTreatmentPlan,
                dto.DischargeStatus);

            var exam = new Examination
            {
                Id = Guid.NewGuid(),
                ExaminationCode = examCode,
                PatientId = dto.PatientId,
                DoctorId = dto.DoctorId,
                DepartmentName = string.IsNullOrWhiteSpace(dto.DepartmentName) ? "Khoa Nội Tổng Hợp" : dto.DepartmentName,
                ExaminationDate = DateTime.UtcNow,
                Subjective = dto.Subjective,
                PulseRate = dto.PulseRate,
                Temperature = dto.Temperature,
                BloodPressure = dto.BloodPressure,
                RespiratoryRate = dto.RespiratoryRate,
                Weight = dto.Weight,
                Height = dto.Height,
                Assessment = dto.Assessment,
                ICD10Code = dto.ICD10Code,
                ICD10Name = dto.ICD10Name,
                ICD10ChapterCode = dto.ICD10ChapterCode,
                ICD10ChapterName = dto.ICD10ChapterName,
                DiseaseStage = dto.DiseaseStage,
                DiagnosisType = dto.DiagnosisType,
                IsEpidemicAlert = dto.IsEpidemicAlert,
                NationalPrescriptionCode = dto.NationalPrescriptionCode,
                FacilityCode = resolvedFacilityCode,
                FacilityName = resolvedFacilityName,
                NationalSyncStatus = string.IsNullOrWhiteSpace(dto.NationalSyncStatus) ? "NotSynced" : dto.NationalSyncStatus,
                Plan = dto.Plan,
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Hoàn thành" : dto.Status,
                CreatedAt = DateTime.UtcNow,
                ReasonForAdmission = dto.ReasonForAdmission,
                PathologicalProcess = dto.PathologicalProcess,
                GeneralExamination = dto.GeneralExamination,
                InitialDiagnosis = dto.InitialDiagnosis,
                PreliminaryDiagnosis = dto.PreliminaryDiagnosis,
                DifferentialDiagnosis = dto.DifferentialDiagnosis,
                DischargeStatus = dto.DischargeStatus,
                NextTreatmentPlan = dto.NextTreatmentPlan,
                DietaryAdvice = dto.DietaryAdvice,
                FollowUpAppointment = dto.FollowUpAppointment,
                FollowUpAppointmentCode = resolvedFollowUpCode,
                PreviousRecordCode = dto.PreviousRecordCode,
                TreatmentResponse = dto.TreatmentResponse,
                SymptomProgress = dto.SymptomProgress,
                DigitalSignature = dto.DigitalSignature,
                DoctorLicenseNumber = !string.IsNullOrWhiteSpace(dto.DoctorLicenseNumber)
                    ? dto.DoctorLicenseNumber
                    : doctorStaff?.PracticeLicenseNumber,
                DoctorScopeOfPractice = doctorStaff?.ScopeOfPractice,
                DoctorDegreeLevel = doctorStaff?.DegreeLevel,
                DoctorIssuer = doctorStaff?.PracticeLicenseIssuer
            };

            var catalogDrugs = await LoadDrugCatalogLookupAsync();
            if (dto.PrescriptionDetails != null && dto.PrescriptionDetails.Any())
            {
                foreach (var p in dto.PrescriptionDetails)
                {
                    exam.PrescriptionDetails.Add(BuildNormalizedPrescriptionDetail(exam.Id, p, catalogDrugs));
                }
            }

            var createdServiceOrders = new List<(ServiceOrderDetail Detail, ServiceOrder? Order)>();
            if (dto.ServiceOrderDetails != null && dto.ServiceOrderDetails.Any())
            {
                foreach (var s in dto.ServiceOrderDetails)
                {
                    var svcStatus = string.IsNullOrWhiteSpace(s.Status) ? "Chờ thực hiện" : s.Status;
                    var detail = new ServiceOrderDetail
                    {
                        Id = Guid.NewGuid(),
                        ExaminationId = exam.Id,
                        ServiceName = s.ServiceName,
                        ServiceCategory = string.IsNullOrWhiteSpace(s.ServiceCategory) ? "Xét nghiệm" : s.ServiceCategory,
                        Price = s.Price,
                        Result = s.Result,
                        Status = svcStatus
                    };
                    exam.ServiceOrderDetails.Add(detail);

                    ServiceOrder? orderEntity = null;
                    if (doctorStaff != null && !string.IsNullOrWhiteSpace(s.ServiceName))
                    {
                        var svcCode = s.ServiceName.Contains(" - ")
                            ? s.ServiceName.Split(" - ")[0].Trim()
                            : "CLS";
                        if (svcCode.Length > 20) svcCode = svcCode[..20];
                        orderEntity = new ServiceOrder
                        {
                            Id = Guid.NewGuid(),
                            ExaminationId = exam.Id,
                            DoctorId = doctorStaff.Id,
                            ServiceCode = svcCode,
                            ServiceName = s.ServiceName.Length > 150 ? s.ServiceName[..150] : s.ServiceName,
                            Status = svcStatus.Length > 20 ? svcStatus[..20] : svcStatus,
                            OrderTime = DateTime.UtcNow
                        };
                        _context.ServiceOrders.Add(orderEntity);
                    }
                    createdServiceOrders.Add((detail, orderEntity));
                }
            }

            _context.Examinations.Add(exam);

            // Lưu vết lịch sử Chỉ số sinh hiệu vào bảng ChiSoSinhHieu (Audit & Vital Signs History)
            int? systolic = null, diastolic = null;
            if (!string.IsNullOrWhiteSpace(dto.BloodPressure) && dto.BloodPressure.Contains('/'))
            {
                var parts = dto.BloodPressure.Split('/');
                if (int.TryParse(parts[0].Trim(), out var s)) systolic = s;
                if (int.TryParse(parts[1].Trim(), out var d)) diastolic = d;
            }

            _context.VitalSigns.Add(new VitalSign
            {
                Id = Guid.NewGuid(),
                ExaminationId = exam.Id,
                PulseRate = dto.PulseRate,
                Temperature = dto.Temperature,
                SystolicBloodPressure = systolic,
                DiastolicBloodPressure = diastolic,
                Weight = dto.Weight,
                Height = dto.Height,
                MeasurementTime = DateTime.UtcNow
            });

            await _context.SaveChangesAsync();

            var billingOptions = PaymentQrHelper.ResolveOptions(_configuration);
            await SyncExaminationRelatedBillingsAsync(exam, patient, createdServiceOrders, billingOptions);

            if (tx != null) await tx.CommitAsync();

            exam.Patient = patient;
            exam.Doctor = doctor;

            return MapToDto(exam, doctorStaff);
        }
        catch
        {
            if (tx != null) await tx.RollbackAsync();
            throw;
        }
        finally
        {
            _examCodeLock.Release();
        }
    }

    public async Task<ExaminationDto> UpdateExaminationAsync(Guid id, CreateExaminationDto dto)
    {
        var exam = await _context.Examinations
            .Include(e => e.PrescriptionDetails)
            .Include(e => e.ServiceOrderDetails)
            .FirstOrDefaultAsync(e => e.Id == id);

        if (exam == null)
            throw new KeyNotFoundException($"Không tìm thấy phiếu lượt khám với ID {id}");

        // Kiểm tra tính toàn vẹn: Không cho phép sửa trực tiếp bệnh án đã hoàn tất hoặc ký số
        if (exam.IsDigitallySigned == true)
        {
            throw new InvalidOperationException("Hồ sơ bệnh án EMR đã được ký số điện tử và đóng hồ sơ theo quy định Bộ Y Tế. Không thể chỉnh sửa trực tiếp nội dung chuyên môn.");
        }

        // Cập nhật hoặc bổ sung kết quả cận lâm sàng nếu có
        if (dto.ServiceOrderDetails != null && dto.ServiceOrderDetails.Any())
        {
            _context.ServiceOrderDetails.RemoveRange(exam.ServiceOrderDetails);
            exam.ServiceOrderDetails.Clear();
            foreach (var s in dto.ServiceOrderDetails)
            {
                var detail = new ServiceOrderDetail
                {
                    Id = Guid.NewGuid(),
                    ExaminationId = exam.Id,
                    ServiceName = s.ServiceName,
                    ServiceCategory = string.IsNullOrWhiteSpace(s.ServiceCategory) ? "Xét nghiệm" : s.ServiceCategory,
                    Price = s.Price,
                    Result = s.Result,
                    Status = string.IsNullOrWhiteSpace(s.Status) ? "Đã có kết quả" : s.Status
                };
                exam.ServiceOrderDetails.Add(detail);
                _context.ServiceOrderDetails.Add(detail);
            }
        }

        // Chống hoàn tất lượt khám khi còn kết quả CLS chưa có kết quả hoặc chưa được hủy hợp lệ
        if (dto.Status == "Hoàn thành")
        {
            var hasPendingDetails = exam.ServiceOrderDetails.Any(s =>
                s.Status != "Đã có kết quả" &&
                s.Status != "Completed" &&
                s.Status != "Đã hủy" &&
                s.Status != "Cancelled");

            var hasPendingOrders = await _context.ServiceOrders
                .AnyAsync(s => s.ExaminationId == id &&
                               s.Status != "Đã có kết quả" &&
                               s.Status != "Completed" &&
                               s.Status != "Đã hủy" &&
                               s.Status != "Cancelled");

            if (hasPendingDetails || hasPendingOrders)
            {
                throw new InvalidOperationException("Không thể hoàn tất lượt khám khi vẫn còn chỉ định cận lâm sàng (CLS) chưa có kết quả hoặc chưa được hủy hợp lệ!");
            }
        }

        exam.Subjective = dto.Subjective;
        exam.PulseRate = dto.PulseRate;
        exam.Temperature = dto.Temperature;
        exam.BloodPressure = dto.BloodPressure;
        exam.RespiratoryRate = dto.RespiratoryRate;
        exam.Weight = dto.Weight;
        exam.Height = dto.Height;
        exam.Assessment = dto.Assessment;
        exam.ICD10Code = dto.ICD10Code;
        exam.ICD10Name = dto.ICD10Name;
        exam.ICD10ChapterCode = dto.ICD10ChapterCode ?? exam.ICD10ChapterCode;
        exam.ICD10ChapterName = dto.ICD10ChapterName ?? exam.ICD10ChapterName;
        exam.DiseaseStage = dto.DiseaseStage ?? exam.DiseaseStage;
        exam.DiagnosisType = dto.DiagnosisType ?? exam.DiagnosisType;
        exam.IsEpidemicAlert = dto.IsEpidemicAlert || (exam.IsEpidemicAlert ?? false);
        exam.Plan = dto.Plan;
        exam.Status = dto.Status;

        exam.ReasonForAdmission = dto.ReasonForAdmission;
        exam.PathologicalProcess = dto.PathologicalProcess;
        exam.GeneralExamination = dto.GeneralExamination;
        exam.InitialDiagnosis = dto.InitialDiagnosis;
        exam.PreliminaryDiagnosis = dto.PreliminaryDiagnosis;
        exam.DifferentialDiagnosis = dto.DifferentialDiagnosis;
        exam.DischargeStatus = dto.DischargeStatus;
        exam.NextTreatmentPlan = dto.NextTreatmentPlan;
        exam.DietaryAdvice = dto.DietaryAdvice;
        var patientEntity = await _context.Patients.FindAsync(exam.PatientId);
        exam.FollowUpAppointment = dto.FollowUpAppointment;
        exam.FollowUpAppointmentCode = await ResolveOrGenerateFollowUpCodeAsync(
            patientEntity,
            exam.Status,
            dto.FollowUpAppointment,
            dto.FollowUpAppointmentCode ?? exam.FollowUpAppointmentCode,
            dto.NextTreatmentPlan,
            dto.DischargeStatus,
            exam.Id) ?? exam.FollowUpAppointmentCode;
        exam.PreviousRecordCode = dto.PreviousRecordCode ?? exam.PreviousRecordCode;
        exam.TreatmentResponse = dto.TreatmentResponse ?? exam.TreatmentResponse;
        exam.SymptomProgress = dto.SymptomProgress ?? exam.SymptomProgress;
        exam.DigitalSignature = dto.DigitalSignature;

        // Lưu vết lịch sử sinh hiệu mới vào bảng ChiSoSinhHieu
        int? updSystolic = null, updDiastolic = null;
        if (!string.IsNullOrWhiteSpace(dto.BloodPressure) && dto.BloodPressure.Contains('/'))
        {
            var parts = dto.BloodPressure.Split('/');
            if (int.TryParse(parts[0].Trim(), out var s)) updSystolic = s;
            if (int.TryParse(parts[1].Trim(), out var d)) updDiastolic = d;
        }

        _context.VitalSigns.Add(new VitalSign
        {
            Id = Guid.NewGuid(),
            ExaminationId = exam.Id,
            PulseRate = dto.PulseRate,
            Temperature = dto.Temperature,
            SystolicBloodPressure = updSystolic,
            DiastolicBloodPressure = updDiastolic,
            Weight = dto.Weight,
            Height = dto.Height,
            MeasurementTime = DateTime.UtcNow
        });

        // Update Prescriptions (explicitly register new entities in DbSet so EF Core marks them Added)
        _context.PrescriptionDetails.RemoveRange(exam.PrescriptionDetails);
        exam.PrescriptionDetails.Clear();
        var catalogDrugs = await LoadDrugCatalogLookupAsync();
        if (dto.PrescriptionDetails != null)
        {
            foreach (var p in dto.PrescriptionDetails)
            {
                var detail = BuildNormalizedPrescriptionDetail(exam.Id, p, catalogDrugs);
                exam.PrescriptionDetails.Add(detail);
                _context.PrescriptionDetails.Add(detail);
            }
        }

        await _context.SaveChangesAsync();

        if (patientEntity != null)
        {
            var billingOptions = PaymentQrHelper.ResolveOptions(_configuration);
            var detailTuples = exam.ServiceOrderDetails
                .Select(d => (d, (ServiceOrder?)null))
                .ToList();
            await SyncExaminationRelatedBillingsAsync(exam, patientEntity, detailTuples, billingOptions);
        }

        var updatedExam = await GetExaminationByIdAsync(id);
        return updatedExam!;
    }

    private async Task<string?> ResolveOrGenerateFollowUpCodeAsync(
        Patient? patient,
        string? examStatus,
        string? followUpAppointment,
        string? requestedCode,
        string? nextTreatmentPlan,
        string? dischargeStatus,
        Guid? excludeExamId = null)
    {
        if (string.Equals(examStatus, "Chờ kết quả CLS", StringComparison.OrdinalIgnoreCase) ||
            IsInpatientOrTransferDisposition(nextTreatmentPlan, dischargeStatus))
        {
            return null;
        }

        var hasFollowUpSchedule = !string.IsNullOrWhiteSpace(followUpAppointment);
        if (!hasFollowUpSchedule && string.IsNullOrWhiteSpace(requestedCode))
        {
            return null;
        }

        if (!string.IsNullOrWhiteSpace(requestedCode))
        {
            var candidate = requestedCode.Trim().ToUpperInvariant();
            var exists = await _context.Examinations.AnyAsync(e =>
                e.FollowUpAppointmentCode == candidate &&
                (!excludeExamId.HasValue || e.Id != excludeExamId.Value));
            if (!exists)
            {
                return candidate;
            }
        }

        var pCode = patient?.PatientCode?.Trim();
        var suffix = !string.IsNullOrEmpty(pCode) && pCode.Length >= 4
            ? pCode[^4..].ToUpperInvariant()
            : DateTime.UtcNow.AddHours(7).ToString("yyyy");

        var datePart = DateTime.UtcNow.AddHours(7).ToString("yyMMdd");
        var existingCount = await _context.Examinations
            .CountAsync(e => e.FollowUpAppointmentCode != null);

        for (var attempt = 0; attempt < 20; attempt++)
        {
            var seq = (existingCount + attempt + 1) % 10000;
            var code = $"HEN-{suffix}-{datePart}{seq:D4}";
            var taken = await _context.Examinations.AnyAsync(e =>
                e.FollowUpAppointmentCode == code &&
                (!excludeExamId.HasValue || e.Id != excludeExamId.Value));
            if (!taken)
            {
                return code;
            }
        }

        return $"HEN-{suffix}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
    }

    private static bool IsInpatientOrTransferDisposition(string? nextPlan, string? dischargeStatus)
    {
        var combined = $"{nextPlan} {dischargeStatus}".ToLowerInvariant();
        return combined.Contains("nhập viện") || combined.Contains("nội trú") || combined.Contains("chuyển tuyến") || combined.Contains("chuyển viện");
    }

    private async Task SyncExaminationRelatedBillingsAsync(
        Examination exam,
        Patient patient,
        IReadOnlyCollection<(ServiceOrderDetail Detail, ServiceOrder? Order)> serviceDetails,
        SepayPaymentOptions billingOptions)
    {
        var pendingClsItems = serviceDetails
            .Where(x => x.Detail.Price > 0m &&
                        !string.Equals(x.Detail.Status, "Đã hủy", StringComparison.OrdinalIgnoreCase) &&
                        !string.Equals(x.Detail.Status, "Cancelled", StringComparison.OrdinalIgnoreCase))
            .Select(x => new BillingItem
            {
                ItemName = $"CLS: {x.Detail.ServiceName}",
                UnitPrice = x.Detail.Price,
                Quantity = 1,
                TotalPrice = x.Detail.Price,
                ReferenceId = x.Order?.Id ?? x.Detail.Id
            })
            .ToList();

        if (pendingClsItems.Count > 0)
        {
            await BillingSettlementService.CreateOrUpdateExaminationBillingAsync(
                _context, exam, patient, "ServiceOrder", pendingClsItems, billingOptions);
        }

        if (string.Equals(exam.Status, "Hoàn thành", StringComparison.OrdinalIgnoreCase) &&
            exam.PrescriptionDetails.Count > 0 &&
            !IsInpatientOrTransferDisposition(exam.NextTreatmentPlan, exam.DischargeStatus))
        {
            var drugCatalog = await LoadDrugCatalogLookupAsync();
            var bhytRateMap = new Dictionary<Guid, decimal>();
            var rxItems = new List<BillingItem>();

            foreach (var p in exam.PrescriptionDetails.Where(x => x.Quantity > 0 && x.UnitPrice > 0m))
            {
                var matchedDrug = MatchCatalogDrug(p.NationalDrugCode, p.MedicineName, drugCatalog);
                bhytRateMap[p.Id] = matchedDrug != null ? matchedDrug.BhytCoveredRate : 1.00m;
                rxItems.Add(new BillingItem
                {
                    ItemName = $"Thuốc: {p.MedicineName} ({p.Quantity} {p.Unit})",
                    UnitPrice = p.UnitPrice,
                    Quantity = p.Quantity,
                    TotalPrice = p.UnitPrice * p.Quantity,
                    ReferenceId = p.Id
                });
            }

            if (rxItems.Count > 0)
            {
                await BillingSettlementService.CreateOrUpdateExaminationBillingAsync(
                    _context, exam, patient, "Prescription", rxItems, billingOptions, ct: default, bhytItemRateMap: bhytRateMap);
            }
        }
    }

    public async Task<bool> DeleteExaminationAsync(Guid id)
    {
        var exam = await _context.Examinations.FindAsync(id);
        if (exam == null) return false;

        if (exam.IsDigitallySigned == true)
        {
            throw new InvalidOperationException("Hồ sơ bệnh án EMR đã được ký số điện tử pháp lý, không thể xóa bỏ khỏi hệ thống.");
        }

        _context.Examinations.Remove(exam);
        await _context.SaveChangesAsync();
        return true;
    }

    private async Task<Dictionary<Guid, StaffProfile>> ResolveStaffProfilesAsync(IEnumerable<Guid> doctorIds)
    {
        var ids = doctorIds.Where(id => id != Guid.Empty).Distinct().ToList();
        if (ids.Count == 0)
        {
            return new Dictionary<Guid, StaffProfile>();
        }

        var profiles = await _context.StaffProfiles
            .AsNoTracking()
            .Where(s => ids.Contains(s.UserId) || ids.Contains(s.Id))
            .ToListAsync();

        var result = new Dictionary<Guid, StaffProfile>();
        foreach (var profile in profiles)
        {
            if (profile.UserId != Guid.Empty)
            {
                result.TryAdd(profile.UserId, profile);
            }
            result.TryAdd(profile.Id, profile);
        }
        return result;
    }

    private static ExaminationDto MapToDto(Examination e, StaffProfile? doctorStaff = null)
    {
        var age = 0;
        if (e.Patient != null && e.Patient.DateOfBirth != default)
        {
            age = DateTime.UtcNow.Year - e.Patient.DateOfBirth.Year;
        }

        var heightInMeters = e.Height > 0 ? e.Height / 100m : 1.7m;
        var bmi = heightInMeters > 0 ? Math.Round(e.Weight / (heightInMeters * heightInMeters), 1) : 0m;
        var resolvedDoctorName = !string.IsNullOrWhiteSpace(doctorStaff?.FullName)
            ? doctorStaff.FullName
            : (!string.IsNullOrWhiteSpace(e.Doctor?.FullName)
                ? e.Doctor.FullName
                : "Bác sĩ điều trị");
        var resolvedLicense = !string.IsNullOrWhiteSpace(e.DoctorLicenseNumber)
            ? e.DoctorLicenseNumber
            : doctorStaff?.PracticeLicenseNumber;

        return new ExaminationDto
        {
            Id = e.Id,
            ExaminationCode = e.ExaminationCode,
            PatientId = e.PatientId,
            PatientUserId = e.Patient?.UserId,
            PatientCode = e.Patient?.PatientCode ?? string.Empty,
            PatientName = e.Patient?.FullName ?? string.Empty,
            PatientGender = e.Patient?.Gender ?? string.Empty,
            PatientAge = age,
            IdentityCardNumber = e.Patient?.IdentityCardNumber ?? string.Empty,
            HealthInsuranceNumber = e.Patient?.HealthInsuranceNumber,
            DoctorId = e.DoctorId,
            DoctorName = resolvedDoctorName,
            DepartmentName = e.DepartmentName,
            ExaminationDate = e.ExaminationDate,
            Subjective = e.Subjective,
            PulseRate = e.PulseRate,
            Temperature = e.Temperature,
            BloodPressure = e.BloodPressure,
            RespiratoryRate = e.RespiratoryRate,
            Weight = e.Weight,
            Height = e.Height,
            Bmi = bmi,
            Assessment = e.Assessment,
            ICD10Code = e.ICD10Code,
            ICD10Name = e.ICD10Name,
            Plan = e.Plan,
            Status = e.Status,
            CreatedAt = e.CreatedAt,
            ReasonForAdmission = e.ReasonForAdmission,
            PathologicalProcess = e.PathologicalProcess,
            GeneralExamination = e.GeneralExamination,
            InitialDiagnosis = e.InitialDiagnosis,
            PreliminaryDiagnosis = e.PreliminaryDiagnosis,
            DifferentialDiagnosis = e.DifferentialDiagnosis,
            DischargeStatus = e.DischargeStatus,
            NextTreatmentPlan = e.NextTreatmentPlan,
            DietaryAdvice = e.DietaryAdvice,
            FollowUpAppointment = e.FollowUpAppointment,
            FollowUpAppointmentCode = e.FollowUpAppointmentCode,
            PreviousRecordCode = e.PreviousRecordCode,
            TreatmentResponse = e.TreatmentResponse,
            SymptomProgress = e.SymptomProgress,
            DigitalSignature = e.DigitalSignature,
            IsDigitallySigned = e.IsDigitallySigned ?? false,
            SignedAt = e.SignedAt,
            DoctorLicenseNumber = resolvedLicense,
            SignatureCertificateSerial = e.SignatureCertificateSerial,
            SignatureHash = e.SignatureHash,
            ICD10ChapterCode = e.ICD10ChapterCode,
            ICD10ChapterName = e.ICD10ChapterName,
            DiseaseStage = e.DiseaseStage,
            DiagnosisType = e.DiagnosisType,
            IsEpidemicAlert = e.IsEpidemicAlert ?? false,
            NationalPrescriptionCode = e.NationalPrescriptionCode,
            FacilityCode = string.IsNullOrWhiteSpace(e.FacilityCode) ? HospitalIdentityDefaults.FacilityCode : e.FacilityCode,
            FacilityName = string.IsNullOrWhiteSpace(e.FacilityName) ? HospitalIdentityDefaults.FacilityName : e.FacilityName,
            NationalSyncStatus = string.IsNullOrWhiteSpace(e.NationalSyncStatus) ? "NotSynced" : e.NationalSyncStatus,
            NationalTransactionId = e.NationalTransactionId,
            NationalSyncTimestamp = e.NationalSyncTimestamp,
            NationalLookupQR = e.NationalLookupQR,
            DoctorScopeOfPractice = !string.IsNullOrWhiteSpace(e.DoctorScopeOfPractice)
                ? e.DoctorScopeOfPractice
                : doctorStaff?.ScopeOfPractice,
            DoctorDegreeLevel = !string.IsNullOrWhiteSpace(e.DoctorDegreeLevel)
                ? e.DoctorDegreeLevel
                : doctorStaff?.DegreeLevel,
            DoctorIssuer = !string.IsNullOrWhiteSpace(e.DoctorIssuer)
                ? e.DoctorIssuer
                : doctorStaff?.PracticeLicenseIssuer,
            IsPracticeScopeCompliant = e.IsPracticeScopeCompliant ?? true,
            PrescriptionDispenseStatus = e.PrescriptionDispenseStatus,
            PrescriptionDispensedAt = e.PrescriptionDispensedAt,
            PrescriptionDispensedBy = e.PrescriptionDispensedBy,
            PrescriptionDetails = e.PrescriptionDetails.Select(p => new PrescriptionDetailDto
            {
                Id = p.Id,
                MedicineName = p.MedicineName,
                Unit = p.Unit,
                Quantity = p.Quantity,
                DosageInstruction = p.DosageInstruction,
                UnitPrice = p.UnitPrice,
                NationalDrugCode = p.NationalDrugCode,
                BrandName = p.BrandName,
                ActiveIngredient = p.ActiveIngredient,
                Concentration = p.Concentration,
                DosageForm = p.DosageForm,
                AdministrationRoute = p.AdministrationRoute,
                DurationDays = p.DurationDays,
                MorningDose = p.MorningDose,
                NoonDose = p.NoonDose,
                AfternoonDose = p.AfternoonDose,
                EveningDose = p.EveningDose
            }).ToList(),
            ServiceOrderDetails = e.ServiceOrderDetails.Select(s => new ServiceOrderDetailDto
            {
                Id = s.Id,
                ServiceName = s.ServiceName,
                ServiceCategory = s.ServiceCategory,
                Price = s.Price,
                Result = s.Result,
                Status = s.Status
            }).ToList()
        };
    }

    public async Task<SignOtpChallengeDto> RequestSignOtpAsync(Guid examinationId, Guid doctorUserId)
    {
        var examExists = await _context.Examinations.AsNoTracking().AnyAsync(e => e.Id == examinationId);
        if (!examExists)
            throw new KeyNotFoundException($"Không tìm thấy phiếu khám bệnh với ID {examinationId}");

        if (doctorUserId == Guid.Empty)
            throw new UnauthorizedAccessException("Không xác định được danh tính Bác sĩ ký số.");

        var key = $"{doctorUserId:N}:{examinationId:N}";
        var now = DateTime.UtcNow;

        if (_signOtpStore.TryGetValue(key, out var existing) &&
            existing.ExpiresAtUtc > now &&
            (now - existing.SentAtUtc).TotalSeconds < 20)
        {
            throw new InvalidOperationException("Vui lòng đợi ít nhất 20 giây trước khi yêu cầu cấp lại mã OTP ký số.");
        }

        var otpCode = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
        _signOtpStore[key] = new SignOtpEntry(otpCode, now.AddMinutes(3), now);

        var env = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT");
        var isDev = string.Equals(env, "Development", StringComparison.OrdinalIgnoreCase);
        if (isDev)
        {
            Console.WriteLine($"[DEV-OTP][EMR-SIGN] DoctorId={doctorUserId} ExamId={examinationId} OTP={otpCode}");
        }

        return new SignOtpChallengeDto
        {
            Success = true,
            ChallengeId = key[..12],
            ExpiresInSeconds = 180,
            Message = isDev
                ? "Đã cấp mã OTP SmartCA (Development). Vui lòng nhập OTP hoặc mật khẩu tài khoản Bác sĩ để xác nhận ký số."
                : "Đã gửi yêu cầu xác thực SmartCA. Nhập mã OTP SmartCA hoặc mật khẩu tài khoản Bác sĩ để ký số.",
            SandboxOtpHint = isDev ? otpCode : null
        };
    }

    private static string FormatSignaturePayload(string hashHex, string licenseNumber, string certSerial, DateTime signedAt)
    {
        var utcTime = DateTime.SpecifyKind(signedAt, DateTimeKind.Utc);
        return $"{hashHex}:{licenseNumber.Trim()}:{certSerial.Trim()}:{utcTime:O}";
    }

    public async Task<(bool Exists, bool IsOwner)> CheckDoctorOwnershipAsync(Guid examinationId, Guid doctorUserId)
    {
        var doctorId = await _context.Examinations
            .AsNoTracking()
            .Where(e => e.Id == examinationId)
            .Select(e => (Guid?)e.DoctorId)
            .FirstOrDefaultAsync();

        if (!doctorId.HasValue)
        {
            return (false, false);
        }

        if (doctorId.Value == doctorUserId)
        {
            return (true, true);
        }

        var isLinkedStaff = await _context.StaffProfiles
            .AsNoTracking()
            .AnyAsync(s => s.Id == doctorId.Value && s.UserId == doctorUserId);
        return (true, isLinkedStaff);
    }

    private static bool FixedTimeStringEquals(string a, string b)
    {
        var bytesA = Encoding.UTF8.GetBytes(a);
        var bytesB = Encoding.UTF8.GetBytes(b);
        return bytesA.Length == bytesB.Length && CryptographicOperations.FixedTimeEquals(bytesA, bytesB);
    }

    public async Task<DigitalSignatureResultDto> SignExaminationAsync(
        Guid id,
        SignExaminationRequestDto dto,
        string? doctorName,
        Guid? signingDoctorId = null)
    {
        var exam = await _context.Examinations
            .Include(e => e.Patient)
            .Include(e => e.Doctor)
            .Include(e => e.PrescriptionDetails)
            .FirstOrDefaultAsync(e => e.Id == id);

        if (exam == null)
            throw new KeyNotFoundException($"Không tìm thấy phiếu khám bệnh với ID {id}");

        var resolvedDoctorId = signingDoctorId.HasValue && signingDoctorId.Value != Guid.Empty
            ? signingDoctorId.Value
            : exam.DoctorId;

        if (resolvedDoctorId == Guid.Empty)
            throw new UnauthorizedAccessException("Không xác định được danh tính Bác sĩ ký số.");

        // 1. Xác thực mã PIN / OTP SmartCA hoặc mật khẩu Bác sĩ ở phía server (chống bỏ qua PIN ở client)
        var rawPin = dto?.PinCode?.Trim() ?? string.Empty;
        if (rawPin.Length < 6)
            throw new UnauthorizedAccessException("Vui lòng nhập mã PIN/OTP ký số hoặc mật khẩu tài khoản Bác sĩ (tối thiểu 6 ký tự).");

        var attemptKey = $"{resolvedDoctorId:N}:{exam.Id:N}";
        var now = DateTime.UtcNow;
        if (_signAttemptStore.TryGetValue(attemptKey, out var attemptState) &&
            attemptState.LockedUntilUtc.HasValue &&
            attemptState.LockedUntilUtc.Value > now)
        {
            throw new UnauthorizedAccessException("Bạn đã nhập sai mã xác thực ký số quá nhiều lần. Vui lòng thử lại sau 5 phút.");
        }

        var doctorUser = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == resolvedDoctorId)
                         ?? exam.Doctor;

        var verified = false;

        // 1a. Kiểm tra OTP SmartCA cấp theo (DoctorId, ExaminationId)
        if (_signOtpStore.TryGetValue(attemptKey, out var storedOtp) && storedOtp.ExpiresAtUtc >= now)
        {
            if (FixedTimeStringEquals(storedOtp.Code, rawPin))
            {
                _signOtpStore.TryRemove(attemptKey, out _);
                verified = true;
            }
        }

        // 1b. Kiểm tra PIN ký số cấu hình ở server (nếu có)
        if (!verified)
        {
            var configuredPin = _configuration?["DigitalSignature:SigningPin"]
                                ?? Environment.GetEnvironmentVariable("DIGITAL_SIGNATURE_PIN");
            if (!string.IsNullOrWhiteSpace(configuredPin) && FixedTimeStringEquals(configuredPin.Trim(), rawPin))
            {
                verified = true;
            }
        }

        // 1c. Kiểm tra xác thực lại bằng mật khẩu tài khoản Bác sĩ trong CSDL
        if (!verified && doctorUser != null && !string.IsNullOrWhiteSpace(doctorUser.PasswordHash))
        {
            if (_passwordHasher.VerifyPassword(rawPin, doctorUser.PasswordHash))
            {
                verified = true;
            }
        }

        if (!verified)
        {
            var prevCount = (attemptState != null && (!attemptState.LockedUntilUtc.HasValue || attemptState.LockedUntilUtc <= now))
                ? attemptState.FailedCount
                : 0;
            var nextCount = prevCount + 1;
            if (nextCount >= 5)
            {
                _signAttemptStore[attemptKey] = new SignPinAttemptEntry(nextCount, now.AddMinutes(5));
                throw new UnauthorizedAccessException("Bạn đã nhập sai mã xác thực ký số 5 lần liên tiếp. Chức năng ký tạm khóa 5 phút.");
            }
            _signAttemptStore[attemptKey] = new SignPinAttemptEntry(nextCount, null);
            throw new UnauthorizedAccessException($"Mã PIN/OTP ký số hoặc mật khẩu xác thực không chính xác (còn {5 - nextCount} lần thử).");
        }

        _signAttemptStore.TryRemove(attemptKey, out _);

        // 2. Lấy số CCHN từ hồ sơ nhân viên (dbo.HoSoNhanVien) & sinh Serial chứng thư hoàn toàn tại server
        var staffProfile = await _context.StaffProfiles.AsNoTracking()
            .FirstOrDefaultAsync(s => s.UserId == resolvedDoctorId);

        if (staffProfile != null &&
            (string.Equals(staffProfile.PracticeStatus, "Suspended", StringComparison.OrdinalIgnoreCase) ||
             string.Equals(staffProfile.PracticeStatus, "Revoked", StringComparison.OrdinalIgnoreCase)))
        {
            throw new InvalidOperationException("Chứng chỉ hành nghề của Bác sĩ đang bị tạm đình chỉ hoặc thu hồi, không thể ký số bệnh án.");
        }

        var licenseNumber = !string.IsNullOrWhiteSpace(staffProfile?.PracticeLicenseNumber)
            ? staffProfile.PracticeLicenseNumber.Trim()
            : $"BYT-CCHN-{resolvedDoctorId.ToString("N")[..6].ToUpperInvariant()}";

        var certSerial = $"5404-B7A1-{Convert.ToHexString(RandomNumberGenerator.GetBytes(4))}";

        // Tạo chuỗi nội dung dữ liệu lâm sàng cần bảo vệ toàn vẹn
        var prescriptionSummary = string.Join(";", exam.PrescriptionDetails.Select(p => $"{p.MedicineName}:{p.Quantity}:{p.DosageInstruction}"));
        var rawDataToSign = $"{exam.ExaminationCode}|{exam.Patient?.PatientCode}|{exam.ICD10Code}|{exam.Subjective}|{exam.Assessment}|{exam.Plan}|{prescriptionSummary}|{exam.ExaminationDate:yyyy-MM-ddTHH:mm:ss}";

        // Tính mã băm SHA-256 toàn vẹn
        using var sha256 = SHA256.Create();
        var hashBytes = sha256.ComputeHash(Encoding.UTF8.GetBytes(rawDataToSign));
        var hashHex = Convert.ToHexString(hashBytes).ToLowerInvariant();

        // Tạo chữ ký số điện tử mô phỏng SmartCA (Mã hóa Hash kết hợp Secret Key cấu hình)
        var utcNow = DateTime.UtcNow;
        var timestamp = new DateTime(utcNow.Year, utcNow.Month, utcNow.Day, utcNow.Hour, utcNow.Minute, utcNow.Second, DateTimeKind.Utc);
        var signaturePayload = FormatSignaturePayload(hashHex, licenseNumber, certSerial, timestamp);
        var secretKey = ResolveSigningSecretKey();
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(secretKey));
        var signatureBytes = hmac.ComputeHash(Encoding.UTF8.GetBytes(signaturePayload));
        var digitalSignature = $"BYT.SMARTCA.{Convert.ToBase64String(signatureBytes)}";

        // Cập nhật trạng thái ký số vào Entity
        exam.DigitalSignature = digitalSignature;
        exam.IsDigitallySigned = true;
        exam.SignedAt = timestamp;
        exam.DoctorLicenseNumber = licenseNumber;
        exam.SignatureCertificateSerial = certSerial;
        exam.SignatureHash = hashHex;
        exam.Status = "Hoàn thành";

        await _context.SaveChangesAsync();

        var signingDoctorName = !string.IsNullOrWhiteSpace(doctorName)
            ? doctorName
            : (staffProfile?.FullName ?? doctorUser?.FullName ?? "Bác sĩ điều trị");

        if (_fcmService != null && exam.Patient != null)
        {
            try
            {
                var patientPhone = exam.Patient.IdentityCardNumber ?? "";
                var patientName = exam.Patient.FullName ?? "Bệnh nhân";
                _ = _fcmService.SendPrescriptionCompletedAlertAsync(patientPhone, patientName, signingDoctorName, exam.ExaminationCode);
            }
            catch { }
        }

        return new DigitalSignatureResultDto
        {
            ExaminationId = exam.Id,
            ExaminationCode = exam.ExaminationCode,
            IsDigitallySigned = true,
            DigitalSignature = digitalSignature,
            SignatureHash = hashHex,
            SignedAt = timestamp,
            DoctorName = signingDoctorName,
            DoctorLicenseNumber = licenseNumber,
            CertificateSerial = certSerial,
            CertificateAuthority = "Mô phỏng Ban Cơ yếu Chính phủ / SmartCA (HMAC-SHA256 Demo)",
            VerificationUrl = $"https://dmedical.site/verify-emr?code={exam.ExaminationCode}&hash={hashHex.Substring(0, 16)}",
            Message = "Ký số hồ sơ bệnh án EMR (Cơ chế mô phỏng HMAC-SHA256 bảo vệ toàn vẹn dữ liệu lâm sàng theo chuẩn Thông tư 13/2025/TT-BYT. Lưu ý: Không thay thế chứng thư số pháp lý Root CA)."
        };
    }

    private static string MaskPatientName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return "***";
        var words = name.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (words.Length == 1) return words[0].Length > 1 ? $"{words[0][0]}***" : "***";
        return $"{words[0]} " + string.Join(" ", words.Skip(1).Take(words.Length - 2).Select(_ => "***")) + (words.Length > 2 ? " " : "") + $"{words.Last()[0]}***";
    }

    public async Task<VerifySignatureResponseDto> VerifySignatureAsync(Guid id)
    {
        var exam = await _context.Examinations
            .Include(e => e.Patient)
            .Include(e => e.Doctor)
            .Include(e => e.PrescriptionDetails)
            .FirstOrDefaultAsync(e => e.Id == id);

        if (exam == null)
            throw new KeyNotFoundException($"Không tìm thấy phiếu khám bệnh với ID {id}");

        // Bảo mật thông tin định danh y tế (PII): Không công khai họ tên, mã bệnh án đầy đủ trên endpoint công khai
        var maskedExamCode = !string.IsNullOrEmpty(exam.ExaminationCode) && exam.ExaminationCode.Length >= 6 
            ? $"{exam.ExaminationCode[..3]}***{exam.ExaminationCode[^2..]}" 
            : "***";

        var staffMap = await ResolveStaffProfilesAsync(new[] { exam.DoctorId });
        staffMap.TryGetValue(exam.DoctorId, out var doctorStaff);
        var fullDoctorName = !string.IsNullOrWhiteSpace(doctorStaff?.FullName)
            ? doctorStaff.FullName
            : exam.Doctor?.FullName;
        var maskedDoctor = !string.IsNullOrEmpty(fullDoctorName)
            ? $"{fullDoctorName.Split(' ').FirstOrDefault()} ***"
            : "***";

        var maskedHash = !string.IsNullOrEmpty(exam.SignatureHash) && exam.SignatureHash.Length >= 8
            ? $"{exam.SignatureHash[..4]}...{exam.SignatureHash[^4..]}"
            : "***";

        if (exam.IsDigitallySigned != true || string.IsNullOrEmpty(exam.DigitalSignature))
        {
            return new VerifySignatureResponseDto
            {
                IsValid = false,
                ExaminationCode = maskedExamCode,
                PatientName = "*** (Được bảo vệ theo Luật Bảo vệ DLCN 91/2025/QH15)",
                DoctorName = maskedDoctor,
                IntegrityStatus = "Hồ sơ chưa được ký số điện tử bảo vệ toàn vẹn.",
                CertificateIssuer = "Mô phỏng Toàn vẹn Dữ liệu HMAC-SHA256 (Phục vụ Đồ án tốt nghiệp)"
            };
        }

        // Tính lại mã băm hiện tại để xác định tính toàn vẹn (chưa bị sửa đổi lén trong CSDL)
        var prescriptionSummary = string.Join(";", exam.PrescriptionDetails.Select(p => $"{p.MedicineName}:{p.Quantity}:{p.DosageInstruction}"));
        var rawDataToVerify = $"{exam.ExaminationCode}|{exam.Patient?.PatientCode}|{exam.ICD10Code}|{exam.Subjective}|{exam.Assessment}|{exam.Plan}|{prescriptionSummary}|{exam.ExaminationDate:yyyy-MM-ddTHH:mm:ss}";
        
        using var sha256 = System.Security.Cryptography.SHA256.Create();
        var currentHash = Convert.ToHexString(sha256.ComputeHash(System.Text.Encoding.UTF8.GetBytes(rawDataToVerify))).ToLowerInvariant();

        var isHashMatch = string.Equals(currentHash, exam.SignatureHash, StringComparison.OrdinalIgnoreCase);

        // Xác thực chữ ký HMAC-SHA256 bằng Secret Key nội bộ để chống giả mạo cả SignatureHash lẫn DigitalSignature
        bool isSignatureAuthentic = false;
        if (isHashMatch &&
            exam.SignedAt.HasValue &&
            !string.IsNullOrWhiteSpace(exam.DoctorLicenseNumber) &&
            !string.IsNullOrWhiteSpace(exam.SignatureCertificateSerial))
        {
            var signaturePayload = FormatSignaturePayload(currentHash, exam.DoctorLicenseNumber, exam.SignatureCertificateSerial, exam.SignedAt.Value);
            var secretKey = ResolveSigningSecretKey();
            using var hmac = new System.Security.Cryptography.HMACSHA256(System.Text.Encoding.UTF8.GetBytes(secretKey));
            var expectedBytes = hmac.ComputeHash(System.Text.Encoding.UTF8.GetBytes(signaturePayload));
            var expectedSignature = $"BYT.SMARTCA.{Convert.ToBase64String(expectedBytes)}";

            var expectedUtf8 = System.Text.Encoding.UTF8.GetBytes(expectedSignature);
            var actualUtf8 = System.Text.Encoding.UTF8.GetBytes(exam.DigitalSignature);
            isSignatureAuthentic = expectedUtf8.Length == actualUtf8.Length &&
                                   System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(expectedUtf8, actualUtf8);
        }

        var isIntegrityValid = isHashMatch && isSignatureAuthentic;

        return new VerifySignatureResponseDto
        {
            IsValid = isIntegrityValid,
            ExaminationCode = maskedExamCode,
            PatientName = "*** (Được bảo vệ theo Luật Bảo vệ DLCN 91/2025/QH15)",
            DoctorName = maskedDoctor,
            DoctorLicenseNumber = "***",
            CertificateSerial = exam.SignatureCertificateSerial ?? "",
            SignedAt = exam.SignedAt,
            SignatureHash = maskedHash,
            IntegrityStatus = isIntegrityValid 
                ? "Dữ liệu lâm sàng toàn vẹn (Hash SHA-256 và chữ ký HMAC-SHA256 khớp chuẩn xác với thời điểm ký số)."
                : "CẢNH BÁO: Dữ liệu hồ sơ bệnh án hoặc chữ ký điện tử có dấu hiệu bị chỉnh sửa/giả mạo sau khi ký số!",
            CertificateIssuer = "Mô phỏng Toàn vẹn Dữ liệu HMAC-SHA256 (Phục vụ Đồ án tốt nghiệp - Không thay thế chữ ký số pháp lý Root CA)"
        };
    }

    public async Task<bool> UpdateClsResultAsync(Guid examinationId, Guid serviceDetailId, string result, string status)
    {
        var exam = await _context.Examinations
            .Include(e => e.ServiceOrderDetails)
            .FirstOrDefaultAsync(e => e.Id == examinationId);

        if (exam == null) return false;

        var detail = exam.ServiceOrderDetails.FirstOrDefault(s => s.Id == serviceDetailId);
        if (detail == null) return false;

        detail.Result = result;
        detail.Status = string.IsNullOrWhiteSpace(status) ? "Đã có kết quả" : status;

        var matchingOrders = await _context.ServiceOrders
            .Where(s => s.ExaminationId == examinationId &&
                        (s.ServiceName == detail.ServiceName || detail.ServiceName.StartsWith(s.ServiceCode)))
            .ToListAsync();
        foreach (var ord in matchingOrders)
        {
            ord.Status = detail.Status.Length > 20 ? detail.Status[..20] : detail.Status;
        }

        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<bool> RecordVitalSignsAsync(Guid examinationId, RecordVitalSignsDto dto)
    {
        var exam = await _context.Examinations.FindAsync(examinationId);
        if (exam == null) return false;

        if (dto.PulseRate.HasValue) exam.PulseRate = dto.PulseRate.Value;
        if (dto.Temperature.HasValue) exam.Temperature = dto.Temperature.Value;
        if (!string.IsNullOrWhiteSpace(dto.BloodPressure)) exam.BloodPressure = dto.BloodPressure;
        if (dto.RespiratoryRate.HasValue) exam.RespiratoryRate = dto.RespiratoryRate.Value;
        if (dto.Weight.HasValue) exam.Weight = dto.Weight.Value;
        if (dto.Height.HasValue) exam.Height = dto.Height.Value;

        int? systolic = null, diastolic = null;
        if (!string.IsNullOrWhiteSpace(dto.BloodPressure) && dto.BloodPressure.Contains('/'))
        {
            var parts = dto.BloodPressure.Split('/');
            if (int.TryParse(parts[0].Trim(), out var s)) systolic = s;
            if (int.TryParse(parts[1].Trim(), out var d)) diastolic = d;
        }

        _context.VitalSigns.Add(new VitalSign
        {
            Id = Guid.NewGuid(),
            ExaminationId = exam.Id,
            PulseRate = dto.PulseRate ?? exam.PulseRate,
            Temperature = dto.Temperature ?? exam.Temperature,
            SystolicBloodPressure = systolic,
            DiastolicBloodPressure = diastolic,
            Weight = dto.Weight ?? exam.Weight,
            Height = dto.Height ?? exam.Height,
            MeasurementTime = DateTime.UtcNow
        });

        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<SyncNationalPrescriptionResultDto> SyncNationalPrescriptionAsync(Guid id)
    {
        var exam = await _context.Examinations
            .Include(e => e.PrescriptionDetails)
            .FirstOrDefaultAsync(e => e.Id == id);

        if (exam == null)
            throw new KeyNotFoundException($"Không tìm thấy phiếu khám bệnh với ID {id}");

        if (exam.PrescriptionDetails == null || exam.PrescriptionDetails.Count == 0)
            throw new InvalidOperationException("Lượt khám chưa có đơn thuốc để liên thông Cổng Đơn thuốc quốc gia.");

        var catalogDrugs = await LoadDrugCatalogLookupAsync();
        foreach (var p in exam.PrescriptionDetails)
        {
            var matched = MatchCatalogDrug(p.NationalDrugCode, p.MedicineName, catalogDrugs);
            if (matched != null)
            {
                if (string.IsNullOrWhiteSpace(p.NationalDrugCode))
                    p.NationalDrugCode = matched.DrugCode;
                if (string.IsNullOrWhiteSpace(p.ActiveIngredient))
                    p.ActiveIngredient = matched.ActiveIngredient;
                if (string.IsNullOrWhiteSpace(p.Concentration))
                    p.Concentration = matched.Concentration;
                if (string.IsNullOrWhiteSpace(p.DosageForm))
                    p.DosageForm = matched.DosageForm;
                if (string.IsNullOrWhiteSpace(p.AdministrationRoute))
                    p.AdministrationRoute = matched.AdministrationRoute;
            }
        }

        var facilityCode = string.IsNullOrWhiteSpace(exam.FacilityCode)
            ? HospitalIdentityDefaults.FacilityCode
            : exam.FacilityCode.Trim();
        var facilityName = HospitalIdentityDefaults.FacilityName;

        var rxCode = !string.IsNullOrWhiteSpace(exam.NationalPrescriptionCode)
            ? exam.NationalPrescriptionCode.Trim()
            : $"{facilityCode}-{DateTime.UtcNow:yyyyMMdd}-{exam.ExaminationCode.Replace("LK", "", StringComparison.OrdinalIgnoreCase)}";

        if (rxCode.Length > 50) rxCode = rxCode[..50];

        var txnId = !string.IsNullOrWhiteSpace(exam.NationalTransactionId)
            ? exam.NationalTransactionId.Trim()
            : $"ERX-{DateTime.UtcNow:yyyyMMddHHmmss}-{exam.Id.ToString("N")[..6].ToUpperInvariant()}";

        var syncedAt = exam.NationalSyncTimestamp ?? DateTime.UtcNow;
        var lookupQr = !string.IsNullOrWhiteSpace(exam.NationalLookupQR)
            ? exam.NationalLookupQR
            : $"https://donthuocquocgia.vn/tra-cuu?ma={Uri.EscapeDataString(rxCode)}";

        exam.FacilityCode = facilityCode;
        exam.FacilityName = facilityName;
        exam.NationalPrescriptionCode = rxCode;
        exam.NationalSyncStatus = "Synced";
        exam.NationalTransactionId = txnId;
        exam.NationalSyncTimestamp = syncedAt;
        exam.NationalLookupQR = lookupQr;
        exam.NationalSyncMessage = "Liên thông mô phỏng Cổng Đơn thuốc điện tử quốc gia (Thông tư 26/2025/TT-BYT)";

        await _context.SaveChangesAsync();

        return new SyncNationalPrescriptionResultDto
        {
            Success = true,
            ExaminationId = exam.Id,
            ExaminationCode = exam.ExaminationCode,
            NationalPrescriptionCode = rxCode,
            FacilityCode = facilityCode,
            FacilityName = facilityName,
            NationalSyncStatus = "Synced",
            NationalTransactionId = txnId,
            NationalSyncTimestamp = syncedAt,
            NationalLookupQR = lookupQr,
            Message = "Liên thông Đơn thuốc điện tử quốc gia thành công (Mô phỏng chuẩn TT 26/2025/TT-BYT)."
        };
    }

    private async Task<List<DrugCatalogItem>> LoadDrugCatalogLookupAsync()
    {
        var items = await _context.DrugCatalogs
            .AsNoTracking()
            .Where(d => d.IsActive)
            .ToListAsync();

        return items.Count > 0 ? items : MasterCatalogDefaults.CreateDefaultDrugs();
    }

    private static DrugCatalogItem? MatchCatalogDrug(
        string? nationalOrDrugCode,
        string? medicineName,
        IReadOnlyCollection<DrugCatalogItem> catalog)
    {
        if (!string.IsNullOrWhiteSpace(nationalOrDrugCode))
        {
            var cleanCode = nationalOrDrugCode.Trim();
            var byCode = catalog.FirstOrDefault(d =>
                d.DrugCode.Equals(cleanCode, StringComparison.OrdinalIgnoreCase) ||
                d.NationalDrugCode.Equals(cleanCode, StringComparison.OrdinalIgnoreCase));
            if (byCode != null) return byCode;
        }

        if (!string.IsNullOrWhiteSpace(medicineName))
        {
            var cleanName = medicineName.Trim();
            var exactName = catalog.FirstOrDefault(d =>
                d.Name.Equals(cleanName, StringComparison.OrdinalIgnoreCase) ||
                d.DrugCode.Equals(cleanName, StringComparison.OrdinalIgnoreCase));
            if (exactName != null) return exactName;

            var prefixName = catalog.FirstOrDefault(d =>
                d.Name.StartsWith(cleanName, StringComparison.OrdinalIgnoreCase) ||
                cleanName.StartsWith(d.Name, StringComparison.OrdinalIgnoreCase));
            if (prefixName != null) return prefixName;
        }

        return null;
    }

    private static PrescriptionDetail BuildNormalizedPrescriptionDetail(
        Guid examinationId,
        PrescriptionDetailDto p,
        IReadOnlyCollection<DrugCatalogItem> catalog)
    {
        var matched = MatchCatalogDrug(p.NationalDrugCode, p.MedicineName, catalog);

        return new PrescriptionDetail
        {
            Id = Guid.NewGuid(),
            ExaminationId = examinationId,
            MedicineName = matched != null && string.IsNullOrWhiteSpace(p.MedicineName)
                ? matched.Name
                : p.MedicineName,
            Unit = !string.IsNullOrWhiteSpace(p.Unit)
                ? p.Unit
                : (matched?.Unit ?? "Viên"),
            Quantity = p.Quantity,
            DosageInstruction = !string.IsNullOrWhiteSpace(p.DosageInstruction)
                ? p.DosageInstruction
                : (matched?.StandardDosage ?? string.Empty),
            UnitPrice = matched != null && matched.UnitPrice > 0m ? matched.UnitPrice : p.UnitPrice,
            NationalDrugCode = !string.IsNullOrWhiteSpace(p.NationalDrugCode)
                ? p.NationalDrugCode
                : matched?.DrugCode,
            BrandName = !string.IsNullOrWhiteSpace(p.BrandName) ? p.BrandName : matched?.Name,
            ActiveIngredient = !string.IsNullOrWhiteSpace(p.ActiveIngredient) ? p.ActiveIngredient : matched?.ActiveIngredient,
            Concentration = !string.IsNullOrWhiteSpace(p.Concentration) ? p.Concentration : matched?.Concentration,
            DosageForm = !string.IsNullOrWhiteSpace(p.DosageForm) ? p.DosageForm : matched?.DosageForm,
            AdministrationRoute = !string.IsNullOrWhiteSpace(p.AdministrationRoute) ? p.AdministrationRoute : matched?.AdministrationRoute,
            DurationDays = p.DurationDays ?? 7,
            MorningDose = p.MorningDose,
            NoonDose = p.NoonDose,
            AfternoonDose = p.AfternoonDose,
            EveningDose = p.EveningDose
        };
    }

}
