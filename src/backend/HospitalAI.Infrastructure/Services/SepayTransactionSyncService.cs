using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using HospitalAI.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace HospitalAI.Infrastructure.Services;

public sealed record SepaySyncSummary(
    bool Enabled,
    bool SkippedByCooldown,
    int FetchedCount,
    int MatchedProcessedCount,
    string? Message = null);

public interface ISepayTransactionSyncService
{
    Task<SepaySyncSummary> SyncRecentTransactionsAsync(
        HospitalDbContext dbContext,
        SepayPaymentOptions options,
        IPaymentRealtimeNotifier? realtimeNotifier = null,
        bool bypassCooldown = false,
        CancellationToken ct = default);
}

/// <summary>
/// Dịch vụ kéo danh sách giao dịch ngân hàng thật từ SePay UserAPI (my.sepay.vn) về máy chủ nội bộ (localhost/LAN).
/// Giúp thanh toán VietQR thật tự động gạch nợ qua chính luồng nguyên tử BillingSettlementService mà không cần ngrok hay thay đổi Webhook công khai.
/// </summary>
public sealed class SepayTransactionSyncService : ISepayTransactionSyncService
{
    private const string SepayTransactionsListEndpoint = "https://my.sepay.vn/userapi/transactions/list";
    private static readonly TimeSpan AutoPollCooldown = TimeSpan.FromMilliseconds(2500);
    private static readonly TimeSpan ManualSyncMinInterval = TimeSpan.FromMilliseconds(1000);
    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(8);

    private readonly IHttpClientFactory? _httpClientFactory;
    private readonly HttpClient? _overrideHttpClient;
    private readonly ILogger<SepayTransactionSyncService>? _logger;
    private readonly Func<DateTimeOffset> _utcNowProvider;
    private readonly SemaphoreSlim _syncLock = new(1, 1);

    private DateTimeOffset _lastAttemptUtc = DateTimeOffset.MinValue;
    private DateTimeOffset _retryAfterUtc = DateTimeOffset.MinValue;

    public SepayTransactionSyncService(
        IHttpClientFactory httpClientFactory,
        ILogger<SepayTransactionSyncService>? logger = null)
    {
        _httpClientFactory = httpClientFactory ?? throw new ArgumentNullException(nameof(httpClientFactory));
        _logger = logger;
        _utcNowProvider = () => DateTimeOffset.UtcNow;
    }

    private SepayTransactionSyncService(
        HttpClient httpClient,
        ILogger<SepayTransactionSyncService>? logger,
        Func<DateTimeOffset>? utcNowProvider)
    {
        _overrideHttpClient = httpClient ?? throw new ArgumentNullException(nameof(httpClient));
        _logger = logger;
        _utcNowProvider = utcNowProvider ?? (() => DateTimeOffset.UtcNow);
    }

    public static SepayTransactionSyncService CreateForTesting(
        HttpClient httpClient,
        ILogger<SepayTransactionSyncService>? logger = null,
        Func<DateTimeOffset>? utcNowProvider = null)
    {
        return new SepayTransactionSyncService(httpClient, logger, utcNowProvider);
    }

