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

        return list.Select(MapToDto).ToList();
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
        return MapToDto(exam);
    }

    public async Task<ExaminationDto> CreateExaminationAsync(CreateExaminationDto dto)
    {
        var patient = await _context.Patients.FindAsync(dto.PatientId);
        if (patient == null)
            throw new KeyNotFoundException($"Không tìm thấy bệnh nhân với ID {dto.PatientId}");

        var doctor = await _context.Users.FindAsync(dto.DoctorId);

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
                FollowUpAppointmentCode = dto.FollowUpAppointmentCode,
                PreviousRecordCode = dto.PreviousRecordCode,
                TreatmentResponse = dto.TreatmentResponse,
                SymptomProgress = dto.SymptomProgress,
                DigitalSignature = dto.DigitalSignature
            };

            if (dto.PrescriptionDetails != null && dto.PrescriptionDetails.Any())
            {
                foreach (var p in dto.PrescriptionDetails)
                {
                    exam.PrescriptionDetails.Add(new PrescriptionDetail
                    {
                        Id = Guid.NewGuid(),
                        ExaminationId = exam.Id,
                        MedicineName = p.MedicineName,
                        Unit = string.IsNullOrWhiteSpace(p.Unit) ? "Viên" : p.Unit,
                        Quantity = p.Quantity,
                        DosageInstruction = p.DosageInstruction,
                        UnitPrice = p.UnitPrice
                    });
                }
            }

            if (dto.ServiceOrderDetails != null && dto.ServiceOrderDetails.Any())
            {
                foreach (var s in dto.ServiceOrderDetails)
                {
                    exam.ServiceOrderDetails.Add(new ServiceOrderDetail
                    {
                        Id = Guid.NewGuid(),
                        ExaminationId = exam.Id,
                        ServiceName = s.ServiceName,
                        ServiceCategory = string.IsNullOrWhiteSpace(s.ServiceCategory) ? "Xét nghiệm" : s.ServiceCategory,
                        Price = s.Price,
                        Result = s.Result,
                        Status = string.IsNullOrWhiteSpace(s.Status) ? "Đã có kết quả" : s.Status
                    });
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
            if (tx != null) await tx.CommitAsync();

            exam.Patient = patient;
            exam.Doctor = doctor;

            return MapToDto(exam);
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
        exam.FollowUpAppointment = dto.FollowUpAppointment;
        exam.FollowUpAppointmentCode = dto.FollowUpAppointmentCode ?? exam.FollowUpAppointmentCode;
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
        if (dto.PrescriptionDetails != null)
        {
            foreach (var p in dto.PrescriptionDetails)
            {
                var detail = new PrescriptionDetail
                {
                    Id = Guid.NewGuid(),
                    ExaminationId = exam.Id,
                    MedicineName = p.MedicineName,
                    Unit = p.Unit,
                    Quantity = p.Quantity,
                    DosageInstruction = p.DosageInstruction,
                    UnitPrice = p.UnitPrice
                };
                exam.PrescriptionDetails.Add(detail);
                _context.PrescriptionDetails.Add(detail);
            }
        }

        await _context.SaveChangesAsync();

        var updatedExam = await GetExaminationByIdAsync(id);
        return updatedExam!;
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

    private static ExaminationDto MapToDto(Examination e)
    {
        var age = 0;
        if (e.Patient != null && e.Patient.DateOfBirth != default)
        {
            age = DateTime.UtcNow.Year - e.Patient.DateOfBirth.Year;
        }

        var heightInMeters = e.Height > 0 ? e.Height / 100m : 1.7m;
        var bmi = heightInMeters > 0 ? Math.Round(e.Weight / (heightInMeters * heightInMeters), 1) : 0m;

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
            DoctorName = e.Doctor?.FullName ?? "BS. CKII. Nguyễn Thanh Duy",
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
            DoctorLicenseNumber = e.DoctorLicenseNumber,
            SignatureCertificateSerial = e.SignatureCertificateSerial,
            SignatureHash = e.SignatureHash,
            PrescriptionDetails = e.PrescriptionDetails.Select(p => new PrescriptionDetailDto
            {
                Id = p.Id,
                MedicineName = p.MedicineName,
                Unit = p.Unit,
                Quantity = p.Quantity,
                DosageInstruction = p.DosageInstruction,
                UnitPrice = p.UnitPrice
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

        var maskedDoctor = !string.IsNullOrEmpty(exam.Doctor?.FullName)
            ? $"{exam.Doctor.FullName.Split(' ').FirstOrDefault()} ***"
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

}
