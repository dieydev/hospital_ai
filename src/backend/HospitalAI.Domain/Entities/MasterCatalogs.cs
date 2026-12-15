using System;

namespace HospitalAI.Domain.Entities;

/// <summary>
/// Danh mục thuốc thống nhất toàn viện (SQL Server: dbo.DanhMucThuoc)
/// Chuẩn hóa mã thuốc, hoạt chất, đơn giá niêm yết và tỷ lệ thanh toán BHYT theo Thông tư 37/2024/TT-BYT.
/// </summary>
public class DrugCatalogItem
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string DrugCode { get; set; } = string.Empty;
    public string NationalDrugCode { get; set; } = string.Empty;
    public string? RegistrationNumber { get; set; }
    public string Name { get; set; } = string.Empty;
    public string ActiveIngredient { get; set; } = string.Empty;
    public string Concentration { get; set; } = string.Empty;
    public string Unit { get; set; } = "Viên";
    public string DosageForm { get; set; } = "Viên nén";
    public string AdministrationRoute { get; set; } = "Uống";
    public string Category { get; set; } = string.Empty;
    public int StockQuantity { get; set; }
    public int MinThreshold { get; set; } = 100;
    public decimal UnitPrice { get; set; }
    public string Manufacturer { get; set; } = string.Empty;
    public string OriginCountry { get; set; } = "Việt Nam";
    public string LotNumber { get; set; } = string.Empty;
    public string ExpiryDate { get; set; } = string.Empty;
    public string? Packaging { get; set; }
    public bool PrescriptionRequired { get; set; } = true;
    public bool IsBhytCovered { get; set; } = true;
    public decimal BhytCoveredRate { get; set; } = 1.00m;
    public string? StandardDosage { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Danh mục dịch vụ khám bệnh và cận lâm sàng chuẩn hóa (SQL Server: dbo.DanhMucDichVuYTe)
/// Tham chiếu Thông tư 22/2023/TT-BYT và Thông tư 21/2024/TT-BYT.
/// </summary>
public class MedicalServiceCatalogItem
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string ServiceCode { get; set; } = string.Empty;
    public string ServiceName { get; set; } = string.Empty;
    public string Category { get; set; } = "Xét nghiệm";
    public string DepartmentName { get; set; } = "Khoa Khám Bệnh";
    public decimal UnitPrice { get; set; }
    public decimal BhytPrice { get; set; }
    public bool IsBhytCovered { get; set; } = true;
    public string Unit { get; set; } = "Lần";
    public string? ExecutionRoom { get; set; }
    public string? PreparationNotes { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
