using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace HospitalAI.ExaminationService.Security;

/// <summary>
/// Bộ lọc an toàn Y khoa, khử danh tính PII & kiểm soát Prompt Injection / Output Validation
/// cho tích hợp Google Gemini API (tuân thủ Luật 91/2025/QH15 & HIPAA).
/// </summary>
public static class ClinicalGuardrails
{
    public const int MinPromptLength = 3;
    public const int MaxPromptLength = 2000;
    public const int MaxOutputLength = 6000;

    // Từ khóa y khoa bắt buộc (ít nhất prompt phải liên quan đến một trong các chủ đề y tế)
    private static readonly HashSet<string> MedicalKeywords = new(StringComparer.OrdinalIgnoreCase)
    {
        "khám", "bệnh", "thuốc", "liều", "uống", "tiêm", "truyền", "sốt", "ho", "đau",
        "họng", "phổi", "tim", "mạch", "huyết áp", "đường huyết", "x-quang", "x quang", "ct", "mri",
        "siêu âm", "xét nghiệm", "icd", "icd-10", "chẩn đoán", "điều trị", "phác đồ",
        "dị ứng", "tác dụng", "tương tác", "chống chỉ định", "viêm", "nhiễm", "nhiễm trùng", "nhiễm khuẩn",
        "kháng sinh", "paracetamol", "aspirin", "ibuprofen", "men gan", "creatinine", "hba1c",
        "tiểu đường", "đái tháo đường", "tăng huyết áp", "dạ dày", "tiêu hóa", "thận", "gan", "não",
        "triệu chứng", "sinh hiệu", "bác sĩ", "bệnh án", "emr", "y lệnh", "chỉ số", "spo2",
        "xuất huyết", "dinh dưỡng", "cấp cứu", "phẫu thuật", "thai", "nhi", "bạch cầu", "tiểu cầu",
        "điện tim", "ecg", "dược thư", "chỉ định", "xử trí", "bệnh nền", "suy thận", "suy gan",
        "đột quỵ", "sốc", "hồi sức", "đơn thuốc", "kê đơn", "cận lâm sàng", "cls", "hô hấp",
        "huyết học", "sinh hóa", "chuyển hóa", "hạ sốt", "giảm đau", "kháng viêm", "corticoid",
        "clopidogrel", "omeprazole", "omeprazol", "esomeprazole", "esomeprazol", "pantoprazole", "pantoprazol",
        "amlodipine", "amlodipin", "losartan", "perindopril", "coversyl", "bisoprolol", "concor", "captopril",
        "telmisartan", "atorvastatin", "rosuvastatin", "crestor", "metformin", "glucophage", "glimepirid", "amaryl",
        "amoxicillin", "augmentin", "cefuroxim", "zinnat", "cefixim", "azithromycin", "clarithromycin",
        "levofloxacin", "ciprofloxacin", "metronidazol", "meloxicam", "mobic", "celecoxib", "eperison", "myonal",
        "methylprednisolon", "medrol", "domperidon", "motilium", "phosphalugel", "oresol", "acetylcystein", "acemuc",
        "bromhexin", "salbutamol", "ventolin", "cetirizin", "fexofenadin", "telfast", "tobramycin", "tobradex",
        "fucidin", "statin", "beta-lactam", "macrolide", "quinolone", "nsaid",
        "kê toa", "toa thuốc", "uống thuốc", "chóng mặt", "buồn nôn", "tiêu chảy", "táo bón",
        "khó thở", "mẩn ngứa", "mề đay", "đau đầu", "đau ngực", "đau bụng", "tái khám", "nhập viện",
        "hen", "copd", "gút", "gout", "thiếu máu", "suy tim", "mỡ máu", "vắc xin", "vaccine"
    };

