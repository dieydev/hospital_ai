using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

namespace HospitalAI.Application.DTOs;

public class PrescribedMedicineInputDto
{
    [Required(ErrorMessage = "Tên thuốc không được để trống.")]
    [StringLength(150, MinimumLength = 1, ErrorMessage = "Tên thuốc tối đa 150 ký tự.")]
    public string MedicineName { get; set; } = string.Empty;

    [StringLength(150, ErrorMessage = "Tên hoạt chất tối đa 150 ký tự.")]
    public string? ActiveIngredient { get; set; }

    [StringLength(100, ErrorMessage = "Liều dùng tối đa 100 ký tự.")]
    public string? Dosage { get; set; }

    [StringLength(30, ErrorMessage = "Đơn vị tối đa 30 ký tự.")]
    public string? Unit { get; set; }
}

public class CheckDrugInteractionsRequestDto
{
    [Required]
    [MinLength(1, ErrorMessage = "Vui lòng cung cấp ít nhất một loại thuốc.")]
    [MaxLength(30, ErrorMessage = "Tối đa 30 thuốc mỗi lượt kiểm tra.")]
    public List<PrescribedMedicineInputDto> Medicines { get; set; } = new();

    [StringLength(500, ErrorMessage = "Thông tin dị ứng tối đa 500 ký tự.")]
    public string? PatientAllergies { get; set; } // Penicillin, Aspirin... (đã khử PII trước khi gửi AI)

    [StringLength(500, ErrorMessage = "Thông tin bệnh nền tối đa 500 ký tự.")]
    public string? PatientConditions { get; set; } // Suy thận, suy gan, viêm loét dạ dày, thai kỳ...
}

public class DrugInteractionPairDto
{
    public string DrugA { get; set; } = string.Empty;
    public string DrugB { get; set; } = string.Empty;
    public string Severity { get; set; } = "MODERATE"; // CONTRAINDICATED (Chống chỉ định), HIGH (Nguy hiểm), MODERATE (Thận trọng), MINOR (Nhẹ)
    public string Mechanism { get; set; } = string.Empty; // Cơ chế tương tác
    public string ClinicalEffect { get; set; } = string.Empty; // Hậu quả lâm sàng
    public string ManagementAdvice { get; set; } = string.Empty; // Hướng xử trí đề xuất
    public string Source { get; set; } = "Quy tắc Dược thư Quốc gia"; // Nguồn căn cứ rõ ràng
}

public class CheckDrugInteractionsResponseDto
{
    public string OverallRisk { get; set; } = "SAFE"; // SAFE, CAUTION, HIGH_RISK, CONTRAINDICATED
    public int RiskScore { get; set; } = 1; // 1-5
    public string SummaryAdvice { get; set; } = string.Empty;
    public List<DrugInteractionPairDto> Interactions { get; set; } = new();
    public List<string> AlternativeSuggestions { get; set; } = new();
    public string ModelUsed { get; set; } = string.Empty;
    public int LatencyMs { get; set; }
    public bool Success { get; set; } = true;
}
