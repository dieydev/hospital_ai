using HospitalAI.Application.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Text;

namespace HospitalAI.Infrastructure.Services;

public class VNPayService : IPaymentService
{
    private readonly IConfiguration _configuration;

    public VNPayService(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public string CreatePaymentUrl(PaymentInformationModel model, string ipAddress)
    {
        var timeZoneById = TimeZoneInfo.FindSystemTimeZoneById("SE Asia Standard Time");
        var timeNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, timeZoneById);

        var vnp_TmnCode = _configuration["Vnpay:TmnCode"];
        var vnp_HashSecret = _configuration["Vnpay:HashSecret"];
        var vnp_Url = _configuration["Vnpay:BaseUrl"];
        var vnp_ReturnUrl = !string.IsNullOrEmpty(model.ReturnUrl) ? model.ReturnUrl : _configuration["Vnpay:ReturnUrl"];
        var vnp_Command = _configuration["Vnpay:Command"];
        var vnp_Version = _configuration["Vnpay:Version"];

        var vnpayData = new Dictionary<string, string>
        {
            { "vnp_Version", vnp_Version ?? "2.1.0" },
            { "vnp_Command", vnp_Command ?? "pay" },
            { "vnp_TmnCode", vnp_TmnCode! },
            { "vnp_Amount", ((long)Math.Round(model.Amount * 100, MidpointRounding.AwayFromZero)).ToString(System.Globalization.CultureInfo.InvariantCulture) },
            { "vnp_CreateDate", timeNow.ToString("yyyyMMddHHmmss") },
            { "vnp_ExpireDate", timeNow.AddMinutes(15).ToString("yyyyMMddHHmmss") },
            { "vnp_CurrCode", "VND" },
            { "vnp_IpAddr", ipAddress },
            { "vnp_Locale", "vn" },
            { "vnp_OrderInfo", model.OrderDescription },
            { "vnp_OrderType", "other" },
            { "vnp_ReturnUrl", vnp_ReturnUrl! },
            { "vnp_TxnRef", model.OrderId }
        };

        var sortedData = vnpayData.OrderBy(x => x.Key).ToDictionary(x => x.Key, x => x.Value);
        var queryString = new StringBuilder();
        var hashData = new StringBuilder();

        foreach (var (key, value) in sortedData)
        {
            if (!string.IsNullOrEmpty(value))
            {
                hashData.Append(key).Append('=').Append(WebUtility.UrlEncode(value)).Append('&');
                queryString.Append(key).Append('=').Append(WebUtility.UrlEncode(value)).Append('&');
            }
        }

        if (hashData.Length > 0)
        {
            hashData.Remove(hashData.Length - 1, 1);
            queryString.Remove(queryString.Length - 1, 1);
        }

        var vnp_SecureHash = HmacSHA512(vnp_HashSecret!, hashData.ToString());
        return $"{vnp_Url}?{queryString}&vnp_SecureHash={vnp_SecureHash}";
    }

    public bool ValidateSignature(IDictionary<string, string> collections)
    {
        if (collections == null ||
            !collections.TryGetValue("vnp_SecureHash", out var vnp_SecureHash) ||
            string.IsNullOrWhiteSpace(vnp_SecureHash))
        {
            return false;
        }

        var vnp_HashSecret = _configuration["Vnpay:HashSecret"];
        if (string.IsNullOrWhiteSpace(vnp_HashSecret))
        {
            return false;
        }

        var vnpayData = collections
            .Where(x => x.Key.StartsWith("vnp_") && x.Key != "vnp_SecureHash" && x.Key != "vnp_SecureHashType")
            .OrderBy(x => x.Key)
            .ToDictionary(x => x.Key, x => x.Value.ToString());

        var hashData = new StringBuilder();
        foreach (var (key, value) in vnpayData)
        {
            if (!string.IsNullOrEmpty(value))
            {
                hashData.Append(key).Append('=').Append(WebUtility.UrlEncode(value)).Append('&');
            }
        }

        if (hashData.Length > 0)
        {
            hashData.Remove(hashData.Length - 1, 1);
        }

        var checkSignature = HmacSHA512(vnp_HashSecret, hashData.ToString());
        var expectedBytes = Encoding.UTF8.GetBytes(checkSignature.ToUpperInvariant());
        var providedBytes = Encoding.UTF8.GetBytes(vnp_SecureHash.Trim().ToUpperInvariant());
        return expectedBytes.Length == providedBytes.Length &&
               CryptographicOperations.FixedTimeEquals(expectedBytes, providedBytes);
    }

    internal static string HmacSHA512(string key, string inputData)
    {
        var hash = new StringBuilder();
        byte[] keyBytes = Encoding.UTF8.GetBytes(key);
        byte[] inputBytes = Encoding.UTF8.GetBytes(inputData);
        using (var hmac = new HMACSHA512(keyBytes))
        {
            byte[] hashValue = hmac.ComputeHash(inputBytes);
            foreach (var theByte in hashValue)
            {
                hash.Append(theByte.ToString("x2"));
            }
        }
        return hash.ToString();
    }
}

/// <summary>
/// Đọc trạng thái cấu hình VNPay (không trả về giá trị bí mật).
/// VNPay chỉ được bật khi có đủ TmnCode + HashSecret + BaseUrl thật do VNPay cấp.
/// </summary>
public static class VnpayConfig
{
    public static bool IsConfigured(IConfiguration? configuration)
    {
        var tmn = configuration?["Vnpay:TmnCode"];
        var secret = configuration?["Vnpay:HashSecret"];
        var baseUrl = configuration?["Vnpay:BaseUrl"];
        var returnUrl = configuration?["Vnpay:ReturnUrl"];
        return !string.IsNullOrWhiteSpace(tmn) &&
               !string.IsNullOrWhiteSpace(secret) &&
               !string.IsNullOrWhiteSpace(baseUrl) &&
               !string.IsNullOrWhiteSpace(returnUrl) &&
               !tmn.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase) &&
               !secret.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase) &&
               !returnUrl.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase) &&
               Uri.TryCreate(baseUrl, UriKind.Absolute, out var u) && u.Scheme == Uri.UriSchemeHttps &&
               Uri.TryCreate(returnUrl, UriKind.Absolute, out var ret) &&
               (ret.Scheme == Uri.UriSchemeHttp || ret.Scheme == Uri.UriSchemeHttps);
    }

    public static bool IsSandbox(IConfiguration? configuration)
    {
        var baseUrl = configuration?["Vnpay:BaseUrl"] ?? string.Empty;
        return baseUrl.Contains("sandbox", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Chỉ cho phép gạch nợ từ Return URL (trình duyệt) khi đang ở VNPay Sandbox và bật cờ rõ ràng
    /// (môi trường local không nhận được IPN). Production luôn chỉ gạch nợ qua IPN server-to-server.
    /// </summary>
    public static bool AllowSettleOnReturn(IConfiguration? configuration)
    {
        return IsSandbox(configuration) &&
               bool.TryParse(configuration?["Vnpay:SettleOnReturnInSandbox"], out var flag) && flag;
    }
}
