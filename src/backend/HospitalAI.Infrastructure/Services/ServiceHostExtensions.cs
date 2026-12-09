using HospitalAI.Application.Interfaces;
using HospitalAI.Infrastructure.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using System;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;

namespace HospitalAI.Infrastructure.Services;

/// <summary>
/// Tiện ích cấu hình CORS, ForwardedHeaders, JWT revocation và xác thực nội bộ giữa các microservice.
/// </summary>
public static class ServiceHostExtensions
{
    public const string DefaultCorsPolicyName = "HospitalCorsPolicy";

    public static void ConfigureTrustedForwardedHeaders(ForwardedHeadersOptions options)
    {
        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        options.ForwardLimit = 2;
        options.KnownNetworks.Clear();
        options.KnownProxies.Clear();

        // Chỉ tin cậy proxy nội bộ Docker/Private LAN và Loopback; chặn giả mạo X-Forwarded-For từ Internet
        options.KnownNetworks.Add(new Microsoft.AspNetCore.HttpOverrides.IPNetwork(IPAddress.Loopback, 8));
        options.KnownNetworks.Add(new Microsoft.AspNetCore.HttpOverrides.IPNetwork(IPAddress.Parse("10.0.0.0"), 8));
        options.KnownNetworks.Add(new Microsoft.AspNetCore.HttpOverrides.IPNetwork(IPAddress.Parse("172.16.0.0"), 12));
        options.KnownNetworks.Add(new Microsoft.AspNetCore.HttpOverrides.IPNetwork(IPAddress.Parse("192.168.0.0"), 16));
        options.KnownProxies.Add(IPAddress.IPv6Loopback);
    }

    public static string ResolveClientIp(HttpContext ctx)
    {
        return ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    }

    public static JwtBearerEvents CreateHospitalJwtBearerEvents(Func<MessageReceivedContext, Task>? onMessageReceived = null)
    {
        return new JwtBearerEvents
        {
            OnMessageReceived = onMessageReceived ?? (_ => Task.CompletedTask),
            OnTokenValidated = async context =>
            {
                var userIdStr = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                var tvStr = context.Principal?.FindFirstValue("tv");
                if (!Guid.TryParse(userIdStr, out var userId) || userId == Guid.Empty)
                {
                    context.Fail("Token thiếu định danh người dùng hợp lệ.");
                    return;
                }

                var dbContext = context.HttpContext.RequestServices.GetService<HospitalDbContext>();
                if (dbContext == null)
                {
                    return;
                }

                var state = await dbContext.Users
                    .AsNoTracking()
                    .Where(u => u.Id == userId)
                    .Select(u => new { u.IsActive, u.TokenVersion })
                    .FirstOrDefaultAsync(context.HttpContext.RequestAborted);

                if (state == null || !state.IsActive)
                {
                    context.Fail("Tài khoản đã bị khóa hoặc không tồn tại.");
                    return;
                }

                if (!int.TryParse(tvStr, out var tokenVersion) || state.TokenVersion != tokenVersion)
                {
                    context.Fail("Phiên đăng nhập đã hết hạn hoặc đã bị thu hồi.");
                }
            }
        };
    }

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

        services.Configure<ForwardedHeadersOptions>(ConfigureTrustedForwardedHeaders);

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

    /// <summary>
    /// Đảm bảo SQL Server đã sẵn sàng (chờ recovery/concurrent boot) rồi đồng bộ schema và seed dữ liệu (nếu bật).
    /// </summary>
    public static async Task EnsureHospitalDatabaseReadyAsync(
        this WebApplication app,
        bool seedIdentityData = false,
        int maxAttempts = 12,
        int delayMs = 2000)
    {
        var logger = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("DatabaseStartup");

        for (int attempt = 1; attempt <= maxAttempts; attempt++)
        {
            try
            {
                using var scope = app.Services.CreateScope();
                var services = scope.ServiceProvider;
                var dbContext = services.GetRequiredService<HospitalDbContext>();
                if (seedIdentityData)
                {
                    var passwordHasher = services.GetRequiredService<IPasswordHasher>();
                    await DataSeeder.SeedAsync(dbContext, passwordHasher);
                }
                else
                {
                    if (dbContext.Database.IsRelational())
                    {
                        await dbContext.Database.ExecuteSqlRawAsync("SELECT 1");
                    }
                    await DataSeeder.EnsureSchemaUpdatedAsync(dbContext, throwOnFailure: true);
                }
                return;
            }
            catch (Exception ex) when (attempt < maxAttempts)
            {
                logger.LogWarning(ex,
                    "SQL Server chưa sẵn sàng (lần thử {Attempt}/{MaxAttempts}). Đang chờ {DelayMs}ms trước khi thử lại...",
                    attempt, maxAttempts, delayMs);
                await Task.Delay(delayMs);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Không thể khởi tạo/đồng bộ schema DB sau {MaxAttempts} lần thử.", maxAttempts);
            }
        }
    }
}
