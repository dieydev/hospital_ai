using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace HospitalAI.Infrastructure.Services;

/// <summary>
/// Bộ chuẩn hóa thông tin cơ sở khám chữa bệnh thống nhất toàn hệ thống tại Bình Dương.
/// </summary>
public static class HospitalIdentityDefaults
{
    public const string FacilityCode = "74001";
    public const string FacilityName = "Bệnh viện Đa khoa D-Medical Bình Dương";
    public const string ShortName = "D-Medical Bình Dương";
    public const string Address = "Số 01 Đường Lê Lợi, Phường Phú Cường, TP. Thủ Dầu Một, Tỉnh Bình Dương";
    public const string Hotline = "1900 6868";
    public const string DeskPhone = "(0274) 3822 999";
    public const string EmergencyHotline = "1900 8888";
    public const string WebsiteUrl = "https://dmedical.site";
    public const string LicenseIssuer = "Sở Y tế Tỉnh Bình Dương";
}

/// <summary>
/// Tính toán mức hưởng BHYT theo Quyết định 1351/QĐ-BHXH và Luật BHYT sửa đổi 51/2024/QH15.
/// </summary>
public static partial class BhytPolicyHelper
{
    private static readonly HashSet<string> FullCoverageObjectPrefixes = new(StringComparer.OrdinalIgnoreCase)
    {
        "CC", "TE", "CK", "CB", "KC", "HN", "DT", "DK", "XD", "BT", "PV"
    };

    private static readonly HashSet<string> NinetyFivePercentObjectPrefixes = new(StringComparer.OrdinalIgnoreCase)
    {
        "HT", "TC", "CN"
    };

    [GeneratedRegex(@"^([A-Z]{2})([1-5])(\d{12})$")]
    private static partial Regex Standard15CharCardRegex();

    [GeneratedRegex(@"^\d{10}$")]
    private static partial Regex SocialInsurance10DigitRegex();

    public sealed record BhytBillSplit(
        decimal GrossTotal,
        decimal BhytEligibleGross,
        decimal BhytCoveredAmount,
        decimal PatientPayableAmount,
        decimal EffectiveRate,
        string SummaryNote);

    public static string NormalizeCardNumber(string? cardNumber)
    {
        if (string.IsNullOrWhiteSpace(cardNumber))
        {
            return string.Empty;
        }
        return Regex.Replace(cardNumber.Trim().ToUpperInvariant(), @"[\s\-]+", "");
    }

    public static decimal ResolveBhytCoverageRate(string? cardNumber)
    {
        var normalized = NormalizeCardNumber(cardNumber);
        if (string.IsNullOrWhiteSpace(normalized))
        {
            return 0m;
        }

        var match15 = Standard15CharCardRegex().Match(normalized);
        if (match15.Success)
        {
            var benefitDigit = match15.Groups[2].Value[0];
            return benefitDigit switch
            {
                '1' or '2' or '5' => 1.00m,
                '3' => 0.95m,
                '4' => 0.80m,
                _ => 0.80m
            };
        }

        // Hỗ trợ định dạng rút gọn đã được lưu trong một số dữ liệu thử nghiệm (ví dụ DN40101234567 hoặc TE4...)
        if (normalized.Length >= 3 && char.IsLetter(normalized[0]) && char.IsLetter(normalized[1]))
        {
            var prefix = normalized[..2];
            var digit = normalized[2];
            if (digit is >= '1' and <= '5')
            {
                return digit switch
                {
                    '1' or '2' or '5' => 1.00m,
                    '3' => 0.95m,
                    '4' => 0.80m,
                    _ => 0.80m
                };
            }

            if (FullCoverageObjectPrefixes.Contains(prefix))
            {
                return 1.00m;
            }
            if (NinetyFivePercentObjectPrefixes.Contains(prefix))
            {
                return 0.95m;
            }
            return 0.80m;
        }

        // Mã số BHXH 10 chữ số mới (VssID) mặc định mức phổ thông 80% khi chưa tra cứu Cổng Giám định
        if (SocialInsurance10DigitRegex().IsMatch(normalized))
        {
            return 0.80m;
        }

        return 0m;
    }

    public static string ResolveBenefitLabel(string? cardNumber)
    {
        var rate = ResolveBhytCoverageRate(cardNumber);
        if (rate <= 0m) return "Không có BHYT";
        return $"BHYT chi trả {(int)(rate * 100)}% (QĐ 1351/QĐ-BHXH)";
    }

    public static BhytBillSplit CalculateBillSplit(
        string? cardNumber,
        IEnumerable<(decimal TotalPrice, decimal BhytItemRate)> items)
    {
        var list = items?.ToList() ?? new List<(decimal TotalPrice, decimal BhytItemRate)>();
        var grossTotal = list.Sum(i => Math.Max(0m, i.TotalPrice));
        var cardRate = ResolveBhytCoverageRate(cardNumber);

        if (grossTotal <= 0m || cardRate <= 0m)
        {
            return new BhytBillSplit(grossTotal, 0m, 0m, grossTotal, 0m, string.Empty);
        }

        decimal bhytEligibleGross = 0m;
        decimal bhytCoveredRaw = 0m;

        foreach (var (price, itemRate) in list)
        {
            var cleanPrice = Math.Max(0m, price);
            var boundedItemRate = Math.Clamp(itemRate, 0m, 1.00m);
            if (boundedItemRate > 0m && cleanPrice > 0m)
            {
                bhytEligibleGross += cleanPrice * boundedItemRate;
                bhytCoveredRaw += cleanPrice * boundedItemRate * cardRate;
            }
        }

        var bhytCover = decimal.Round(bhytCoveredRaw, 0, MidpointRounding.AwayFromZero);
        var payable = Math.Max(0m, grossTotal - bhytCover);
        var effectiveRatePercent = (int)decimal.Round(cardRate * 100m, 0, MidpointRounding.AwayFromZero);

        var summary = bhytCover > 0m
            ? (bhytEligibleGross < grossTotal
                ? $"Tổng gốc {grossTotal:N0}đ (Trong DM BHYT {bhytEligibleGross:N0}đ) | BHYT chi trả {effectiveRatePercent}% ({bhytCover:N0}đ) | Bệnh nhân trả {payable:N0}đ"
                : $"Tổng gốc {grossTotal:N0}đ | BHYT chi trả {effectiveRatePercent}% ({bhytCover:N0}đ) | Bệnh nhân đồng chi trả {payable:N0}đ")
            : $"Tổng gốc {grossTotal:N0}đ | Danh mục ngoài BHYT (Thông tư 37/2024/TT-BYT) | Bệnh nhân tự chi trả {payable:N0}đ";

        return new BhytBillSplit(grossTotal, bhytEligibleGross, bhytCover, payable, cardRate, summary);
    }
}
