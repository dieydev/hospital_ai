using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using HospitalAI.Domain.Entities;
using HospitalAI.ExaminationService.Security;
using HospitalAI.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace HospitalAI.ExaminationService.Controllers;

public class AskClinicalAIRequestDto
{
    [Required(ErrorMessage = "Nội dung câu hỏi lâm sàng không được để trống.")]
    [StringLength(ClinicalGuardrails.MaxPromptLength, MinimumLength = ClinicalGuardrails.MinPromptLength,
        ErrorMessage = "Câu hỏi lâm sàng phải từ 3 đến 2000 ký tự.")]
    public string Prompt { get; set; } = string.Empty;

    [StringLength(50)]
    public string ActionType { get; set; } = "CHAT_ASSISTANT";

    public Guid? PatientId { get; set; }

    [StringLength(120)]
    public string? PatientLookupQuery { get; set; }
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
[EnableRateLimiting("ClinicalAiPerUserPolicy")]
public class ClinicalAIController : ControllerBase
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;
    private readonly IAILogService _aiLogService;
    private readonly ILogger<ClinicalAIController> _logger;
    private readonly HospitalDbContext? _dbContext;

    private static readonly HashSet<string> AllowedActionTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "CHAT_ASSISTANT",
        "ICD10_SUGGESTION",
        "DRUG_SAFETY_CHECK",
        "EMR_SUMMARY"
    };

    private static readonly string[] ModelsCascade = new[]
    {
        "gemini-3.5-flash-lite",
        "gemini-3-flash-preview",
        "gemini-3.1-flash-lite-preview",
        "gemini-flash-lite-latest",
        "gemini-flash-latest",
        "gemini-2.5-flash"
    };

    public ClinicalAIController(
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        IAILogService aiLogService,
        ILogger<ClinicalAIController> logger)
        : this(httpClientFactory, configuration, aiLogService, logger, null)
    {
    }

    [ActivatorUtilitiesConstructor]
    public ClinicalAIController(
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        IAILogService aiLogService,
        ILogger<ClinicalAIController> logger,
        HospitalDbContext? dbContext = null)
    {
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
        _aiLogService = aiLogService;
        _logger = logger;
        _dbContext = dbContext;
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
                // Bảo mật API Key: truyền qua HTTP Header x-goog-api-key, tuyệt đối không gắn vào URL query (?key=)
                var endpoint = $"https://generativelanguage.googleapis.com/v1beta/models/{modelName}:generateContent";
                using var httpRequest = new HttpRequestMessage(HttpMethod.Post, endpoint);
                httpRequest.Headers.TryAddWithoutValidation("x-goog-api-key", apiKey);
                httpRequest.Content = new StringContent(serializedPayload, Encoding.UTF8, "application/json");

                using var response = await client.SendAsync(httpRequest);

                if (!response.IsSuccessStatusCode)
                {
                    lastError = $"HTTP {(int)response.StatusCode}";
                    _logger.LogWarning("Gemini model {ModelName} trả về HTTP {StatusCode}", modelName, (int)response.StatusCode);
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
                lastError = ex.GetType().Name;
                _logger.LogWarning("Gọi Gemini model {ModelName} thất bại ({ErrorType})", modelName, ex.GetType().Name);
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

        var trimmedPrompt = request.Prompt.Trim();
        if (trimmedPrompt.Length < ClinicalGuardrails.MinPromptLength ||
            trimmedPrompt.Length > ClinicalGuardrails.MaxPromptLength)
        {
            return BadRequest(new
            {
                message = $"Câu hỏi lâm sàng phải từ {ClinicalGuardrails.MinPromptLength} đến {ClinicalGuardrails.MaxPromptLength} ký tự."
            });
        }

        var normalizedAction = !string.IsNullOrWhiteSpace(request.ActionType) &&
                               AllowedActionTypes.Contains(request.ActionType.Trim())
            ? request.ActionType.Trim().ToUpperInvariant()
            : "CHAT_ASSISTANT";

        var staffName = User.FindFirstValue(ClaimTypes.Name) ?? "Nhân viên y tế";
        var userRole = User.FindFirstValue(ClaimTypes.Role) ?? "Doctor";

        var validation = ClinicalGuardrails.ValidateClinicalPrompt(trimmedPrompt);
        if (!validation.IsValid)
        {
            await SaveAuditMetadataLogAsync(
                userRole,
                staffName,
                normalizedAction,
                "Hospital AI Clinical Safety Guardrail",
                trimmedPrompt,
                validation.RejectionReason ?? "Rejected",
                5,
                validation.RedactedCategories,
                new List<string> { "Bộ lọc An toàn Lâm sàng Hospital AI" },
                "BLOCKED");

            return Ok(new AskClinicalAIResponseDto
            {
                Text = "⚠️ TỪ CHỐI TIẾP NHẬN:\n" + validation.RejectionReason,
                ModelUsed = "Hospital AI Clinical Safety Guardrail",
                Sources = new List<string> { "Bộ lọc An toàn Lâm sàng Hospital AI" },
                LatencyMs = 5,
                Success = false
            });
        }

        // Data Minimization: Chỉ gửi duy nhất nội dung y khoa đã khử PII; không gửi System Prompt từ Client
        var sanitizedUserPrompt = validation.SanitizedPrompt ?? trimmedPrompt;
        var extraSources = new List<string>();
        var extraRedacted = new HashSet<string>(validation.RedactedCategories, StringComparer.OrdinalIgnoreCase);

        // Nếu có ngữ cảnh tra cứu hồ sơ bệnh nhân từ CSDL (chỉ dành cho đội ngũ y tế đã xác thực RBAC)
        var lookupQuery = ResolvePatientLookupQuery(trimmedPrompt, request.PatientLookupQuery);
        if (_dbContext != null && (request.PatientId.HasValue || !string.IsNullOrWhiteSpace(lookupQuery)))
        {
            var emrLookup = await BuildAnonymizedPatientEmrContextAsync(request.PatientId, lookupQuery);
            foreach (var cat in emrLookup.RedactedCategories) extraRedacted.Add(cat);

            if (!emrLookup.PatientFound)
            {
                await SaveAuditMetadataLogAsync(
                    userRole,
                    staffName,
                    "EMR_SUMMARY",
                    "Hospital AI SQL Server Lookup",
                    sanitizedUserPrompt,
                    emrLookup.Message ?? "Patient not found",
                    5,
                    extraRedacted.OrderBy(c => c).ToList(),
                    new List<string> { "Tra cứu EMR nội bộ SQL Server" },
                    "SUCCESS");

                return Ok(new AskClinicalAIResponseDto
                {
                    Text = emrLookup.Message ?? "Không tìm thấy hồ sơ bệnh nhân phù hợp trong cơ sở dữ liệu.",
                    ModelUsed = "Hospital AI SQL Server Lookup",
                    Sources = new List<string> { "Tra cứu EMR nội bộ SQL Server" },
                    LatencyMs = 5,
                    Success = true
                });
            }

            if (!emrLookup.HasClinicalVisits)
            {
                await SaveAuditMetadataLogAsync(
                    userRole,
                    staffName,
                    "EMR_SUMMARY",
                    "Hospital AI SQL Server Lookup",
                    sanitizedUserPrompt,
                    emrLookup.Message ?? "No clinical visits",
                    5,
                    extraRedacted.OrderBy(c => c).ToList(),
                    new List<string> { "Hồ sơ EMR nội bộ SQL Server (Đã ẩn danh PII)" },
                    "SUCCESS");

                return Ok(new AskClinicalAIResponseDto
                {
                    Text = emrLookup.Message ?? "Bệnh nhân chưa có lượt khám hoặc hồ sơ bệnh án nào được ghi nhận.",
                    ModelUsed = "Hospital AI SQL Server Lookup",
                    Sources = new List<string> { "Hồ sơ EMR nội bộ SQL Server (Đã ẩn danh PII)" },
                    LatencyMs = 5,
                    Success = true
                });
            }

            normalizedAction = "EMR_SUMMARY";
            sanitizedUserPrompt = $"{sanitizedUserPrompt}\n\n{emrLookup.AnonymizedClinicalContext}";
            extraSources.Add("Hồ sơ EMR nội bộ SQL Server (Đã ẩn danh PII)");
        }

        var stopwatch = Stopwatch.StartNew();

        // Prompt Injection Protection: System Prompt cố định trên Backend theo ActionType
        var fixedBackendSystemPrompt = normalizedAction switch
        {
            "ICD10_SUGGESTION" => ClinicalGuardrails.FixedIcd10SystemPrompt,
            "EMR_SUMMARY" => ClinicalGuardrails.FixedEmrSummarySystemPrompt,
            _ => ClinicalGuardrails.StrictMedicalSystemPrompt
        };

        var payload = new
        {
            system_instruction = new { parts = new[] { new { text = fixedBackendSystemPrompt } } },
            contents = new[] { new { parts = new[] { new { text = sanitizedUserPrompt } } } },
            generationConfig = new { temperature = 0.2, maxOutputTokens = 1800 }
        };

        var geminiResult = await CallGeminiAsync(payload, 18);
        stopwatch.Stop();
        var latency = (int)stopwatch.ElapsedMilliseconds;

        if (geminiResult.Ok)
        {
            var outputValidation = ClinicalGuardrails.ValidateAndSanitizeOutput(geminiResult.Text);
            if (!outputValidation.IsValid)
            {
                await SaveAuditMetadataLogAsync(
                    userRole,
                    staffName,
                    normalizedAction,
                    geminiResult.ModelUsed,
                    sanitizedUserPrompt,
                    outputValidation.RejectionReason ?? "Unsafe AI output rejected",
                    latency,
                    extraRedacted.OrderBy(c => c).ToList(),
                    new List<string> { "Hospital AI Output Validator" },
                    "BLOCKED");

                return StatusCode(StatusCodes.Status502BadGateway, new AskClinicalAIResponseDto
                {
                    Text = outputValidation.RejectionReason ?? "Phản hồi AI không đạt kiểm tra an toàn đầu ra.",
                    ModelUsed = "Output Guardrail",
                    Sources = new List<string> { "Bộ kiểm định đầu ra Hospital AI" },
                    LatencyMs = latency,
                    Success = false
                });
            }

            var combinedRedacted = extraRedacted
                .Concat(outputValidation.RedactedCategories)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(c => c)
                .ToList();

            var sources = new List<string> { $"Google Gemini ({geminiResult.ModelUsed})", "Hướng dẫn Chẩn đoán & Điều trị (Tham khảo CDSS)" };
            foreach (var es in extraSources)
            {
                if (!sources.Contains(es, StringComparer.OrdinalIgnoreCase)) sources.Add(es);
            }
            await SaveAuditMetadataLogAsync(
                userRole,
                staffName,
                normalizedAction,
                geminiResult.ModelUsed,
                sanitizedUserPrompt,
                outputValidation.SafeText,
                latency,
                combinedRedacted,
                sources,
                "SUCCESS");

            return Ok(new AskClinicalAIResponseDto
            {
                Text = outputValidation.SafeText,
                ModelUsed = geminiResult.ModelUsed,
                Sources = sources,
                LatencyMs = latency,
                Success = true
            });
        }

        // Fail-closed: tuyệt đối không tự sinh phác đồ giả khi thiếu kết nối Gemini API
        var unavailableMsg = "Dịch vụ AI Gemini hiện chưa sẵn sàng (chưa cấu hình GEMINI_API_KEY hoặc không kết nối được máy chủ AI). Để đảm bảo an toàn y khoa và tránh thông tin thiếu căn cứ, hệ thống từ chối tự sinh khuyến nghị điều trị ngoại tuyến.";
        await SaveAuditMetadataLogAsync(
            userRole,
            staffName,
            normalizedAction,
            "Unavailable",
            sanitizedUserPrompt,
            unavailableMsg,
            latency,
            validation.RedactedCategories,
            new List<string> { "Hospital AI Strict Grounding Guard" },
            "ERROR");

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
    /// Kiểm tra Tương tác Thuốc Đa đơn, Dị ứng & Bệnh nền theo Dược thư Quốc gia (kết hợp tham vấn Gemini AI đã khử PII)
    /// </summary>
    [HttpPost("check-drug-interactions")]
    public async Task<IActionResult> CheckDrugInteractions([FromBody] CheckDrugInteractionsRequestDto request)
    {
        if (request == null || request.Medicines == null || !request.Medicines.Any())
        {
            return BadRequest(new { message = "Vui lòng cung cấp ít nhất một loại thuốc để kiểm tra an toàn." });
        }

        if (request.Medicines.Count > 30)
        {
            return BadRequest(new { message = "Tối đa 30 thuốc trong mỗi lượt kiểm tra tương tác." });
        }

        if ((!string.IsNullOrEmpty(request.PatientAllergies) && request.PatientAllergies.Length > 500) ||
            (!string.IsNullOrEmpty(request.PatientConditions) && request.PatientConditions.Length > 500))
        {
            return BadRequest(new { message = "Thông tin dị ứng hoặc bệnh nền không được vượt quá 500 ký tự." });
        }

        foreach (var med in request.Medicines)
        {
            if (med == null || string.IsNullOrWhiteSpace(med.MedicineName) || med.MedicineName.Trim().Length > 150)
            {
                return BadRequest(new { message = "Tên thuốc không hợp lệ hoặc vượt quá 150 ký tự." });
            }
        }

        var stopwatch = Stopwatch.StartNew();
        var staffName = User.FindFirstValue(ClaimTypes.Name) ?? "Nhân viên y tế";
        var userRole = User.FindFirstValue(ClaimTypes.Role) ?? "Doctor";

        var redactedCategories = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        // PII De-identification & Data Minimization trên mọi trường gửi đi
        string? sanitizedAllergies = null;
        if (!string.IsNullOrWhiteSpace(request.PatientAllergies))
        {
            var (clean, cats) = ClinicalGuardrails.SanitizePIIWithReport(request.PatientAllergies.Trim());
            sanitizedAllergies = clean;
            foreach (var c in cats) redactedCategories.Add(c);
        }

        string? sanitizedConditions = null;
        if (!string.IsNullOrWhiteSpace(request.PatientConditions))
        {
            var (clean, cats) = ClinicalGuardrails.SanitizePIIWithReport(request.PatientConditions.Trim());
            sanitizedConditions = clean;
            foreach (var c in cats) redactedCategories.Add(c);
        }

        var sanitizedMeds = new List<PrescribedMedicineInputDto>();
        foreach (var med in request.Medicines)
        {
            var (cleanName, c1) = ClinicalGuardrails.SanitizePIIWithReport(med.MedicineName.Trim());
            var (cleanIng, c2) = ClinicalGuardrails.SanitizePIIWithReport(med.ActiveIngredient?.Trim() ?? string.Empty);
            var (cleanDose, c3) = ClinicalGuardrails.SanitizePIIWithReport(med.Dosage?.Trim() ?? string.Empty);
            foreach (var c in c1.Concat(c2).Concat(c3)) redactedCategories.Add(c);

            sanitizedMeds.Add(new PrescribedMedicineInputDto
            {
                MedicineName = cleanName,
                ActiveIngredient = string.IsNullOrWhiteSpace(cleanIng) ? null : cleanIng,
                Dosage = string.IsNullOrWhiteSpace(cleanDose) ? null : cleanDose,
                Unit = med.Unit
            });
        }

        var response = EvaluateDrugInteractions(sanitizedMeds, sanitizedAllergies, sanitizedConditions);
        var modelSources = new List<string> { "Quy tắc Dược thư Quốc gia (Tất định nội bộ)" };

        if (ResolveValidApiKey() != null)
        {
            // Data Minimization: Chỉ gửi tên thuốc/hoạt chất, liều dùng và yếu tố dị ứng/bệnh nền đã ẩn danh
            var medSummary = string.Join("; ", sanitizedMeds.Select(m =>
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
                generationConfig = new { temperature = 0.1, maxOutputTokens = 1500, responseMimeType = "application/json" }
            };

            var geminiDdi = await CallGeminiAsync(payload, 15);
            if (geminiDdi.Ok)
            {
                var outCheck = ClinicalGuardrails.ValidateAndSanitizeOutput(geminiDdi.Text);
                if (outCheck.IsValid)
                {
                    foreach (var c in outCheck.RedactedCategories) redactedCategories.Add(c);
                    MergeGeminiDrugInteractions(response, outCheck.SafeText);
                    modelSources.Add($"Tham vấn Gemini AI ({geminiDdi.ModelUsed})");
                    response.ModelUsed = $"Ma trận Dược thư Quốc gia + {geminiDdi.ModelUsed}";
                }
            }
        }

        RecalculateOverallDrugRisk(response);
        stopwatch.Stop();
        response.LatencyMs = (int)stopwatch.ElapsedMilliseconds;

        await SaveAuditMetadataLogAsync(
            userRole,
            staffName,
            "DRUG_SAFETY_CHECK",
            response.ModelUsed,
            $"DDI_CHECK meds={sanitizedMeds.Count}",
            $"OverallRisk={response.OverallRisk}, Findings={response.Interactions.Count}",
            response.LatencyMs,
            redactedCategories.OrderBy(c => c).ToList(),
            modelSources,
            response.Interactions.Any() ? "WARNING" : "SUCCESS");

        return Ok(response);
    }

    private async Task SaveAuditMetadataLogAsync(
        string userRole,
        string staffName,
        string actionType,
        string modelUsed,
        string promptSourceForHash,
        string responseSourceForHash,
        int latency,
        List<string> redactedCategories,
        List<string> sources,
        string status)
    {
        try
        {
            var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var actorLabel = string.IsNullOrWhiteSpace(actorId)
                ? staffName
                : $"{staffName} (UID:{actorId[..Math.Min(8, actorId.Length)]})";

            await _aiLogService.CreateLogAsync(new CreateAILogDto
            {
                UserRole = userRole,
                DoctorName = actorLabel,
                ActionType = actionType,
                ModelUsed = modelUsed,
                // Audit Log: tuyệt đối không lưu PII, API Key hay toàn bộ prompt/response nhạy cảm
                PromptText = ClinicalGuardrails.BuildSafeAuditMetadata("PROMPT", promptSourceForHash, redactedCategories),
                ResponseText = ClinicalGuardrails.BuildSafeAuditMetadata("RESPONSE", responseSourceForHash, redactedCategories),
                LatencyMs = latency,
                PiiRedacted = redactedCategories.Count > 0,
                RedactedCategories = redactedCategories,
                Sources = sources,
                Status = status
            });
        }
        catch (Exception ex)
        {
            _logger.LogWarning("Không thể ghi Audit Log AI vào MongoDB ({ErrorType})", ex.GetType().Name);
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

    private static string SafeField(string? value, int maxLen = 400)
    {
        if (string.IsNullOrWhiteSpace(value)) return string.Empty;
        var clean = ClinicalGuardrails.SanitizePII(value.Trim());
        return clean.Length > maxLen ? clean[..maxLen] : clean;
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
                foreach (var el in arr.EnumerateArray().Take(20))
                {
                    var drugA = el.TryGetProperty("drugA", out var a) ? SafeField(a.GetString(), 150) : string.Empty;
                    var drugB = el.TryGetProperty("drugB", out var b) ? SafeField(b.GetString(), 150) : string.Empty;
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
                        Mechanism = el.TryGetProperty("mechanism", out var m) ? SafeField(m.GetString()) : string.Empty,
                        ClinicalEffect = el.TryGetProperty("clinicalEffect", out var ce) ? SafeField(ce.GetString()) : string.Empty,
                        ManagementAdvice = el.TryGetProperty("managementAdvice", out var ma) ? SafeField(ma.GetString()) : string.Empty,
                        Source = "Tham vấn Gemini AI"
                    });
                }
            }

            if (root.TryGetProperty("alternativeSuggestions", out var alts) && alts.ValueKind == JsonValueKind.Array)
            {
                foreach (var alt in alts.EnumerateArray().Take(10))
                {
                    var val = SafeField(alt.GetString(), 300);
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

    private sealed record EmrLookupResult(
        bool PatientFound,
        bool HasClinicalVisits,
        string? AnonymizedClinicalContext,
        string? Message,
        List<string> RedactedCategories);

    private static string? ResolvePatientLookupQuery(string rawPrompt, string? explicitQuery)
    {
        if (!string.IsNullOrWhiteSpace(explicitQuery))
        {
            var clean = explicitQuery.Trim();
            if (!clean.Contains("[BỆNH_NHÂN", StringComparison.OrdinalIgnoreCase) &&
                !clean.Contains("[MÃ_BN", StringComparison.OrdinalIgnoreCase))
            {
                return clean.Length > 120 ? clean[..120] : clean;
            }
        }

        if (string.IsNullOrWhiteSpace(rawPrompt)) return null;

        // 1. Khớp mã bệnh nhân BN2026xxxx
        var codeMatch = Regex.Match(rawPrompt, @"\b(BN[0-9]{4,14})\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        if (codeMatch.Success)
        {
            return codeMatch.Groups[1].Value.Trim().ToUpperInvariant();
        }

        // 2. Khớp họ tên tiếng Việt sau "bệnh nhân / người bệnh / bn / của"
        const string VnWord = @"[A-ZÀÁẢÃẠÂẦẤẨẪẬĂẰẮẲẴẶÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ][a-zàáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]+";
        var nameMatch = Regex.Match(
            rawPrompt,
            $@"((?i:\b(?:bệnh\s*nhân|người\s*bệnh|bn)\s*(?:tên\s*(?:là)?|:)?\s+))((?-i:{VnWord}(?:\s+{VnWord}){{1,4}}))",
            RegexOptions.CultureInvariant);
        if (nameMatch.Success)
        {
            return nameMatch.Groups[2].Value.Trim();
        }

        return null;
    }

    private static string NormalizeForPatientLookup(string input)
    {
        if (string.IsNullOrWhiteSpace(input)) return string.Empty;
        var decomposed = input.Trim().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(decomposed.Length);
        foreach (var ch in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark)
            {
                sb.Append(ch == 'đ' ? 'd' : ch == 'Đ' ? 'D' : char.ToLowerInvariant(ch));
            }
        }
        return Regex.Replace(sb.ToString().Normalize(NormalizationForm.FormC), @"\s+", " ").Trim();
    }

    private async Task<EmrLookupResult> BuildAnonymizedPatientEmrContextAsync(Guid? patientId, string? lookupQuery)
    {
        var cats = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "Hồ sơ EMR nội bộ (Đã ẩn danh PII)" };
        if (_dbContext == null)
        {
            return new EmrLookupResult(false, false, null, null, cats.ToList());
        }

        Patient? patient = null;
        if (patientId.HasValue)
        {
            patient = await _dbContext.Patients.AsNoTracking().FirstOrDefaultAsync(p => p.Id == patientId.Value);
        }
        else if (!string.IsNullOrWhiteSpace(lookupQuery))
        {
            var q = lookupQuery.Trim();
            if (Regex.IsMatch(q, @"^BN[0-9]{4,14}$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))
            {
                patient = await _dbContext.Patients.AsNoTracking()
                    .FirstOrDefaultAsync(p => p.PatientCode == q.ToUpperInvariant());
            }
            else
            {
                var normQuery = NormalizeForPatientLookup(q);
                var candidates = await _dbContext.Patients.AsNoTracking()
                    .Where(p => p.FullName.Contains(q) || p.PatientCode.Contains(q))
                    .Select(p => new { p.Id, p.FullName, p.PatientCode })
                    .Take(10)
                    .ToListAsync();

                if (candidates.Count == 0)
                {
                    var allMinimal = await _dbContext.Patients.AsNoTracking()
                        .Select(p => new { p.Id, p.FullName, p.PatientCode })
                        .ToListAsync();
                    candidates = allMinimal
                        .Where(p => NormalizeForPatientLookup(p.FullName).Contains(normQuery, StringComparison.Ordinal))
                        .Take(10)
                        .ToList();
                }

                if (candidates.Count > 0)
                {
                    var candidateIds = candidates.Select(c => c.Id).ToList();
                    var examCounts = await _dbContext.Examinations.AsNoTracking()
                        .Where(e => candidateIds.Contains(e.PatientId))
                        .GroupBy(e => e.PatientId)
                        .Select(g => new { PatientId = g.Key, Count = g.Count() })
                        .ToDictionaryAsync(x => x.PatientId, x => x.Count);

                    var bestId = candidates
                        .OrderByDescending(c => string.Equals(NormalizeForPatientLookup(c.FullName), normQuery, StringComparison.Ordinal))
                        .ThenByDescending(c => examCounts.GetValueOrDefault(c.Id, 0))
                        .Select(c => c.Id)
                        .First();

                    patient = await _dbContext.Patients.AsNoTracking().FirstOrDefaultAsync(p => p.Id == bestId);
                }
            }
        }

        if (patient == null)
        {
            return new EmrLookupResult(
                false,
                false,
                null,
                "Không tìm thấy hồ sơ bệnh nhân khớp trong cơ sở dữ liệu Bệnh viện (HospitalAI_DB). Vui lòng kiểm tra lại Họ tên hoặc Mã bệnh nhân (ví dụ: BN2026000002).",
                cats.ToList());
        }

        var allergies = await _dbContext.PatientAllergies.AsNoTracking()
            .Where(a => a.PatientId == patient.Id)
            .ToListAsync();
        var histories = await _dbContext.MedicalHistories.AsNoTracking()
            .Where(h => h.PatientId == patient.Id)
            .ToListAsync();
        var exams = await _dbContext.Examinations.AsNoTracking()
            .Include(e => e.PrescriptionDetails)
            .Include(e => e.ServiceOrderDetails)
            .Where(e => e.PatientId == patient.Id)
            .OrderByDescending(e => e.ExaminationDate)
            .Take(5)
            .ToListAsync();

        var age = Math.Max(0, DateTime.UtcNow.Year - patient.DateOfBirth.Year);
        if (patient.DateOfBirth.Date > DateTime.UtcNow.AddYears(-age).Date && age > 0) age--;

        if (exams.Count == 0 && allergies.Count == 0 && histories.Count == 0)
        {
            return new EmrLookupResult(
                true,
                false,
                null,
                $"Bệnh nhân [Đã ẩn danh] (Giới tính: {patient.Gender}, {age} tuổi) đã có hồ sơ hành chính trong CSDL nhưng chưa có lượt khám, tiền sử hay đơn thuốc ngoại trú nào được ghi nhận.",
                cats.ToList());
        }

        var sb = new StringBuilder();
        sb.AppendLine("DỮ LIỆU HỒ SƠ BỆNH ÁN ĐIỆN TỬ (EMR) TRUY XUẤT TỪ CSDL BỆNH VIỆN (ĐÃ KHỬ PII):");
        sb.AppendLine($"- Thông tin chung (ẩn danh): [BỆNH_NHÂN_ĐÃ_ẨN_DANH], Giới tính: {patient.Gender}, Tuổi: {age} tuổi");

        if (allergies.Count > 0)
        {
            var allTxt = string.Join("; ", allergies.Select(a => $"{a.Allergen} ({a.AllergyType} - Mức độ: {a.Severity})"));
            sb.AppendLine($"- Tiền sử dị ứng: {allTxt}");
        }
        else
        {
            sb.AppendLine("- Tiền sử dị ứng: Chưa ghi nhận");
        }

        if (histories.Count > 0)
        {
            var histTxt = string.Join("; ", histories.Select(h => string.IsNullOrWhiteSpace(h.Notes) ? h.DiseaseName : $"{h.DiseaseName} ({h.Notes})"));
            sb.AppendLine($"- Tiền sử bệnh lý nền: {histTxt}");
        }

        sb.AppendLine($"- Tổng số lượt khám gần nhất cung cấp: {exams.Count}");
        for (int i = 0; i < exams.Count; i++)
        {
            var ex = exams[i];
            sb.AppendLine($"\n[Lượt khám #{i + 1} | Ngày: {ex.ExaminationDate:yyyy-MM-dd HH:mm} | Khoa: {ex.DepartmentName} | Trạng thái: {ex.Status}]");

            var vitals = new List<string>();
            if (ex.PulseRate > 0) vitals.Add($"Mạch {ex.PulseRate} l/p");
            if (!string.IsNullOrWhiteSpace(ex.BloodPressure)) vitals.Add($"HA {ex.BloodPressure} mmHg");
            if (ex.Temperature > 0) vitals.Add($"Nhiệt độ {ex.Temperature}°C");
            if (ex.RespiratoryRate > 0) vitals.Add($"Nhịp thở {ex.RespiratoryRate} l/p");
            if (ex.Height > 0 && ex.Weight > 0)
            {
                var hMeter = (double)ex.Height / 100.0;
                var bmi = hMeter > 0 ? Math.Round((double)ex.Weight / (hMeter * hMeter), 1) : 0;
                vitals.Add($"Cao {ex.Height}cm, Nặng {ex.Weight}kg (BMI {bmi})");
            }
            if (vitals.Count > 0) sb.AppendLine($"  + Sinh hiệu: {string.Join(", ", vitals)}");

            if (!string.IsNullOrWhiteSpace(ex.ReasonForAdmission)) sb.AppendLine($"  + Lý do khám: {ex.ReasonForAdmission}");
            if (!string.IsNullOrWhiteSpace(ex.Subjective)) sb.AppendLine($"  + Triệu chứng / SOAP (S): {ex.Subjective}");
            if (!string.IsNullOrWhiteSpace(ex.PathologicalProcess)) sb.AppendLine($"  + Quá trình bệnh lý: {ex.PathologicalProcess}");
            if (!string.IsNullOrWhiteSpace(ex.GeneralExamination)) sb.AppendLine($"  + Khám toàn thân: {ex.GeneralExamination}");
            if (!string.IsNullOrWhiteSpace(ex.PreliminaryDiagnosis)) sb.AppendLine($"  + Chẩn đoán sơ bộ: {ex.PreliminaryDiagnosis}");

            var icdPart = !string.IsNullOrWhiteSpace(ex.ICD10Code) ? $"{ex.ICD10Code} - {ex.ICD10Name}" : ex.ICD10Name;
            if (!string.IsNullOrWhiteSpace(ex.Assessment) || !string.IsNullOrWhiteSpace(icdPart))
            {
                sb.AppendLine($"  + Chẩn đoán & ICD-10: {ex.Assessment} | ICD-10: {icdPart}");
            }
            if (!string.IsNullOrWhiteSpace(ex.DifferentialDiagnosis)) sb.AppendLine($"  + Chẩn đoán phân biệt: {ex.DifferentialDiagnosis}");
            if (!string.IsNullOrWhiteSpace(ex.SymptomProgress)) sb.AppendLine($"  + Diễn tiến lâm sàng: {ex.SymptomProgress}");

            if (ex.ServiceOrderDetails != null && ex.ServiceOrderDetails.Any())
            {
                var clsList = string.Join("; ", ex.ServiceOrderDetails.Select(s =>
                    string.IsNullOrWhiteSpace(s.Result) ? $"{s.ServiceName} ({s.Status})" : $"{s.ServiceName}: {s.Result}"));
                sb.AppendLine($"  + Cận lâm sàng (CLS): {clsList}");
            }

            if (ex.PrescriptionDetails != null && ex.PrescriptionDetails.Any())
            {
                var rxList = string.Join("; ", ex.PrescriptionDetails.Select(p =>
                    $"{p.MedicineName} x{p.Quantity} {p.Unit} ({p.DosageInstruction})"));
                sb.AppendLine($"  + Đơn thuốc đã kê: {rxList}");
            }

            if (!string.IsNullOrWhiteSpace(ex.Plan)) sb.AppendLine($"  + Kế hoạch điều trị: {ex.Plan}");
            if (!string.IsNullOrWhiteSpace(ex.NextTreatmentPlan)) sb.AppendLine($"  + Hướng xử trí: {ex.NextTreatmentPlan}");
            if (!string.IsNullOrWhiteSpace(ex.DietaryAdvice)) sb.AppendLine($"  + Dặn dò dinh dưỡng: {ex.DietaryAdvice}");
            if (!string.IsNullOrWhiteSpace(ex.FollowUpAppointment)) sb.AppendLine($"  + Hẹn tái khám: {ex.FollowUpAppointment}");
        }

        // Defense-in-depth: Khử PII lần nữa trên toàn bộ văn bản bệnh án trước khi gửi ra Gemini
        var contextText = sb.ToString();
        if (!string.IsNullOrWhiteSpace(patient.FullName))
        {
            contextText = Regex.Replace(contextText, Regex.Escape(patient.FullName), "[BỆNH_NHÂN_ĐÃ_ẨN_DANH]", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
            cats.Add("Họ tên");
        }
        if (!string.IsNullOrWhiteSpace(patient.PatientCode))
        {
            contextText = Regex.Replace(contextText, Regex.Escape(patient.PatientCode), "[MÃ_BN_ĐÃ_ẨN_DANH]", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
            cats.Add("Mã bệnh nhân");
        }

        var (finalSanitized, autoCats) = ClinicalGuardrails.SanitizePIIWithReport(contextText);
        foreach (var c in autoCats) cats.Add(c);

        return new EmrLookupResult(true, true, finalSanitized, null, cats.OrderBy(c => c).ToList());
    }
}
