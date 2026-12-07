using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using System;
using System.Globalization;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

namespace HospitalAI.Infrastructure.Services;

/// <summary>
/// Tiện ích cấu hình CORS, ForwardedHeaders và xác thực nội bộ giữa các microservice.
/// </summary>
public static class ServiceHostExtensions
{
    public const string DefaultCorsPolicyName = "HospitalCorsPolicy";

    public static string[] ResolveAllowedCorsOrigins(IConfiguration configuration)
    {
        var fromArray = configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();
        var rawCsv = configuration["Cors:AllowedOriginsCsv"] ?? Environment.GetEnvironmentVariable("CORS_ALLOWED_ORIGINS") ?? string.Empty;
        var fromCsv = rawCsv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

        var combined = fromArray
            .Concat(fromCsv)
            .Where(o => !string.IsNullOrWhiteSpace(o) && o != "*")
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();

        return combined.Length > 0
            ? combined
            : new[] { "http://localhost:5173", "http://localhost:3000", "http://localhost:3001", "http://localhost:3002", "http://localhost:5000" };
    }

    public static IServiceCollection AddHospitalCors(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        var allowedOrigins = ResolveAllowedCorsOrigins(configuration);

        services.AddCors(options =>
        {
            options.AddPolicy(DefaultCorsPolicyName, policy =>
            {
                if (environment.IsDevelopment())
                {
                    policy.SetIsOriginAllowed(_ => true)
                          .WithMethods("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS")
                          .AllowAnyHeader()
                          .AllowCredentials();
                }
                else
                {
                    policy.WithOrigins(allowedOrigins)
                          .WithMethods("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS")
                          .AllowAnyHeader()
                          .AllowCredentials();
                }
            });
        });

        services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            options.KnownNetworks.Clear();
            options.KnownProxies.Clear();
        });

        return services;
    }

    public static string ResolveInternalServiceKey(IConfiguration? configuration)
    {
        var direct = configuration?["InternalService:Key"] ?? Environment.GetEnvironmentVariable("INTERNAL_SERVICE_KEY");
        if (!string.IsNullOrWhiteSpace(direct)) return direct.Trim();

        var sigSecret = configuration?["DigitalSignature:SecretKey"] ?? Environment.GetEnvironmentVariable("DIGITAL_SIGNATURE_SECRET");
        if (string.IsNullOrWhiteSpace(sigSecret)) return string.Empty;

        var derived = HMACSHA256.HashData(
            Encoding.UTF8.GetBytes(sigSecret.Trim()),
            Encoding.UTF8.GetBytes("hospitalai-internal-realtime-bridge-v1"));
        return Convert.ToHexString(derived);
    }

    public static string ComputeInternalHmac(string key, string timestampSeconds, string rawBody)
    {
        var data = Encoding.UTF8.GetBytes($"{timestampSeconds}.{rawBody}");
        var mac = HMACSHA256.HashData(Encoding.UTF8.GetBytes(key), data);
        return $"sha256={Convert.ToHexString(mac).ToLowerInvariant()}";
    }

    public static bool VerifyInternalHmac(IConfiguration? configuration, string? timestampHeader, string? signatureHeader, string rawBody)
    {
        var key = ResolveInternalServiceKey(configuration);
        if (string.IsNullOrWhiteSpace(key) ||
            string.IsNullOrWhiteSpace(timestampHeader) ||
            string.IsNullOrWhiteSpace(signatureHeader))
        {
            return false;
        }

        if (!long.TryParse(timestampHeader.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var ts))
            return false;

        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (Math.Abs(now - ts) > 120)
            return false;

        var expected = ComputeInternalHmac(key, timestampHeader.Trim(), rawBody);
        var a = Encoding.UTF8.GetBytes(expected);
        var b = Encoding.UTF8.GetBytes(signatureHeader.Trim().ToLowerInvariant());
        return a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b);
    }
}
