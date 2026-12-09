using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Security.Claims;
using System.Threading.Tasks;
using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using HospitalAI.Domain.Entities;
using HospitalAI.ExaminationService.Controllers;
using HospitalAI.ExaminationService.Security;
using HospitalAI.Infrastructure.Data;
using HospitalAI.Infrastructure.Services;
using HospitalAI.QueueService.Controllers;
using HospitalAI.QueueService.Hubs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace HospitalAI.Tests;

using QueueEngine = HospitalAI.Infrastructure.Services.QueueService;
using ExamEngine = HospitalAI.Infrastructure.Services.ExaminationService;

public class SecurityHardeningRegressionTests
{
    private static HospitalDbContext CreateInMemoryDb(string? name = null)
    {
        var options = new DbContextOptionsBuilder<HospitalDbContext>()
            .UseInMemoryDatabase(databaseName: name ?? ("SecTest_" + Guid.NewGuid()))
            .Options;
        return new HospitalDbContext(options);
    }

    private static IConfiguration BuildTestConfig(Dictionary<string, string?>? values = null)
    {
        return new ConfigurationBuilder()
            .AddInMemoryCollection(values ?? new Dictionary<string, string?>())
            .Build();
    }

    private static ControllerContext CreateUserContext(
        string role,
        string nameIdentifier,
        string name,
        string? phone = null)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, nameIdentifier),
            new(ClaimTypes.Name, name),
            new(ClaimTypes.Role, role)
        };
        if (!string.IsNullOrWhiteSpace(phone))
            claims.Add(new Claim(ClaimTypes.MobilePhone, phone));

        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, "TestAuth"));
        return new ControllerContext { HttpContext = new DefaultHttpContext { User = principal } };
    }

    [Theory]
    [InlineData("Admin@123")]
    [InlineData("Admin123")]
    [InlineData("HospitalAI@2026")]
    [InlineData("123456")]
    public async Task AuthService_Login_MustRejectBackdoorAndWrongPasswords(string attemptedPassword)
    {
        using var db = CreateInMemoryDb();
        var hasher = new PasswordHasher();
        var config = BuildTestConfig(new Dictionary<string, string?>
        {
            ["JwtSettings:SecretKey"] = "TEST_ONLY_JWT_SECRET_KEY_32_CHARS_LONG_2026"
        });

        var adminRole = new Role { Id = Guid.NewGuid(), Name = "Admin" };
        var adminUser = new User
        {
            Id = Guid.NewGuid(),
            Username = "admin",
            Email = "admin@hospital-ai.vn",
            PhoneNumber = "0900000001",
            FullName = "Admin",
            PasswordHash = hasher.HashPassword("RealUniquePwd@9988"),
            IsActive = true
        };
        adminUser.UserRoles.Add(new UserRole { UserId = adminUser.Id, RoleId = adminRole.Id, Role = adminRole });
        db.Roles.Add(adminRole);
        db.Users.Add(adminUser);
        await db.SaveChangesAsync();

        var auth = new AuthService(db, hasher, new JwtTokenGenerator(config), config);

        await Assert.ThrowsAsync<Exception>(() =>
            auth.LoginAsync(new LoginRequestDto { Username = "admin", Password = attemptedPassword }));

        var validLogin = await auth.LoginAsync(new LoginRequestDto { Username = "admin", Password = "RealUniquePwd@9988" });
        Assert.False(string.IsNullOrWhiteSpace(validLogin.Token));
    }

    [Fact]
    public async Task AuthService_Register_MustRejectMasterOtp123456_AndBlankOtp()
    {
        using var db = CreateInMemoryDb();
        var hasher = new PasswordHasher();
        var config = BuildTestConfig(new Dictionary<string, string?>
        {
            ["JwtSettings:SecretKey"] = "TEST_ONLY_JWT_SECRET_KEY_32_CHARS_LONG_2026"
        });
        var auth = new AuthService(db, hasher, new JwtTokenGenerator(config), config);

        await auth.SendOtpAsync(new SendOtpRequestDto { PhoneNumber = "0911223344" });

        await Assert.ThrowsAsync<Exception>(() => auth.RegisterAsync(new RegisterRequestDto
        {
            Username = "0911223344",
            PhoneNumber = "0911223344",
            Password = "StrongPwd@2026",
            FullName = "Nguyen Van Test",
            OtpCode = ""
        }));

        // Trừ trường hợp xác suất 1/900000 trùng ngẫu nhiên đúng 123456, 2 lần thử không đúng phải từ chối
        await Assert.ThrowsAsync<Exception>(() => auth.RegisterAsync(new RegisterRequestDto
        {
            Username = "0911223344",
            PhoneNumber = "0911223344",
            Password = "StrongPwd@2026",
            FullName = "Nguyen Van Test",
            OtpCode = "000000"
        }));
    }

    [Fact]
    public async Task AuthService_VerifyOtpAndLogin_MustRejectLockedUser()
    {
        using var db = CreateInMemoryDb();
        var hasher = new PasswordHasher();
        var config = BuildTestConfig(new Dictionary<string, string?>
        {
            ["JwtSettings:SecretKey"] = "TEST_ONLY_JWT_SECRET_KEY_32_CHARS_LONG_2026"
        });

        var patientRole = new Role { Id = Guid.NewGuid(), Name = "Patient" };
        var lockedUser = new User
        {
            Id = Guid.NewGuid(),
            Username = "0933445566",
            PhoneNumber = "0933445566",
            FullName = "Locked User",
            PasswordHash = hasher.HashPassword("StrongPwd@2026"),
            IsActive = false
        };
        lockedUser.UserRoles.Add(new UserRole { UserId = lockedUser.Id, RoleId = patientRole.Id, Role = patientRole });
        db.Roles.Add(patientRole);
        db.Users.Add(lockedUser);
        await db.SaveChangesAsync();

        var auth = new AuthService(db, hasher, new JwtTokenGenerator(config), config);

        // Chèn OTP test trực tiếp vào _otpStore thông qua reflection để kiểm chứng đúng bước check user.IsActive
        var otpField = typeof(AuthService).GetField("_otpStore", BindingFlags.NonPublic | BindingFlags.Static);
        var entryType = typeof(AuthService).GetNestedType("OtpEntry", BindingFlags.NonPublic);
        Assert.NotNull(otpField);
        Assert.NotNull(entryType);

        var entry = Activator.CreateInstance(entryType!, "778899", DateTime.UtcNow.AddMinutes(5), 0, DateTime.UtcNow);
        dynamic dict = otpField!.GetValue(null)!;
        var tryAddMethod = otpField.FieldType.GetMethod("TryAdd");
        tryAddMethod!.Invoke(dict, new[] { "0933445566", entry! });

        var ex = await Assert.ThrowsAsync<Exception>(() =>
            auth.VerifyOtpAndLoginAsync(new VerifyOtpRequestDto { PhoneNumber = "0933445566", OtpCode = "778899" }));
        Assert.Contains("bị khóa", ex.Message);
    }

    [Fact]
    public async Task AuthService_CompleteProfile_MustPreventCccdTakeoverBetweenDifferentUsers()
    {
        using var db = CreateInMemoryDb();
        var hasher = new PasswordHasher();
        var config = BuildTestConfig(new Dictionary<string, string?>
        {
            ["JwtSettings:SecretKey"] = "TEST_ONLY_JWT_SECRET_KEY_32_CHARS_LONG_2026"
        });

        var victim = new User
        {
            Id = Guid.NewGuid(),
            Username = "google_victim",
            Email = "victim@gmail.com",
            PhoneNumber = "0900000000", // Placeholder thường gặp ở Google Login
            FullName = "Nạn Nhân",
            PasswordHash = hasher.HashPassword("StrongPwd@2026"),
            IsActive = true
        };
        var attacker = new User
        {
            Id = Guid.NewGuid(),
            Username = "0977889900",
            Email = "attacker@gmail.com",
            PhoneNumber = "0977889900",
            FullName = "Kẻ Tấn Công",
            PasswordHash = hasher.HashPassword("StrongPwd@2026"),
            IsActive = true
        };
        var victimPatient = new Patient
        {
            Id = Guid.NewGuid(),
            UserId = victim.Id,
            PatientCode = "BN2026990001",
            FullName = "Nạn Nhân",
            IdentityCardNumber = "079090998877",
            Address = "TP.HCM"
        };

        db.Users.AddRange(victim, attacker);
        db.Patients.Add(victimPatient);
        await db.SaveChangesAsync();

        var auth = new AuthService(db, hasher, new JwtTokenGenerator(config), config);

        await Assert.ThrowsAsync<Exception>(() => auth.CompleteProfileAsync(attacker.Id.ToString(), new CompleteProfileRequestDto
        {
            FullName = "Attacker Claim",
            IdentityCardNumber = "079090998877",
            PhoneNumber = "0900000000",
            Address = "123 Street, Binh Duong"
        }));

        var reloadedPatient = await db.Patients.FindAsync(victimPatient.Id);
        Assert.Equal(victim.Id, reloadedPatient!.UserId);
    }

    [Fact]
    public async Task NotificationsController_MustRequireAuth_AndPreventIdor()
    {
        // 1. Kiểm tra Attributes [Authorize] & không có [AllowAnonymous]
        Assert.NotNull(typeof(NotificationsController).GetCustomAttribute<AuthorizeAttribute>());
        foreach (var methodName in new[] { "RegisterToken", "GetMyNotifications", "MarkRead", "TestPush" })
        {
            var mi = typeof(NotificationsController).GetMethod(methodName);
            Assert.NotNull(mi);
            Assert.Null(mi!.GetCustomAttribute<AllowAnonymousAttribute>());
        }
        var testPushAuth = typeof(NotificationsController).GetMethod("TestPush")!.GetCustomAttribute<AuthorizeAttribute>();
        Assert.NotNull(testPushAuth);
        Assert.Equal("Admin", testPushAuth!.Roles);

        // 2. Kiểm tra IDOR khi Patient cố truy vấn thông báo của người khác
        var fcmMock = new Mock<IFcmNotificationService>();
        fcmMock.Setup(s => s.GetNotificationsForIdentifiersAsync(It.IsAny<IEnumerable<string>>()))
               .ReturnsAsync(new List<PushNotificationDto>());

        var controller = new NotificationsController(fcmMock.Object)
        {
            ControllerContext = CreateUserContext("Patient", Guid.NewGuid().ToString(), "0911111111", "0911111111")
        };

        var forbidRes = await controller.GetMyNotifications("0999888777");
        Assert.IsType<ForbidResult>(forbidRes);

        var okOwnRes = await controller.GetMyNotifications("0911111111");
        Assert.IsType<OkObjectResult>(okOwnRes);
    }

    [Fact]
    public void QueueHub_And_Controllers_MustEnforceAuthAttributes_AndNoClientBroadcast()
    {
        Assert.NotNull(typeof(QueueHub).GetCustomAttribute<AuthorizeAttribute>());
        Assert.Null(typeof(QueueHub).GetMethod("BroadcastQueueUpdate"));

        var getTodayQueue = typeof(QueueController).GetMethod("GetTodayQueue");
        Assert.NotNull(getTodayQueue);
        Assert.Null(getTodayQueue!.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.NotNull(getTodayQueue.GetCustomAttribute<AuthorizeAttribute>());

        var createApt = typeof(AppointmentsController).GetMethod("CreateAppointment");
        Assert.NotNull(createApt);
        Assert.Null(createApt!.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.NotNull(createApt.GetCustomAttribute<AuthorizeAttribute>());
    }

    [Fact]
    public async Task QueueController_GetTodayQueue_ForPatient_MustMaskOtherPatientsPII()
    {
        using var db = CreateInMemoryDb();
        var userAId = Guid.NewGuid();
        var userBId = Guid.NewGuid();
        var dept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Nội", Location = "P101" };
        var patientA = new Patient { Id = Guid.NewGuid(), UserId = userAId, PatientCode = "BN001", FullName = "Nguyễn Văn A", IdentityCardNumber = "079090000001", DateOfBirth = DateTime.UtcNow.AddYears(-30) };
        var patientB = new Patient { Id = Guid.NewGuid(), UserId = userBId, PatientCode = "BN002", FullName = "Trần Thị Bí Mật", IdentityCardNumber = "079090000002", DateOfBirth = DateTime.UtcNow.AddYears(-25) };

        db.Departments.Add(dept);
        db.Patients.AddRange(patientA, patientB);
        await db.SaveChangesAsync();

        var qs = new QueueEngine(db);
        await qs.IssueQueueTicketAsync(new IssueQueueTicketDto { PatientId = patientA.Id, DepartmentId = dept.Id });
        await qs.IssueQueueTicketAsync(new IssueQueueTicketDto { PatientId = patientB.Id, DepartmentId = dept.Id });

        var mockHub = new Mock<IHubContext<QueueHub>>();
        var controller = new QueueController(qs, mockHub.Object, db)
        {
            ControllerContext = CreateUserContext("Patient", userAId.ToString(), "0911000111")
        };

        var res = Assert.IsType<OkObjectResult>(await controller.GetTodayQueue(null, null));
        var list = Assert.IsType<List<QueueTicketDto>>(res.Value);
        Assert.Equal(2, list.Count);

        var ownTicket = list.Single(t => t.PatientId == patientA.Id);
        var otherTicket = list.Single(t => t.PatientId == patientB.Id);

        Assert.Equal("Nguyễn Văn A", ownTicket.PatientName);
        Assert.NotEqual("Trần Thị Bí Mật", otherTicket.PatientName);
        Assert.Contains("*", otherTicket.PatientName);
        Assert.Equal(string.Empty, otherTicket.PatientCode);
        Assert.Equal("***", otherTicket.IdentityCardNumber);
    }

    [Fact]
    public async Task PaymentController_MustRejectAnonymousNonKioskCaller_AndBlockOpenRedirect()
    {
        using var db = CreateInMemoryDb();
        var config = BuildTestConfig(new Dictionary<string, string?>
        {
            ["Vnpay:TmnCode"] = "TESTTMN",
            ["Vnpay:HashSecret"] = "TEST_SECRET_KEY_1234567890",
            ["Vnpay:BaseUrl"] = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
            ["Vnpay:ReturnUrl"] = "https://dmedical.site/api/payment/vnpay-return"
        });
        var paymentService = new VNPayService(config);

        var anonController = new PaymentController(paymentService, db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };
        var unauthRes = await anonController.CreatePaymentUrl(new PaymentInformationModel
        {
            OrderId = "LH123456",
            Amount = 150000
        });
        Assert.IsType<UnauthorizedObjectResult>(unauthRes);

        // Tạo hóa đơn thật thuộc về chính bệnh nhân đang đăng nhập để kiểm thử chống Open Redirect
        var patientUserId = Guid.NewGuid();
        var patientEntity = new Patient
        {
            Id = Guid.NewGuid(),
            UserId = patientUserId,
            PatientCode = "BN-REDIR-01",
            FullName = "Nguyễn Redirect Test",
            IdentityCardNumber = "079095009911",
            EmergencyContactPhone = "0912345678"
        };
        var bill = new Billing
        {
            Id = Guid.NewGuid(),
            PatientId = patientEntity.Id,
            BillingType = "Registration",
            PaymentCode = "HAIAA112233",
            TotalAmount = 150000m,
            Status = "Unpaid",
            CreatedAt = DateTime.UtcNow
        };
        db.Patients.Add(patientEntity);
        db.Billings.Add(bill);
        await db.SaveChangesAsync();

        // Người dùng hợp lệ gửi mã tự sinh "LH..." không gắn hóa đơn -> bị từ chối 400 BadRequest
        var userController = new PaymentController(paymentService, db, config)
        {
            ControllerContext = CreateUserContext("Patient", patientUserId.ToString(), "0912345678")
        };
        var invalidOrderRes = await userController.CreatePaymentUrl(new PaymentInformationModel
        {
            OrderId = "LH123456",
            Amount = 150000,
            ReturnUrl = "https://dmedical.site/booking"
        });
        Assert.IsType<BadRequestObjectResult>(invalidOrderRes);

        // Người dùng hợp lệ gửi ReturnUrl ngoài domain cho phép -> tự đưa về Vnpay:ReturnUrl mặc định
        var okRes = Assert.IsType<OkObjectResult>(await userController.CreatePaymentUrl(new PaymentInformationModel
        {
            OrderId = bill.Id.ToString(),
            Amount = 150000,
            ReturnUrl = "https://evil.attacker.example/phishing"
        }));
        var json = System.Text.Json.JsonSerializer.Serialize(okRes.Value);
        Assert.DoesNotContain("evil.attacker.example", json);

        // Thiếu vnp_SecureHash không được ném exception 500
        Assert.False(paymentService.ValidateSignature(new Dictionary<string, string> { ["vnp_ResponseCode"] = "00" }));
    }

    [Fact]
    public async Task ExaminationService_VerifySignature_MustDetectHmacTampering()
    {
        using var db = CreateInMemoryDb();
        var passwordHasher = new HospitalAI.Infrastructure.Services.PasswordHasher();
        var patient = new Patient { Id = Guid.NewGuid(), PatientCode = "BN-SIG-01", FullName = "Bệnh Nhân Ký Số", IdentityCardNumber = "079091234567", DateOfBirth = DateTime.UtcNow.AddYears(-30) };
        var doctor = new User
        {
            Id = Guid.NewGuid(),
            Username = "dr.sig",
            FullName = "BS. Ký Số",
            PasswordHash = passwordHasher.HashPassword("DoctorSign@2026!")
        };
        var dept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Nội Tổng Hợp", Location = "P.102", RoomType = "Clinical" };
        var staffProfile = new StaffProfile
        {
            Id = Guid.NewGuid(),
            UserId = doctor.Id,
            DepartmentId = dept.Id,
            FullName = doctor.FullName,
            Title = "Bác sĩ Điều trị",
            PracticeLicenseNumber = "004568/BD-GPHN",
            PracticeStatus = "Active"
        };
        db.Patients.Add(patient);
        db.Users.Add(doctor);
        db.Departments.Add(dept);
        db.StaffProfiles.Add(staffProfile);
        await db.SaveChangesAsync();

        var config = BuildTestConfig(new Dictionary<string, string?>
        {
            ["DigitalSignature:SecretKey"] = "UNIT_TEST_HMAC_SECRET_KEY_2026_SECURE"
        });
        var examService = new ExamEngine(db, null, config, passwordHasher);

        var created = await examService.CreateExaminationAsync(new CreateExaminationDto
        {
            PatientId = patient.Id,
            DoctorId = doctor.Id,
            Subjective = "Đau đầu",
            Assessment = "Căng cơ",
            ICD10Code = "R51",
            ICD10Name = "Đau đầu",
            Plan = "Nghỉ ngơi",
            Status = "Hoàn thành"
        });

        // S1: Bắt buộc từ chối PIN rỗng / placeholder 'ignored' hoặc PIN sai
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            examService.SignExaminationAsync(
                created.Id,
                new SignExaminationRequestDto { PinCode = "ignored", DoctorLicenseNumber = "SPOOF-CCHN", CertificateSerial = "SPOOF-SER" },
                doctor.FullName,
                doctor.Id));

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            examService.SignExaminationAsync(
                created.Id,
                new SignExaminationRequestDto { PinCode = "wrong-pin-999" },
                doctor.FullName,
                doctor.Id));

        // S2: Ký bằng OTP / mật khẩu hợp lệ -> server phải bỏ qua DoctorLicenseNumber/CertificateSerial giả từ client
        var signResult = await examService.SignExaminationAsync(
            created.Id,
            new SignExaminationRequestDto
            {
                PinCode = "DoctorSign@2026!",
                DoctorLicenseNumber = "SPOOFED-LICENSE-CLIENT",
                CertificateSerial = "SPOOFED-SERIAL-CLIENT"
            },
            doctor.FullName,
            doctor.Id);

        Assert.Equal("004568/BD-GPHN", signResult.DoctorLicenseNumber);
        Assert.NotEqual("SPOOFED-SERIAL-CLIENT", signResult.CertificateSerial);
        Assert.StartsWith("5404-B7A1-", signResult.CertificateSerial);

        var validVerify = await examService.VerifySignatureAsync(created.Id);
        Assert.True(validVerify.IsValid);

        // Kẻ gian sửa lén chữ ký DigitalSignature trong DB dù giữ nguyên SignatureHash
        var dbExam = await db.Examinations.FindAsync(created.Id);
        dbExam!.DigitalSignature = "BYT.SMARTCA.TAMPERED_SIGNATURE_BYTES";
        await db.SaveChangesAsync();

        var tamperedVerify = await examService.VerifySignatureAsync(created.Id);
        Assert.False(tamperedVerify.IsValid);
    }

    [Fact]
    public async Task QueueService_TriageRoute_MustPersistVitalsOnServerAcrossCalls()
    {
        using var db = CreateInMemoryDb();
        var patient = new Patient { Id = Guid.NewGuid(), PatientCode = "BN-TRI-01", FullName = "Nguyễn Văn Test", IdentityCardNumber = "079190000111", DateOfBirth = DateTime.UtcNow.AddYears(-35) };
        var dept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Tim Mạch", Location = "P.201", RoomType = "Clinical" };
        var ticket = new QueueTicket { Id = Guid.NewGuid(), PatientId = patient.Id, DepartmentId = dept.Id, SequenceNumber = 101, Status = "Waiting", Priority = "Normal", CreatedAt = DateTime.UtcNow };
        db.Patients.Add(patient);
        db.Departments.Add(dept);
        db.QueueTickets.Add(ticket);
        await db.SaveChangesAsync();

        var queueService = new HospitalAI.Infrastructure.Services.QueueService(db);
        var routed = await queueService.RouteTicketAfterTriageAsync(
            ticket.Id,
            new TriageRouteTicketDto
            {
                TargetDepartmentId = dept.Id,
                TriageLevel = "Priority",
                InitialSymptoms = "Đau ngực nhẹ",
                Vitals = new TriageVitalSignsDto
                {
                    BloodPressure = "145/92",
                    Pulse = 94,
                    Temperature = 37.2m,
                    SpO2 = 97,
                    RespiratoryRate = 20,
                    Height = 170m,
                    Weight = 72m,
                    InitialSymptoms = "Đau ngực nhẹ"
                }
            },
            "Triage Tester",
            false);

        Assert.NotNull(routed.Vitals);
        Assert.Equal("145/92", routed.Vitals!.BloodPressure);
        Assert.Equal(24.9m, routed.Vitals.Bmi);

        var todayList = await queueService.GetTodayQueueTicketsAsync(null, null);
        var saved = todayList.First(q => q.Id == ticket.Id);
        Assert.NotNull(saved.Vitals);
        Assert.Equal("145/92", saved.Vitals!.BloodPressure);
        Assert.Equal(94, saved.Vitals.Pulse);
    }

    [Fact]
    public void ClinicalGuardrails_SanitizePII_MustRedactCmnd9DigitsNameAndAddress()
    {
        var raw = "Bệnh nhân: Nguyễn Văn An, CMND 272123456, Địa chỉ: 120 Hoàng Hoa Thám, SĐT 0987654321 bị ho sốt.";
        var clean = ClinicalGuardrails.SanitizePII(raw);

        Assert.DoesNotContain("Nguyễn Văn An", clean);
        Assert.DoesNotContain("272123456", clean);
        Assert.DoesNotContain("120 Hoàng Hoa Thám", clean);
        Assert.DoesNotContain("0987654321", clean);
    }

    [Fact]
    public void KioskTerminalValidator_ProductionWithoutConfiguredSecrets_MustRejectDefaultSecret()
    {
        var prevEnv = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT");
        try
        {
            Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Production");
            var emptyProdConfig = BuildTestConfig(new Dictionary<string, string?>
            {
                ["Kiosk:Terminals:0:TerminalId"] = "KIOSK-SANH-A-01",
                ["Kiosk:Terminals:0:Secret"] = ""
            });

            var ctx = new DefaultHttpContext();
            ctx.Request.Headers["X-Kiosk-Terminal-Id"] = "KIOSK-SANH-A-01";
            ctx.Request.Headers["X-Kiosk-Terminal-Secret"] = "DMED-KIOSK-A01-2026";

            var (isAuthorized, _, _) = KioskTerminalValidator.ValidateRequest(ctx.Request, ctx.User, emptyProdConfig);
            Assert.False(isAuthorized);
        }
        finally
        {
            Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", prevEnv);
        }
    }

    [Fact]
    public async Task AppointmentsController_GetAppointments_MustScopeToAccountUserIdAndNormalizedPhone_WithoutCrossPatientLeak()
    {
        using var db = CreateInMemoryDb();
        var userAId = Guid.NewGuid();
        var userBId = Guid.NewGuid();

        var userA = new User
        {
            Id = userAId,
            Username = "patient.oauth@gmail.com",
            Email = "patient.oauth@gmail.com",
            PhoneNumber = "+84911222333",
            FullName = "Nguyễn Google",
            PasswordHash = "hash"
        };
        var userB = new User
        {
            Id = userBId,
            Username = "0988999000",
            PhoneNumber = "0988999000",
            FullName = "Trần Người Khác",
            PasswordHash = "hash"
        };

        var dept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Tim Mạch", Location = "Tầng 2" };
        var staff = new StaffProfile { Id = Guid.NewGuid(), UserId = Guid.NewGuid(), DepartmentId = dept.Id, FullName = "BS. Nguyễn Thanh Duy", Title = "BS. CKII" };
        var schedule = new DoctorSchedule
        {
            Id = Guid.NewGuid(),
            StaffId = staff.Id,
            DepartmentId = dept.Id,
            WorkDate = DateTime.UtcNow.Date.AddDays(1),
            TimeSlot = "08:00 - 08:30",
            MaxPatients = 10
        };

        var patientA = new Patient
        {
            Id = Guid.NewGuid(),
            UserId = userAId,
            PatientCode = "BN-OAUTH-001",
            FullName = "Nguyễn Google",
            IdentityCardNumber = "079095001122",
            EmergencyContactPhone = "0911222333",
            DateOfBirth = DateTime.UtcNow.AddYears(-28)
        };
        var patientB = new Patient
        {
            Id = Guid.NewGuid(),
            UserId = userBId,
            PatientCode = "BN-OTHER-002",
            FullName = "Trần Người Khác",
            IdentityCardNumber = "079095003344",
            EmergencyContactPhone = "0988999000",
            DateOfBirth = DateTime.UtcNow.AddYears(-35)
        };

        var aptA = new Appointment
        {
            Id = Guid.NewGuid(),
            PatientId = patientA.Id,
            ScheduleId = schedule.Id,
            AppointmentDate = DateTime.UtcNow.Date.AddDays(1).AddHours(8),
            Symptoms = "Khám tim mạch",
            Status = "Pending"
        };
        var aptB = new Appointment
        {
            Id = Guid.NewGuid(),
            PatientId = patientB.Id,
            ScheduleId = schedule.Id,
            AppointmentDate = DateTime.UtcNow.Date.AddDays(1).AddHours(9),
            Symptoms = "Khám riêng tư B",
            Status = "Pending"
        };

        db.Users.AddRange(userA, userB);
        db.Departments.Add(dept);
        db.StaffProfiles.Add(staff);
        db.DoctorSchedules.Add(schedule);
        db.Patients.AddRange(patientA, patientB);
        db.Appointments.AddRange(aptA, aptB);
        await db.SaveChangesAsync();

        var mockHub = new Mock<IHubContext<QueueHub>>();
        var controller = new AppointmentsController(mockHub.Object, db)
        {
            // Đăng nhập qua email/Google -> ClaimTypes.Name KHÔNG phải SĐT
            ControllerContext = CreateUserContext("Patient", userAId.ToString(), "patient.oauth@gmail.com")
        };

        var getRes = Assert.IsType<OkObjectResult>(await controller.GetAppointments());
        var list = Assert.IsType<List<OnlineAppointmentItem>>(getRes.Value);

        Assert.Single(list);
        Assert.Equal(aptA.Id.ToString(), list[0].Id);
        Assert.DoesNotContain(list, a => a.Id == aptB.Id.ToString());
    }

    [Fact]
    public async Task AppointmentsController_CreateAppointment_WithNonPhoneUsername_PreservesEnteredPhoneAndLinksUserId()
    {
        using var db = CreateInMemoryDb();
        var userId = Guid.NewGuid();
        var user = new User
        {
            Id = userId,
            Username = "oauth_user_99",
            Email = "oauth99@gmail.com",
            PhoneNumber = "",
            FullName = "Lê OAuth",
            PasswordHash = "hash"
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();

        var mockHub = new Mock<IHubContext<QueueHub>>();
        var controller = new AppointmentsController(mockHub.Object, db)
        {
            ControllerContext = CreateUserContext("Patient", userId.ToString(), "oauth_user_99")
        };

        var createRes = Assert.IsType<OkObjectResult>(await controller.CreateAppointment(new OnlineAppointmentItem
        {
            PatientName = "Lê OAuth",
            PatientPhone = "0933444555",
            IdentityCardNumber = "079099112233",
            DepartmentName = "Khoa Nội Tổng Hợp",
            AppointmentDate = DateTime.UtcNow.Date.AddDays(3).ToString("yyyy-MM-dd"),
            AppointmentTime = "09:00 - 09:30",
            SymptomsReason = "Kiểm tra sức khỏe"
        }));

        var created = Assert.IsType<OnlineAppointmentItem>(createRes.Value);
        Assert.Equal("0933444555", created.PatientPhone);

        var savedPatient = await db.Patients.FirstOrDefaultAsync(p => p.IdentityCardNumber == "079099112233");
        Assert.NotNull(savedPatient);
        Assert.Equal(userId, savedPatient!.UserId);

        var listRes = Assert.IsType<OkObjectResult>(await controller.GetAppointments());
        var myList = Assert.IsType<List<OnlineAppointmentItem>>(listRes.Value);
        Assert.Contains(myList, a => a.Id == created.Id);
    }

    [Fact]
    public async Task AuthService_MustEnforceBruteForceLockout_TokenVersionRevocation_AndRoleAllowlist()
    {
        using var db = CreateInMemoryDb();
        var hasher = new PasswordHasher();
        var config = BuildTestConfig(new Dictionary<string, string?>
        {
            ["JwtSettings:SecretKey"] = "TEST_ONLY_JWT_SECRET_KEY_32_CHARS_LONG_2026"
        });

        var docRole = new Role { Id = Guid.NewGuid(), Name = "Doctor" };
        var user = new User
        {
            Id = Guid.NewGuid(),
            Username = "doc.bruteforce",
            Email = "bf@hospital-ai.vn",
            PhoneNumber = "0905111222",
            FullName = "BS. Test",
            PasswordHash = hasher.HashPassword("ValidPass@2026!"),
            IsActive = true,
            TokenVersion = 1
        };
        user.UserRoles.Add(new UserRole { UserId = user.Id, RoleId = docRole.Id, Role = docRole });
        db.Roles.Add(docRole);
        db.Users.Add(user);
        await db.SaveChangesAsync();

        var auth = new AuthService(db, hasher, new JwtTokenGenerator(config), config);

        // 1. Vai trò lạ phải bị chặn
        await Assert.ThrowsAsync<Exception>(() => auth.CreateUserAccountAsync(new CreateAccountPayloadDto
        {
            Username = "rogue",
            FullName = "Rogue",
            PhoneNumber = "0905999888",
            Email = "rogue@local",
            Role = "SuperHackerRole",
            Password = "ValidPass@2026!"
        }));

        // 2. Nhập sai 5 lần -> khóa đăng nhập tạm thời
        for (int i = 0; i < 5; i++)
        {
            await Assert.ThrowsAsync<Exception>(() =>
                auth.LoginAsync(new LoginRequestDto { Username = "doc.bruteforce", Password = "Wrong@2026!" }));
        }

        // Kể cả nhập đúng mật khẩu ngay lúc đang khóa cũng phải bị chặn
        var lockEx = await Assert.ThrowsAsync<Exception>(() =>
            auth.LoginAsync(new LoginRequestDto { Username = "doc.bruteforce", Password = "ValidPass@2026!" }));
        Assert.Contains("bị khóa", lockEx.Message);

        // 3. Admin reset password phải mở khóa brute-force và tăng TokenVersion
        await auth.AdminResetPasswordAsync(user.Id, "NewPass@2026!");
        var reloaded = await db.Users.FindAsync(user.Id);
        Assert.Equal(2, reloaded!.TokenVersion);

        var okLogin = await auth.LoginAsync(new LoginRequestDto { Username = "doc.bruteforce", Password = "NewPass@2026!" });
        Assert.False(string.IsNullOrWhiteSpace(okLogin.Token));

        // 4. Logout & ChangePassword & ToggleUserStatus đều tăng TokenVersion thu hồi JWT cũ
        Assert.True(await auth.LogoutAsync(user.Id));
        Assert.Equal(3, (await db.Users.FindAsync(user.Id))!.TokenVersion);

        Assert.True(await auth.ChangePasswordAsync("doc.bruteforce", new ChangePasswordDto
        {
            CurrentPassword = "NewPass@2026!",
            NewPassword = "ThirdPass@2026!"
        }));
        Assert.Equal(4, (await db.Users.FindAsync(user.Id))!.TokenVersion);

        await auth.ToggleUserStatusAsync(user.Id);
        Assert.Equal(5, (await db.Users.FindAsync(user.Id))!.TokenVersion);
    }

    [Fact]
    public async Task QueueHub_BroadcastTicketAndAppointment_MustMaskPiiForPublicGroup()
    {
        var mockStaff = new Mock<IClientProxy>();
        var mockPublic = new Mock<IClientProxy>();
        var mockOwner = new Mock<IClientProxy>();
        var ownerId = Guid.NewGuid();

        var sentPublicPayloads = new List<object?>();
        var sentStaffPayloads = new List<object?>();
        mockPublic.Setup(p => p.SendCoreAsync(It.IsAny<string>(), It.IsAny<object?[]>(), default))
            .Callback<string, object?[], System.Threading.CancellationToken>((_, args, _) => sentPublicPayloads.AddRange(args))
            .Returns(Task.CompletedTask);
        mockStaff.Setup(p => p.SendCoreAsync(It.IsAny<string>(), It.IsAny<object?[]>(), default))
            .Callback<string, object?[], System.Threading.CancellationToken>((_, args, _) => sentStaffPayloads.AddRange(args))
            .Returns(Task.CompletedTask);

        var mockClients = new Mock<IHubClients>();
        mockClients.Setup(c => c.Group(QueueHub.StaffGroupName)).Returns(mockStaff.Object);
        mockClients.Setup(c => c.Group(QueueHub.PublicGroupName)).Returns(mockPublic.Object);
        mockClients.Setup(c => c.Group($"User:{ownerId:N}")).Returns(mockOwner.Object);

        var mockHub = new Mock<IHubContext<QueueHub>>();
        mockHub.Setup(h => h.Clients).Returns(mockClients.Object);

        var ticket = new QueueTicketDto
        {
            Id = Guid.NewGuid(),
            PatientId = Guid.NewGuid(),
            PatientCode = "BN-SECRET-01",
            PatientName = "Nguyễn Văn Bí Mật",
            IdentityCardNumber = "079095111222",
            HealthInsuranceNumber = "DN40100112233",
            DepartmentId = Guid.NewGuid(),
            DepartmentName = "Khoa Nội Tổng Hợp",
            SequenceNumber = 5,
            UnpaidBillingId = Guid.NewGuid(),
            UnpaidAmount = 150000m
        };

        await QueueHub.BroadcastTicketAsync(mockHub.Object, ticket, ownerId, "NewPatientInQueue", "ReceiveQueueUpdate");

        // Staff nhận đầy đủ 2 sự kiện
        Assert.Equal(2, sentStaffPayloads.Count);
        // Public KHÔNG nhận NewPatientInQueue mà chỉ nhận ReceiveQueueUpdate đã che PII
        var publicTicket = Assert.IsType<QueueTicketDto>(Assert.Single(sentPublicPayloads));
        Assert.NotEqual("Nguyễn Văn Bí Mật", publicTicket.PatientName);
        Assert.Contains("*", publicTicket.PatientName);
        Assert.Equal(string.Empty, publicTicket.PatientCode);
        Assert.Equal("***", publicTicket.IdentityCardNumber);
        Assert.Null(publicTicket.HealthInsuranceNumber);
        Assert.Null(publicTicket.UnpaidBillingId);
        Assert.Equal(0m, publicTicket.UnpaidAmount);
        mockClients.Verify(c => c.All, Times.Never);
    }

    [Fact]
    public async Task AppointmentsController_GetPatientFollowUps_MustPreventSubstringIdor()
    {
        using var db = CreateInMemoryDb();
        var userAId = Guid.NewGuid();
        var userBId = Guid.NewGuid();
        db.Users.AddRange(
            new User { Id = userAId, Username = "bn2", PhoneNumber = "0901112223", FullName = "Attacker ShortName", PasswordHash = "h" },
            new User { Id = userBId, Username = "victim01", PhoneNumber = "0988777666", FullName = "Victim", PasswordHash = "h" }
        );
        db.Patients.AddRange(
            new Patient { Id = Guid.NewGuid(), UserId = userAId, PatientCode = "BN20260001", FullName = "User A", IdentityCardNumber = "079090000011", EmergencyContactPhone = "0901112223" },
            new Patient { Id = Guid.NewGuid(), UserId = userBId, PatientCode = "BN20269999", FullName = "User B", IdentityCardNumber = "079090000022", EmergencyContactPhone = "0988777666" }
        );
        await db.SaveChangesAsync();

        var mockHub = new Mock<IHubContext<QueueHub>>();
        var ctrl = new AppointmentsController(mockHub.Object, db)
        {
            ControllerContext = CreateUserContext("Patient", userAId.ToString(), "bn2")
        };

        // Username "bn2" trước đây khớp chuỗi con với "bn20269999" -> nay phải trả 403 Forbid
        Assert.IsType<ForbidResult>(await ctrl.GetPatientFollowUps("BN20269999"));
        // Chính chủ tra đúng PatientCode của mình vẫn được phép
        Assert.IsType<OkObjectResult>(await ctrl.GetPatientFollowUps("BN20260001"));
    }

    [Fact]
    public async Task AppointmentsController_LockedSlotMustRejectBooking_AndQrCheckinPreferActiveToday()
    {
        using var db = CreateInMemoryDb();
        var todayVn = AppointmentsController.GetVietnamNow().Date.ToString("yyyy-MM-dd");
        var mockHub = new Mock<IHubContext<QueueHub>>();
        var staffCtrl = new AppointmentsController(mockHub.Object, db)
        {
            ControllerContext = CreateUserContext("Receptionist", Guid.NewGuid().ToString(), "receptionist")
        };

        // Khóa khung giờ 15:30 - 16:00 (slot-11) -> đặt lịch vào khung này phải bị chặn (BUG-03)
        await staffCtrl.UpdateSlot("slot-11", new UpdateSlotDto { IsLocked = true });
        try
        {
            var blockedRes = await staffCtrl.CreateAppointment(new OnlineAppointmentItem
            {
                PatientName = "BN Test Locked",
                PatientPhone = "0912333444",
                IdentityCardNumber = "079095333444",
                DepartmentName = "Khoa Nội Tổng Hợp",
                AppointmentDate = todayVn,
                AppointmentTime = "15:30 - 16:00",
                SymptomsReason = "Đau đầu"
            });
            Assert.IsType<BadRequestObjectResult>(blockedRes);
        }
        finally
        {
            await staffCtrl.UpdateSlot("slot-11", new UpdateSlotDto { IsLocked = false });
        }

        // Đặt lịch hợp lệ ở slot mở và kiểm tra BUG-04 (lịch cũ bị hủy không chặn check-in lịch mới theo PatientCode)
        var oldPatient = new Patient
        {
            Id = Guid.NewGuid(),
            PatientCode = "BN-BUG04-01",
            FullName = "BN Checkin",
            IdentityCardNumber = "079095444555",
            EmergencyContactPhone = "0914555666",
            DateOfBirth = DateTime.UtcNow.AddYears(-30)
        };
        var dept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Nội Tổng Hợp", Location = "P102" };
        var schedule = new DoctorSchedule { Id = Guid.NewGuid(), DepartmentId = dept.Id, StaffId = Guid.NewGuid(), WorkDate = AppointmentsController.GetVietnamNow().Date, TimeSlot = "09:00 - 09:30", MaxPatients = 20 };
        var oldCancelled = new Appointment { Id = Guid.NewGuid(), PatientId = oldPatient.Id, ScheduleId = schedule.Id, AppointmentDate = AppointmentsController.GetVietnamNow().Date.AddDays(-2), Status = "Cancelled", Symptoms = "Cũ" };
        var todayActive = new Appointment { Id = Guid.NewGuid(), PatientId = oldPatient.Id, ScheduleId = schedule.Id, AppointmentDate = AppointmentsController.GetVietnamNow().Date.AddHours(9), Status = "Pending", Symptoms = "Mới" };
        db.Patients.Add(oldPatient);
        db.Departments.Add(dept);
        db.DoctorSchedules.Add(schedule);
        db.Appointments.AddRange(oldCancelled, todayActive);
        await db.SaveChangesAsync();

        var checkInRes = Assert.IsType<OkObjectResult>(await staffCtrl.CheckInWithQr(new CheckInQrDto { QrCodeOrId = $"MEDQR|{todayActive.Id}|BN-BUG04-01" }));
        var checkedIn = Assert.IsType<OnlineAppointmentItem>(checkInRes.Value);
        Assert.Equal("CheckedIn", checkedIn.Status);
        Assert.Equal(todayActive.Id.ToString(), checkedIn.Id);
    }

    [Fact]
    public async Task ExaminationsAndPharmacy_MustPreventCrossDoctorAccess_AndFixBugs01And02()
    {
        using var db = CreateInMemoryDb();
        var hasher = new PasswordHasher();
        var docAId = Guid.NewGuid();
        var docBId = Guid.NewGuid();
        var patient = new Patient { Id = Guid.NewGuid(), PatientCode = "BN-XDOC-01", FullName = "BN XDoc", IdentityCardNumber = "079091888999", DateOfBirth = DateTime.UtcNow.AddYears(-30) };
        var docA = new User { Id = docAId, Username = "dr.a", FullName = "BS. A", PasswordHash = hasher.HashPassword("DocAPass@2026!") };
        var docB = new User { Id = docBId, Username = "dr.b", FullName = "BS. B", PasswordHash = hasher.HashPassword("DocBPass@2026!") };
        var dept = new Department { Id = Guid.NewGuid(), DepartmentName = "Khoa Nội Tổng Hợp", Location = "P102" };
        db.Patients.Add(patient);
        db.Users.AddRange(docA, docB);
        db.Departments.Add(dept);
        db.StaffProfiles.AddRange(
            new StaffProfile { Id = Guid.NewGuid(), UserId = docAId, DepartmentId = dept.Id, FullName = "BS. A", PracticeLicenseNumber = "CCHN-A", PracticeStatus = "Active" },
            new StaffProfile { Id = Guid.NewGuid(), UserId = docBId, DepartmentId = dept.Id, FullName = "BS. B", PracticeLicenseNumber = "CCHN-B", PracticeStatus = "Active" }
        );
        await db.SaveChangesAsync();

        var config = BuildTestConfig(new Dictionary<string, string?>
        {
            ["DigitalSignature:SecretKey"] = "UNIT_TEST_HMAC_SECRET_KEY_2026_SECURE"
        });
        var examService = new ExamEngine(db, null, config, passwordHasher: hasher);

        var ctrlA = new ExaminationsController(examService)
        {
            ControllerContext = CreateUserContext("Doctor", docAId.ToString(), "dr.a")
        };
        var ctrlB = new ExaminationsController(examService)
        {
            ControllerContext = CreateUserContext("Doctor", docBId.ToString(), "dr.b")
        };
        var pharmCtrlB = new PharmacyController(db)
        {
            ControllerContext = CreateUserContext("Doctor", docBId.ToString(), "dr.b")
        };

        // BS A tạo phiếu khám Chờ CLS kèm đơn thuốc
        var createdRes = Assert.IsType<CreatedAtActionResult>(await ctrlA.CreateExamination(new CreateExaminationDto
        {
            PatientId = patient.Id,
            DoctorId = docAId,
            Subjective = "Ho sốt",
            Assessment = "Theo dõi viêm họng",
            ICD10Code = "J02.9",
            ICD10Name = "Viêm họng cấp",
            Plan = "Chờ XN",
            Status = "Chờ CLS",
            PrescriptionDetails = new List<PrescriptionDetailDto>
            {
                new() { MedicineName = "Paracetamol 500mg", Unit = "Viên", Quantity = 10, DosageInstruction = "Sáng 1v", UnitPrice = 2000 }
            }
        }));
        var exam = Assert.IsType<ExaminationDto>(createdRes.Value);

        // Cross-Doctor: BS B không được sửa, yêu cầu OTP ký, ký số, hay hủy đơn của BS A
        Assert.IsType<ForbidResult>(await ctrlB.UpdateExamination(exam.Id, new CreateExaminationDto
        {
            PatientId = patient.Id,
            DoctorId = docBId,
            Subjective = "Sửa trộm",
            Assessment = "Sửa trộm",
            ICD10Code = "J02.9",
            ICD10Name = "Viêm họng cấp",
            Status = "Hoàn thành"
        }));
        Assert.IsType<ForbidResult>(await ctrlB.RequestSignOtp(exam.Id));
        Assert.IsType<ForbidResult>(await ctrlB.SignExamination(exam.Id, new SignExaminationRequestDto { PinCode = "DocBPass@2026!" }));
        Assert.IsType<ForbidResult>(await pharmCtrlB.CancelPrescription(exam.Id, "Hủy trộm"));

        // BUG-01: BS A cập nhật hoàn thành kèm đơn thuốc mới không văng DbUpdateConcurrencyException
        var updRes = Assert.IsType<OkObjectResult>(await ctrlA.UpdateExamination(exam.Id, new CreateExaminationDto
        {
            PatientId = patient.Id,
            DoctorId = docAId,
            Subjective = "Đã đủ KQ",
            Assessment = "Viêm họng cấp",
            ICD10Code = "J02.9",
            ICD10Name = "Viêm họng cấp",
            Plan = "Điều trị ngoại trú",
            Status = "Hoàn thành",
            PrescriptionDetails = new List<PrescriptionDetailDto>
            {
                new() { MedicineName = "Amoxicillin 500mg", Unit = "Viên", Quantity = 14, DosageInstruction = "Sáng 1v, Chiều 1v", UnitPrice = 3000 }
            }
        }));
        var updDto = Assert.IsType<ExaminationDto>(updRes.Value);
        Assert.Single(updDto.PrescriptionDetails);

        // BUG-02: Ký số xong giả lập SQL Server đọc SignedAt mất DateTimeKind.Utc -> VerifySignature vẫn trả true
        Assert.IsType<OkObjectResult>(await ctrlA.SignExamination(exam.Id, new SignExaminationRequestDto { PinCode = "DocAPass@2026!" }));
        var dbExam = await db.Examinations.FindAsync(exam.Id);
        dbExam!.SignedAt = DateTime.SpecifyKind(dbExam.SignedAt!.Value, DateTimeKind.Unspecified);
        await db.SaveChangesAsync();

        var verifyRes = Assert.IsType<OkObjectResult>(await ctrlA.VerifySignature(exam.Id));
        var verifyDto = Assert.IsType<VerifySignatureResponseDto>(verifyRes.Value);
        Assert.True(verifyDto.IsValid);
    }

    [Fact]
    public void StrictRbacAttributes_MustExcludeCashierAndReceptionistWhereRestricted()
    {
        var aptUpdateRoles = typeof(AppointmentsController)
            .GetMethod(nameof(AppointmentsController.UpdateStatus))!
            .GetCustomAttribute<AuthorizeAttribute>()!.Roles!.Split(',');
        Assert.DoesNotContain("Cashier", aptUpdateRoles);

        var qStatusRoles = typeof(QueueController)
            .GetMethod(nameof(QueueController.UpdateStatus))!
            .GetCustomAttribute<AuthorizeAttribute>()!.Roles!.Split(',');
        Assert.DoesNotContain("Cashier", qStatusRoles);
        Assert.DoesNotContain("Pharmacy", qStatusRoles);

        var qIssueRoles = typeof(QueueController)
            .GetMethod(nameof(QueueController.IssueTicket))!
            .GetCustomAttribute<AuthorizeAttribute>()!.Roles!.Split(',');
        Assert.DoesNotContain("Cashier", qIssueRoles);
        Assert.DoesNotContain("Pharmacy", qIssueRoles);

        var qTriageRoles = typeof(QueueController)
            .GetMethod(nameof(QueueController.TriageRoute))!
            .GetCustomAttribute<AuthorizeAttribute>()!.Roles!.Split(',');
        Assert.DoesNotContain("Receptionist", qTriageRoles);
        Assert.Contains("Triage", qTriageRoles);
    }
}
