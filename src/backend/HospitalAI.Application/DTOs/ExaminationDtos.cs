using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

namespace HospitalAI.Application.DTOs;

public class ExaminationDto
{
    public Guid Id { get; set; }
    public string ExaminationCode { get; set; } = string.Empty; // LK2026xxxx
    public Guid PatientId { get; set; }
    public Guid? PatientUserId { get; set; }
    public string PatientCode { get; set; } = string.Empty;
    public string PatientName { get; set; } = string.Empty;
    public string PatientGender { get; set; } = string.Empty;
    public int PatientAge { get; set; }
    public string IdentityCardNumber { get; set; } = string.Empty;
    public string? HealthInsuranceNumber { get; set; }
    public Guid DoctorId { get; set; }
    public string DoctorName { get; set; } = string.Empty;
    public string DepartmentName { get; set; } = string.Empty;
    public DateTime ExaminationDate { get; set; }

    // SOAP
    public string Subjective { get; set; } = string.Empty; // S (Triệu chứng)
    
    // Vitals (O)
    public int PulseRate { get; set; } // Mạch (lần/phút)
    public decimal Temperature { get; set; } // Nhiệt độ °C
    public string BloodPressure { get; set; } = string.Empty; // Huyết áp (e.g. 120/80)
    public int RespiratoryRate { get; set; } // Nhịp thở
    public decimal Weight { get; set; } // kg
    public decimal Height { get; set; } // cm
    public decimal Bmi { get; set; } // BMI tự tính

    public string Assessment { get; set; } = string.Empty; // A (Đánh giá chẩn đoán)
    public string ICD10Code { get; set; } = string.Empty; // e.g. J02.9
    public string ICD10Name { get; set; } = string.Empty; // Tên bệnh chuẩn ICD-10

    public string Plan { get; set; } = string.Empty; // P (Kế hoạch xử trí)
    public string Status { get; set; } = "Hoàn thành"; // Đang khám, Chờ CLS, Hoàn thành
    public DateTime CreatedAt { get; set; }

    // Các trường EMR mở rộng chuẩn Bộ Y tế
    public string? ReasonForAdmission { get; set; }
    public string? PathologicalProcess { get; set; }
    public string? GeneralExamination { get; set; }
    public string? InitialDiagnosis { get; set; }
    public string? PreliminaryDiagnosis { get; set; }
    public string? DifferentialDiagnosis { get; set; }
    public string? DischargeStatus { get; set; }
    public string? NextTreatmentPlan { get; set; }
    public string? DietaryAdvice { get; set; }
    public string? FollowUpAppointment { get; set; }
    public string? FollowUpAppointmentCode { get; set; }
    public string? PreviousRecordCode { get; set; }
    public string? TreatmentResponse { get; set; }
    public string? SymptomProgress { get; set; }
    public string? DigitalSignature { get; set; }
    public bool IsDigitallySigned { get; set; }
    public DateTime? SignedAt { get; set; }
    public string? DoctorLicenseNumber { get; set; }
    public string? SignatureCertificateSerial { get; set; }
    public string? SignatureHash { get; set; }

    // Chẩn đoán ICD-10 mở rộng (TT 06/2026/TT-BYT)
    public string? ICD10ChapterCode { get; set; }
    public string? ICD10ChapterName { get; set; }
    public string? DiseaseStage { get; set; }
    public string? DiagnosisType { get; set; }
    public bool IsEpidemicAlert { get; set; }

    // Liên thông Đơn thuốc điện tử quốc gia (TT 26/2025/TT-BYT)
    public string? NationalPrescriptionCode { get; set; }
    public string? FacilityCode { get; set; }
    public string? FacilityName { get; set; }
    public string? NationalSyncStatus { get; set; }
    public string? NationalTransactionId { get; set; }
    public DateTime? NationalSyncTimestamp { get; set; }
    public string? NationalLookupQR { get; set; }

    // Chứng chỉ & Phạm vi hành nghề Bác sĩ (TT 32/2023/TT-BYT)
    public string? DoctorScopeOfPractice { get; set; }
    public string? DoctorDegreeLevel { get; set; }
    public string? DoctorIssuer { get; set; }
    public bool IsPracticeScopeCompliant { get; set; } = true;

    // Trạng thái cấp phát đơn thuốc tại Nhà thuốc
    public string? PrescriptionDispenseStatus { get; set; }
    public DateTime? PrescriptionDispensedAt { get; set; }
    public string? PrescriptionDispensedBy { get; set; }

