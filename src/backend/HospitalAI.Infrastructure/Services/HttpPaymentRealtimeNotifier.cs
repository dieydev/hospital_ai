using HospitalAI.Application.Interfaces;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using System;
using System.Globalization;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace HospitalAI.Infrastructure.Services;

/// <summary>
/// Đồng bộ trạng thái thanh toán thời gian thực từ ExaminationService sang QueueHub (/hubs/queue)
/// qua endpoint nội bộ có xác thực HMAC-SHA256, không làm gián đoạn luồng gạch nợ nếu QueueService bận.
/// </summary>
public sealed class HttpPaymentRealtimeNotifier : IPaymentRealtimeNotifier
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;
    private readonly ILogger<HttpPaymentRealtimeNotifier>? _logger;

    public HttpPaymentRealtimeNotifier(
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        ILogger<HttpPaymentRealtimeNotifier>? logger = null)
    {
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
        _logger = logger;
    }

    public async Task NotifyBillingUpdatedAsync(
        Guid billingId,
        string status,
        string? paymentCode,
        Guid? appointmentId,
        string? paymentMethod,
        string? transactionRef,
        CancellationToken ct = default)
    {
        var baseUrl = _configuration["Services:QueueServiceUrl"] ?? Environment.GetEnvironmentVariable("QUEUE_SERVICE_URL");
        var sharedKey = ServiceHostExtensions.ResolveInternalServiceKey(_configuration);
        if (string.IsNullOrWhiteSpace(baseUrl) || string.IsNullOrWhiteSpace(sharedKey))
        {
            return;
        }

        try
        {
            var payload = JsonSerializer.Serialize(new
            {
                billingId,
                status,
                paymentCode,
                appointmentId,
                paymentMethod,
                transactionRef,
                updatedAt = DateTime.UtcNow
            });

            var ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
            var sig = ServiceHostExtensions.ComputeInternalHmac(sharedKey, ts, payload);

            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(2);

            using var req = new HttpRequestMessage(
                HttpMethod.Post,
                $"{baseUrl.TrimEnd('/')}/api/queue/internal/payment-settled");
            req.Headers.Add("X-Internal-Timestamp", ts);
            req.Headers.Add("X-Internal-Signature", sig);
            req.Content = new StringContent(payload, Encoding.UTF8, "application/json");

            await client.SendAsync(req, ct);
        }
        catch (Exception ex)
        {
            _logger?.LogDebug(ex, "Không thể phát thông báo realtime thanh toán tới QueueService cho hóa đơn {BillingId}.", billingId);
        }
    }
}
