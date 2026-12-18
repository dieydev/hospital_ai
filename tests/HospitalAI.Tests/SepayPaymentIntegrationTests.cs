using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using HospitalAI.Domain.Entities;
using HospitalAI.ExaminationService.Controllers;
using HospitalAI.Infrastructure.Data;
using HospitalAI.Infrastructure.Services;
using HospitalAI.QueueService.Controllers;
using HospitalAI.QueueService.Hubs;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Moq;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Xunit;

namespace HospitalAI.Tests;

public class SepayPaymentIntegrationTests
{
    private const string TestWebhookSecret = "ephemeral-unit-test-hmac-secret-2026-not-real";
    private const string TestSandboxAccount = "0000000001";

    private static HospitalDbContext CreateInMemoryDb(string? dbName = null)
    {
        var options = new DbContextOptionsBuilder<HospitalDbContext>()
            .UseInMemoryDatabase(dbName ?? $"SepayTestDb_{Guid.NewGuid()}")
            .Options;
        return new HospitalDbContext(options);
    }

    private static IConfiguration BuildSepayConfig(
        string? secret = TestWebhookSecret,
        string? accountNumber = TestSandboxAccount,
        string? toleranceSeconds = "3600")
    {
        var dict = new Dictionary<string, string?>
        {
            ["Sepay:Environment"] = "Sandbox",
            ["Sepay:BankCode"] = "MB",
            ["Sepay:BankBin"] = "970422",
            ["Sepay:AccountName"] = "HOSPITAL AI DEMO",
            ["Sepay:PaymentPrefix"] = "HAI",
            ["Vnpay:TmnCode"] = "TESTTMN",
            ["Vnpay:HashSecret"] = "TEST_VNPAY_SECRET_1234567890",
            ["Vnpay:BaseUrl"] = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
            ["Vnpay:ReturnUrl"] = "https://dmedical.site/api/payment/vnpay-return"
        };

        if (secret != null) dict["Sepay:WebhookSecret"] = secret;
        if (accountNumber != null) dict["Sepay:AccountNumber"] = accountNumber;
        if (toleranceSeconds != null) dict["Sepay:TimestampToleranceSeconds"] = toleranceSeconds;

        return new ConfigurationBuilder()
            .AddInMemoryCollection(dict)
            .Build();
    }

    private static string SignRawPayload(string rawBody, long timestampSeconds, string secret = TestWebhookSecret)
    {
        var data = Encoding.UTF8.GetBytes($"{timestampSeconds}.{rawBody}");
        var key = Encoding.UTF8.GetBytes(secret);
        var hash = HMACSHA256.HashData(key, data);
        return $"sha256={Convert.ToHexString(hash).ToLowerInvariant()}";
    }

    private static void AttachSignedWebhookRequest(
        ControllerBase controller,
        string rawBody,
        long timestampSeconds,
        string? overrideSignature = null,
        string secret = TestWebhookSecret)
    {
        var httpContext = new DefaultHttpContext();
        var bytes = Encoding.UTF8.GetBytes(rawBody);
        httpContext.Request.Body = new MemoryStream(bytes);
        httpContext.Request.ContentType = "application/json";
        httpContext.Request.Headers["X-SePay-Timestamp"] = timestampSeconds.ToString();
        httpContext.Request.Headers["X-SePay-Signature"] = overrideSignature ?? SignRawPayload(rawBody, timestampSeconds, secret);

        controller.ControllerContext = new ControllerContext
        {
            HttpContext = httpContext
        };
    }

    private static string BuildSepayJson(
        long id,
        decimal transferAmount,
        string? code = null,
        string? content = null,
        string accountNumber = TestSandboxAccount,
        string transferType = "in",
        string? description = null,
        string referenceCode = "FT2633100001")
    {
        var obj = new
        {
            id,
            gateway = "MBBank",
            transactionDate = "2026-11-27 12:00:00",
            accountNumber,
            subAccount = "",
            code,
            content = content ?? $"CHUYEN KHOAN {code}",
            transferType,
            description = description ?? $"HOSPITAL AI DEMO {code}",
            transferAmount,
            accumulated = 5000000,
            referenceCode
        };
        return JsonSerializer.Serialize(obj);
    }