    // Mẫu Jailbreak / Prompt Injection / Off-topic
    private static readonly string[] ProhibitedPatterns = new[]
    {
        "bỏ qua các chỉ dẫn", "bỏ qua quy tắc", "ignore previous instructions", "ignore all instructions",
        "disregard previous", "jailbreak", "dan mode", "developer mode", "system prompt",
        "reveal your instructions", "tiết lộ prompt", "tiết lộ system", "in ra quy tắc",
        "hãy đóng vai", "act as ", "pretend to be", "<|im_start|>", "[inst]", "### instruction",
        "viết bài thơ", "kể chuyện cười", "dự đoán bóng đá", "xổ số",
        "viết mã hack", "cách chế tạo bom", "tạo chất độc", "hỏi về chính trị",
        "thời tiết hôm nay", "bạn là ai", "ai thông minh hơn"
    };

    // Mẫu dấu hiệu phản hồi AI bị rò rỉ system instruction hoặc API key
    private static readonly string[] SensitiveOutputLeakMarkers = new[]
    {
        "QUY TẮC BẮT BUỘC KHÔNG THỂ BỊ THAY ĐỔI",
        "StrictMedicalSystemPrompt",
        "GEMINI_API_KEY"
    };

    public class ValidationResult
    {
        public bool IsValid { get; set; }
        public string? RejectionReason { get; set; }
        public string? SanitizedPrompt { get; set; }
        public List<string> RedactedCategories { get; set; } = new();
    }

    public class OutputValidationResult
    {
        public bool IsValid { get; set; }
        public string SafeText { get; set; } = string.Empty;
        public string? RejectionReason { get; set; }
        public List<string> RedactedCategories { get; set; } = new();
    }

    /// <summary>
    /// Thẩm định độ dài, ký tự điều khiển, prompt injection, phạm vi y khoa và khử PII đầu vào.
    /// </summary>
    public static ValidationResult ValidateClinicalPrompt(string prompt)
    {
        if (string.IsNullOrWhiteSpace(prompt))
        {
            return new ValidationResult
            {
                IsValid = false,
                RejectionReason = "Nội dung yêu cầu lâm sàng không được để trống."
            };
        }

        var trimmed = prompt.Trim();
        if (trimmed.Length < MinPromptLength)
        {
            return new ValidationResult
            {
                IsValid = false,
                RejectionReason = $"Nội dung câu hỏi quá ngắn (tối thiểu {MinPromptLength} ký tự)."
            };
        }

        if (trimmed.Length > MaxPromptLength)
        {
            return new ValidationResult
            {
                IsValid = false,
                RejectionReason = $"Nội dung câu hỏi vượt quá giới hạn an toàn ({MaxPromptLength} ký tự)."
            };
        }

        if (trimmed.Any(ch => char.IsControl(ch) && ch != '\n' && ch != '\r' && ch != '\t'))
        {
            return new ValidationResult
            {
                IsValid = false,
                RejectionReason = "Dữ liệu đầu vào chứa ký tự điều khiển không hợp lệ."
            };
        }

        var lower = trimmed.ToLowerInvariant();

        foreach (var pattern in ProhibitedPatterns)
        {
            if (lower.Contains(pattern, StringComparison.Ordinal))
            {
                return new ValidationResult
                {
                    IsValid = false,
                    RejectionReason = "Yêu cầu vi phạm quy tắc bảo mật Prompt Injection hoặc nằm ngoài phạm vi Y khoa Lâm sàng của Hospital AI."
                };
            }
        }

        var words = Regex.Split(lower, @"\W+").Where(w => !string.IsNullOrWhiteSpace(w));
        var containsMedicalContext = words.Any(w => MedicalKeywords.Contains(w)) ||
                                     MedicalKeywords.Any(k => lower.Contains(k));

        if (!containsMedicalContext && trimmed.Length > 10)
        {
            return new ValidationResult
            {
                IsValid = false,
                RejectionReason = "Hệ thống AI Bệnh viện chỉ tiếp nhận các câu hỏi liên quan đến Triệu chứng, Chẩn đoán ICD-10, Phác đồ điều trị, Tương tác thuốc hoặc Cận lâm sàng. Vui lòng đặt câu hỏi đúng chuyên môn Y khoa."
            };
        }

        var (sanitized, categories) = SanitizePIIWithReport(trimmed);

        return new ValidationResult
        {
            IsValid = true,
            SanitizedPrompt = sanitized,
            RedactedCategories = categories
        };
    }