    public List<PrescriptionDetailDto> PrescriptionDetails { get; set; } = new();
    public List<ServiceOrderDetailDto> ServiceOrderDetails { get; set; } = new();
}

public class CreateExaminationDto
{
    [Required(ErrorMessage = "Bệnh nhân không được để trống")]
    public Guid PatientId { get; set; }

    [Required(ErrorMessage = "Bác sĩ phụ trách không được để trống")]
    public Guid DoctorId { get; set; }

    [Required(ErrorMessage = "Chuyên khoa không được để trống")]
    public string DepartmentName { get; set; } = "Khoa Nội Tổng Hợp";

    public string Subjective { get; set; } = string.Empty;
    
    // Vitals
    [Range(30, 250, ErrorMessage = "Mạch phải từ 30 đến 250 lần/phút")]
    public int PulseRate { get; set; } = 75;

    [Range(30.0, 45.0, ErrorMessage = "Nhiệt độ phải từ 30.0 đến 45.0 °C")]
    public decimal Temperature { get; set; } = 37.0m;

    public string BloodPressure { get; set; } = "120/80";

    [Range(5, 60, ErrorMessage = "Nhịp thở phải từ 5 đến 60 lần/phút")]
    public int RespiratoryRate { get; set; } = 18;

    [Range(0.5, 500.0, ErrorMessage = "Cân nặng phải hợp lệ")]
    public decimal Weight { get; set; } = 65.0m;

    [Range(20.0, 300.0, ErrorMessage = "Chiều cao phải hợp lệ")]
    public decimal Height { get; set; } = 168.0m;

    public string Assessment { get; set; } = string.Empty;

    [Required(ErrorMessage = "Mã chẩn đoán ICD-10 không được để trống")]
    public string ICD10Code { get; set; } = "J02.9";

    [Required(ErrorMessage = "Tên chẩn đoán không được để trống")]
    public string ICD10Name { get; set; } = "Viêm họng cấp tính";
    public string Plan { get; set; } = string.Empty;
    public string Status { get; set; } = "Hoàn thành";

    // EMR mở rộng
    public string? ReasonForAdmission { get; set; }
    public string? PathologicalProcess { get; set; }
    public string? GeneralExamination { get; set; }
    public string? InitialDiagnosis { get; set; }
    public string? PreliminaryDiagnosis { get; set; }
    public string? DifferentialDiagnosis { get; set; }
    public string? DischargeStatus { get; set; }
    public string? NextTreatmentPlan { get; set; }
    public string? DietaryAdvice { get; set; }
    public string? FollowUpAppointment { get; set; }
    public string? FollowUpAppointmentCode { get; set; }
    public string? PreviousRecordCode { get; set; }
    public string? TreatmentResponse { get; set; }
    public string? SymptomProgress { get; set; }
    public string? DigitalSignature { get; set; }
    public bool IsDigitallySigned { get; set; }
    public DateTime? SignedAt { get; set; }
    public string? DoctorLicenseNumber { get; set; }
    public string? SignatureCertificateSerial { get; set; }
    public string? SignatureHash { get; set; }

    // Chẩn đoán ICD-10 mở rộng (TT 06/2026/TT-BYT)
    public string? ICD10ChapterCode { get; set; }
    public string? ICD10ChapterName { get; set; }
    public string? DiseaseStage { get; set; }
    public string? DiagnosisType { get; set; }
    public bool IsEpidemicAlert { get; set; }

    // Liên thông Đơn thuốc điện tử quốc gia (TT 26/2025/TT-BYT)
    public string? NationalPrescriptionCode { get; set; }
    public string? FacilityCode { get; set; }
    public string? FacilityName { get; set; }
    public string? NationalSyncStatus { get; set; }
    public string? NationalTransactionId { get; set; }
    public DateTime? NationalSyncTimestamp { get; set; }
    public string? NationalLookupQR { get; set; }

    // Chứng chỉ & Phạm vi hành nghề Bác sĩ (TT 32/2023/TT-BYT)
    public string? DoctorScopeOfPractice { get; set; }
    public string? DoctorDegreeLevel { get; set; }
    public string? DoctorIssuer { get; set; }
    public bool IsPracticeScopeCompliant { get; set; } = true;

    // Trạng thái cấp phát đơn thuốc tại Nhà thuốc
    public string? PrescriptionDispenseStatus { get; set; }
    public DateTime? PrescriptionDispensedAt { get; set; }
    public string? PrescriptionDispensedBy { get; set; }