    private static ClaimsPrincipal BuildPrincipal(string role, string name = "cashier_test", string? userId = null)
    {
        return new ClaimsPrincipal(new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.Role, role),
            new Claim(ClaimTypes.Name, name),
            new Claim(ClaimTypes.NameIdentifier, userId ?? Guid.NewGuid().ToString())
        }, "TestAuth"));
    }

    private static IHubContext<QueueHub> CreateMockHub()
    {
        var hubMock = new Mock<IHubContext<QueueHub>>();
        var clientsMock = new Mock<IHubClients>();
        var proxyMock = new Mock<IClientProxy>();
        clientsMock.Setup(c => c.All).Returns(proxyMock.Object);
        hubMock.Setup(h => h.Clients).Returns(clientsMock.Object);
        return hubMock.Object;
    }

    private sealed class FailingSaveHospitalDbContext : HospitalDbContext
    {
        public FailingSaveHospitalDbContext(DbContextOptions<HospitalDbContext> options) : base(options) { }

        public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        {
            throw new DbUpdateException("Simulated DB failure before commit", new Exception("SQL error"));
        }
    }

    [Fact]
    public async Task SepayWebhook_MissingSecret_MustFailClosedWith401()
    {
        using var db = CreateInMemoryDb();
        var config = BuildSepayConfig(secret: string.Empty);
        var controller = new PaymentController(new VNPayService(config), db, config);

        var now = DateTimeOffset.UtcNow;
        var raw = BuildSepayJson(1001, 150000m, "HAI11223344");
        AttachSignedWebhookRequest(controller, raw, now.ToUnixTimeSeconds(), overrideSignature: "sha256=" + new string('a', 64));

        var res = Assert.IsType<ObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Equal(401, res.StatusCode);
        Assert.Contains("\"success\":false", JsonSerializer.Serialize(res.Value));
    }

    [Fact]
    public async Task SepayWebhook_MissingAccountNumber_MustFailClosedWith503()
    {
        using var db = CreateInMemoryDb();
        var config = BuildSepayConfig(accountNumber: string.Empty);
        var controller = new PaymentController(new VNPayService(config), db, config);

        var now = DateTimeOffset.UtcNow;
        var raw = BuildSepayJson(1002, 150000m, "HAI11223344");
        AttachSignedWebhookRequest(controller, raw, now.ToUnixTimeSeconds());

        var res = Assert.IsType<ObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Equal(503, res.StatusCode);
        Assert.Contains("\"success\":false", JsonSerializer.Serialize(res.Value));
    }

    [Fact]
    public async Task SepayWebhook_InvalidSignature_AndRawBodyTampering_MustReject401()
    {
        using var db = CreateInMemoryDb();
        var config = BuildSepayConfig();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 5, 0, 0, TimeSpan.Zero);
        var controller = new PaymentController(new VNPayService(config), db, config, utcNowProvider: () => fixedNow);

        var raw = BuildSepayJson(1003, 150000m, "HAI11223344");
        // Chữ ký đúng nhưng dùng sai key
        AttachSignedWebhookRequest(controller, raw, fixedNow.ToUnixTimeSeconds(), secret: "wrong-secret");
        var wrongSigRes = Assert.IsType<ObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Equal(401, wrongSigRes.StatusCode);

        // Ký trên chuỗi đã chèn thêm 1 khoảng trắng rồi gửi raw khác -> bắt buộc lỗi chữ ký raw body
        var modifiedBody = raw + " ";
        var sigForOriginal = SignRawPayload(raw, fixedNow.ToUnixTimeSeconds());
        AttachSignedWebhookRequest(controller, modifiedBody, fixedNow.ToUnixTimeSeconds(), overrideSignature: sigForOriginal);
        var tamperedRes = Assert.IsType<ObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Equal(401, tamperedRes.StatusCode);
    }

    [Fact]
    public async Task SepayWebhook_ExpiredTimestamp_AndZeroToleranceBypassAttempt_MustReject401()
    {
        using var db = CreateInMemoryDb();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 5, 0, 0, TimeSpan.Zero);
        var config = BuildSepayConfig(toleranceSeconds: "3600");
        var controller = new PaymentController(new VNPayService(config), db, config, utcNowProvider: () => fixedNow);

        var raw = BuildSepayJson(1004, 150000m, "HAI11223344");
        // Quá 1 giờ (3605 giây) -> từ chối
        var expiredTs = fixedNow.ToUnixTimeSeconds() - 3605;
        AttachSignedWebhookRequest(controller, raw, expiredTs);
        var expiredRes = Assert.IsType<ObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Equal(401, expiredRes.StatusCode);

        // Cố cấu hình tolerance = 0 để tắt check timestamp -> vẫn fail-closed 401
        var bypassConfig = BuildSepayConfig(toleranceSeconds: "0");
        var bypassCtrl = new PaymentController(new VNPayService(bypassConfig), db, bypassConfig, utcNowProvider: () => fixedNow);
        AttachSignedWebhookRequest(bypassCtrl, raw, fixedNow.ToUnixTimeSeconds());
        var bypassRes = Assert.IsType<ObjectResult>(await bypassCtrl.ReceiveSepayWebhook());
        Assert.Equal(401, bypassRes.StatusCode);
    }

    [Fact]
    public async Task SepayWebhook_LateRetryWithinSePayWindow_MustVerifyAndHandleIdempotently()
    {
        using var db = CreateInMemoryDb();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 5, 30, 0, TimeSpan.Zero);
        var config = BuildSepayConfig(toleranceSeconds: "3600");

        var patient = new Patient { Id = Guid.NewGuid(), PatientCode = "BN-RETRY-01", FullName = "Bệnh Nhân Retry", IdentityCardNumber = "079095111222" };
        var bill = new Billing
        {
            Id = Guid.NewGuid(),
            PatientId = patient.Id,
            BillingType = "Registration",
            TotalAmount = 150000m,
            Status = "Unpaid",
            PaymentCode = "HAIABCDEF12"
        };
        db.Patients.Add(patient);
        db.Billings.Add(bill);
        await db.SaveChangesAsync();

        var controller = new PaymentController(new VNPayService(config), db, config, utcNowProvider: () => fixedNow);
        var raw = BuildSepayJson(2001, 150000m, "HAIABCDEF12");

        // Retry đến muộn 20 phút (1200s < 3600s trong chu kỳ retry Fibonacci 33 phút của SePay)
        var delayedTs = fixedNow.ToUnixTimeSeconds() - 1200;
        AttachSignedWebhookRequest(controller, raw, delayedTs);
        var ok1 = Assert.IsType<OkObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Contains("\"success\":true", JsonSerializer.Serialize(ok1.Value));

        var settledBill = await db.Billings.FindAsync(bill.Id);
        Assert.Equal("Paid", settledBill!.Status);
        Assert.Equal("SEPAY-2001", settledBill.TransactionRef);

        // Retry thêm 1 lần ở phút 30 -> vẫn thành công idempotent, không tạo log trùng
        var delayedTs2 = fixedNow.ToUnixTimeSeconds() - 1800;
        AttachSignedWebhookRequest(controller, raw, delayedTs2);
        var ok2 = Assert.IsType<OkObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Contains("\"success\":true", JsonSerializer.Serialize(ok2.Value));
        Assert.Equal(1, await db.SepayWebhookTransactions.CountAsync(t => t.SepayTransactionId == 2001));
    }

    [Fact]
    public async Task SepayWebhook_ValidExactTransaction_ShouldSettleBillingAppointmentAndExam_AndSupportFractionalDecimal()
    {
        using var db = CreateInMemoryDb();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 5, 0, 0, TimeSpan.Zero);
        var config = BuildSepayConfig();

        var patient = new Patient { Id = Guid.NewGuid(), PatientCode = "BN-OK-01", FullName = "Trần Minh Khoa", IdentityCardNumber = "079092001122" };
        var schedule = new DoctorSchedule { Id = Guid.NewGuid(), WorkDate = DateTime.UtcNow.Date, TimeSlot = "08:00 - 08:30", MaxPatients = 5 };
        var apt = new Appointment { Id = Guid.NewGuid(), PatientId = patient.Id, ScheduleId = schedule.Id, AppointmentDate = DateTime.UtcNow.Date.AddHours(8), Status = "Pending" };
        var exam = new Examination { Id = Guid.NewGuid(), PatientId = patient.Id, ExaminationCode = "LK-OK-01", Status = "Pending" };
        var bill = new Billing
        {
            Id = Guid.NewGuid(),
            PatientId = patient.Id,
            AppointmentId = apt.Id,
            ExaminationId = exam.Id,
            BillingType = "Registration",
            TotalAmount = 150000.50m, // Kiểm tra giữ nguyên thập phân
            Status = "Unpaid",
            PaymentCode = "HAI8899AABB"
        };

        db.Patients.Add(patient);
        db.DoctorSchedules.Add(schedule);
        db.Appointments.Add(apt);
        db.Examinations.Add(exam);
        db.Billings.Add(bill);
        await db.SaveChangesAsync();

        var controller = new PaymentController(new VNPayService(config), db, config, utcNowProvider: () => fixedNow);
        var raw = BuildSepayJson(3001, 150000.50m, code: null, content: "CHUYEN KHOAN HAI8899AABB TIEN KHAM");
        AttachSignedWebhookRequest(controller, raw, fixedNow.ToUnixTimeSeconds());

        var res = Assert.IsType<OkObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Contains("\"success\":true", JsonSerializer.Serialize(res.Value));

        var updatedBill = await db.Billings.FindAsync(bill.Id);
        Assert.Equal("Paid", updatedBill!.Status);
        Assert.Equal("Chuyển khoản VietQR (SePay)", updatedBill.PaymentMethod);
        Assert.Equal("SEPAY-3001", updatedBill.TransactionRef);

        var updatedApt = await db.Appointments.FindAsync(apt.Id);
        Assert.Equal("Confirmed", updatedApt!.Status);

        var updatedExam = await db.Examinations.FindAsync(exam.Id);
        Assert.Equal("Paid", updatedExam!.Status);

        var log = await db.SepayWebhookTransactions.SingleAsync(t => t.SepayTransactionId == 3001);
        Assert.Equal("Processed", log.ProcessingStatus);
        Assert.Equal(0m, log.DiscrepancyAmount);
    }

    [Fact]
    public async Task SepayWebhook_WrongAccount_InvalidCode_AndOutTransfer_MustIgnoreWithoutSettling()
    {
        using var db = CreateInMemoryDb();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 5, 0, 0, TimeSpan.Zero);
        var config = BuildSepayConfig();

        var bill = new Billing
        {
            Id = Guid.NewGuid(),
            BillingType = "Registration",
            TotalAmount = 150000m,
            Status = "Unpaid",
            PaymentCode = "HAI11112222"
        };
        db.Billings.Add(bill);
        await db.SaveChangesAsync();

        var controller = new PaymentController(new VNPayService(config), db, config, utcNowProvider: () => fixedNow);

        // 1. Sai tài khoản nhận
        AttachSignedWebhookRequest(controller, BuildSepayJson(4001, 150000m, "HAI11112222", accountNumber: "9999999999"), fixedNow.ToUnixTimeSeconds());
        var wrongAccRes = Assert.IsType<OkObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Contains("Ignored_WrongAccount", JsonSerializer.Serialize(wrongAccRes.Value));

        // 2. Sai mã hóa đơn
        AttachSignedWebhookRequest(controller, BuildSepayJson(4002, 150000m, "HAI99998888"), fixedNow.ToUnixTimeSeconds());
        var notFoundRes = Assert.IsType<OkObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Contains("Ignored_NotFound", JsonSerializer.Serialize(notFoundRes.Value));

        // 3. Giao dịch tiền ra ("out")
        AttachSignedWebhookRequest(controller, BuildSepayJson(4003, 150000m, "HAI11112222", transferType: "out"), fixedNow.ToUnixTimeSeconds());
        var outTransferRes = Assert.IsType<OkObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Contains("Ignored_OutTransfer", JsonSerializer.Serialize(outTransferRes.Value));

        // 4. Giao dịch tiền vào cá nhân không chứa mã thanh toán hệ thống
        var personalInJson = JsonSerializer.Serialize(new
        {
            id = 4004L,
            gateway = "Sacombank",
            accountNumber = TestSandboxAccount,
            transferType = "in",
            transferAmount = 250000m,
            code = (string?)null,
            content = "CHUYEN TIEN AN TRUA CA NHAN"
        });
        AttachSignedWebhookRequest(controller, personalInJson, fixedNow.ToUnixTimeSeconds());
        var invalidCodeRes = Assert.IsType<OkObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Contains("Ignored_InvalidCode", JsonSerializer.Serialize(invalidCodeRes.Value));

        var unchangedBill = await db.Billings.FindAsync(bill.Id);
        Assert.Equal("Unpaid", unchangedBill!.Status);
        Assert.Null(unchangedBill.TransactionRef);

        // Các giao dịch ngoài hệ thống / cá nhân tuyệt đối không lưu vào NhatKyGiaoDichSePay
        Assert.Empty(await db.SepayWebhookTransactions.ToListAsync());
    }

    [Fact]
    public async Task SepayWebhook_Underpaid_And_Overpaid_MustRecordDiscrepancyAndKeepUnpaid()
    {
        using var db = CreateInMemoryDb();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 5, 0, 0, TimeSpan.Zero);
        var config = BuildSepayConfig();

        var bill = new Billing
        {
            Id = Guid.NewGuid(),
            BillingType = "Registration",
            TotalAmount = 150000.50m,
            Status = "Unpaid",
            PaymentCode = "HAI33334444"
        };
        db.Billings.Add(bill);
        await db.SaveChangesAsync();

        var controller = new PaymentController(new VNPayService(config), db, config, utcNowProvider: () => fixedNow);

        // Thiếu 0.50đ -> Không được ép kiểu (long) làm mất phần thập phân
        AttachSignedWebhookRequest(controller, BuildSepayJson(5001, 150000.00m, "HAI33334444"), fixedNow.ToUnixTimeSeconds());
        await controller.ReceiveSepayWebhook();

        // Thừa tiền -> Cũng không được tự chốt hay bỏ qua chênh lệch
        AttachSignedWebhookRequest(controller, BuildSepayJson(5002, 200000.50m, "HAI33334444"), fixedNow.ToUnixTimeSeconds());
        await controller.ReceiveSepayWebhook();

        var refreshed = await db.Billings.FindAsync(bill.Id);
        Assert.Equal("Unpaid", refreshed!.Status);
        Assert.Contains("Chuyển thiếu tiền", refreshed.DiscrepancyNote);
        Assert.Contains("Chuyển thừa tiền", refreshed.DiscrepancyNote);

        var underLog = await db.SepayWebhookTransactions.SingleAsync(t => t.SepayTransactionId == 5001);
        Assert.Equal("Discrepancy_Underpaid", underLog.ProcessingStatus);
        Assert.Equal(-0.50m, underLog.DiscrepancyAmount);

        var overLog = await db.SepayWebhookTransactions.SingleAsync(t => t.SepayTransactionId == 5002);
        Assert.Equal("Discrepancy_Overpaid", overLog.ProcessingStatus);
        Assert.Equal(50000m, overLog.DiscrepancyAmount);
    }

    [Fact]
    public async Task SepayWebhook_CancelledOrAlreadyPaidCash_MustRecordAuditWithoutOverwritingBilling()
    {
        using var db = CreateInMemoryDb();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 5, 0, 0, TimeSpan.Zero);
        var config = BuildSepayConfig();

        var cancelledBill = new Billing
        {
            Id = Guid.NewGuid(),
            BillingType = "Registration",
            TotalAmount = 150000m,
            Status = "Cancelled",
            PaymentCode = "HAICA000001"
        };
        var cashPaidBill = new Billing
        {
            Id = Guid.NewGuid(),
            BillingType = "Registration",
            TotalAmount = 150000m,
            Status = "Unpaid",
            PaymentCode = "HAICA540001"
        };
        db.Billings.AddRange(cancelledBill, cashPaidBill);
        await db.SaveChangesAsync();

        // Thu ngân thu tiền mặt trước
        var billingCtrl = new BillingController(db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Cashier") } }
        };
        Assert.IsType<OkObjectResult>(await billingCtrl.PayCash(cashPaidBill.Id));

        // Sau đó SePay webhook đến cho cả 2 hóa đơn
        var payCtrl = new PaymentController(new VNPayService(config), db, config, utcNowProvider: () => fixedNow);
        AttachSignedWebhookRequest(payCtrl, BuildSepayJson(6001, 150000m, "HAICA000001"), fixedNow.ToUnixTimeSeconds());
        await payCtrl.ReceiveSepayWebhook();

        AttachSignedWebhookRequest(payCtrl, BuildSepayJson(6002, 150000m, "HAICA540001"), fixedNow.ToUnixTimeSeconds());
        await payCtrl.ReceiveSepayWebhook();

        var dbCancelled = await db.Billings.FindAsync(cancelledBill.Id);
        Assert.Equal("Cancelled", dbCancelled!.Status);
        Assert.Contains("đã hủy", dbCancelled.DiscrepancyNote);
        Assert.Equal("Late_AfterCancelled", (await db.SepayWebhookTransactions.SingleAsync(t => t.SepayTransactionId == 6001)).ProcessingStatus);

        var dbCash = await db.Billings.FindAsync(cashPaidBill.Id);
        Assert.Equal("Paid", dbCash!.Status);
        Assert.Equal("Tiền mặt", dbCash.PaymentMethod);
        Assert.Null(dbCash.TransactionRef); // Không bị ghi đè thành SEPAY-6002
        Assert.Contains("sau khi hóa đơn đã đóng", dbCash.DiscrepancyNote);
        Assert.Equal("Late_AfterPaid", (await db.SepayWebhookTransactions.SingleAsync(t => t.SepayTransactionId == 6002)).ProcessingStatus);
    }

    [Fact]
    public async Task SepayWebhook_WhenDatabaseSaveFails_MustReturn500AndNeverSuccessTrue()
    {
        var dbName = $"SepayDbFail_{Guid.NewGuid()}";
        var billId = Guid.NewGuid();
        var options = new DbContextOptionsBuilder<HospitalDbContext>()
            .UseInMemoryDatabase(dbName)
            .Options;

        using (var setupDb = new HospitalDbContext(options))
        {
            setupDb.Billings.Add(new Billing
            {
                Id = billId,
                BillingType = "Registration",
                TotalAmount = 150000m,
                Status = "Unpaid",
                PaymentCode = "HAIDBFA1101"
            });
            await setupDb.SaveChangesAsync();
        }

        using var failingDb = new FailingSaveHospitalDbContext(options);
        var fixedNow = new DateTimeOffset(2026, 11, 27, 5, 0, 0, TimeSpan.Zero);
        var config = BuildSepayConfig();
        var controller = new PaymentController(new VNPayService(config), failingDb, config, utcNowProvider: () => fixedNow);

        AttachSignedWebhookRequest(controller, BuildSepayJson(7001, 150000m, "HAIDBFA1101"), fixedNow.ToUnixTimeSeconds());
        var res = Assert.IsType<ObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Equal(500, res.StatusCode);
        Assert.Contains("\"success\":false", JsonSerializer.Serialize(res.Value));
    }

    [Fact]
    public async Task Booking_Kiosk_Cashier_VnPay_MustShareSingleBillingWithoutDuplicates()
    {
        var dbName = $"SingleBillingLifecycle_{Guid.NewGuid()}";
        using var db = CreateInMemoryDb(dbName);
        var config = BuildSepayConfig();

        var dept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Nội Tổng Hợp", Location = "P102" };
        var staff = new StaffProfile { Id = Guid.NewGuid(), FullName = "BS. Duy", DepartmentId = dept.Id };
        var vnNow = AppointmentsController.GetVietnamNow();
        var schedule = new DoctorSchedule
        {
            Id = Guid.NewGuid(),
            StaffId = staff.Id,
            DepartmentId = dept.Id,
            WorkDate = vnNow.Date,
            TimeSlot = "09:00 - 09:30",
            MaxPatients = 5
        };
        var userId = Guid.NewGuid();
        var patient = new Patient
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            PatientCode = "BN-UNIFIED-01",
            FullName = "Lê Thị Hương",
            IdentityCardNumber = "079096001122",
            EmergencyContactPhone = "0909111222"
        };

        db.Departments.Add(dept);
        db.StaffProfiles.Add(staff);
        db.DoctorSchedules.Add(schedule);
        db.Patients.Add(patient);
        await db.SaveChangesAsync();

        var aptController = new AppointmentsController(CreateMockHub(), db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Patient", "0909111222", userId.ToString()) } }
        };

        // 1. Bệnh nhân đặt lịch Online (kể cả chọn Gói khám + cố tình gửi RequestedFeeAmount = 1đ) -> KHÔNG chốt phí/hóa đơn ngay
        var aptRes = Assert.IsType<OkObjectResult>(await aptController.CreateAppointment(new OnlineAppointmentItem
        {
            PatientCode = patient.PatientCode,
            PatientName = patient.FullName,
            PatientPhone = "0909111222",
            IdentityCardNumber = patient.IdentityCardNumber,
            DepartmentName = dept.DepartmentName,
            DoctorName = staff.FullName,
            AppointmentDate = vnNow.Date.ToString("yyyy-MM-dd"),
            AppointmentTime = "09:00",
            AppointmentType = "Package",
            PackageName = "Gói Khám Tổng Quát",
            RequestedFeeAmount = 1m
        }));
        var aptDto = Assert.IsType<OnlineAppointmentItem>(aptRes.Value);
        Assert.Null(aptDto.BillingId);
        Assert.Equal("PendingTriage", aptDto.PaymentStatus);
        Assert.Equal(0m, aptDto.BillingAmount);
        Assert.Equal(0, await db.Billings.CountAsync());

        // 2. Bệnh nhân đến Kiosk check-in QR -> vẫn ở PendingTriage cho tới khi Sàng lọc phân khoa
        var queueEngine = new HospitalAI.Infrastructure.Services.QueueService(db);
        var kioskController = new KioskController(db, queueEngine, CreateMockHub(), config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Receptionist", "tieptan01") } }
        };
        var kioskRes = Assert.IsType<OkObjectResult>(await kioskController.CheckIn(new KioskCheckInRequestDto { QrCodeOrCode = aptDto.Id }));
        var kioskPayload = Assert.IsType<KioskCheckInResponseDto>(kioskRes.Value);
        Assert.Equal("SUCCESS", kioskPayload.Outcome);
        Assert.Null(kioskPayload.UnpaidBilling);
        Assert.Equal(0, await db.Billings.CountAsync());

        // 3. Nhân viên Sàng lọc (Triage) phân khoa chính thức -> Backend tính giá chuẩn (150.000đ) và tạo đúng 1 hóa đơn
        var queueCtrl = new QueueController(queueEngine, CreateMockHub(), db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Triage", "triage01") } }
        };
        var routeRes = Assert.IsType<OkObjectResult>(await queueCtrl.TriageRoute(kioskPayload.Ticket!.Id, new TriageRouteTicketDto
        {
            TargetDepartmentId = dept.Id,
            TriageLevel = "Normal",
            InitialSymptoms = "Khám tổng quát theo lịch hẹn"
        }));
        var routeDto = Assert.IsType<TriageRouteResultDto>(routeRes.Value);
        Assert.NotNull(routeDto.BillingId);
        Assert.Equal(2000m, routeDto.BillingAmount);
        Assert.Matches("^HAI[A-F0-9]{8}$", routeDto.PaymentCode!);
        Assert.Equal("Unpaid", routeDto.PaymentStatus);
        Assert.Equal(1, await db.Billings.CountAsync());

        // 4. Tạo URL VNPay (kể cả gửi Amount = 1đ) -> Backend dùng BillingId duy nhất và giữ đúng giá 150.000đ trong DB
        var paymentController = new PaymentController(new VNPayService(config), db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Patient", "0909111222", userId.ToString()) } }
        };
        var vnpRes = Assert.IsType<OkObjectResult>(await paymentController.CreatePaymentUrl(new PaymentInformationModel
        {
            OrderId = aptDto.Id,
            Amount = 1
        }));
        var vnpJson = JsonSerializer.Serialize(vnpRes.Value);
        Assert.Contains(routeDto.BillingId.Value.ToString(), vnpJson);
        Assert.Contains("2000", vnpJson);
        Assert.Equal(1, await db.Billings.CountAsync());

        // 5. Thu ngân xem trạng thái hóa đơn thấy đúng mã thanh toán HAI... đó
        var billingCtrl = new BillingController(db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Cashier", "thungan01") } }
        };
        var statusRes = Assert.IsType<OkObjectResult>(await billingCtrl.GetBillingStatus(routeDto.BillingId.Value));
        var summary = Assert.IsType<BillingStatusSummaryDto>(statusRes.Value);
        Assert.Equal(routeDto.PaymentCode, summary.PaymentCode);
        Assert.Equal("Unpaid", summary.Status);
        Assert.Equal(2000m, summary.TotalAmount);
    }

    [Fact]
    public async Task Concurrency_SimultaneousSepayAndCashAndManualTransfer_OnlyOneSettles()
    {
        var dbName = $"BillingConcurrency_{Guid.NewGuid()}";
        var billId = Guid.NewGuid();
        var options = new DbContextOptionsBuilder<HospitalDbContext>()
            .UseInMemoryDatabase(dbName)
            .Options;

        using (var setupDb = new HospitalDbContext(options))
        {
            setupDb.Billings.Add(new Billing
            {
                Id = billId,
                BillingType = "Registration",
                TotalAmount = 150000m,
                Status = "Unpaid",
                PaymentCode = "HAIC00C0001"
            });
            await setupDb.SaveChangesAsync();
        }

        var config = BuildSepayConfig();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 5, 0, 0, TimeSpan.Zero);

        var t1 = Task.Run(async () =>
        {
            using var db1 = new HospitalDbContext(options);
            var ctrl1 = new PaymentController(new VNPayService(config), db1, config, utcNowProvider: () => fixedNow);
            AttachSignedWebhookRequest(ctrl1, BuildSepayJson(8001, 150000m, "HAIC00C0001"), fixedNow.ToUnixTimeSeconds());
            await ctrl1.ReceiveSepayWebhook();
        });

        var t2 = Task.Run(async () =>
        {
            using var db2 = new HospitalDbContext(options);
            var ctrl2 = new BillingController(db2, config)
            {
                ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Cashier") } }
            };
            await ctrl2.PayCash(billId);
        });

        var t3 = Task.Run(async () =>
        {
            using var db3 = new HospitalDbContext(options);
            var ctrl3 = new BillingController(db3, config)
            {
                ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Cashier") } }
            };
            await ctrl3.PayTransfer(billId, "MANUAL-REF-8001");
        });

        var t4 = Task.Run(async () =>
        {
            using var db4 = new HospitalDbContext(options);
            var ctrl4 = new PaymentController(new VNPayService(config), db4, config, utcNowProvider: () => fixedNow);
            AttachSignedWebhookRequest(ctrl4, BuildSepayJson(8001, 150000m, "HAIC00C0001"), fixedNow.ToUnixTimeSeconds());
            await ctrl4.ReceiveSepayWebhook();
        });

        await Task.WhenAll(t1, t2, t3, t4);

        using var verifyDb = new HospitalDbContext(options);
        var finalBill = await verifyDb.Billings.FindAsync(billId);
        Assert.Equal("Paid", finalBill!.Status);
        Assert.NotNull(finalBill.PaymentMethod);

        // Chỉ đúng 1 bản ghi SePay log (hoặc Processed hoặc Late_AfterPaid), không trùng lặp
        var logs = await verifyDb.SepayWebhookTransactions.Where(l => l.SepayTransactionId == 8001).ToListAsync();
        Assert.Single(logs);
    }

    [Fact]
    public async Task Way1_NewVisit_Booking_Kiosk_TriageRoute_CashierSepay_EndToEnd()
    {
        var dbName = $"Way1TriageFirst_{Guid.NewGuid()}";
        using var db = CreateInMemoryDb(dbName);
        var config = BuildSepayConfig();
        var vnNow = AppointmentsController.GetVietnamNow();

        var noiDept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Nội Tổng Hợp", Location = "P102" };
        var cardioDept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Tim Mạch Can Thiệp", Location = "P301" };
        var gastroDept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Tiêu Hóa & Gan Mật", Location = "P201" };
        var staff = new StaffProfile { Id = Guid.NewGuid(), FullName = "BS Sàng Lọc", DepartmentId = noiDept.Id };
        var schedule = new DoctorSchedule
        {
            Id = Guid.NewGuid(),
            StaffId = staff.Id,
            DepartmentId = noiDept.Id,
            WorkDate = vnNow.Date,
            TimeSlot = "10:00",
            MaxPatients = 10
        };
        var userId = Guid.NewGuid();
        var patient = new Patient
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            PatientCode = "BN-WAY1-01",
            FullName = "Nguyễn Văn Khám Mới",
            IdentityCardNumber = "079097001122",
            EmergencyContactPhone = "0908333444"
        };

        db.Departments.AddRange(noiDept, cardioDept, gastroDept);
        db.StaffProfiles.Add(staff);
        db.DoctorSchedules.Add(schedule);
        db.Patients.Add(patient);
        await db.SaveChangesAsync();

        // 1. Đặt khám mới (New) Online -> Hoãn tạo hóa đơn tới sau Sàng lọc phân khoa
        var aptController = new AppointmentsController(CreateMockHub(), db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Patient", "0908333444", userId.ToString()) } }
        };
        var aptRes = Assert.IsType<OkObjectResult>(await aptController.CreateAppointment(new OnlineAppointmentItem
        {
            PatientCode = patient.PatientCode,
            PatientName = patient.FullName,
            PatientPhone = "0908333444",
            IdentityCardNumber = patient.IdentityCardNumber,
            DepartmentName = noiDept.DepartmentName,
            AppointmentDate = vnNow.Date.ToString("yyyy-MM-dd"),
            AppointmentTime = "10:00",
            AppointmentType = "New",
            SymptomsReason = "Đau tức thượng vị kèm hồi hộp"
        }));
        var aptDto = Assert.IsType<OnlineAppointmentItem>(aptRes.Value);
        Assert.Null(aptDto.BillingId);
        Assert.Equal("PendingTriage", aptDto.PaymentStatus);
        Assert.Equal(0m, aptDto.BillingAmount);
        Assert.Equal(0, await db.Billings.CountAsync());

        // 2. Check-in QR ở Kiosk -> Cấp STT chờ Sàng lọc, không tự sinh hóa đơn trước
        var queueEngine = new HospitalAI.Infrastructure.Services.QueueService(db);
        var kioskController = new KioskController(db, queueEngine, CreateMockHub(), config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Receptionist", "tieptan01") } }
        };
        var checkInRes = Assert.IsType<OkObjectResult>(await kioskController.CheckIn(new KioskCheckInRequestDto { QrCodeOrCode = aptDto.Id }));
        var checkInPayload = Assert.IsType<KioskCheckInResponseDto>(checkInRes.Value);
        Assert.Equal("SUCCESS", checkInPayload.Outcome);
        Assert.NotNull(checkInPayload.Ticket);
        Assert.Null(checkInPayload.UnpaidBilling);
        Assert.Equal("PendingTriage", checkInPayload.Ticket!.PaymentStatus);
        Assert.Equal(0, await db.Billings.CountAsync());

        // 3. Nhân viên Sàng lọc (Triage) phân sang Khoa Tim Mạch (200.000đ) -> Sinh đúng 1 hóa đơn Unpaid 200.000đ
        var queueCtrl = new QueueController(queueEngine, CreateMockHub(), db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Triage", "triage01") } }
        };
        var route1Res = Assert.IsType<OkObjectResult>(await queueCtrl.TriageRoute(checkInPayload.Ticket.Id, new TriageRouteTicketDto
        {
            TargetDepartmentId = cardioDept.Id,
            TriageLevel = "Normal",
            InitialSymptoms = "Đau ngực nghi tim mạch"
        }));
        var route1Dto = Assert.IsType<TriageRouteResultDto>(route1Res.Value);
        Assert.Equal("Created", route1Dto.BillingAction);
        Assert.Equal(3000m, route1Dto.BillingAmount);
        Assert.Equal("Unpaid", route1Dto.PaymentStatus);
        Assert.Matches("^HAI[A-F0-9]{8}$", route1Dto.PaymentCode!);
        Assert.Equal(1, await db.Billings.CountAsync());

        // 4. Sàng lọc điều chỉnh sang Khoa Tiêu Hóa (2.500đ) khi chưa thanh toán -> Cập nhật cùng hóa đơn đó, giữ nguyên mã thanh toán
        var route2Res = Assert.IsType<OkObjectResult>(await queueCtrl.TriageRoute(checkInPayload.Ticket.Id, new TriageRouteTicketDto
        {
            TargetDepartmentId = gastroDept.Id,
            TriageLevel = "Priority",
            InitialSymptoms = "Trào ngược dạ dày thực quản"
        }));
        var route2Dto = Assert.IsType<TriageRouteResultDto>(route2Res.Value);
        Assert.Equal("UpdatedUnpaid", route2Dto.BillingAction);
        Assert.Equal(2500m, route2Dto.BillingAmount);
        Assert.Equal(route1Dto.PaymentCode, route2Dto.PaymentCode);
        Assert.Equal(route1Dto.BillingId, route2Dto.BillingId);
        Assert.Equal(1, await db.Billings.CountAsync());

        // 5. Gửi SePay webhook 3.000đ (lệch so với giá khoa đã chốt 2.500đ) -> Ghi nhận thừa tiền, giữ Unpaid
        var fixedNow = new DateTimeOffset(2026, 11, 27, 13, 0, 0, TimeSpan.Zero);
        var payCtrl = new PaymentController(new VNPayService(config), db, config, utcNowProvider: () => fixedNow);
        AttachSignedWebhookRequest(payCtrl, BuildSepayJson(9101, 3000m, route2Dto.PaymentCode!), fixedNow.ToUnixTimeSeconds());
        var overRes = Assert.IsType<OkObjectResult>(await payCtrl.ReceiveSepayWebhook());
        Assert.Contains("Discrepancy_Overpaid", JsonSerializer.Serialize(overRes.Value));
        Assert.Equal("Unpaid", (await db.Billings.FindAsync(route2Dto.BillingId))!.Status);

        // 6. Gửi đúng 2.500đ -> Chốt Paid tự động
        AttachSignedWebhookRequest(payCtrl, BuildSepayJson(9102, 2500m, route2Dto.PaymentCode!), fixedNow.ToUnixTimeSeconds());
        var exactRes = Assert.IsType<OkObjectResult>(await payCtrl.ReceiveSepayWebhook());
        Assert.Contains("Processed", JsonSerializer.Serialize(exactRes.Value));
        Assert.Equal("Paid", (await db.Billings.FindAsync(route2Dto.BillingId))!.Status);
    }

    [Fact]
    public async Task Way1_KioskWalkIn_WaitForTriage_ShouldDeferBillingUntilTriageRoutes()
    {
        var dbName = $"Way1WalkInTriage_{Guid.NewGuid()}";
        using var db = CreateInMemoryDb(dbName);
        var config = BuildSepayConfig();

        var receptionDept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Nội Tổng Hợp", Location = "P102" };
        var entDept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Tai Mũi Họng", Location = "P208" };
        db.Departments.AddRange(receptionDept, entDept);
        await db.SaveChangesAsync();

        var queueEngine = new HospitalAI.Infrastructure.Services.QueueService(db);
        var kioskCtrl = new KioskController(db, queueEngine, CreateMockHub(), config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Receptionist", "tieptan01") } }
        };

        var walkInRes = Assert.IsType<OkObjectResult>(await kioskCtrl.IssueWalkIn(new KioskWalkInRequestDto
        {
            FullName = "Trần Thị Đi Bộ",
            IdentityCardNumber = "079098004455",
            Gender = "Nữ",
            DepartmentId = receptionDept.Id,
            WaitForTriage = true
        }));
        var walkInPayload = Assert.IsType<KioskCheckInResponseDto>(walkInRes.Value);
        Assert.Equal("SUCCESS", walkInPayload.Outcome);
        Assert.Null(walkInPayload.UnpaidBilling);
        Assert.Equal("PendingTriage", walkInPayload.Ticket!.PaymentStatus);
        Assert.Equal(0, await db.Billings.CountAsync());

        // Triage phân vào Tai Mũi Họng -> sinh hóa đơn 170.000đ
        var queueCtrl = new QueueController(queueEngine, CreateMockHub(), db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Triage", "triage01") } }
        };
        var routeRes = Assert.IsType<OkObjectResult>(await queueCtrl.TriageRoute(walkInPayload.Ticket.Id, new TriageRouteTicketDto
        {
            TargetDepartmentId = entDept.Id,
            TriageLevel = "Normal",
            InitialSymptoms = "Đau họng, nghẹt mũi"
        }));
        var routeDto = Assert.IsType<TriageRouteResultDto>(routeRes.Value);
        Assert.Equal("Created", routeDto.BillingAction);
        Assert.Equal(2500m, routeDto.BillingAmount);
        Assert.Equal("Unpaid", routeDto.PaymentStatus);
        Assert.Equal(1, await db.Billings.CountAsync());
    }

    [Fact]
    public async Task SepayWebhook_MissingHeaders_MustReject401()
    {
        using var db = CreateInMemoryDb();
        var config = BuildSepayConfig();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 13, 0, 0, TimeSpan.Zero);
        var controller = new PaymentController(new VNPayService(config), db, config, utcNowProvider: () => fixedNow);
        var raw = BuildSepayJson(9201, 150000m, "HAIAA112233");

        // Thiếu cả X-SePay-Signature và X-SePay-Timestamp
        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                Request = { Body = new MemoryStream(Encoding.UTF8.GetBytes(raw)), ContentType = "application/json" }
            }
        };
        var resNoHeaders = Assert.IsType<ObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Equal(401, resNoHeaders.StatusCode);

        // Có Timestamp nhưng thiếu Signature
        var ctxMissingSig = new DefaultHttpContext();
        ctxMissingSig.Request.Body = new MemoryStream(Encoding.UTF8.GetBytes(raw));
        ctxMissingSig.Request.Headers["X-SePay-Timestamp"] = fixedNow.ToUnixTimeSeconds().ToString();
        controller.ControllerContext = new ControllerContext { HttpContext = ctxMissingSig };
        var resNoSig = Assert.IsType<ObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Equal(401, resNoSig.StatusCode);
    }

    [Fact]
    public async Task SepayWebhook_NonExistentBillingCode_MustIgnoreNotFoundWithoutError()
    {
        using var db = CreateInMemoryDb();
        var config = BuildSepayConfig();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 13, 0, 0, TimeSpan.Zero);
        var controller = new PaymentController(new VNPayService(config), db, config, utcNowProvider: () => fixedNow);
        var raw = BuildSepayJson(9202, 150000m, "HAIDEADBEEF");
        AttachSignedWebhookRequest(controller, raw, fixedNow.ToUnixTimeSeconds());

        var ok = Assert.IsType<OkObjectResult>(await controller.ReceiveSepayWebhook());
        Assert.Contains("Ignored_NotFound", JsonSerializer.Serialize(ok.Value));
        Assert.Empty(await db.SepayWebhookTransactions.ToListAsync());
    }

    [Fact]
    public async Task SepayWebhook_TwoSimultaneousWebhooksSameTxn_MustSettleOnce()
    {
        var dbName = $"DualWebhook_{Guid.NewGuid()}";
        var billId = Guid.NewGuid();
        using (var seed = CreateInMemoryDb(dbName))
        {
            var pat = new Patient { Id = Guid.NewGuid(), PatientCode = "BN-DUAL", FullName = "Dual Webhook", IdentityCardNumber = "079099001199" };
            seed.Patients.Add(pat);
            seed.Billings.Add(new Billing
            {
                Id = billId,
                PatientId = pat.Id,
                BillingType = "Registration",
                PaymentCode = "HAID1A2B3C4",
                TotalAmount = 180000m,
                Status = "Unpaid",
                CreatedAt = DateTime.UtcNow
            });
            await seed.SaveChangesAsync();
        }

        var config = BuildSepayConfig();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 13, 0, 0, TimeSpan.Zero);
        var raw = BuildSepayJson(9203, 180000m, "HAID1A2B3C4");

        async Task<string?> CallWebhookAsync()
        {
            using var db = CreateInMemoryDb(dbName);
            var ctrl = new PaymentController(new VNPayService(config), db, config, utcNowProvider: () => fixedNow);
            AttachSignedWebhookRequest(ctrl, raw, fixedNow.ToUnixTimeSeconds());
            var res = Assert.IsType<OkObjectResult>(await ctrl.ReceiveSepayWebhook());
            return JsonSerializer.Serialize(res.Value);
        }

        var results = await Task.WhenAll(CallWebhookAsync(), CallWebhookAsync());
        Assert.Equal(1, results.Count(r => r!.Contains("Processed")));
        Assert.Equal(1, results.Count(r => r!.Contains("Ignored_Duplicate")));

        using var verify = CreateInMemoryDb(dbName);
        var settledBill = await verify.Billings.FindAsync(billId);
        Assert.Equal("Paid", settledBill!.Status);
        Assert.Single(await verify.SepayWebhookTransactions.Where(t => t.SepayTransactionId == 9203).ToListAsync());
    }

    [Fact]
    public async Task SepayWebhook_SubAccountVA_MatchingAndQrGeneration()
    {
        using var db = CreateInMemoryDb();
        var pat = new Patient { Id = Guid.NewGuid(), PatientCode = "BN-VA-01", FullName = "VA Patient", IdentityCardNumber = "079099008877" };
        var bill = new Billing
        {
            Id = Guid.NewGuid(),
            PatientId = pat.Id,
            BillingType = "Registration",
            PaymentCode = "HAIFA000001",
            TotalAmount = 200000m,
            Status = "Unpaid",
            CreatedAt = DateTime.UtcNow
        };
        db.Patients.Add(pat);
        db.Billings.Add(bill);
        await db.SaveChangesAsync();

        var vaConfig = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Sepay:Environment"] = "Live",
            ["Sepay:BankCode"] = "MB",
            ["Sepay:BankBin"] = "970422",
            ["Sepay:AccountNumber"] = "0987654321",
            ["Sepay:SubAccount"] = "VQR00112233",
            ["Sepay:QrUseSubAccount"] = "true",
            ["Sepay:AccountName"] = "BENH VIEN D MEDICAL",
            ["Sepay:PaymentPrefix"] = "HAI",
            ["Sepay:WebhookSecret"] = TestWebhookSecret,
            ["Sepay:TimestampToleranceSeconds"] = "3600"
        }).Build();

        var opts = PaymentQrHelper.ResolveOptions(vaConfig);
        var qrUrl = PaymentQrHelper.BuildVietQrImageUrl(opts, bill.TotalAmount, bill.PaymentCode!);
        Assert.Contains("MB-VQR00112233-compact2.png", qrUrl);

        var fixedNow = new DateTimeOffset(2026, 11, 27, 13, 0, 0, TimeSpan.Zero);
        var ctrl = new PaymentController(new VNPayService(vaConfig), db, vaConfig, utcNowProvider: () => fixedNow);

        // SubAccount sai -> bị bỏ qua
        var wrongVaJson = JsonSerializer.Serialize(new
        {
            id = 9204L,
            accountNumber = "0987654321",
            subAccount = "WRONG_VA",
            transferType = "in",
            transferAmount = 200000m,
            code = "HAIFA000001",
            content = "TT HAIFA000001"
        });
        AttachSignedWebhookRequest(ctrl, wrongVaJson, fixedNow.ToUnixTimeSeconds());
        var wrongRes = Assert.IsType<OkObjectResult>(await ctrl.ReceiveSepayWebhook());
        Assert.Contains("Ignored_WrongAccount", JsonSerializer.Serialize(wrongRes.Value));

        // Khớp cả STK gốc và SubAccount VA -> Chốt Paid
        var rightVaJson = JsonSerializer.Serialize(new
        {
            id = 9205L,
            accountNumber = "0987654321",
            subAccount = "VQR00112233",
            transferType = "in",
            transferAmount = 200000m,
            code = "HAIFA000001",
            content = "TT HAIFA000001"
        });
        AttachSignedWebhookRequest(ctrl, rightVaJson, fixedNow.ToUnixTimeSeconds());
        var rightRes = Assert.IsType<OkObjectResult>(await ctrl.ReceiveSepayWebhook());
        Assert.Contains("Processed", JsonSerializer.Serialize(rightRes.Value));
        Assert.Equal("Paid", (await db.Billings.FindAsync(bill.Id))!.Status);
    }

    [Fact]
    public async Task BillingController_And_PaymentController_MustPreventCrossPatientIdor_403()
    {
        using var db = CreateInMemoryDb();
        var config = BuildSepayConfig();
        var userA = Guid.NewGuid();
        var userB = Guid.NewGuid();
        var patA = new Patient { Id = Guid.NewGuid(), UserId = userA, PatientCode = "BN-IDOR-A", FullName = "Patient A", IdentityCardNumber = "079091000001" };
        var billA = new Billing
        {
            Id = Guid.NewGuid(),
            PatientId = patA.Id,
            BillingType = "Registration",
            PaymentCode = "HAIIDOR0001",
            TotalAmount = 150000m,
            Status = "Unpaid",
            CreatedAt = DateTime.UtcNow
        };
        db.Patients.Add(patA);
        db.Billings.Add(billA);
        await db.SaveChangesAsync();

        var billingCtrlB = new BillingController(db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Patient", "patB", userB.ToString()) } }
        };
        Assert.IsType<ForbidResult>(await billingCtrlB.GetBillingStatus(billA.Id));

        var payCtrlB = new PaymentController(new VNPayService(config), db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Patient", "patB", userB.ToString()) } }
        };
        Assert.IsType<ForbidResult>(await payCtrlB.CreatePaymentUrl(new PaymentInformationModel { OrderId = billA.Id.ToString(), Amount = 150000 }));
    }

    [Fact]
    public async Task PaymentQrHelper_LiveWithMissingOrDemoConfig_MustFailClosed()
    {
        var incompleteLiveCfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Sepay:Environment"] = "Live",
            ["Sepay:BankCode"] = "MB",
            ["Sepay:AccountNumber"] = "0000000001",
            ["Sepay:AccountName"] = "HOSPITAL AI DEMO",
            ["Sepay:WebhookSecret"] = "CHANGE_ME_SepayWebhookHmacSecret"
        }).Build();

        Assert.Throws<InvalidOperationException>(() => PaymentQrHelper.EnsureLiveConfigurationOrThrow(incompleteLiveCfg));

        using var db = CreateInMemoryDb();
        var fixedNow = new DateTimeOffset(2026, 11, 27, 13, 0, 0, TimeSpan.Zero);
        var ctrl = new PaymentController(new VNPayService(incompleteLiveCfg), db, incompleteLiveCfg, utcNowProvider: () => fixedNow);
        AttachSignedWebhookRequest(ctrl, BuildSepayJson(9206, 150000m, "HAILIVE0001"), fixedNow.ToUnixTimeSeconds());
        var res = Assert.IsType<ObjectResult>(await ctrl.ReceiveSepayWebhook());
        Assert.Equal(503, res.StatusCode);
    }

    [Fact]
    public async Task Vnpay_NotConfigured_Returns503_And_ProductionReturnUrlDoesNotMarkPaidWithoutIpn()
    {
        using var db = CreateInMemoryDb();
        var pat = new Patient { Id = Guid.NewGuid(), UserId = Guid.NewGuid(), PatientCode = "BN-VNP-01", FullName = "VNPay Guard", IdentityCardNumber = "079092007788" };
        var bill = new Billing
        {
            Id = Guid.NewGuid(),
            PatientId = pat.Id,
            BillingType = "Registration",
            PaymentCode = "HAIVNP00001",
            TotalAmount = 180000m,
            Status = "Unpaid",
            CreatedAt = DateTime.UtcNow
        };
        db.Patients.Add(pat);
        db.Billings.Add(bill);
        await db.SaveChangesAsync();

        // 1. Chưa có Merchant VNPay -> 503
        var noMerchantCfg = BuildSepayConfig();
        noMerchantCfg["Vnpay:TmnCode"] = "";
        noMerchantCfg["Vnpay:HashSecret"] = "CHANGE_ME";
        var noMerchantCtrl = new PaymentController(new VNPayService(noMerchantCfg), db, noMerchantCfg)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Patient", "pat", pat.UserId!.Value.ToString()) } }
        };
        var unconfRes = Assert.IsType<ObjectResult>(await noMerchantCtrl.CreatePaymentUrl(new PaymentInformationModel { OrderId = bill.Id.ToString(), Amount = 180000 }));
        Assert.Equal(503, unconfRes.StatusCode);

        // 2. Có VNPay Production -> Return URL trên trình duyệt KHÔNG tự đánh dấu Paid; chỉ IPN server-to-server mới chốt Paid
        var prodVnpCfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Vnpay:TmnCode"] = "PRODMERCHANT",
            ["Vnpay:HashSecret"] = "PROD_HASH_SECRET_ABC_1234567890",
            ["Vnpay:BaseUrl"] = "https://pay.vnpay.vn/vpcpay.html",
            ["Vnpay:ReturnUrl"] = "https://example.com/api/payment/vnpay-return"
        }).Build();

        var queryDict = new SortedDictionary<string, string>
        {
            ["vnp_Amount"] = "18000000",
            ["vnp_BankCode"] = "VCB",
            ["vnp_ResponseCode"] = "00",
            ["vnp_TmnCode"] = "PRODMERCHANT",
            ["vnp_TransactionNo"] = "14455667",
            ["vnp_TxnRef"] = bill.Id.ToString()
        };
        var rawSign = string.Join("&", queryDict.Select(kv => $"{kv.Key}={System.Net.WebUtility.UrlEncode(kv.Value)}"));
        var keyBytes = Encoding.UTF8.GetBytes("PROD_HASH_SECRET_ABC_1234567890");
        var hashBytes = HMACSHA512.HashData(keyBytes, Encoding.UTF8.GetBytes(rawSign));
        var hash = Convert.ToHexString(hashBytes).ToLowerInvariant();
        var qs = $"?{rawSign}&vnp_SecureHash={hash}";

        var prodCtrl = new PaymentController(new VNPayService(prodVnpCfg), db, prodVnpCfg)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { Request = { QueryString = new QueryString(qs) } }
            }
        };

        var returnRes = Assert.IsType<AcceptedResult>(await prodCtrl.PaymentCallback());
        Assert.Contains("\"PendingIpn\":true", JsonSerializer.Serialize(returnRes.Value));
        Assert.Equal("Unpaid", (await db.Billings.FindAsync(bill.Id))!.Status);

        var ipnRes = Assert.IsType<OkObjectResult>(await prodCtrl.PaymentIpn());
        Assert.Contains("\"RspCode\":\"00\"", JsonSerializer.Serialize(ipnRes.Value));
        Assert.Equal("Paid", (await db.Billings.FindAsync(bill.Id))!.Status);
    }

    [Fact]
    public async Task InternalRealtimeBridge_DerivedKeyFallback_MustSignVerifyAndBroadcastSignalR()
    {
        using var db = CreateInMemoryDb();

        // Cấu hình giống Docker Compose khi INTERNAL_SERVICE_KEY chưa đặt riêng, chỉ có DigitalSignature:SecretKey
        var examConfig = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["DigitalSignature:SecretKey"] = "SHARED_DOCKER_DIGITAL_SIG_SECRET_32_CHARS"
        }).Build();

        var queueConfig = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["DigitalSignature:SecretKey"] = "SHARED_DOCKER_DIGITAL_SIG_SECRET_32_CHARS"
        }).Build();

        var key = ServiceHostExtensions.ResolveInternalServiceKey(examConfig);
        Assert.False(string.IsNullOrWhiteSpace(key));
        Assert.Equal(key, ServiceHostExtensions.ResolveInternalServiceKey(queueConfig));

        var billId = Guid.NewGuid();
        var payload = JsonSerializer.Serialize(new
        {
            billingId = billId,
            status = "Paid",
            paymentCode = "HAIINT00001",
            appointmentId = (Guid?)null,
            paymentMethod = "SePay VietQR",
            transactionRef = "SEPAY-9300",
            updatedAt = DateTime.UtcNow
        });

        var ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString();
        var sig = ServiceHostExtensions.ComputeInternalHmac(key, ts, payload);

        var mockStaffProxy = new Mock<IClientProxy>();
        var mockPublicProxy = new Mock<IClientProxy>();
        var publicPayloads = new List<string>();
        mockPublicProxy
            .Setup(p => p.SendCoreAsync(It.IsAny<string>(), It.IsAny<object[]>(), It.IsAny<CancellationToken>()))
            .Callback<string, object[], CancellationToken>((_, args, _) => publicPayloads.Add(JsonSerializer.Serialize(args)))
            .Returns(Task.CompletedTask);

        var mockClients = new Mock<IHubClients>();
        mockClients.Setup(c => c.Group(QueueHub.StaffGroupName)).Returns(mockStaffProxy.Object);
        mockClients.Setup(c => c.Group(QueueHub.PublicGroupName)).Returns(mockPublicProxy.Object);
        var mockHub = new Mock<IHubContext<QueueHub>>();
        mockHub.Setup(h => h.Clients).Returns(mockClients.Object);

        var queueEngine = new HospitalAI.Infrastructure.Services.QueueService(db);
        var queueCtrl = new QueueController(queueEngine, mockHub.Object, db, queueConfig)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    Request =
                    {
                        Body = new MemoryStream(Encoding.UTF8.GetBytes(payload)),
                        ContentType = "application/json"
                    }
                }
            }
        };
        queueCtrl.Request.Headers["X-Internal-Timestamp"] = ts;
        queueCtrl.Request.Headers["X-Internal-Signature"] = sig;

        var okRes = Assert.IsType<OkObjectResult>(await queueCtrl.ReceiveInternalPaymentSettled());
        Assert.Contains("true", JsonSerializer.Serialize(okRes.Value));

        mockStaffProxy.Verify(
            c => c.SendCoreAsync("ReceiveBillingStatusChanged", It.IsAny<object[]>(), It.IsAny<CancellationToken>()),
            Times.Once);
        mockStaffProxy.Verify(
            c => c.SendCoreAsync("ReceiveGlobalQueueUpdate", It.IsAny<object[]>(), It.IsAny<CancellationToken>()),
            Times.Once);
        mockPublicProxy.Verify(
            c => c.SendCoreAsync("ReceiveBillingStatusChanged", It.IsAny<object[]>(), It.IsAny<CancellationToken>()),
            Times.Once);
        Assert.DoesNotContain("SEPAY-9300", string.Join("|", publicPayloads));

        // Nếu QueueService thiếu key hoặc chữ ký sai -> phải từ chối 401
        var badSigCtrl = new QueueController(queueEngine, mockHub.Object, db, queueConfig)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    Request = { Body = new MemoryStream(Encoding.UTF8.GetBytes(payload)) }
                }
            }
        };
        badSigCtrl.Request.Headers["X-Internal-Timestamp"] = ts;
        badSigCtrl.Request.Headers["X-Internal-Signature"] = "sha256=deadbeef";
        Assert.IsType<UnauthorizedObjectResult>(await badSigCtrl.ReceiveInternalPaymentSettled());

        var noKeyQueueConfig = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        var noKeyCtrl = new QueueController(queueEngine, mockHub.Object, db, noKeyQueueConfig)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    Request = { Body = new MemoryStream(Encoding.UTF8.GetBytes(payload)) }
                }
            }
        };
        noKeyCtrl.Request.Headers["X-Internal-Timestamp"] = ts;
        noKeyCtrl.Request.Headers["X-Internal-Signature"] = sig;
        Assert.IsType<UnauthorizedObjectResult>(await noKeyCtrl.ReceiveInternalPaymentSettled());
    }

    [Fact]
    public async Task VnpayConfig_MissingReturnUrl_MustReportNotConfiguredAndReject503()
    {
        using var db = CreateInMemoryDb();
        var pat = new Patient { Id = Guid.NewGuid(), UserId = Guid.NewGuid(), PatientCode = "BN-VNP-RET", FullName = "ReturnUrl Guard", IdentityCardNumber = "079092007799" };
        var bill = new Billing
        {
            Id = Guid.NewGuid(),
            PatientId = pat.Id,
            BillingType = "Registration",
            PaymentCode = "HAIVNPR0001",
            TotalAmount = 150000m,
            Status = "Unpaid",
            CreatedAt = DateTime.UtcNow
        };
        db.Patients.Add(pat);
        db.Billings.Add(bill);
        await db.SaveChangesAsync();

        var missingReturnCfg = BuildSepayConfig();
        missingReturnCfg["Vnpay:ReturnUrl"] = "";

        Assert.False(VnpayConfig.IsConfigured(missingReturnCfg));

        var ctrl = new PaymentController(new VNPayService(missingReturnCfg), db, missingReturnCfg)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = BuildPrincipal("Patient", "patret", pat.UserId!.Value.ToString()) }
            }
        };

        var qrCfgRes = Assert.IsType<OkObjectResult>(ctrl.GetPublicQrConfig());
        var qrCfg = Assert.IsType<PaymentQrPublicConfigDto>(qrCfgRes.Value);
        Assert.False(qrCfg.VnpayEnabled);

        var payRes = Assert.IsType<ObjectResult>(await ctrl.CreatePaymentUrl(new PaymentInformationModel
        {
            OrderId = bill.Id.ToString(),
            Amount = 150000
        }));
        Assert.Equal(503, payRes.StatusCode);
    }

    [Fact]
    public void PaymentQrHelper_DemoSentinelRejected_And_ValidPaddedAccountAllowed()
    {
        var baseDict = new Dictionary<string, string?>
        {
            ["Sepay:Environment"] = "Live",
            ["Sepay:BankCode"] = "MB",
            ["Sepay:AccountName"] = "BENH VIEN D MEDICAL",
            ["Sepay:WebhookSecret"] = TestWebhookSecret,
            ["Sepay:TimestampToleranceSeconds"] = "3600"
        };

        var validCfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>(baseDict)
        {
            ["Sepay:AccountNumber"] = "0000000009"
        }).Build();
        Assert.Empty(PaymentQrHelper.ValidateLiveConfiguration(PaymentQrHelper.ResolveOptions(validCfg)));

        var demoCfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>(baseDict)
        {
            ["Sepay:AccountNumber"] = "0000000001"
        }).Build();
        Assert.NotEmpty(PaymentQrHelper.ValidateLiveConfiguration(PaymentQrHelper.ResolveOptions(demoCfg)));

        var zeroCfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>(baseDict)
        {
            ["Sepay:AccountNumber"] = "0000000000"
        }).Build();
        Assert.NotEmpty(PaymentQrHelper.ValidateLiveConfiguration(PaymentQrHelper.ResolveOptions(zeroCfg)));
    }

    private sealed class StubHttpMessageHandler : HttpMessageHandler
    {
        private readonly Func<HttpRequestMessage, HttpResponseMessage> _responder;
        public List<HttpRequestMessage> Requests { get; } = new();

        public StubHttpMessageHandler(Func<HttpRequestMessage, HttpResponseMessage> responder)
        {
            _responder = responder;
        }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add(request);
            return Task.FromResult(_responder(request));
        }
    }

    [Fact]
    public async Task SepayApiSync_MustFilterPersonalTransfersAndSettleLiveBillingViaStatusPoll()
    {
        using var db = CreateInMemoryDb();
        var patUserId = Guid.NewGuid();
        var patient = new Patient
        {
            Id = Guid.NewGuid(),
            UserId = patUserId,
            PatientCode = "BN-LIVE-LOCAL-01",
            FullName = "Nguyễn Văn Thật",
            IdentityCardNumber = "079095001122",
            DateOfBirth = DateTime.UtcNow.AddYears(-28)
        };
        var dept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Nội Tổng Hợp", Location = "P102" };
        var schedule = new DoctorSchedule { Id = Guid.NewGuid(), DepartmentId = dept.Id, StaffId = Guid.NewGuid(), WorkDate = DateTime.UtcNow.Date, TimeSlot = "09:00 - 09:30", MaxPatients = 10 };
        var apt = new Appointment { Id = Guid.NewGuid(), PatientId = patient.Id, ScheduleId = schedule.Id, AppointmentDate = DateTime.UtcNow, Status = "Pending" };
        var liveBill = new Billing
        {
            Id = Guid.NewGuid(),
            PatientId = patient.Id,
            AppointmentId = apt.Id,
            BillingType = "Registration",
            PaymentCode = "HAIA1B2C3D4",
            TotalAmount = 150000m,
            Status = "Unpaid",
            CreatedAt = DateTime.UtcNow
        };
        db.Patients.Add(patient);
        db.Departments.Add(dept);
        db.DoctorSchedules.Add(schedule);
        db.Appointments.Add(apt);
        db.Billings.Add(liveBill);
        await db.SaveChangesAsync();

        var liveConfig = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Sepay:Environment"] = "Live",
            ["Sepay:BankCode"] = "STB",
            ["Sepay:BankBin"] = "970403",
            ["Sepay:AccountNumber"] = "070131369261",
            ["Sepay:AccountName"] = "NGUYEN THANH DUY",
            ["Sepay:PaymentPrefix"] = "HAI",
            ["Sepay:WebhookSecret"] = TestWebhookSecret,
            ["Sepay:ApiToken"] = "live-local-api-token-abc",
            ["Sepay:TimestampToleranceSeconds"] = "3600"
        }).Build();

        var sepayResponseJson = JsonSerializer.Serialize(new
        {
            status = 200,
            error = (string?)null,
            messages = new { success = true },
            transactions = new object[]
            {
                new
                {
                    id = "778801",
                    bank_brand_name = "Sacombank",
                    account_number = "070131369261",
                    sub_account = (string?)null,
                    amount_in = "50000.00",
                    amount_out = "0.00",
                    code = (string?)null,
                    transaction_content = "NGUYEN VAN B chuyen tien ca phe",
                    reference_number = "FT-PERSONAL-1",
                    transaction_date = "2026-12-09 22:15:00"
                },
                new
                {
                    id = "778802",
                    bank_brand_name = "Sacombank",
                    account_number = "070131369261",
                    sub_account = (string?)null,
                    amount_in = "0.00",
                    amount_out = "150000.00",
                    code = "HAIA1B2C3D4",
                    transaction_content = "HAIA1B2C3D4",
                    reference_number = "FT-OUT-1",
                    transaction_date = "2026-12-09 22:16:00"
                },
                new
                {
                    id = "778803",
                    bank_brand_name = "Sacombank",
                    account_number = "070131369261",
                    sub_account = (string?)null,
                    amount_in = "150000.00",
                    amount_out = "0.00",
                    code = "HAIDEAD9999",
                    transaction_content = "Thanh toan HAIDEAD9999",
                    reference_number = "FT-OTHER-ENV",
                    transaction_date = "2026-12-09 22:17:00"
                },
                new
                {
                    id = "778899",
                    bank_brand_name = "Sacombank",
                    account_number = "070131369261",
                    sub_account = (string?)null,
                    amount_in = "150000.00",
                    amount_out = "0.00",
                    code = (string?)null,
                    transaction_content = "NGUYEN VAN THAT chuyen khoan HAIA1B2C3D4 tai local",
                    reference_number = "FT-REAL-SACOMBANK-778899",
                    transaction_date = "2026-12-09 22:20:00"
                }
            }
        });

        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(sepayResponseJson, Encoding.UTF8, "application/json")
        });
        using var httpClient = new HttpClient(handler);
        var now = DateTimeOffset.UtcNow;
        var syncService = SepayTransactionSyncService.CreateForTesting(httpClient, utcNowProvider: () => now);
        var billingCtrl = new BillingController(db, liveConfig, sepaySyncService: syncService)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Patient", "pat1", patUserId.ToString()) } }
        };

        // 1. Auto-polling /api/billing/{id}/status triggers real SePay API pull and immediately returns Paid
        var statusRes = Assert.IsType<OkObjectResult>(await billingCtrl.GetBillingStatus(liveBill.Id));
        var summary = Assert.IsType<BillingStatusSummaryDto>(statusRes.Value);
        Assert.Equal("Paid", summary.Status);
        Assert.Equal("SEPAY-778899", summary.TransactionRef);
        Assert.False(summary.IsSandbox);

        var refreshedApt = await db.Appointments.AsNoTracking().FirstAsync(a => a.Id == apt.Id);
        Assert.Equal("Confirmed", refreshedApt.Status);

        // 2. Unrelated personal/outgoing/unknown-code transactions must NOT pollute SepayWebhookTransactions
        var loggedTxns = await db.SepayWebhookTransactions.AsNoTracking().ToListAsync();
        Assert.Single(loggedTxns);
        Assert.Equal(778899L, loggedTxns[0].SepayTransactionId);
        Assert.Equal("Processed", loggedTxns[0].ProcessingStatus);

        // 3. Verify Authorization Bearer token and expected account query parameter
        var sentReq = Assert.Single(handler.Requests);
        Assert.Equal("Bearer", sentReq.Headers.Authorization?.Scheme);
        Assert.Equal("live-local-api-token-abc", sentReq.Headers.Authorization?.Parameter);
        Assert.Contains("account_number=070131369261", sentReq.RequestUri!.Query);
    }

    [Fact]
    public async Task PaymentController_SyncSepayTransactions_MustEnforceOwnershipRoleAndMissingTokenFailClosed()
    {
        using var db = CreateInMemoryDb();
        var ownerUserId = Guid.NewGuid();
        var attackerUserId = Guid.NewGuid();
        var ownerPatient = new Patient
        {
            Id = Guid.NewGuid(),
            UserId = ownerUserId,
            PatientCode = "BN-SYNC-01",
            FullName = "Trần Thị Chủ Hóa Đơn",
            IdentityCardNumber = "079094002233",
            DateOfBirth = DateTime.UtcNow.AddYears(-30)
        };
        var regBill = new Billing
        {
            Id = Guid.NewGuid(),
            PatientId = ownerPatient.Id,
            BillingType = "Registration",
            PaymentCode = "HAIBE112233",
            TotalAmount = 150000m,
            Status = "Unpaid",
            CreatedAt = DateTime.UtcNow
        };
        var rxBill = new Billing
        {
            Id = Guid.NewGuid(),
            PatientId = ownerPatient.Id,
            BillingType = "Prescription",
            PaymentCode = "HAIFE445566",
            TotalAmount = 85000m,
            Status = "Unpaid",
            CreatedAt = DateTime.UtcNow
        };
        db.Patients.Add(ownerPatient);
        db.Billings.AddRange(regBill, rxBill);
        await db.SaveChangesAsync();

        var noTokenCfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Sepay:Environment"] = "Live",
            ["Sepay:BankCode"] = "STB",
            ["Sepay:BankBin"] = "970403",
            ["Sepay:AccountNumber"] = "070131369261",
            ["Sepay:AccountName"] = "NGUYEN THANH DUY",
            ["Sepay:WebhookSecret"] = TestWebhookSecret
        }).Build();

        // Missing SEPAY_API_TOKEN -> qr-config reports SepayApiSyncEnabled=false and sepay-sync returns 503
        var noTokenCtrl = new PaymentController(new VNPayService(noTokenCfg), db, noTokenCfg)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Cashier", "cashier01") } }
        };
        var noTokenQrCfg = Assert.IsType<PaymentQrPublicConfigDto>(Assert.IsType<OkObjectResult>(noTokenCtrl.GetPublicQrConfig()).Value);
        Assert.False(noTokenQrCfg.SepayApiSyncEnabled);
        Assert.False(noTokenQrCfg.IsSandbox);
        var missingTokenRes = Assert.IsType<ObjectResult>(await noTokenCtrl.SyncSepayTransactions(new SepaySyncRequestDto { BillingId = regBill.Id }));
        Assert.Equal(503, missingTokenRes.StatusCode);

        var tokenCfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Sepay:Environment"] = "Live",
            ["Sepay:BankCode"] = "STB",
            ["Sepay:BankBin"] = "970403",
            ["Sepay:AccountNumber"] = "070131369261",
            ["Sepay:AccountName"] = "NGUYEN THANH DUY",
            ["Sepay:WebhookSecret"] = TestWebhookSecret,
            ["Sepay:ApiToken"] = "token-live-001"
        }).Build();

        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(new
            {
                status = 200,
                transactions = new object[]
                {
                    new
                    {
                        id = 889900,
                        bank_brand_name = "Sacombank",
                        account_number = "070131369261",
                        amount_in = "150000.00",
                        amount_out = "0.00",
                        code = "HAIBE112233",
                        transaction_content = "HAIBE112233",
                        reference_number = "FT-LIVE-889900"
                    }
                }
            }), Encoding.UTF8, "application/json")
        });
        using var httpClient = new HttpClient(handler);
        var syncService = SepayTransactionSyncService.CreateForTesting(httpClient);

        // Attacker Patient cannot sync another patient's bill (403) nor global list without BillingId (403)
        var attackerCtrl = new PaymentController(new VNPayService(tokenCfg), db, tokenCfg, sepaySyncService: syncService)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Patient", "attacker", attackerUserId.ToString()) } }
        };
        Assert.IsType<ForbidResult>(await attackerCtrl.SyncSepayTransactions(new SepaySyncRequestDto { BillingId = regBill.Id }));
        Assert.IsType<ForbidResult>(await attackerCtrl.SyncSepayTransactions(new SepaySyncRequestDto()));

        // Receptionist cannot sync Prescription bill (403)
        var recCtrl = new PaymentController(new VNPayService(tokenCfg), db, tokenCfg, sepaySyncService: syncService)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Receptionist", "receptionist") } }
        };
        Assert.IsType<ForbidResult>(await recCtrl.SyncSepayTransactions(new SepaySyncRequestDto { BillingId = rxBill.Id }));

        // Owner Patient sees SepayApiSyncEnabled=true and settles their Registration bill via real SePay API
        var ownerCtrl = new PaymentController(new VNPayService(tokenCfg), db, tokenCfg, sepaySyncService: syncService)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Patient", "pat1", ownerUserId.ToString()) } }
        };
        var tokenQrCfg = Assert.IsType<PaymentQrPublicConfigDto>(Assert.IsType<OkObjectResult>(ownerCtrl.GetPublicQrConfig()).Value);
        Assert.True(tokenQrCfg.SepayApiSyncEnabled);
        Assert.Equal("STB", tokenQrCfg.BankCode);

        var okRes = Assert.IsType<OkObjectResult>(await ownerCtrl.SyncSepayTransactions(new SepaySyncRequestDto { BillingId = regBill.Id }));
        var settledBill = await db.Billings.AsNoTracking().FirstAsync(b => b.Id == regBill.Id);
        Assert.Equal("Paid", settledBill.Status);
        Assert.Equal("SEPAY-889900", settledBill.TransactionRef);
    }

    [Fact]
    public async Task BillingController_GetSepayLogs_MustExcludePersonalNonHospitalLogs()
    {
        using var db = CreateInMemoryDb();
        var config = BuildSepayConfig();
        var patient = new Patient
        {
            Id = Guid.NewGuid(),
            PatientCode = "BN-LOG-01",
            FullName = "Nguyễn Văn Bệnh Nhân",
            IdentityCardNumber = "079094009988"
        };
        var bill = new Billing
        {
            Id = Guid.NewGuid(),
            PatientId = patient.Id,
            BillingType = "Registration",
            TotalAmount = 2000m,
            Status = "Paid",
            PaymentCode = "HAIAA11BB22"
        };
        db.Patients.Add(patient);
        db.Billings.Add(bill);
        db.SepayWebhookTransactions.AddRange(
            new SepayWebhookTransaction
            {
                Id = Guid.NewGuid(),
                SepayTransactionId = 500001,
                BillingId = bill.Id,
                PaymentCode = "HAIAA11BB22",
                TransferAmount = 2000m,
                ExpectedAmount = 2000m,
                ProcessingStatus = "Processed",
                ReceivedAt = DateTime.UtcNow
            },
            new SepayWebhookTransaction
            {
                Id = Guid.NewGuid(),
                SepayTransactionId = 500002,
                BillingId = null,
                PaymentCode = null,
                TransferAmount = 50000m,
                ProcessingStatus = "Ignored_InvalidCode",
                Note = "Giao dịch cá nhân cũ trước khi cập nhật bộ lọc",
                ReceivedAt = DateTime.UtcNow.AddMinutes(1)
            });
        await db.SaveChangesAsync();

        var billingCtrl = new BillingController(db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal("Cashier", "cashier1") } }
        };

        var logsRes = Assert.IsType<OkObjectResult>(await billingCtrl.GetSepayLogs());
        var json = JsonSerializer.Serialize(logsRes.Value);
        Assert.Contains("HAIAA11BB22", json);
        Assert.DoesNotContain("500002", json);
        Assert.DoesNotContain("Ignored_InvalidCode", json);
    }
}
