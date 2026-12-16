using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using HospitalAI.ExaminationService.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Net.Http;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace HospitalAI.ExaminationService.Controllers;

public class AskClinicalAIRequestDto
{
    public string Prompt { get; set; } = string.Empty;
    public string? SystemPrompt { get; set; }
    public string? PreferredModel { get; set; }
    public string ActionType { get; set; } = "CHAT_ASSISTANT";
}

public class AskClinicalAIResponseDto
{
    public string Text { get; set; } = string.Empty;
    public string ModelUsed { get; set; } = string.Empty;
    public List<string> Sources { get; set; } = new();
    public int LatencyMs { get; set; }
    public bool Success { get; set; }
}

[ApiController]
[Route("api/ai")]
[Authorize(Roles = "Doctor,Nurse,Triage,Pharmacy,Admin")]
public class ClinicalAIController : ControllerBase
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;
    private readonly IAILogService _aiLogService;
    private readonly ILogger<ClinicalAIController> _logger;

    private static readonly string[] ModelsCascade = new[]
    {
        "gemini-3.5-flash-lite",
        "gemini-3-flash-preview",
        "gemini-3.1-flash-lite-preview",
        "gemini-flash-lite-latest",
        "gemini-flash-latest",
        "gemini-2.5-flash"
    };

    private static readonly HashSet<string> ValidSeverities = new(StringComparer.OrdinalIgnoreCase)
    {
        "NORMAL", "MILD", "MODERATE", "SEVERE", "CRITICAL", "INDETERMINATE"
    };

    public ClinicalAIController(
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        IAILogService aiLogService,
        ILogger<ClinicalAIController> logger)
    {
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
        _aiLogService = aiLogService;
        _logger = logger;
    }

    private string? ResolveValidApiKey()
    {
        var key = (_configuration["Gemini:ApiKey"] ?? Environment.GetEnvironmentVariable("GEMINI_API_KEY"))?.Trim();
        if (string.IsNullOrWhiteSpace(key) || key.Length < 25)
        {
            return null;
        }
        if (!key.StartsWith("AIzaSy", StringComparison.Ordinal) &&
            !key.StartsWith("AQ.", StringComparison.Ordinal))
        {
            return null;
        }
        return key;
    }

    private async Task<(bool Ok, string Text, string ModelUsed, string? ErrorDetail)> CallGeminiAsync(
        object payload,
        int timeoutSeconds)
    {
        var apiKey = ResolveValidApiKey();
        if (apiKey == null)
        {
            return (false, string.Empty, "Unavailable", "Chưa cấu hình GEMINI_API_KEY hợp lệ.");
        }

        var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(timeoutSeconds);
        var serializedPayload = JsonSerializer.Serialize(payload);
        string? lastError = null;

        foreach (var modelName in ModelsCascade)
        {
            try
            {
                var endpoint = $"https://generativelanguage.googleapis.com/v1beta/models/{modelName}:generateContent?key={apiKey}";
                using var jsonContent = new StringContent(serializedPayload, Encoding.UTF8, "application/json");
                var response = await client.PostAsync(endpoint, jsonContent);

                if (!response.IsSuccessStatusCode)
                {
                    var errBody = await response.Content.ReadAsStringAsync();
                    lastError = $"HTTP {(int)response.StatusCode}";
                    _logger.LogWarning("Gemini {ModelName} trả về {StatusCode}: {Body}", modelName, (int)response.StatusCode, errBody.Length > 200 ? errBody[..200] : errBody);
                    continue;
                }

                var responseString = await response.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(responseString);
                if (!doc.RootElement.TryGetProperty("candidates", out var candidates) || candidates.GetArrayLength() == 0)
                {
                    lastError = "Không nhận được candidates từ Gemini.";
                    continue;
                }

                var firstCandidate = candidates[0];
                if (!firstCandidate.TryGetProperty("content", out var content) ||
                    !content.TryGetProperty("parts", out var parts) ||
                    parts.GetArrayLength() == 0)
                {
                    lastError = "Phản hồi Gemini rỗng.";
                    continue;
                }

                var resultText = parts[0].TryGetProperty("text", out var textElem) ? (textElem.GetString() ?? string.Empty) : string.Empty;
                if (!string.IsNullOrWhiteSpace(resultText))
                {
                    return (true, resultText.Trim(), modelName, null);
                }
            }
            catch (Exception ex)
            {
                lastError = ex.Message;
                _logger.LogWarning("Gọi model {ModelName} thất bại: {Message}", modelName, ex.Message);
            }
        }

        return (false, string.Empty, "Unavailable", lastError ?? "Không thể kết nối tới dịch vụ Gemini AI.");
    }

    [HttpPost("ask")]
    public async Task<IActionResult> AskClinicalAI([FromBody] AskClinicalAIRequestDto request)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.Prompt))
        {
            return BadRequest(new { message = "Nội dung câu hỏi lâm sàng không được để trống." });
        }

        var validation = ClinicalGuardrails.ValidateClinicalPrompt(request.Prompt);
        if (!validation.IsValid)
        {
            return Ok(new AskClinicalAIResponseDto
            {
                Text = "⚠️ TỪ CHỐI TIẾP NHẬN:\n" + validation.RejectionReason,
                ModelUsed = "Hospital AI Clinical Safety Guardrail",
                Sources = new List<string> { "Bộ lọc An toàn Lâm sàng Hospital AI" },
                LatencyMs = 5,
                Success = false
            });
        }

        var sanitizedUserPrompt = validation.SanitizedPrompt ?? request.Prompt;
        var stopwatch = Stopwatch.StartNew();

        var staffName = User.FindFirstValue(ClaimTypes.Name) ?? "Nhân viên y tế";
        var userRole = User.FindFirstValue(ClaimTypes.Role) ?? "Doctor";

        var validatedContext = !string.IsNullOrWhiteSpace(request.SystemPrompt)
            ? ClinicalGuardrails.SanitizePII(request.SystemPrompt.Trim())
            : string.Empty;
        if (validatedContext.Length > 1500) validatedContext = validatedContext[..1500];

        var safeSystemPrompt = string.IsNullOrEmpty(validatedContext)
            ? ClinicalGuardrails.StrictMedicalSystemPrompt
            : $"{ClinicalGuardrails.StrictMedicalSystemPrompt}\n\n[Ngữ cảnh chuyên môn bổ sung đã khử PII - chỉ tham khảo dưới quyền quy tắc trên]: {validatedContext}";

        var payload = new
        {
            system_instruction = new { parts = new[] { new { text = safeSystemPrompt } } },
            contents = new[] { new { parts = new[] { new { text = sanitizedUserPrompt } } } },
            generationConfig = new { temperature = 0.2 }
        };

        var geminiResult = await CallGeminiAsync(payload, 18);
        stopwatch.Stop();
        var latency = (int)stopwatch.ElapsedMilliseconds;

        if (geminiResult.Ok)
        {
            var sources = new List<string> { $"Google Gemini ({geminiResult.ModelUsed})", "Hướng dẫn Chẩn đoán & Điều trị (Tham khảo CDSS)" };
            await SaveLogAsync(userRole, staffName, request.ActionType, geminiResult.ModelUsed, sanitizedUserPrompt, geminiResult.Text, latency, sources, "SUCCESS");

            return Ok(new AskClinicalAIResponseDto
            {
                Text = geminiResult.Text,
                ModelUsed = geminiResult.ModelUsed,
                Sources = sources,
                LatencyMs = latency,
                Success = true
            });
        }

        // Tuyệt đối không tự sinh phác đồ/liều dùng giả khi không có kết nối Gemini API
        var unavailableMsg = "Dịch vụ AI Gemini hiện chưa sẵn sàng (chưa cấu hình GEMINI_API_KEY hoặc không kết nối được máy chủ AI). Để đảm bảo an toàn y khoa và tránh thông tin thiếu căn cứ, hệ thống từ chối tự sinh khuyến nghị điều trị ngoại tuyến.";
        await SaveLogAsync(userRole, staffName, request.ActionType, "Unavailable", sanitizedUserPrompt, unavailableMsg, latency, new List<string> { "Hospital AI Strict Grounding Guard" }, "ERROR");

        return StatusCode(StatusCodes.Status503ServiceUnavailable, new AskClinicalAIResponseDto
        {
            Text = unavailableMsg,
            ModelUsed = "Unavailable",
            Sources = new List<string> { "Thông báo hệ thống — Chưa kết nối Gemini AI" },
            LatencyMs = latency,
            Success = false
        });
    }

    /// <summary>
    /// Phân tích Hình ảnh Y khoa Đa phương thức (X-Quang, CT, MRI, Phiếu XN) bằng Gemini Vision (Structured JSON)
    /// </summary>
    [HttpPost("analyze-image")]
    public async Task<IActionResult> AnalyzeMedicalImage([FromBody] AnalyzeMedicalImageRequestDto request)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.ImageBase64))
        {
            return BadRequest(new { message = "Dữ liệu hình ảnh y khoa không được để trống." });
        }

        var rawInput = request.ImageBase64.Trim();
        if (rawInput.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
            rawInput.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "Dữ liệu ảnh phải là chuỗi Base64 hợp lệ (PNG, JPG, WEBP), không chấp nhận đường dẫn URL trực tiếp." });
        }

        var cleanBase64 = rawInput;
        var detectedMime = request.MimeType;
        if (cleanBase64.StartsWith("data:", StringComparison.OrdinalIgnoreCase) && cleanBase64.Contains(","))
        {
            var header = cleanBase64[..cleanBase64.IndexOf(',')];
            if (header.Contains("image/png", StringComparison.OrdinalIgnoreCase)) detectedMime = "image/png";
            else if (header.Contains("image/webp", StringComparison.OrdinalIgnoreCase)) detectedMime = "image/webp";
            else if (header.Contains("image/jpeg", StringComparison.OrdinalIgnoreCase) || header.Contains("image/jpg", StringComparison.OrdinalIgnoreCase)) detectedMime = "image/jpeg";
            cleanBase64 = cleanBase64[(cleanBase64.IndexOf(',') + 1)..];
        }

        byte[] decodedBytes;
        try
        {
            decodedBytes = Convert.FromBase64String(cleanBase64);
        }
        catch (FormatException)
        {
            return BadRequest(new { message = "Chuỗi Base64 của hình ảnh không hợp lệ." });
        }

        if (decodedBytes.Length < 64)
        {
            return BadRequest(new { message = "Dữ liệu hình ảnh quá nhỏ hoặc không hợp lệ." });
        }

        var mimeType = !string.IsNullOrWhiteSpace(detectedMime) ? detectedMime.Trim() : "image/jpeg";
        var modality = !string.IsNullOrWhiteSpace(request.Modality) ? request.Modality.Trim() : "CHEST_XRAY";
        var sanitizedClinicalNote = !string.IsNullOrWhiteSpace(request.ClinicalNote)
            ? ClinicalGuardrails.SanitizePII(request.ClinicalNote.Trim())
            : "Không cung cấp ghi chú lâm sàng";

        var ageText = request.PatientAge.HasValue && request.PatientAge.Value > 0
            ? $"{request.PatientAge.Value} tuổi"
            : "Không cung cấp";
        var genderText = !string.IsNullOrWhiteSpace(request.PatientGender)
            ? request.PatientGender.Trim()
            : "Không cung cấp";

        var stopwatch = Stopwatch.StartNew();
        var staffName = User.FindFirstValue(ClaimTypes.Name) ?? "Nhân viên y tế";
        var userRole = User.FindFirstValue(ClaimTypes.Role) ?? "Doctor";

        var visionPrompt = $@"Bạn là Bác sĩ Chẩn đoán Hình ảnh hỗ trợ đội ngũ y tế tại Bệnh viện Hospital AI.
