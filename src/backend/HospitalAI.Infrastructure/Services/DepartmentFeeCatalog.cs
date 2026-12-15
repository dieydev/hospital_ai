using System;

namespace HospitalAI.Infrastructure.Services;

/// <summary>
/// Bảng giá khám chuyên khoa thống nhất phía máy chủ (đồng bộ danh mục bệnh viện)
/// và quy tắc xác định lượt khám nào được định giá trước khi qua Nhân viên Sàng lọc (Cách 1).
/// </summary>
public static class DepartmentFeeCatalog
{
    public const decimal DefaultExaminationFee = 2000m;

    public static decimal ResolveDepartmentFee(string? departmentName)
    {
        if (string.IsNullOrWhiteSpace(departmentName))
        {
            return DefaultExaminationFee;
        }

        var normalized = departmentName.Trim();

        if (normalized.Contains("Tim Mạch", StringComparison.OrdinalIgnoreCase) ||
            normalized.Contains("Cấp Cứu", StringComparison.OrdinalIgnoreCase))
            return 3000m;
        if (normalized.Contains("Tiêu Hóa", StringComparison.OrdinalIgnoreCase) ||
            normalized.Contains("Gan Mật", StringComparison.OrdinalIgnoreCase) ||
            normalized.Contains("Sản", StringComparison.OrdinalIgnoreCase) ||
            normalized.Contains("Ngoại", StringComparison.OrdinalIgnoreCase) ||
            normalized.Contains("Tai Mũi Họng", StringComparison.OrdinalIgnoreCase))
            return 2500m;
        if (normalized.Contains("Nhi", StringComparison.OrdinalIgnoreCase) ||
            normalized.Contains("Răng Hàm Mặt", StringComparison.OrdinalIgnoreCase) ||
            normalized.Contains("Da Liễu", StringComparison.OrdinalIgnoreCase) ||
            normalized.Contains("Mắt", StringComparison.OrdinalIgnoreCase) ||
            normalized.Contains("Nhãn Khoa", StringComparison.OrdinalIgnoreCase) ||
            normalized.Contains("Nội", StringComparison.OrdinalIgnoreCase))
            return 2000m;

        return DefaultExaminationFee;
    }

    /// <summary>
    /// Theo quy định nghiệp vụ: mọi lượt đặt khám trực tuyến đều phải qua Tiếp nhận xác nhận &amp;
    /// Nhân viên Sàng lọc (Triage) phân chuyên khoa chính thức trước khi Backend tính phí và xuất hóa đơn.
    /// Không cho phép bệnh nhân tự chốt khoa/giá khám ngay lúc đặt lịch online.
    /// </summary>
    public static bool IsPreBilledOnlineVisit(string? appointmentType, string? packageName, string? symptomsReason) => false;
}