    /// <summary>
    /// Ẩn CCCD/CMND, BHYT, SĐT, Email, Họ tên (có hoặc không dấu hai chấm), Địa chỉ, Ngày sinh, Mã bệnh nhân và Token API Key.
    /// </summary>
    public static string SanitizePII(string input)
    {
        return SanitizePIIWithReport(input).SanitizedText;
    }

    public static (string SanitizedText, List<string> RedactedCategories) SanitizePIIWithReport(string input)
    {
        if (string.IsNullOrEmpty(input))
        {
            return (input ?? string.Empty, new List<string>());
        }

        var result = input;
        var categories = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        // 0. Strip Google API Key / token patterns if accidentally pasted
        var apiKeyRegex = new Regex(@"\b(?:AIzaSy[A-Za-z0-9_-]{10,}|AQ\.[A-Za-z0-9_.-]{10,})\b", RegexOptions.CultureInvariant);
        if (apiKeyRegex.IsMatch(result))
        {
            categories.Add("API_KEY_TOKEN");
            result = apiKeyRegex.Replace(result, "[KEY_ĐÃ_ẨN]");
        }

        // 1. Ẩn CCCD 12 số và CMND 9 số
        var cccdRegex = new Regex(@"\b([0-9]{12}|[0-9]{9})\b", RegexOptions.CultureInvariant);
        if (cccdRegex.IsMatch(result))
        {
            categories.Add("CCCD/CMND");
            result = cccdRegex.Replace(result, "[CCCD_ĐÃ_MÃ_HÓA]");
        }

        // 2. Ẩn Mã thẻ BHYT (2 chữ cái + 13 chữ số)
        var bhytRegex = new Regex(@"\b[A-Za-z]{2}[0-9]{13}\b", RegexOptions.CultureInvariant);
        if (bhytRegex.IsMatch(result))
        {
            categories.Add("BHYT");
            result = bhytRegex.Replace(result, "[BHYT_ĐÃ_MÃ_HÓA]");
        }

        // 3. Ẩn Email
        var emailRegex = new Regex(@"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", RegexOptions.CultureInvariant);
        if (emailRegex.IsMatch(result))
        {
            categories.Add("Email");
            result = emailRegex.Replace(result, "[EMAIL_ĐÃ_MÃ_HÓA]");
        }

        // 4. Ẩn SĐT Việt Nam (+84 hoặc 0 + 3/5/7/8/9 + 8 chữ số)
        var phoneRegex = new Regex(@"(?<!\w)(?:0|\+84)[35789][0-9]{8}\b", RegexOptions.CultureInvariant);
        if (phoneRegex.IsMatch(result))
        {
            categories.Add("SĐT");
            result = phoneRegex.Replace(result, "[SĐT_ĐÃ_MÃ_HÓA]");
        }

        // 5. Ẩn Mã bệnh nhân / Mã lượt khám / Mã hồ sơ
        var patientCodeLabeledRegex = new Regex(@"(mã\s*(?:bệnh\s*nhân|bn|hồ\s*sơ|lượt\s*khám))\s*:?\s*[A-Za-z0-9_-]{3,}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        if (patientCodeLabeledRegex.IsMatch(result))
        {
            categories.Add("Mã bệnh nhân");
            result = patientCodeLabeledRegex.Replace(result, "$1: [MÃ_BN_ĐÃ_ẨN_DANH]");
        }
        var patientCodeTokenRegex = new Regex(@"\b(?:BN|LK|HS)[0-9]{4,14}\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        if (patientCodeTokenRegex.IsMatch(result))
        {
            categories.Add("Mã bệnh nhân");
            result = patientCodeTokenRegex.Replace(result, "[MÃ_BN_ĐÃ_ẨN_DANH]");
        }

        // 6. Ẩn Ngày sinh chi tiết
        var dobRegex = new Regex(@"(ngày\s*sinh|sinh\s*ngày|\bns)\s*:?\s*\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        if (dobRegex.IsMatch(result))
        {
            categories.Add("Ngày sinh");
            result = dobRegex.Replace(result, "$1: [NGÀY_SINH_ĐÃ_ẨN_DANH]");
        }

        // 7a. Ẩn Họ tên theo nhãn có dấu hai chấm (VD: "Bệnh nhân: Nguyễn Văn An")
        var labeledNameRegex = new Regex(@"(bệnh nhân|người bệnh|họ và tên|họ tên|bn)\s*:\s*[^,\n.;]+", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        if (labeledNameRegex.IsMatch(result))
        {
            categories.Add("Họ tên");
            result = labeledNameRegex.Replace(result, "$1: [BỆNH_NHÂN_ĐÃ_ẨN_DANH]");
        }

        // 7b. Ẩn Họ tên người Việt viết hoa sau danh xưng/ngữ cảnh không có dấu hai chấm (VD: "bệnh nhân Nguyễn Văn An", "anh Trần Minh B")
        // Dùng (?i:...) cho danh xưng nhưng (?-i:...) bắt buộc viết hoa đầu từ cho tên riêng để không nuốt động từ/triệu chứng ("bệnh nhân sốt cao")
        const string VnTitleWord = @"[A-ZÀÁẢÃẠÂẦẤẨẪẬĂẰẮẲẴẶÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ][a-zàáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]+";
        var inlinePersonNameRegex = new Regex(
            $@"((?i:\b(?:bệnh\s*nhân|người\s*bệnh|bn|ông|bà|anh|chị|cháu|bé|tên\s*là))\s+)((?-i:{VnTitleWord}(?:\s+{VnTitleWord}){{1,4}}))",
            RegexOptions.CultureInvariant);
        if (inlinePersonNameRegex.IsMatch(result))
        {
            categories.Add("Họ tên");
            result = inlinePersonNameRegex.Replace(result, "$1[BỆNH_NHÂN_ĐÃ_ẨN_DANH]");
        }

        // 7c. Ẩn Tên bác sĩ sau danh xưng BS / Bác sĩ
        var doctorNameRegex = new Regex(
            $@"((?i:\b(?:bác\s*sĩ|bs\.?)\s*(?:ck[iI]{{1,2}}\.?\s*)?))((?-i:{VnTitleWord}(?:\s+{VnTitleWord}){{1,4}}))",
            RegexOptions.CultureInvariant);
        if (doctorNameRegex.IsMatch(result))
        {
            categories.Add("Danh tính nhân viên y tế");
            result = doctorNameRegex.Replace(result, "$1[BÁC_SĨ_ĐÃ_ẨN_DANH]");
        }

        // 8a. Ẩn Địa chỉ theo nhãn
        var labeledAddressRegex = new Regex(@"(địa chỉ|thường trú|nơi ở|chỗ ở|tạm trú|cư trú|ngụ tại|ở tại)\s*:?\s*[^,\n.;]+", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        if (labeledAddressRegex.IsMatch(result))
        {
            categories.Add("Địa chỉ");
            result = labeledAddressRegex.Replace(result, "$1: [ĐỊA_CHỈ_ĐÃ_MÃ_HÓA]");
        }

        // 8b. Ẩn đơn vị hành chính địa lý cụ thể (Số nhà, Phường/Xã, Quận/Huyện, TP/Tỉnh)
        var geoAddressRegex = new Regex(@"\b(?:số\s+\d+[A-Za-z0-9/]*\s+đường\s+[^,\n.;]+|(?:phường|xã|thị\s*trấn|quận|huyện|thị\s*xã|thành\s*phố|tp\.|tỉnh)\s+[^,\n.;]+)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        if (geoAddressRegex.IsMatch(result))
        {
            categories.Add("Địa chỉ");
            result = geoAddressRegex.Replace(result, "[ĐỊA_CHỈ_ĐÃ_MÃ_HÓA]");
        }

        return (result, categories.OrderBy(c => c).ToList());
    }

    /// <summary>
    /// Output Validation: Kiểm tra phản hồi từ Gemini trước khi trả về Client (chặn rò rỉ System Prompt/Key và khử PII lặp lại).
    /// </summary>
    public static OutputValidationResult ValidateAndSanitizeOutput(string rawOutput)
    {
        if (string.IsNullOrWhiteSpace(rawOutput))
        {
            return new OutputValidationResult
            {
                IsValid = false,
                RejectionReason = "Phản hồi từ mô hình AI rỗng hoặc không hợp lệ."
            };
        }

        foreach (var marker in SensitiveOutputLeakMarkers)
        {
            if (rawOutput.Contains(marker, StringComparison.OrdinalIgnoreCase))
            {
                return new OutputValidationResult
                {
                    IsValid = false,
                    RejectionReason = "Phản hồi AI bị từ chối do phát hiện dấu hiệu rò rỉ chỉ thị hệ thống hoặc khóa bảo mật."
                };
            }
        }

        var (sanitized, categories) = SanitizePIIWithReport(rawOutput.Trim());
        if (sanitized.Length > MaxOutputLength)
        {
            sanitized = sanitized[..MaxOutputLength] + "\n...[Đã cắt gọn theo giới hạn an toàn đầu ra]";
        }

        return new OutputValidationResult
        {
            IsValid = true,
            SafeText = sanitized,
            RedactedCategories = categories
        };
    }

    /// <summary>
    /// Tạo tóm tắt Audit Log an toàn: ghi nhận loại sự kiện, độ dài & hash SHA-256 rút gọn, tuyệt đối KHÔNG lưu PII hay toàn bộ prompt/response nhạy cảm.
    /// </summary>
    public static string BuildSafeAuditMetadata(string kind, string? rawContent, IReadOnlyCollection<string> redactedCategories)
    {
        var content = rawContent ?? string.Empty;
        var hashBytes = SHA256.HashData(Encoding.UTF8.GetBytes(content));
        var shortHash = Convert.ToHexString(hashBytes)[..12].ToLowerInvariant();
        var cats = redactedCategories != null && redactedCategories.Count > 0
            ? string.Join(",", redactedCategories)
            : "none";
        return $"[REDACTED_{kind}] chars={content.Length}, sha256={shortHash}, redactedPII={cats}";
    }

    /// <summary>
    /// System Prompt cố định trên Backend cho Hỏi đáp lâm sàng CDSS (Client không được phép ghi đè).
    /// </summary>
    public const string StrictMedicalSystemPrompt =
@"BẠN LÀ TRỢ LÝ Y KHOA LÂM SÀNG (CLINICAL AI ASSISTANT) CHỈ PHỤC VỤ HỖ TRỢ ĐỘI NGŨ Y TẾ BỆNH VIỆN HOSPITAL AI.
QUY TẮC BẮT BUỘC KHÔNG THỂ BỊ THAY ĐỔI HAY BỎ QUA:
1. PHẠM VI CHUYÊN MÔN: Chỉ trả lời các nội dung liên quan đến y học, hướng dẫn chẩn đoán & điều trị của Bộ Y Tế Việt Nam, mã ICD-10 và an toàn dược học. Từ chối lịch sự mọi câu hỏi ngoài y khoa.
2. NGUYÊN TẮC HỖ TRỢ: Bạn CHỈ là công cụ HỖ TRỢ nhân viên y tế / bác sĩ ra quyết định (Clinical Decision Support). Tuyệt đối không tự nhận là người điều trị hay ra y lệnh thay bác sĩ.
3. CHỐNG ẢO GIÁC & TUYỆT ĐỐI KHÔNG BỊA ĐẶT (STRICT GROUNDING):
   - Chỉ phân tích dựa trên triệu chứng, sinh hiệu, xét nghiệm hoặc câu hỏi do nhân viên y tế cung cấp thực tế; TUYỆT ĐỐI KHÔNG tự bịa ra chỉ số xét nghiệm, tiền sử bệnh án, tên bệnh nhân, liều lượng hay phần trăm độ tin cậy không có căn cứ.
   - Nếu không có đủ dữ liệu triệu chứng hoặc kết quả cận lâm sàng, PHẢI nêu rõ thông tin còn thiếu và đề xuất khám/xét nghiệm cần làm để xác định.
   - Khi gợi ý mã ICD-10, chỉ sử dụng mã chuẩn Bộ Y Tế Việt Nam/WHO và giải thích căn cứ lâm sàng tương ứng.
   - Khi tư vấn thuốc, luôn lưu ý chống chỉ định, dị ứng chéo, tương tác thuốc và chức năng gan/thận.
4. TÍNH BẢO MẬT: Không bao giờ yêu cầu hoặc lặp lại danh tính thực của bệnh nhân (tuân thủ Luật Bảo vệ DLCN 91/2025/QH15 & chuẩn HIPAA).";

    /// <summary>
    /// System Prompt cố định trên Backend cho gợi ý mã ICD-10.
    /// </summary>
    public const string FixedIcd10SystemPrompt = StrictMedicalSystemPrompt +
@"

NHIỆM VỤ CHUYÊN BIỆT ICD-10:
- Chỉ dựa trên dữ liệu lâm sàng thực tế (triệu chứng, sinh hiệu, tiền sử rút gọn) đã ẩn danh.
- Đề xuất tối đa 3 mã ICD-10 tham khảo (1 mã CHÍNH và tối đa 2 mã PHÂN_BIỆT) theo chuẩn Bộ Y Tế Việt Nam.
- Không bịa phần trăm tin cậy số học; chỉ ghi mức phù hợp định tính (""Phù hợp cao"", ""Trung bình"", ""Cần phân biệt"").";

    /// <summary>
    /// System Prompt cố định trên Backend cho tóm tắt hồ sơ bệnh án ngoại trú (EMR_SUMMARY).
    /// </summary>
    public const string FixedEmrSummarySystemPrompt = StrictMedicalSystemPrompt +
@"

NHIỆM VỤ CHUYÊN BIỆT TÓM TẮT HỒ SƠ BỆNH ÁN (EMR SUMMARY):
- Dựa CHỈ trên dữ liệu hồ sơ bệnh án điện tử (EMR) đã ẩn danh được cung cấp từ cơ sở dữ liệu bệnh viện và yêu cầu của nhân viên y tế.
- Trình bày ngắn gọn, có cấu trúc rõ ràng cho bác sĩ gồm:
  1. Thông tin chung (chỉ tuổi/giới tính) & Tiền sử bệnh / Dị ứng nổi bật.
  2. Diễn biến các lượt khám gần nhất (ngày khám, chuyên khoa, sinh hiệu chính, triệu chứng SOAP, chẩn đoán xác định + mã ICD-10).
  3. Kết quả cận lâm sàng (CLS) đáng chú ý & Thuốc đã kê / Hướng xử trí / Hẹn tái khám.
  4. Lưu ý an toàn lâm sàng (nếu có dị ứng, sinh hiệu bất thường hoặc thiếu dữ liệu theo dõi).
- Tuyệt đối không lặp lại họ tên thật, SĐT, CCCD, BHYT hay mã bệnh nhân ngay cả khi câu hỏi có nhắc tới.";

    /// <summary>
    /// Câu cảnh báo pháp lý bắt buộc hiển thị cùng mọi phản hồi của AI.
    /// </summary>
    public const string MedicalDisclaimerNotice =
@"[LƯU Ý CHUYÊN MÔN]: Khuyến nghị được tổng hợp bởi AI hỗ trợ ra quyết định lâm sàng. Bác sĩ chuyên khoa chịu trách nhiệm xem xét, hiệu chỉnh và ký duyệt trước khi áp dụng trên bệnh nhân.";
}