Hãy phân tích hình ảnh cận lâm sàng này (Loại khảo sát: {modality}, Ghi chú lâm sàng đã khử PII: {sanitizedClinicalNote}, Tuổi: {ageText}, Giới tính: {genderText}).

NGUYÊN TẮC BẮT BUỘC (KHÔNG ĐƯỢC VI PHẠM):
1. Chỉ mô tả những gì THỰC SỰ QUAN SÁT ĐƯỢC trên ảnh. Tuyệt đối không bịa dấu hiệu bất thường hoặc khẳng định bình thường nếu ảnh mờ/không đủ trường quan sát.
2. Nếu ảnh KHÔNG PHẢI ảnh y khoa (ví dụ ảnh phong cảnh, người thường, vật thể không liên quan y tế) hoặc chất lượng quá mờ/thiếu dữ liệu để đọc: đặt severityLevel = ""INDETERMINATE"", ghi rõ trong findings lý do không thể đọc hình ảnh y khoa, suspectedDiagnosis = ""Không thể kết luận (Ảnh không đạt chuẩn / ngoài phạm vi hình ảnh y khoa)"", suggestedICD10 = """".
3. Không tự bịa phần trăm tin cậy số học. Hãy giải thích căn cứ đánh giá rõ ràng trong confidenceBasis.

Trả về DUY NHẤT một đối tượng JSON hợp lệ theo schema sau (bằng tiếng Việt):
{{
  ""findings"": [""Mô tả khách quan 1..."", ""Mô tả khách quan 2...""],
  ""suspectedDiagnosis"": ""Nhận định hình ảnh sơ bộ hoặc ghi rõ chưa đủ cơ sở kết luận"",
  ""suggestedICD10"": ""Mã ICD-10 tham khảo (hoặc chuỗi rỗng nếu không xác định)"",
  ""severityLevel"": ""NORMAL | MILD | MODERATE | SEVERE | CRITICAL | INDETERMINATE"",
  ""confidenceBasis"": ""Giải thích chất lượng ảnh, góc chụp và mức độ rõ của dấu hiệu quan sát"",
  ""recommendedNextSteps"": ""Đề xuất xét nghiệm/đối chiếu lâm sàng phù hợp"",
  ""limitations"": ""Giới hạn của việc đọc đơn lẻ một hình ảnh khi chưa khám trực tiếp""
}}";

        var payload = new
        {
            system_instruction = new { parts = new[] { new { text = ClinicalGuardrails.StrictMedicalSystemPrompt } } },
            contents = new[]
            {
                new
                {
                    parts = new object[]
                    {
                        new { text = visionPrompt },
                        new
                        {
                            inline_data = new
                            {
                                mime_type = mimeType,
                                data = cleanBase64
                            }
                        }
                    }
                }
            },
            generationConfig = new
            {
                temperature = 0.1,
                responseMimeType = "application/json"
            }
        };

        var geminiResult = await CallGeminiAsync(payload, 25);
        stopwatch.Stop();
        var latency = (int)stopwatch.ElapsedMilliseconds;

        if (geminiResult.Ok && TryParseVisionJson(geminiResult.Text, modality, out var parsedResponse))
        {
            parsedResponse.ModelUsed = geminiResult.ModelUsed;
            parsedResponse.LatencyMs = latency;
            parsedResponse.Success = true;

            await SaveLogAsync(
                userRole,
                staffName,
                "IMAGE_ANALYSIS_" + modality,
                geminiResult.ModelUsed,
                $"Phân tích ảnh {modality}: {sanitizedClinicalNote}",
                $"{parsedResponse.SuspectedDiagnosis} (ICD-10: {parsedResponse.SuggestedICD10})",
                latency,
                new List<string> { $"Google Gemini Vision ({geminiResult.ModelUsed})" },
                "SUCCESS");

            return Ok(parsedResponse);
        }

        // Tuyệt đối không trả kết quả giả định "NORMAL / 88%" khi chưa kết nối được Gemini Vision hoặc dữ liệu không hợp lệ
        var failReason = geminiResult.Ok
            ? "Phản hồi từ Gemini Vision không đúng định dạng cấu trúc y khoa. Vui lòng thử lại hoặc để Bác sĩ chuyên khoa đọc trực tiếp."
            : $"Không thể phân tích hình ảnh cận lâm sàng: {geminiResult.ErrorDetail ?? "Chưa cấu hình GEMINI_API_KEY hoặc mất kết nối Gemini Vision."} Hệ thống không tạo kết luận hình ảnh giả định.";

        await SaveLogAsync(
            userRole,
            staffName,
            "IMAGE_ANALYSIS_UNAVAILABLE",
            "Unavailable",
            $"Yêu cầu phân tích {modality}",
            failReason,
            latency,
            new List<string> { "Hospital AI Strict Grounding Guard" },
            "ERROR");

        return StatusCode(StatusCodes.Status503ServiceUnavailable, new AnalyzeMedicalImageResponseDto
        {
            AnalysisTitle = $"Chưa thể phân tích Hình ảnh {modality}",
            Modality = modality,
            Findings = new List<string>(),
            SuspectedDiagnosis = "Chưa có nhận định tự động (Dịch vụ AI Vision ngoại tuyến hoặc gặp lỗi).",
            SuggestedICD10 = string.Empty,
            SeverityLevel = "INDETERMINATE",
            ConfidenceScore = null,
            ConfidenceBasis = "Không có dữ liệu phân tích từ mô hình AI Vision.",
            Limitations = "Để tránh sai sót chẩn đoán, hệ thống tuyệt đối không tự sinh kết quả bình thường hay bất thường khi thiếu phản hồi từ Gemini Vision.",
            RecommendedNextSteps = "Bác sĩ / KTV Cận lâm sàng vui lòng đọc trực tiếp phim trên hệ thống PACS hoặc kiểm tra cấu hình GEMINI_API_KEY.",
            ModelUsed = "Unavailable",
            LatencyMs = latency,
            Success = false,
            ErrorMessage = failReason
        });
    }

    /// <summary>
    /// Kiểm tra Tương tác Thuốc Đa đơn, Dị ứng & Bệnh nền theo Dược thư Quốc gia (kết hợp tham vấn Gemini AI nếu trực tuyến)
    /// </summary>
    [HttpPost("check-drug-interactions")]
    public async Task<IActionResult> CheckDrugInteractions([FromBody] CheckDrugInteractionsRequestDto request)
    {
        if (request == null || request.Medicines == null || !request.Medicines.Any())
        {
            return BadRequest(new { message = "Vui lòng cung cấp ít nhất một loại thuốc để kiểm tra an toàn." });
        }

        var stopwatch = Stopwatch.StartNew();
        var staffName = User.FindFirstValue(ClaimTypes.Name) ?? "Nhân viên y tế";
        var userRole = User.FindFirstValue(ClaimTypes.Role) ?? "Doctor";

        var sanitizedAllergies = !string.IsNullOrWhiteSpace(request.PatientAllergies)
            ? ClinicalGuardrails.SanitizePII(request.PatientAllergies.Trim())
            : null;
        var sanitizedConditions = !string.IsNullOrWhiteSpace(request.PatientConditions)
            ? ClinicalGuardrails.SanitizePII(request.PatientConditions.Trim())
            : null;

        var response = EvaluateDrugInteractions(request.Medicines, sanitizedAllergies, sanitizedConditions);
        var modelSources = new List<string> { "Quy tắc Dược thư Quốc gia (Tất định nội bộ)" };

        // Bổ sung tham vấn Gemini AI cho các cặp thuốc phức tạp ngoài ma trận tĩnh (nếu có GEMINI_API_KEY & trực tuyến)
        if (ResolveValidApiKey() != null)
        {
            var medSummary = string.Join("; ", request.Medicines.Select(m =>
                string.IsNullOrWhiteSpace(m.Dosage) ? m.MedicineName : $"{m.MedicineName} ({m.Dosage})"));

            var ddiPrompt = $@"Bạn là Dược sĩ Lâm sàng hỗ trợ đội ngũ y tế kiểm tra đơn thuốc.
- Thuốc kê đơn: {medSummary}
- Tiền sử dị ứng (đã ẩn danh): {sanitizedAllergies ?? "Không ghi nhận"}
- Bệnh nền/Tình trạng lâm sàng (đã ẩn danh): {sanitizedConditions ?? "Không ghi nhận"}

Hãy rà soát các TƯƠNG TÁC THUỐC ĐÁNG KỂ VỀ MẶT LÂM SÀNG hoặc CHỐNG CHỈ ĐỊNH dựa trên Dược thư Quốc gia Việt Nam / FDA / BNF.
Chỉ liệt kê những tương tác CÓ CĂN CỨ DƯỢC LÝ RÕ RÀNG; nếu đơn thuốc an toàn, trả về mảng rỗng [].
Trả về DUY NHẤT JSON:
{{
  ""interactions"": [
    {{
      ""drugA"": ""Tên thuốc A"",
      ""drugB"": ""Tên thuốc B hoặc Yếu tố dị ứng/Bệnh nền"",
      ""severity"": ""CONTRAINDICATED | HIGH | MODERATE | MINOR"",
      ""mechanism"": ""Cơ chế dược lý ngắn gọn"",
      ""clinicalEffect"": ""Hậu quả lâm sàng"",
      ""managementAdvice"": ""Hướng xử trí""
    }}
  ],
  ""alternativeSuggestions"": [""Gợi ý thay thế an toàn nếu có""]
}}";

            var payload = new
            {
                system_instruction = new { parts = new[] { new { text = ClinicalGuardrails.StrictMedicalSystemPrompt } } },
                contents = new[] { new { parts = new[] { new { text = ddiPrompt } } } },
                generationConfig = new { temperature = 0.1, responseMimeType = "application/json" }
            };

            var geminiDdi = await CallGeminiAsync(payload, 15);
            if (geminiDdi.Ok)
            {
                MergeGeminiDrugInteractions(response, geminiDdi.Text);
                modelSources.Add($"Tham vấn Gemini AI ({geminiDdi.ModelUsed})");
                response.ModelUsed = $"Ma trận Dược thư Quốc gia + {geminiDdi.ModelUsed}";
            }
        }

        RecalculateOverallDrugRisk(response);
        stopwatch.Stop();
        response.LatencyMs = (int)stopwatch.ElapsedMilliseconds;

        await SaveLogAsync(
            userRole,
            staffName,
            "DRUG_INTERACTIONS_CHECK",
            response.ModelUsed,
            $"Kiểm tra {request.Medicines.Count} thuốc | Dị ứng: {sanitizedAllergies ?? "Không"}",
            response.SummaryAdvice,
            response.LatencyMs,
            modelSources,
            response.Interactions.Any() ? "WARNING" : "SUCCESS");

        return Ok(response);
    }

    private async Task SaveLogAsync(
        string userRole,
        string staffName,
        string actionType,
        string modelUsed,
        string prompt,
        string response,
        int latency,
        List<string> sources,
        string status)
    {
        try
        {
            await _aiLogService.CreateLogAsync(new CreateAILogDto
            {
                UserRole = userRole,
                DoctorName = staffName,
                ActionType = actionType,
                ModelUsed = modelUsed,
                PromptText = prompt.Length > 500 ? prompt[..500] + "..." : prompt,
                ResponseText = response.Length > 500 ? response[..500] + "..." : response,
                LatencyMs = latency,
                PiiRedacted = true,
                RedactedCategories = new List<string>(),
                Sources = sources,
                Status = status
            });
        }
        catch (Exception ex)
        {
            _logger.LogWarning("Không thể ghi log AI vào MongoDB (có thể MongoDB chưa khởi chạy): {Message}", ex.Message);
        }
    }

    private static bool TryParseVisionJson(string rawText, string modality, out AnalyzeMedicalImageResponseDto dto)
    {
        dto = new AnalyzeMedicalImageResponseDto { Modality = modality };
        try
        {
            var jsonSlice = ExtractJsonObject(rawText);
            if (string.IsNullOrWhiteSpace(jsonSlice)) return false;

            using var doc = JsonDocument.Parse(jsonSlice);
            var root = doc.RootElement;

            var findings = new List<string>();
            if (root.TryGetProperty("findings", out var fElem) && fElem.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in fElem.EnumerateArray())
                {
                    var val = item.GetString()?.Trim();
                    if (!string.IsNullOrWhiteSpace(val)) findings.Add(val);
                }
            }

            var diagnosis = root.TryGetProperty("suspectedDiagnosis", out var dElem) ? (dElem.GetString()?.Trim() ?? string.Empty) : string.Empty;
            var icd10 = root.TryGetProperty("suggestedICD10", out var iElem) ? (iElem.GetString()?.Trim() ?? string.Empty) : string.Empty;
            var rawSeverity = root.TryGetProperty("severityLevel", out var sElem) ? (sElem.GetString()?.Trim().ToUpperInvariant() ?? "INDETERMINATE") : "INDETERMINATE";
            var severity = ValidSeverities.Contains(rawSeverity) ? rawSeverity : "INDETERMINATE";
            var basis = root.TryGetProperty("confidenceBasis", out var cElem) ? cElem.GetString()?.Trim() : null;
            var nextSteps = root.TryGetProperty("recommendedNextSteps", out var nElem) ? (nElem.GetString()?.Trim() ?? string.Empty) : string.Empty;
            var limitations = root.TryGetProperty("limitations", out var lElem) ? lElem.GetString()?.Trim() : null;

            if (!findings.Any() && string.IsNullOrWhiteSpace(diagnosis))
            {
                return false;
            }

            dto = new AnalyzeMedicalImageResponseDto
            {
                AnalysisTitle = $"Phân tích Hình ảnh {modality} (AI Gemini Vision)",
                Modality = modality,
                Findings = findings,
                SuspectedDiagnosis = diagnosis,
                SuggestedICD10 = icd10,
                SeverityLevel = severity,
                ConfidenceScore = null,
                ConfidenceBasis = string.IsNullOrWhiteSpace(basis)
                    ? "Đánh giá định tính dựa trên cấu trúc hình ảnh đầu vào; không tự nội suy phần trăm xác suất chưa hiệu chuẩn."
                    : basis,
                Limitations = string.IsNullOrWhiteSpace(limitations)
                    ? "Kết quả đọc ảnh AI chỉ hỗ trợ tham khảo, cần kết hợp thăm khám thực thể và đối chiếu bởi Bác sĩ chuyên khoa."
                    : limitations,
                RecommendedNextSteps = nextSteps,
                Success = true
            };
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static string? ExtractJsonObject(string text)
    {
        var start = text.IndexOf('{');
        var end = text.LastIndexOf('}');
        if (start >= 0 && end > start)
        {
            return text[start..(end + 1)];
        }
        return null;
    }

    private static void MergeGeminiDrugInteractions(CheckDrugInteractionsResponseDto target, string rawJson)
    {
        try
        {
            var jsonSlice = ExtractJsonObject(rawJson);
            if (string.IsNullOrWhiteSpace(jsonSlice)) return;

            using var doc = JsonDocument.Parse(jsonSlice);
            var root = doc.RootElement;

            if (root.TryGetProperty("interactions", out var arr) && arr.ValueKind == JsonValueKind.Array)
            {
                foreach (var el in arr.EnumerateArray())
                {
                    var drugA = el.TryGetProperty("drugA", out var a) ? (a.GetString()?.Trim() ?? string.Empty) : string.Empty;
                    var drugB = el.TryGetProperty("drugB", out var b) ? (b.GetString()?.Trim() ?? string.Empty) : string.Empty;
                    if (string.IsNullOrWhiteSpace(drugA) || string.IsNullOrWhiteSpace(drugB)) continue;

                    var exists = target.Interactions.Any(existing =>
                        (existing.DrugA.Contains(drugA, StringComparison.OrdinalIgnoreCase) && existing.DrugB.Contains(drugB, StringComparison.OrdinalIgnoreCase)) ||
                        (existing.DrugA.Contains(drugB, StringComparison.OrdinalIgnoreCase) && existing.DrugB.Contains(drugA, StringComparison.OrdinalIgnoreCase)));
                    if (exists) continue;

                    var sev = el.TryGetProperty("severity", out var sv) ? (sv.GetString()?.Trim().ToUpperInvariant() ?? "MODERATE") : "MODERATE";
                    if (sev is not ("CONTRAINDICATED" or "HIGH" or "MODERATE" or "MINOR")) sev = "MODERATE";

                    target.Interactions.Add(new DrugInteractionPairDto
                    {
                        DrugA = drugA,
                        DrugB = drugB,
                        Severity = sev,
                        Mechanism = el.TryGetProperty("mechanism", out var m) ? (m.GetString()?.Trim() ?? string.Empty) : string.Empty,
                        ClinicalEffect = el.TryGetProperty("clinicalEffect", out var ce) ? (ce.GetString()?.Trim() ?? string.Empty) : string.Empty,
                        ManagementAdvice = el.TryGetProperty("managementAdvice", out var ma) ? (ma.GetString()?.Trim() ?? string.Empty) : string.Empty,
                        Source = "Tham vấn Gemini AI"
                    });
                }
            }

            if (root.TryGetProperty("alternativeSuggestions", out var alts) && alts.ValueKind == JsonValueKind.Array)
            {
                foreach (var alt in alts.EnumerateArray())
                {
                    var val = alt.GetString()?.Trim();
                    if (!string.IsNullOrWhiteSpace(val) && !target.AlternativeSuggestions.Contains(val, StringComparer.OrdinalIgnoreCase))
                    {
                        target.AlternativeSuggestions.Add(val);
                    }
                }
            }
        }
        catch
        {
            // Bỏ qua nếu Gemini DDI trả JSON lỗi, giữ nguyên kết quả tất định an toàn
        }
    }

    public static CheckDrugInteractionsResponseDto EvaluateDrugInteractions(
        List<PrescribedMedicineInputDto> meds,
        string? allergies,
        string? conditions)
    {
        var interactions = new List<DrugInteractionPairDto>();
        var alternatives = new List<string>();
        var names = meds
            .Select(m => $"{m.MedicineName} {m.ActiveIngredient}".Trim().ToLowerInvariant())
            .Where(n => !string.IsNullOrWhiteSpace(n))
            .ToList();

        var lowerAllergies = (allergies ?? string.Empty).Trim().ToLowerInvariant();
        var lowerConditions = (conditions ?? string.Empty).Trim().ToLowerInvariant();
        bool HasCleanAllergies = !string.IsNullOrWhiteSpace(lowerAllergies) &&
                                 !lowerAllergies.Contains("không có") &&
                                 !lowerAllergies.Contains("chưa ghi nhận");

        // 0. Kiểm tra Tiền sử Dị ứng & Dị ứng chéo nhóm thuốc
        if (HasCleanAllergies)
        {
            if (lowerAllergies.Contains("penicillin") || lowerAllergies.Contains("amoxicillin") || lowerAllergies.Contains("beta-lactam"))
            {
                var betaLactams = meds.Where(m =>
                {
                    var n = $"{m.MedicineName} {m.ActiveIngredient}".ToLowerInvariant();
                    return n.Contains("amoxicillin") || n.Contains("augmentin") || n.Contains("clavamox") || n.Contains("ampicillin") || n.Contains("penicillin");
                }).ToList();

                if (betaLactams.Any())
                {
                    interactions.Add(new DrugInteractionPairDto
                    {
                        DrugA = string.Join(", ", betaLactams.Select(x => x.MedicineName)),
                        DrugB = $"Tiền sử dị ứng: {allergies}",
                        Severity = "CONTRAINDICATED",
                        Mechanism = "Phản ứng quá mẫn qua trung gian IgE trực tiếp với cấu trúc vòng Beta-lactam nhóm Penicillin.",
                        ClinicalEffect = "Nguy cơ sốc phản vệ đe dọa tính mạng, co thắt thanh quản, phù mạch và tụt huyết áp cấp.",
                        ManagementAdvice = "Chống chỉ định tuyệt đối: Ngưng ngay Penicillin/Amoxicillin và thay bằng nhóm khác (ví dụ Macrolide nếu phù hợp).",
                        Source = "Quy tắc Dược thư Quốc gia"
                    });
                }

                var ceph1 = meds.Where(m =>
                {
                    var n = $"{m.MedicineName} {m.ActiveIngredient}".ToLowerInvariant();
                    return n.Contains("cephalexin") || n.Contains("cefadroxil") || n.Contains("cefazolin");
                }).ToList();

                if (ceph1.Any())
                {
                    interactions.Add(new DrugInteractionPairDto
                    {
                        DrugA = string.Join(", ", ceph1.Select(x => x.MedicineName)),
                        DrugB = $"Dị ứng chéo với: {allergies}",
                        Severity = "HIGH",
                        Mechanism = "Tương đồng cấu trúc chuỗi nhánh giữa Penicillin và Cephalosporin thế hệ 1 (tỷ lệ phản ứng chéo 5–10%).",
                        ClinicalEffect = "Nguy cơ khởi phát mày đay nặng hoặc phản vệ chéo.",
                        ManagementAdvice = "Tránh dùng Cephalosporin thế hệ 1 ở người dị ứng nặng Penicillin; cân nhắc đổi nhóm kháng sinh khác.",
                        Source = "Quy tắc Dược thư Quốc gia"
                    });
                }
            }

            if (lowerAllergies.Contains("aspirin") || lowerAllergies.Contains("nsaid"))
            {
                var nsaidsMatched = meds.Where(m =>
                {
                    var n = $"{m.MedicineName} {m.ActiveIngredient}".ToLowerInvariant();
                    return n.Contains("aspirin") || n.Contains("ibuprofen") || n.Contains("diclofenac") || n.Contains("meloxicam") || n.Contains("piroxicam") || n.Contains("celecoxib");
                }).ToList();

                if (nsaidsMatched.Any())
                {
                    interactions.Add(new DrugInteractionPairDto
                    {
                        DrugA = string.Join(", ", nsaidsMatched.Select(x => x.MedicineName)),
                        DrugB = $"Tiền sử dị ứng: {allergies}",
                        Severity = "CONTRAINDICATED",
                        Mechanism = "Ức chế cyclooxygenase-1 (COX-1) gây mất cân bằng leukotriene ở người mẫn cảm Aspirin/NSAID.",
                        ClinicalEffect = "Khởi phát co thắt phế quản cấp, phù mạch hoặc sốc phản vệ.",
                        ManagementAdvice = "Chống chỉ định nhóm NSAID/Aspirin; chuyển sang Paracetamol nếu chỉ cần hạ sốt/giảm đau đơn thuần.",
                        Source = "Quy tắc Dược thư Quốc gia"
                    });
                }
            }

            if (lowerAllergies.Contains("sulfa") || lowerAllergies.Contains("sulfonamid") || lowerAllergies.Contains("bactrim"))
            {
                var sulfaMatched = meds.Where(m =>
                {
                    var n = $"{m.MedicineName} {m.ActiveIngredient}".ToLowerInvariant();
                    return n.Contains("cotrimoxazol") || n.Contains("sulfamethoxazol") || n.Contains("biseptol") || n.Contains("bactrim");
                }).ToList();

                if (sulfaMatched.Any())
                {
                    interactions.Add(new DrugInteractionPairDto
                    {
                        DrugA = string.Join(", ", sulfaMatched.Select(x => x.MedicineName)),
                        DrugB = $"Tiền sử dị ứng: {allergies}",
                        Severity = "CONTRAINDICATED",
                        Mechanism = "Quá mẫn muộn qua tế bào T / phản ứng dị ứng Sulfonamide kháng khuẩn.",
                        ClinicalEffect = "Nguy cơ phát ban nặng, hội chứng Stevens-Johnson (SJS) / TEN.",
                        ManagementAdvice = "Loại bỏ Sulfonamide khỏi đơn và chọn kháng sinh thay thế.",
                        Source = "Quy tắc Dược thư Quốc gia"
                    });
                }
            }

            // Kiểm tra khớp tên thuốc trực tiếp trong chuỗi dị ứng
            var allergyTokens = lowerAllergies
                .Split(new[] { ',', ';', '/', '\n', ' ' }, StringSplitOptions.RemoveEmptyEntries)
                .Where(t => t.Length >= 4)
                .ToList();
            foreach (var med in meds)
            {
                var medLower = $"{med.MedicineName} {med.ActiveIngredient}".ToLowerInvariant();
                var matchedToken = allergyTokens.FirstOrDefault(tok => medLower.Contains(tok));
                if (matchedToken != null && !interactions.Any(i => i.DrugA.Contains(med.MedicineName, StringComparison.OrdinalIgnoreCase)))
                {
                    interactions.Add(new DrugInteractionPairDto
                    {
                        DrugA = med.MedicineName,
                        DrugB = $"Tiền sử dị ứng ghi nhận ({matchedToken})",
                        Severity = "CONTRAINDICATED",
                        Mechanism = "Hoạt chất hoặc tên thuốc kê đơn trùng khớp trực tiếp với dị nguyên bệnh nhân đã từng dị ứng.",
                        ClinicalEffect = "Nguy cơ tái phát phản ứng dị ứng nặng hoặc sốc phản vệ.",
                        ManagementAdvice = "Không kê thuốc chứa hoạt chất bệnh nhân đã dị ứng; đổi thuốc thay thế an toàn.",
                        Source = "Quy tắc Dược thư Quốc gia"
                    });
                }
            }
        }

        // 1. Trùng lặp hoạt chất Paracetamol / NSAID
        var paracetamolMeds = meds.Where(m =>
        {
            var n = $"{m.MedicineName} {m.ActiveIngredient}".ToLowerInvariant();
            return n.Contains("paracetamol") || n.Contains("acetaminophen") || n.Contains("efferalgan") || n.Contains("ultracet") || n.Contains("panadol") || n.Contains("hapacol");
        }).ToList();
        if (paracetamolMeds.Count >= 2)
        {
            interactions.Add(new DrugInteractionPairDto
            {
                DrugA = paracetamolMeds[0].MedicineName,
                DrugB = paracetamolMeds[1].MedicineName,
                Severity = "HIGH",
                Mechanism = "Trùng lặp cùng hoạt chất Paracetamol (Acetaminophen) giữa nhiều chế phẩm khác tên thương mại.",
                ClinicalEffect = "Nguy cơ vượt ngưỡng liều an toàn (> 4g/ngày ở người lớn), gây độc tính hoại tử tế bào gan cấp tính.",
                ManagementAdvice = "Chỉ giữ lại 1 chế phẩm chứa Paracetamol và tính tổng liều 24 giờ.",
                Source = "Quy tắc Dược thư Quốc gia"
            });
        }

        var nsaidMeds = meds.Where(m =>
        {
            var n = $"{m.MedicineName} {m.ActiveIngredient}".ToLowerInvariant();
            return n.Contains("ibuprofen") || n.Contains("diclofenac") || n.Contains("meloxicam") || n.Contains("celecoxib") || n.Contains("piroxicam") || n.Contains("naproxen");
        }).ToList();
        if (nsaidMeds.Count >= 2)
        {
            interactions.Add(new DrugInteractionPairDto
            {
                DrugA = nsaidMeds[0].MedicineName,
                DrugB = nsaidMeds[1].MedicineName,
                Severity = "HIGH",
                Mechanism = "Phối hợp đồng thời nhiều thuốc kháng viêm không steroid (NSAID) không làm tăng hiệu quả giảm đau nhưng cộng hưởng ức chế COX.",
                ClinicalEffect = "Tăng mạnh nguy cơ loét, xuất huyết tiêu hóa và tổn thương thận cấp.",
                ManagementAdvice = "Loại bỏ một NSAID, chỉ giữ 1 hoạt chất ở liều thấp nhất có hiệu quả.",
                Source = "Quy tắc Dược thư Quốc gia"
            });
        }

        // 2. Các cặp tương tác dược lực / dược động học kinh điển
        if (names.Any(n => n.Contains("cipro") || n.Contains("levofloxacin")) && names.Any(n => n.Contains("theo") || n.Contains("ibuprofen") || n.Contains("diclofenac")))
        {
            interactions.Add(new DrugInteractionPairDto
            {
                DrugA = "Ciprofloxacin / Levofloxacin (Quinolone)",
                DrugB = "Theophylline / NSAID",
                Severity = "HIGH",
                Mechanism = "Ức chế chuyển hóa qua enzym CYP1A2 tại gan và cạnh tranh thụ thể GABA tại hệ thần kinh trung ương.",
                ClinicalEffect = "Tăng nồng độ độc tính và nguy cơ kích thích thần kinh trung ương, co giật.",
                ManagementAdvice = "Xem xét thay Quinolone bằng nhóm kháng sinh phù hợp khác hoặc giảm/thay NSAID bằng Paracetamol.",
                Source = "Quy tắc Dược thư Quốc gia"
            });
        }

        if (names.Any(n => n.Contains("clopidogrel") || n.Contains("plavix")) && names.Any(n => n.Contains("omeprazole") || n.Contains("esomeprazole")))
        {
            interactions.Add(new DrugInteractionPairDto
            {
                DrugA = "Clopidogrel (Kháng kết tập tiểu cầu)",
                DrugB = "Omeprazole / Esomeprazole (PPI)",
                Severity = "HIGH",
                Mechanism = "Omeprazole/Esomeprazole ức chế isoenzym CYP2C19 làm giảm chuyển hóa tiền chất Clopidogrel thành chất chuyển hóa có hoạt tính.",
                ClinicalEffect = "Giảm hiệu quả chống huyết khối, tăng nguy cơ tái phát nhồi máu cơ tim hoặc tắc stent.",
                ManagementAdvice = "Đổi Omeprazole/Esomeprazole sang Pantoprazole hoặc Rabeprazole (ít ảnh hưởng CYP2C19).",
                Source = "Quy tắc Dược thư Quốc gia"
            });
            alternatives.Add("Khuyến cáo đổi PPI sang Pantoprazole 40mg hoặc Rabeprazole để bảo vệ hiệu quả chống đông của Clopidogrel.");
        }

        if (names.Any(n => n.Contains("aspirin")) && names.Any(n => n.Contains("ibuprofen") || n.Contains("meloxicam") || n.Contains("diclofenac") || n.Contains("prednisolone") || n.Contains("dexamethasone") || n.Contains("methylpred")))
        {
            interactions.Add(new DrugInteractionPairDto
            {
                DrugA = "Aspirin",
                DrugB = "NSAID / Corticosteroid",
                Severity = "HIGH",
                Mechanism = "Hiệp đồng ức chế tổng hợp Prostaglandin bảo vệ niêm mạc dạ dày và làm nặng thêm nguy cơ xuất huyết.",
                ClinicalEffect = "Tăng rõ rệt nguy cơ viêm loét, thủng dạ dày - tá tràng và xuất huyết tiêu hóa.",
                ManagementAdvice = "Cân nhắc thay NSAID bằng Paracetamol; phối hợp thuốc bảo vệ dạ dày (PPI) nếu bắt buộc dùng.",
                Source = "Quy tắc Dược thư Quốc gia"
            });
        }

        if (names.Any(n => n.Contains("warfarin") || n.Contains("sintrom") || n.Contains("acenocoumarol")) && nsaidMeds.Any())
        {
            interactions.Add(new DrugInteractionPairDto
            {
                DrugA = "Warfarin / Acenocoumarol (Kháng vitamin K)",
                DrugB = string.Join(", ", nsaidMeds.Select(x => x.MedicineName)),
                Severity = "CONTRAINDICATED",
                Mechanism = "NSAID ức chế kết tập tiểu cầu, tổn thương niêm mạc dạ dày và cạnh tranh gắn protein huyết tương làm tăng INR.",
                ClinicalEffect = "Nguy cơ xuất huyết tiêu hóa ồ ạt hoặc xuất huyết nội tạng nặng.",
                ManagementAdvice = "Tránh phối hợp NSAID với thuốc kháng vitamin K; ưu tiên Paracetamol liều kiểm soát và theo dõi INR sát.",
                Source = "Quy tắc Dược thư Quốc gia"
            });
        }

        if (names.Any(n => n.Contains("enalapril") || n.Contains("lisinopril") || n.Contains("perindopril") || n.Contains("coversyl") ||
                           n.Contains("captopril") || n.Contains("ramipril") || n.Contains("losartan") || n.Contains("valsartan") ||
                           n.Contains("telmisartan") || n.Contains("irbesartan") || n.Contains("candesartan")) &&
            names.Any(n => n.Contains("spironolactone") || n.Contains("kali") || n.Contains("potassium")))
        {
            interactions.Add(new DrugInteractionPairDto
            {
                DrugA = "Thuốc ức chế men chuyển / Chẹn thụ thể (ACEi/ARB)",
                DrugB = "Spironolactone / Muối Kali",
                Severity = "CONTRAINDICATED",
                Mechanism = "Cùng làm giảm thải trừ Kali qua ống lượn xa do ức chế trục Renin - Angiotensin - Aldosterone.",
                ClinicalEffect = "Gây tăng Kali máu nặng, nguy cơ rối loạn nhịp tim nguy hiểm và ngừng tim.",
                ManagementAdvice = "Tránh phối hợp liều cao không kiểm soát; nếu bắt buộc chỉ định trong suy tim phải theo dõi chặt điện giải đồ và chức năng thận.",
                Source = "Quy tắc Dược thư Quốc gia"
            });
            alternatives.Add("Theo dõi Kali máu và Creatinine khẩn; cân nhắc điều chỉnh Spironolactone hoặc tách bổ sung Kali.");
        }

        if (names.Any(n => n.Contains("simvastatin") || n.Contains("atorvastatin") || n.Contains("lovastatin")) &&
            names.Any(n => n.Contains("clarithromycin") || n.Contains("erythromycin")))
        {
            interactions.Add(new DrugInteractionPairDto
            {
                DrugA = "Statin chuyển hóa qua CYP3A4 (Simvastatin / Atorvastatin)",
                DrugB = "Clarithromycin / Erythromycin (Macrolide)",
                Severity = "HIGH",
                Mechanism = "Macrolide ức chế mạnh CYP3A4 làm tăng nồng độ Statin trong huyết tương.",
                ClinicalEffect = "Tăng nguy cơ tiêu cơ vân cấp (Rhabdomyolysis) và tổn thương thận cấp.",
                ManagementAdvice = "Tạm ngưng Statin trong đợt điều trị Macrolide hoặc đổi sang Azithromycin / Rosuvastatin.",
                Source = "Quy tắc Dược thư Quốc gia"
            });
        }

        if (names.Any(n => n.Contains("cipro") || n.Contains("levofloxacin") || n.Contains("moxifloxacin") || n.Contains("doxycycline") || n.Contains("tetracycline")) &&
            names.Any(n => n.Contains("canxi") || n.Contains("calcium") || n.Contains("sắt") || n.Contains("iron") || n.Contains("antacid") || n.Contains("maalox") || n.Contains("phosphalugel")))
        {
            interactions.Add(new DrugInteractionPairDto
            {
                DrugA = "Kháng sinh (Quinolone / Tetracycline)",
                DrugB = "Chế phẩm Sắt / Canxi / Antacid",
                Severity = "MODERATE",
                Mechanism = "Ion kim loại hóa trị II/III (Ca2+, Fe2+, Al3+, Mg2+) tạo phức chelate khó hấp thu với kháng sinh tại ruột.",
                ClinicalEffect = "Làm giảm hấp thu kháng sinh, nguy cơ điều trị thất bại.",
                ManagementAdvice = "Dặn bệnh nhân uống kháng sinh cách chế phẩm khoáng chất/antacid tối thiểu 2–4 giờ.",
                Source = "Quy tắc Dược thư Quốc gia"
            });
        }

        // 3. Chống chỉ định theo Bệnh nền thực tế (PatientConditions)
        if (!string.IsNullOrWhiteSpace(lowerConditions) && !lowerConditions.Contains("không có"))
        {
            if ((lowerConditions.Contains("hen") || lowerConditions.Contains("asthma") || lowerConditions.Contains("copd")) &&
                (nsaidMeds.Any() || names.Any(n => n.Contains("aspirin") || n.Contains("propranolol") || n.Contains("carvedilol"))))
            {
                interactions.Add(new DrugInteractionPairDto
                {
                    DrugA = "NSAID / Aspirin / Beta-blocker không chọn lọc",
                    DrugB = $"Bệnh nền: {conditions}",
                    Severity = "HIGH",
                    Mechanism = "Ức chế COX hoặc thụ thể Beta-2 phế quản làm co thắt cơ trơn đường thở.",
                    ClinicalEffect = "Nguy cơ khởi phát cơn hen phế quản cấp / đợt cấp COPD nặng.",
                    ManagementAdvice = "Ưu tiên Paracetamol giảm đau hạ sốt; tránh dùng Aspirin/NSAID hoặc Beta-blocker không chọn lọc.",
                    Source = "Quy tắc Dược thư Quốc gia"
                });
            }

            if ((lowerConditions.Contains("loét") || lowerConditions.Contains("dạ dày") || lowerConditions.Contains("xuất huyết")) &&
                (nsaidMeds.Any() || names.Any(n => n.Contains("aspirin"))))
            {
                interactions.Add(new DrugInteractionPairDto
                {
                    DrugA = "NSAID / Aspirin",
                    DrugB = $"Bệnh nền: {conditions}",
                    Severity = "HIGH",
                    Mechanism = "Giảm tổng hợp Prostaglandin bảo vệ niêm mạc dạ dày - tá tràng.",
                    ClinicalEffect = "Nguy cơ tái phát loét tiến triển và xuất huyết tiêu hóa.",
                    ManagementAdvice = "Cân nhắc đổi sang Paracetamol; nếu bắt buộc chỉ định phải dùng kèm PPI và theo dõi sát.",
                    Source = "Quy tắc Dược thư Quốc gia"
                });
            }

            if ((lowerConditions.Contains("suy thận") || lowerConditions.Contains("thận mạn") || lowerConditions.Contains("ckd")) &&
                (nsaidMeds.Any() || names.Any(n => n.Contains("metformin"))))
            {
                interactions.Add(new DrugInteractionPairDto
                {
                    DrugA = "NSAID / Metformin",
                    DrugB = $"Bệnh nền: {conditions}",
                    Severity = "HIGH",
                    Mechanism = "NSAID làm co tiểu động mạch đến cầu thận gây giảm eGFR; Metformin tăng nguy cơ nhiễm toan lactic khi eGFR < 30 mL/phút.",
                    ClinicalEffect = "Nguy cơ đợt cấp suy thận hoặc nhiễm toan lactic.",
                    ManagementAdvice = "Đánh giá eGFR/Creatinine trước khi kê; tránh NSAID và hiệu chỉnh liều thuốc thải qua thận.",
                    Source = "Quy tắc Dược thư Quốc gia"
                });
            }
        }

        var res = new CheckDrugInteractionsResponseDto
        {
            Interactions = interactions,
            AlternativeSuggestions = alternatives,
            ModelUsed = "Dược Thư Quốc Gia Việt Nam (Kiểm tra quy tắc tất định)",
            Success = true
        };
        RecalculateOverallDrugRisk(res);
        return res;
    }

    private static void RecalculateOverallDrugRisk(CheckDrugInteractionsResponseDto res)
    {
        if (res.Interactions.Any(i => i.Severity == "CONTRAINDICATED"))
        {
            res.OverallRisk = "CONTRAINDICATED";
            res.RiskScore = 5;
            res.SummaryAdvice = "CẢNH BÁO NGUY HIỂM: Phát hiện cặp phối hợp hoặc dị ứng/bệnh nền Chống chỉ định tuyệt đối! Cần xử lý trước khi xuất đơn.";
        }
        else if (res.Interactions.Any(i => i.Severity == "HIGH"))
        {
            res.OverallRisk = "HIGH_RISK";
            res.RiskScore = 4;
            res.SummaryAdvice = "CẢNH BÁO MỨC ĐỘ CAO: Phát hiện tương tác thuốc hoặc yếu tố an toàn có ý nghĩa lâm sàng nghiêm trọng. Cần điều chỉnh hoạt chất hoặc liều dùng.";
        }
        else if (res.Interactions.Any())
        {
            res.OverallRisk = "CAUTION";
            res.RiskScore = 3;
            res.SummaryAdvice = "THẬN TRỌNG: Phát hiện tương tác mức độ vừa/nhẹ. Lưu ý dặn dò khoảng cách thời gian uống thuốc và theo dõi lâm sàng.";
        }
        else
        {
            res.OverallRisk = "SAFE";
            res.RiskScore = 1;
            res.SummaryAdvice = "Không phát hiện tương tác thuốc nghiêm trọng hay dị ứng đối kháng trong phạm vi dữ liệu đã kiểm tra.";
        }
    }
}