    public async Task<SepaySyncSummary> SyncRecentTransactionsAsync(
        HospitalDbContext dbContext,
        SepayPaymentOptions options,
        IPaymentRealtimeNotifier? realtimeNotifier = null,
        bool bypassCooldown = false,
        CancellationToken ct = default)
    {
        if (!options.HasApiToken || string.IsNullOrWhiteSpace(options.AccountNumber))
        {
            return new SepaySyncSummary(false, false, 0, 0, "Chưa cấu hình SEPAY_API_TOKEN hoặc số tài khoản nhận tiền.");
        }

        await _syncLock.WaitAsync(ct);
        try
        {
            var now = _utcNowProvider();
            if (now < _retryAfterUtc)
            {
                return new SepaySyncSummary(true, true, 0, 0, "Đang tạm giãn nhịp gọi SePay API theo giới hạn tốc độ.");
            }

            var minInterval = bypassCooldown ? ManualSyncMinInterval : AutoPollCooldown;
            if (_lastAttemptUtc != DateTimeOffset.MinValue && (now - _lastAttemptUtc) < minInterval)
            {
                return new SepaySyncSummary(true, true, 0, 0, "Đang dùng kết quả kiểm tra SePay gần nhất.");
            }

            _lastAttemptUtc = now;

            var client = _overrideHttpClient ?? _httpClientFactory!.CreateClient(nameof(SepayTransactionSyncService));
            var requestUri = $"{SepayTransactionsListEndpoint}?account_number={Uri.EscapeDataString(options.AccountNumber.Trim())}&limit=25";

            using var request = new HttpRequestMessage(HttpMethod.Get, requestUri);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.ApiToken.Trim());
            request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));

            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(RequestTimeout);

            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeoutCts.Token);

            if (response.StatusCode == HttpStatusCode.TooManyRequests)
            {
                var retrySeconds = 5;
                if (response.Headers.TryGetValues("x-sepay-userapi-retry-after", out var retryValues) &&
                    int.TryParse(retryValues.FirstOrDefault(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsedRetry))
                {
                    retrySeconds = Math.Clamp(parsedRetry, 2, 60);
                }

                _retryAfterUtc = _utcNowProvider().AddSeconds(retrySeconds);
                _logger?.LogWarning("SePay UserAPI rate-limited (HTTP 429). Backing off for {RetrySeconds}s.", retrySeconds);
                return new SepaySyncSummary(true, true, 0, 0, $"SePay API đang giới hạn tần suất, tự thử lại sau {retrySeconds} giây.");
            }

            if (response.StatusCode == HttpStatusCode.Unauthorized || response.StatusCode == HttpStatusCode.Forbidden)
            {
                _logger?.LogWarning("SePay UserAPI rejected configured token with HTTP {StatusCode}.", (int)response.StatusCode);
                return new SepaySyncSummary(true, false, 0, 0, "SEPAY_API_TOKEN không hợp lệ hoặc đã hết hạn.");
            }

            if (!response.IsSuccessStatusCode)
            {
                _logger?.LogWarning("SePay UserAPI returned HTTP {StatusCode}.", (int)response.StatusCode);
                return new SepaySyncSummary(true, false, 0, 0, $"SePay API phản hồi mã {(int)response.StatusCode}.");
            }

            var json = await response.Content.ReadAsStringAsync(timeoutCts.Token);
            if (string.IsNullOrWhiteSpace(json))
            {
                return new SepaySyncSummary(true, false, 0, 0, "Phản hồi SePay API trống.");
            }

            var candidates = ParseIncomingTransactions(json, options);
            if (candidates.Count == 0)
            {
                return new SepaySyncSummary(true, false, 0, 0, "Chưa thấy giao dịch mới khớp mã thanh toán bệnh viện.");
            }

            // Lọc trước trong DB: chỉ xử lý giao dịch có mã thanh toán thực sự tồn tại trong hệ thống
            // và chưa từng ghi nhận SepayTransactionId, tránh lưu giao dịch cá nhân ngoài bệnh viện.
            var candidateCodes = candidates
                .Select(c => c.ExtractedPaymentCode)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            var candidateIds = candidates
                .Select(c => c.Payload.Id)
                .Distinct()
                .ToList();

            var knownCodes = (await dbContext.Billings
                .AsNoTracking()
                .Where(b => b.PaymentCode != null && candidateCodes.Contains(b.PaymentCode))
                .Select(b => b.PaymentCode!)
                .ToListAsync(ct))
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            if (knownCodes.Count == 0)
            {
                return new SepaySyncSummary(true, false, candidates.Count, 0, "Chưa có giao dịch khớp hóa đơn hiện tại.");
            }

            var processedTxnIds = (await dbContext.SepayWebhookTransactions
                .AsNoTracking()
                .Where(t => candidateIds.Contains(t.SepayTransactionId))
                .Select(t => t.SepayTransactionId)
                .ToListAsync(ct))
                .ToHashSet();

            var matchedProcessedCount = 0;
            var settlementTimestamp = _utcNowProvider().ToUnixTimeSeconds();

            foreach (var item in candidates.OrderBy(c => c.Payload.Id))
            {
                if (!knownCodes.Contains(item.ExtractedPaymentCode) || processedTxnIds.Contains(item.Payload.Id))
                {
                    continue;
                }

                var result = await BillingSettlementService.ProcessSepayWebhookAsync(
                    dbContext,
                    item.Payload,
                    settlementTimestamp,
                    options,
                    ct);

                if ((result.Code == SettlementOutcomeCode.Success || result.Code == SettlementOutcomeCode.DiscrepancyRecorded) &&
                    result.Billing != null)
                {
                    matchedProcessedCount++;
                    processedTxnIds.Add(item.Payload.Id);

                    if (realtimeNotifier != null)
                    {
                        await realtimeNotifier.NotifyBillingUpdatedAsync(
                            result.Billing.Id,
                            result.Billing.Status,
                            result.Billing.PaymentCode,
                            result.Billing.AppointmentId,
                            result.Billing.PaymentMethod,
                            result.Billing.TransactionRef);
                    }
                }
            }

            return new SepaySyncSummary(
                true,
                false,
                candidates.Count,
                matchedProcessedCount,
                matchedProcessedCount > 0
                    ? $"Đã đối soát tự động {matchedProcessedCount} giao dịch từ SePay."
                    : "Chưa phát hiện giao dịch mới khớp hóa đơn.");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            _logger?.LogWarning("SePay UserAPI sync timed out after {TimeoutSeconds}s.", RequestTimeout.TotalSeconds);
            return new SepaySyncSummary(true, false, 0, 0, "Kết nối tới SePay API quá thời gian chờ.");
        }
        catch (HttpRequestException ex)
        {
            _logger?.LogWarning(ex, "Network error while polling SePay UserAPI.");
            return new SepaySyncSummary(true, false, 0, 0, "Không thể kết nối tới SePay API từ máy cục bộ.");
        }
        catch (JsonException ex)
        {
            _logger?.LogWarning(ex, "Invalid JSON received from SePay UserAPI.");
            return new SepaySyncSummary(true, false, 0, 0, "Dữ liệu phản hồi SePay API không đúng định dạng.");
        }
        finally
        {
            _syncLock.Release();
        }
    }

    private sealed record CandidateTransaction(string ExtractedPaymentCode, SepayWebhookPayloadDto Payload);

    private static List<CandidateTransaction> ParseIncomingTransactions(string json, SepayPaymentOptions options)
    {
        var results = new List<CandidateTransaction>();
        using var doc = JsonDocument.Parse(json);

        if (!doc.RootElement.TryGetProperty("transactions", out var txArray) ||
            txArray.ValueKind != JsonValueKind.Array)
        {
            return results;
        }

        var expectedAcc = BillingSettlementService.NormalizeAccountNumber(options.AccountNumber);
        var expectedSubAcc = BillingSettlementService.NormalizeAccountNumber(options.SubAccount);

        foreach (var el in txArray.EnumerateArray())
        {
            var txnId = ReadLong(el, "id");
            if (txnId <= 0) continue;

            var amountIn = ReadDecimal(el, "amount_in");
            var amountOut = ReadDecimal(el, "amount_out");
            if (amountIn <= 0m || amountOut > 0m) continue;

            var accountNo = ReadString(el, "account_number");
            var subAccount = ReadString(el, "sub_account");

            var accountMatched = !string.IsNullOrEmpty(expectedAcc) &&
                                 string.Equals(BillingSettlementService.NormalizeAccountNumber(accountNo), expectedAcc, StringComparison.Ordinal);
            var subMatched = string.IsNullOrEmpty(expectedSubAcc) ||
                             string.Equals(BillingSettlementService.NormalizeAccountNumber(subAccount), expectedSubAcc, StringComparison.Ordinal);
            if (!accountMatched || !subMatched) continue;

            var codeField = ReadString(el, "code");
            var contentField = ReadString(el, "transaction_content");
            var extractedCode = PaymentQrHelper.ExtractPaymentCode(codeField, contentField, contentField, options.PaymentPrefix);
            if (string.IsNullOrWhiteSpace(extractedCode)) continue;

            results.Add(new CandidateTransaction(
                extractedCode,
                new SepayWebhookPayloadDto
                {
                    Id = txnId,
                    Gateway = ReadString(el, "bank_brand_name") ?? options.BankCode,
                    TransactionDate = ReadString(el, "transaction_date"),
                    AccountNumber = accountNo,
                    SubAccount = subAccount,
                    Code = codeField,
                    Content = contentField,
                    TransferType = "in",
                    Description = contentField,
                    TransferAmount = amountIn,
                    Accumulated = ReadNullableDecimal(el, "accumulated"),
                    ReferenceCode = ReadString(el, "reference_number")
                }));
        }

        return results;
    }

    private static string? ReadString(JsonElement el, string prop)
    {
        if (!el.TryGetProperty(prop, out var value) || value.ValueKind == JsonValueKind.Null) return null;
        return value.ValueKind switch
        {
            JsonValueKind.String => value.GetString(),
            JsonValueKind.Number => value.GetRawText(),
            _ => null
        };
    }

    private static long ReadLong(JsonElement el, string prop)
    {
        if (!el.TryGetProperty(prop, out var value)) return 0;
        if (value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var n)) return n;
        if (value.ValueKind == JsonValueKind.String &&
            long.TryParse(value.GetString()?.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed))
        {
            return parsed;
        }
        return 0;
    }

    private static decimal ReadDecimal(JsonElement el, string prop)
    {
        return ReadNullableDecimal(el, prop) ?? 0m;
    }

    private static decimal? ReadNullableDecimal(JsonElement el, string prop)
    {
        if (!el.TryGetProperty(prop, out var value) || value.ValueKind == JsonValueKind.Null) return null;
        if (value.ValueKind == JsonValueKind.Number && value.TryGetDecimal(out var n)) return n;
        if (value.ValueKind == JsonValueKind.String &&
            decimal.TryParse(value.GetString()?.Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out var parsed))
        {
            return parsed;
        }
        return null;
    }
}