    public List<PrescriptionDetailDto> PrescriptionDetails { get; set; } = new();
    public List<ServiceOrderDetailDto> ServiceOrderDetails { get; set; } = new();
}

public class PrescriptionDetailDto
{
    public Guid? Id { get; set; }
    public string MedicineName { get; set; } = string.Empty;
    public string Unit { get; set; } = "Viên";
    public int Quantity { get; set; }
    public string DosageInstruction { get; set; } = string.Empty;
    public decimal UnitPrice { get; set; }
    public string? NationalDrugCode { get; set; }
    public string? BrandName { get; set; }
    public string? ActiveIngredient { get; set; }
    public string? Concentration { get; set; }
    public string? DosageForm { get; set; }
    public string? AdministrationRoute { get; set; }
    public int? DurationDays { get; set; }
    public string? MorningDose { get; set; }
    public string? NoonDose { get; set; }
    public string? AfternoonDose { get; set; }
    public string? EveningDose { get; set; }
}

public class ServiceOrderDetailDto
{
    public Guid? Id { get; set; }
    public string ServiceName { get; set; } = string.Empty;
    public string ServiceCategory { get; set; } = "Xét nghiệm";
    public decimal Price { get; set; }
    public string? Result { get; set; }
    public string Status { get; set; } = "Đã có kết quả";
}

public class SignExaminationRequestDto
{
    public string? PinCode { get; set; }             // Ma PIN / OTP hoac mat khau xac thuc ky so
    public string? Notes { get; set; }
    // Giữ lại property optional để tương thích backward contract nhưng server sẽ bỏ qua và đọc từ DB
    public string? DoctorLicenseNumber { get; set; }
    public string? CertificateSerial { get; set; }
}

public class SignOtpChallengeDto
{
    public bool Success { get; set; }
    public string ChallengeId { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public int ExpiresInSeconds { get; set; }
    public string? SandboxOtpHint { get; set; }
}

public class DigitalSignatureResultDto
{
    public Guid ExaminationId { get; set; }
    public string ExaminationCode { get; set; } = string.Empty;
    public bool IsDigitallySigned { get; set; }
    public string DigitalSignature { get; set; } = string.Empty;
    public string SignatureHash { get; set; } = string.Empty;
    public DateTime SignedAt { get; set; }
    public string DoctorName { get; set; } = string.Empty;
    public string DoctorLicenseNumber { get; set; } = string.Empty;
    public string CertificateSerial { get; set; } = string.Empty;
    public string CertificateAuthority { get; set; } = "Ban Cơ yếu Chính phủ / Bộ Y Tế SmartCA";
    public string VerificationUrl { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
}

public class VerifySignatureResponseDto
{
    public bool IsValid { get; set; }
    public string ExaminationCode { get; set; } = string.Empty;
    public string PatientName { get; set; } = string.Empty;
    public string DoctorName { get; set; } = string.Empty;
    public string DoctorLicenseNumber { get; set; } = string.Empty;
    public string CertificateSerial { get; set; } = string.Empty;
    public DateTime? SignedAt { get; set; }
    public string SignatureHash { get; set; } = string.Empty;
    public string IntegrityStatus { get; set; } = string.Empty; // Ho so toan ven, chua bi chinh sua
    public string CertificateIssuer { get; set; } = string.Empty;
}

public class UpdateClsResultDto
{
    public Guid ServiceOrderDetailId { get; set; }
    public string Result { get; set; } = string.Empty;
    public string Status { get; set; } = "Đã có kết quả";
}

public class RecordVitalSignsDto
{
    public int? PulseRate { get; set; }
    public decimal? Temperature { get; set; }
    public string? BloodPressure { get; set; }
    public int? RespiratoryRate { get; set; }
    public decimal? Weight { get; set; }
    public decimal? Height { get; set; }
    public int? SpO2 { get; set; }
    public string? TriageNotes { get; set; }
}

public class SyncNationalPrescriptionResultDto
{
    public bool Success { get; set; }
    public Guid ExaminationId { get; set; }
    public string ExaminationCode { get; set; } = string.Empty;
    public string NationalPrescriptionCode { get; set; } = string.Empty;
    public string FacilityCode { get; set; } = "74001";
    public string FacilityName { get; set; } = string.Empty;
    public string NationalSyncStatus { get; set; } = "Synced";
    public string NationalTransactionId { get; set; } = string.Empty;
    public DateTime NationalSyncTimestamp { get; set; }
    public string NationalLookupQR { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
}
