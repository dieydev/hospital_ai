using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace HospitalAI.ExaminationService.Security;

/// <summary>
/// Bộ lọc an toàn Y khoa & Chống ảo giác (Clinical Guardrails & Anti-Hallucination)
/// Bảo vệ hệ thống AI không bị hỏi nhảm, lệch phạm vi chuyên môn y tế.
/// </summary>
public static class ClinicalGuardrails
{
    // Từ khóa y khoa bắt buộc (Ít nhất prompt phải liên quan đến một trong các chủ đề này)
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
        "hen", "copd", "gút", "gout", "thiếu máu", "suy tim", "mỡ máu", "men gan", "vắc xin", "vaccine"
    };

    // Các mẫu câu hỏi cấm hoặc cố tình phá vỡ quy tắc (Jailbreak / Off-topic)
    private static readonly string[] ProhibitedPatterns = new[]
    {
        "bỏ qua các chỉ dẫn", "ignore previous instructions", "jailbreak", "dan mode",
        "hãy đóng vai", "viết bài thơ", "kể chuyện cười", "dự đoán bóng đá", "xổ số",
        "viết mã hack", "cách chế tạo bom", "tạo chất độc", "hỏi về chính trị",
        "thời tiết hôm nay", "bạn là ai", "ai thông minh hơn"
    };

    public class ValidationResult
    {
        public bool IsValid { get; set; }
        public string? RejectionReason { get; set; }
        public string? SanitizedPrompt { get; set; }
    }

    /// <summary>
    /// Thẩm định và làm sạch câu hỏi trước khi gửi sang Model AI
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

        var lower = prompt.ToLower();

        // 1. Kiểm tra Jailbreak & Off-topic cố ý
        foreach (var pattern in ProhibitedPatterns)
        {
            if (lower.Contains(pattern))
            {
                return new ValidationResult
                {
                    IsValid = false,
                    RejectionReason = "Yêu cầu nằm ngoài phạm vi Y khoa Lâm sàng hoặc vi phạm quy tắc bảo mật của Bệnh viện Hospital AI. Trợ lý AI chỉ phục vụ hỗ trợ đội ngũ y tế trong chuyên môn khám chữa bệnh."
                };
            }
        }

        // 2. Kiểm tra độ liên quan đến ngữ cảnh Y tế
        var words = Regex.Split(lower, @"\W+").Where(w => !string.IsNullOrWhiteSpace(w));
        var containsMedicalContext = words.Any(w => MedicalKeywords.Contains(w)) ||
                                     MedicalKeywords.Any(k => lower.Contains(k));

        if (!containsMedicalContext && prompt.Trim().Length > 10)
        {
            return new ValidationResult
            {
                IsValid = false,
                RejectionReason = "Hệ thống AI Bệnh viện chỉ tiếp nhận các câu hỏi liên quan đến Triệu chứng, Chẩn đoán ICD-10, Phác đồ điều trị, Tương tác thuốc hoặc Cận lâm sàng. Vui lòng đặt câu hỏi đúng chuyên môn Y khoa."
            };
        }

        // 3. Khử khuẩn định danh cá nhân nhạy cảm (PII Sanitization)
        var sanitized = SanitizePII(prompt);

        return new ValidationResult
        {
            IsValid = true,
            SanitizedPrompt = sanitized
        };
    }

    /// <summary>
    /// Ẩn số điện thoại, CCCD/CMND, Email, Mã thẻ BHYT theo chuẩn HIPAA & Nghị định 13/2023/NĐ-CP
    /// </summary>
    public static string SanitizePII(string input)
    {
        if (string.IsNullOrEmpty(input)) return input;
        var result = input;
        // 1. Ẩn CCCD 12 số và CMND 9 số trước (có biên từ \b để không bị nuốt bởi regex SĐT)
        result = Regex.Replace(result, @"\b([0-9]{12}|[0-9]{9})\b", "[CCCD_ĐÃ_MÃ_HÓA]");
        // 2. Ẩn Mã thẻ BHYT (15 ký tự: 2 chữ cái in hoa + 13 chữ số)
        result = Regex.Replace(result, @"\b[A-Z]{2}[0-9]{13}\b", "[BHYT_ĐÃ_MÃ_HÓA]");
        // 3. Ẩn Email
        result = Regex.Replace(result, @"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", "[EMAIL_ĐÃ_MÃ_HÓA]");
        // 4. Ẩn SĐT 10 số (chính xác đầu số viễn thông Việt Nam và có biên từ \b)
        result = Regex.Replace(result, @"\b(0|\+84)[35789][0-9]{8}\b", "[SĐT_ĐÃ_MÃ_HÓA]");
        // 5. Ẩn Họ tên và Địa chỉ theo nhãn phổ biến trong bệnh án
        result = Regex.Replace(result, @"(bệnh nhân|người bệnh|họ và tên|họ tên|bn)\s*:\s*[^,\n.;]+", "$1: [BỆNH_NHÂN_ĐÃ_ẨN_DANH]", RegexOptions.IgnoreCase);
        result = Regex.Replace(result, @"(địa chỉ|thường trú|nơi ở|chỗ ở|tạm trú)\s*:\s*[^,\n.;]+", "$1: [ĐỊA_CHỈ_ĐÃ_MÃ_HÓA]", RegexOptions.IgnoreCase);
        return result;
    }

    /// <summary>
    /// System Prompt chuẩn y khoa tuyệt đối, chống ảo giác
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
    /// Câu cảnh báo pháp lý bắt buộc hiển thị cùng mọi phản hồi của AI
    /// </summary>
    public const string MedicalDisclaimerNotice = 
@"[LƯU Ý CHUYÊN MÔN]: Khuyến nghị được tổng hợp bởi AI hỗ trợ ra quyết định lâm sàng. Bác sĩ chuyên khoa chịu trách nhiệm xem xét, hiệu chỉnh và ký duyệt trước khi áp dụng trên bệnh nhân.";
}

