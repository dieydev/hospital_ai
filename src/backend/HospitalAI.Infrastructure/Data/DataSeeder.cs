using HospitalAI.Application.Interfaces;
using HospitalAI.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace HospitalAI.Infrastructure.Data;

public static class DataSeeder
{
    public static async Task EnsureCreatedSafeAsync(HospitalDbContext context)
    {
        if (!context.Database.IsRelational())
        {
            await context.Database.EnsureCreatedAsync();
            return;
        }

        try
        {
            await context.Database.EnsureCreatedAsync();
        }
        catch (Microsoft.Data.SqlClient.SqlException ex) when (ex.Number == 1801)
        {
            // Database already exists (concurrent container startup or recovery)
        }
    }

    public static async Task SeedAsync(HospitalDbContext context, IPasswordHasher passwordHasher)
    {
        await EnsureCreatedSafeAsync(context);
        await EnsureSchemaUpdatedAsync(context, throwOnFailure: true);

        // 1. Seed Roles: 7 Vai trò chuẩn hệ thống + Bệnh nhân
        var roles = new[] { "Admin", "Doctor", "Receptionist", "Triage", "Pharmacy", "Nurse", "Cashier", "Patient" };
        foreach (var roleName in roles)
        {
            if (!await context.Roles.AnyAsync(r => r.Name == roleName))
            {
                context.Roles.Add(new Role { Name = roleName, Description = $"Vai trò {roleName} hệ thống bệnh viện" });
            }
        }
        await context.SaveChangesAsync();

        var adminRole = await context.Roles.FirstAsync(r => r.Name == "Admin");
        var doctorRole = await context.Roles.FirstAsync(r => r.Name == "Doctor");
        var receptionistRole = await context.Roles.FirstAsync(r => r.Name == "Receptionist");
        var triageRole = await context.Roles.FirstAsync(r => r.Name == "Triage");
        var pharmacyRole = await context.Roles.FirstAsync(r => r.Name == "Pharmacy");
        var nurseRole = await context.Roles.FirstAsync(r => r.Name == "Nurse");
        var cashierRole = await context.Roles.FirstAsync(r => r.Name == "Cashier");
        var patientRole = await context.Roles.FirstAsync(r => r.Name == "Patient");

        // 2. Seed Default Accounts (Sử dụng mật khẩu cấu hình từ biến môi trường; trong môi trường Production không tạo tài khoản mật khẩu mặc định yếu hoặc placeholder)
        var seedEnv = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT");
        var configuredSeedPwd = Environment.GetEnvironmentVariable("SEED_DEFAULT_PASSWORD");
        var hasValidProdPwd = !string.IsNullOrWhiteSpace(configuredSeedPwd) &&
                              !configuredSeedPwd.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase) &&
                              configuredSeedPwd.Length >= 10;
        var canSeedAccounts = !string.Equals(seedEnv, "Production", StringComparison.OrdinalIgnoreCase) || hasValidProdPwd;
        var initialSeedPassword = !string.IsNullOrWhiteSpace(configuredSeedPwd) ? configuredSeedPwd : "HospitalAI@2026!";

        if (canSeedAccounts && !await context.Users.AnyAsync(u => u.Username == "admin"))
        {
            var adminUser = new User
            {
                Username = "admin",
                PasswordHash = passwordHasher.HashPassword(initialSeedPassword),
                FullName = "Quản trị viên Hệ thống",
                Email = "admin@hospital-ai.vn",
                PhoneNumber = "0900000001",
                Title = "Quản trị viên",
                IsActive = true,
                AvatarUrl = "https://api.dicebear.com/7.x/avataaars/svg?seed=Admin"
            };
            adminUser.UserRoles.Add(new UserRole { UserId = adminUser.Id, RoleId = adminRole.Id });
            context.Users.Add(adminUser);
        }

        if (canSeedAccounts && !await context.Users.AnyAsync(u => u.Username == "dr.duy"))
        {
            var doctorUser = new User
            {
                Username = "dr.duy",
                PasswordHash = passwordHasher.HashPassword(initialSeedPassword),
                FullName = "BS. CKII. Nguyễn Thanh Duy",
                Email = "thanhduy.md@hospital-ai.vn",
                PhoneNumber = "0336022526",
                Specialty = "Khoa Nội Tổng Hợp",
                Title = "Bác sĩ Điều trị",
                IsActive = true,
                AvatarUrl = "https://api.dicebear.com/7.x/avataaars/svg?seed=DuyDoctor"
            };
            doctorUser.UserRoles.Add(new UserRole { UserId = doctorUser.Id, RoleId = doctorRole.Id });
            context.Users.Add(doctorUser);
        }

        if (canSeedAccounts && !await context.Users.AnyAsync(u => u.Username == "receptionist"))
        {
            var recepUser = new User
            {
                Username = "receptionist",
                PasswordHash = passwordHasher.HashPassword(initialSeedPassword),
                FullName = "Lễ tân Trần Thị Hương",
                Email = "huong.reception@hospital-ai.vn",
                PhoneNumber = "0912345678",
                Title = "Nhân viên Tiếp nhận",
                IsActive = true,
                AvatarUrl = "https://api.dicebear.com/7.x/avataaars/svg?seed=Reception"
            };
            recepUser.UserRoles.Add(new UserRole { UserId = recepUser.Id, RoleId = receptionistRole.Id });
            context.Users.Add(recepUser);
        }

        if (canSeedAccounts && !await context.Users.AnyAsync(u => u.Username == "triage01"))
        {
            var triageUser = new User
            {
                Username = "triage01",
                PasswordHash = passwordHasher.HashPassword(initialSeedPassword),
                FullName = "Lê Hoàng Nam",
                Email = "nam.triage@hospital-ai.vn",
                PhoneNumber = "0923456789",
                Title = "Nhân viên Sàng lọc & Phân luồng",
                IsActive = true,
                AvatarUrl = "https://api.dicebear.com/7.x/avataaars/svg?seed=TriageNam"
            };
            triageUser.UserRoles.Add(new UserRole { UserId = triageUser.Id, RoleId = triageRole.Id });
            context.Users.Add(triageUser);
        }

        if (canSeedAccounts && !await context.Users.AnyAsync(u => u.Username == "pharmacy01"))
        {
            var pharmUser = new User
            {
                Username = "pharmacy01",
                PasswordHash = passwordHasher.HashPassword(initialSeedPassword),
                FullName = "Dược sĩ Vũ Minh Thảo",
                Email = "thao.pharmacy@hospital-ai.vn",
                PhoneNumber = "0934567890",
                Title = "Dược sĩ Quản lý Kho Dược",
                IsActive = true,
                AvatarUrl = "https://api.dicebear.com/7.x/avataaars/svg?seed=PharmThao"
            };
            pharmUser.UserRoles.Add(new UserRole { UserId = pharmUser.Id, RoleId = pharmacyRole.Id });
            context.Users.Add(pharmUser);
        }

        if (canSeedAccounts && !await context.Users.AnyAsync(u => u.Username == "nurse01"))
        {
            var nurseUser = new User
            {
                Username = "nurse01",
                PasswordHash = passwordHasher.HashPassword(initialSeedPassword),
                FullName = "Hoàng Thị Yến",
                Email = "yen.nurse@hospital-ai.vn",
                PhoneNumber = "0945678901",
                Title = "Cán bộ Y tế",
                IsActive = true,
                AvatarUrl = "https://api.dicebear.com/7.x/avataaars/svg?seed=NurseYen"
            };
            nurseUser.UserRoles.Add(new UserRole { UserId = nurseUser.Id, RoleId = nurseRole.Id });
            context.Users.Add(nurseUser);
        }

        if (canSeedAccounts && !await context.Users.AnyAsync(u => u.Username == "cashier01"))
        {
            var cashierUser = new User
            {
                Username = "cashier01",
                PasswordHash = passwordHasher.HashPassword(initialSeedPassword),
                FullName = "Đặng Thu Trang",
                Email = "trang.cashier@hospital-ai.vn",
                PhoneNumber = "0956789012",
                Title = "Thu ngân Viện phí Quầy 01",
                IsActive = true,
                AvatarUrl = "https://api.dicebear.com/7.x/avataaars/svg?seed=CashierTrang"
            };
            cashierUser.UserRoles.Add(new UserRole { UserId = cashierUser.Id, RoleId = cashierRole.Id });
            context.Users.Add(cashierUser);
        }

        if (canSeedAccounts && !await context.Users.AnyAsync(u => u.Username == "patient01"))
        {
            var patientUser = new User
            {
                Username = "patient01",
                PasswordHash = passwordHasher.HashPassword(initialSeedPassword),
                FullName = "Nguyễn Văn An",
                Email = "an.nguyen@gmail.com",
                PhoneNumber = "0987654321",
                IsActive = true,
                AvatarUrl = "https://api.dicebear.com/7.x/avataaars/svg?seed=PatientAn"
            };
            patientUser.UserRoles.Add(new UserRole { UserId = patientUser.Id, RoleId = patientRole.Id });
            context.Users.Add(patientUser);
        }
        await context.SaveChangesAsync();

        // Seed thêm các Bác sĩ chuyên khoa nếu chưa có
        var seedDoctors = new (string username, string name, string dept, string title)[]
        {
            ("dr.duc", "BS. CKI. Phạm Minh Đức", "Khoa Nhi", "Trưởng Khoa Nhi"),
            ("dr.mai", "BS. CKI. Trần Ngọc Mai", "Khoa Mắt", "Trưởng Khoa Mắt"),
            ("dr.tuan", "BS. CKII. Lê Văn Tuấn", "Khoa Tai Mũi Họng", "Trưởng Khoa TMH"),
            ("dr.dung", "TS. BS. Huỳnh Quốc Dũng", "Khoa Tim Mạch", "Trưởng Khoa Tim Mạch"),
            ("dr.vuong", "BS. CKII. Đinh Khắc Vương", "Khoa Tiêu Hóa", "Trưởng Khoa Tiêu Hóa"),
            ("dr.giang", "BS. CKII. Đỗ Hoàng Giang", "Khoa Ngoại Tổng Quát", "Trưởng Khoa Ngoại"),
            ("dr.nghia", "BS. CKI. Hoàng Trọng Nghĩa", "Khoa Răng Hàm Mặt", "Trưởng Khoa Răng Hàm Mặt"),
            ("dr.phuonganh", "BS. CKI. Nguyễn Phương Anh", "Khoa Da Liễu", "Trưởng Khoa Da Liễu"),
            ("dr.phuong", "BS. CKII. Lê Thị Kim Phượng", "Khoa Sản Phụ Khoa", "Trưởng Khoa Sản"),
            ("dr.thanh", "BS. CKI. Trịnh Văn Thành", "Khoa Cấp Cứu & Hồi Sức", "Trưởng Kíp Cấp Cứu")
        };

        foreach (var doc in seedDoctors)
        {
            if (canSeedAccounts && !await context.Users.AnyAsync(u => u.Username == doc.username))
            {
                var docUser = new User
                {
                    Username = doc.username,
                    PasswordHash = passwordHasher.HashPassword(initialSeedPassword),
                    FullName = doc.name,
                    Email = $"{doc.username}@hospital-ai.vn",
                    PhoneNumber = "0901234567",
                    Specialty = doc.dept,
                    Title = doc.title,
                    IsActive = true,
                    AvatarUrl = $"https://api.dicebear.com/7.x/avataaars/svg?seed={doc.username}"
                };
                docUser.UserRoles.Add(new UserRole { UserId = docUser.Id, RoleId = doctorRole.Id });
                context.Users.Add(docUser);
            }
        }
        await context.SaveChangesAsync();

        // 3. Seed Default Departments (Đầy đủ các chuyên khoa D-Medical)
        if (!await context.Departments.AnyAsync())
        {
            var initialDepts = new[]
            {
                new Department { DepartmentName = "Khoa Nội Tổng Hợp", Location = "Phòng 102 - Tầng 1", RoomType = "Clinical" },
                new Department { DepartmentName = "Khoa Nhi", Location = "Phòng 105 - Tầng 1", RoomType = "Clinical" },
                new Department { DepartmentName = "Khoa Mắt", Location = "Phòng 201 - Tầng 2", RoomType = "Clinical" },
                new Department { DepartmentName = "Khoa Tai Mũi Họng", Location = "Phòng 205 - Tầng 2", RoomType = "Clinical" },
                new Department { DepartmentName = "Khoa Tim Mạch", Location = "Phòng 301 - Tầng 3", RoomType = "Clinical" },
                new Department { DepartmentName = "Khoa Tiêu Hóa", Location = "Phòng 305 - Tầng 3", RoomType = "Clinical" },
                new Department { DepartmentName = "Khoa Ngoại Tổng Quát", Location = "Phòng 401 - Tầng 4", RoomType = "Clinical" },
                new Department { DepartmentName = "Khoa Răng Hàm Mặt", Location = "Phòng 203 - Tầng 2", RoomType = "Clinical" },
                new Department { DepartmentName = "Khoa Da Liễu", Location = "Phòng 208 - Tầng 2", RoomType = "Clinical" },
                new Department { DepartmentName = "Khoa Sản Phụ Khoa", Location = "Phòng 308 - Tầng 3", RoomType = "Clinical" },
                new Department { DepartmentName = "Khoa Cấp Cứu & Hồi Sức", Location = "Tầng Trệt - Khu A", RoomType = "Emergency" },
                new Department { DepartmentName = "Phòng Chẩn Đoán Hình Ảnh (X-Quang)", Location = "Tầng 1 - Khu B", RoomType = "Lab" },
            };
            await context.Departments.AddRangeAsync(initialDepts);
            await context.SaveChangesAsync();
        }

        // 3b. Seed StaffProfiles cho toàn bộ Bác sĩ (Tuân thủ Thông tư 32/2023/TT-BYT - GPHN tại Bình Dương)
        var allDepartments = await context.Departments.ToListAsync();
        var seededDoctorProfiles = new (string username, string fullName, string deptName, string title, string degree, string licenseNo, string licenseDate, string practitionerId)[]
        {
            ("dr.duy", "BS. CKII. Nguyễn Thanh Duy", "Khoa Nội Tổng Hợp", "Trưởng Khoa Nội Tổng Hợp", "BS.CKII", "004568/BD-GPHN", "15/04/2018", "BYT-CCHN-74001-001"),
            ("dr.duc", "BS. CKI. Phạm Minh Đức", "Khoa Nhi", "Trưởng Khoa Nhi", "BS.CKI", "004569/BD-GPHN", "20/06/2019", "BYT-CCHN-74001-002"),
            ("dr.mai", "BS. CKI. Trần Ngọc Mai", "Khoa Mắt", "Trưởng Khoa Mắt", "BS.CKI", "004570/BD-GPHN", "12/08/2019", "BYT-CCHN-74001-003"),
            ("dr.tuan", "BS. CKII. Lê Văn Tuấn", "Khoa Tai Mũi Họng", "Trưởng Khoa TMH", "BS.CKII", "004571/BD-GPHN", "05/03/2017", "BYT-CCHN-74001-004"),
            ("dr.dung", "TS. BS. Huỳnh Quốc Dũng", "Khoa Tim Mạch", "Trưởng Khoa Tim Mạch", "TS.BS", "004572/BD-GPHN", "10/01/2015", "BYT-CCHN-74001-005"),
            ("dr.vuong", "BS. CKII. Đinh Khắc Vương", "Khoa Tiêu Hóa", "Trưởng Khoa Tiêu Hóa", "BS.CKII", "004573/BD-GPHN", "22/09/2016", "BYT-CCHN-74001-006"),
            ("dr.giang", "BS. CKII. Đỗ Hoàng Giang", "Khoa Ngoại Tổng Quát", "Trưởng Khoa Ngoại", "BS.CKII", "004574/BD-GPHN", "18/11/2017", "BYT-CCHN-74001-007"),
            ("dr.nghia", "BS. CKI. Hoàng Trọng Nghĩa", "Khoa Răng Hàm Mặt", "Trưởng Khoa Răng Hàm Mặt", "BS.CKI", "004575/BD-GPHN", "04/05/2020", "BYT-CCHN-74001-008"),
            ("dr.phuonganh", "BS. CKI. Nguyễn Phương Anh", "Khoa Da Liễu", "Trưởng Khoa Da Liễu", "BS.CKI", "004576/BD-GPHN", "19/07/2020", "BYT-CCHN-74001-009"),
            ("dr.phuong", "BS. CKII. Lê Thị Kim Phượng", "Khoa Sản Phụ Khoa", "Trưởng Khoa Sản", "BS.CKII", "004577/BD-GPHN", "14/02/2018", "BYT-CCHN-74001-010"),
            ("dr.thanh", "BS. CKI. Trịnh Văn Thành", "Khoa Cấp Cứu & Hồi Sức", "Trưởng Kíp Cấp Cứu", "BS.CKI", "004578/BD-GPHN", "28/10/2019", "BYT-CCHN-74001-011")
        };

        var defaultDept = allDepartments.FirstOrDefault();
        if (defaultDept != null)
        {
            var staffSeedChanged = false;
            foreach (var docInfo in seededDoctorProfiles)
            {
                var docUser = await context.Users.FirstOrDefaultAsync(u => u.Username == docInfo.username);
                if (docUser == null) continue;

                var targetDept = allDepartments.FirstOrDefault(d =>
                    d.DepartmentName.Equals(docInfo.deptName, StringComparison.OrdinalIgnoreCase)) ?? defaultDept;

                var existingStaff = await context.StaffProfiles.FirstOrDefaultAsync(s => s.UserId == docUser.Id);
                if (existingStaff == null)
                {
                    context.StaffProfiles.Add(new StaffProfile
                    {
                        Id = Guid.NewGuid(),
                        UserId = docUser.Id,
                        DepartmentId = targetDept.Id,
                        FullName = docInfo.fullName,
                        Title = docInfo.title,
                        IsAvailable = true,
                        PracticeLicenseNumber = docInfo.licenseNo,
                        PracticeLicenseDate = docInfo.licenseDate,
                        PracticeLicenseIssuer = Services.HospitalIdentityDefaults.LicenseIssuer,
                        ScopeOfPractice = $"Khám bệnh, chữa bệnh chuyên khoa {docInfo.deptName.Replace("Khoa ", "")} (theo TT 32/2023/TT-BYT)",
                        NationalPractitionerId = docInfo.practitionerId,
                        DegreeLevel = docInfo.degree,
                        PracticeStatus = "Active"
                    });
                    staffSeedChanged = true;
                }
                else
                {
                    // Sửa dữ liệu CCHN bị gán sai chuyên khoa trước đây (vd dr.duy bị gán Tim mạch thay vì Nội Tổng Hợp)
                    if (docInfo.username == "dr.duy" &&
                        existingStaff.ScopeOfPractice != null &&
                        existingStaff.ScopeOfPractice.Contains("Tim mạch", StringComparison.OrdinalIgnoreCase))
                    {
                        existingStaff.DepartmentId = targetDept.Id;
                        existingStaff.ScopeOfPractice = "Khám bệnh, chữa bệnh chuyên khoa Nội Tổng Hợp (theo TT 32/2023/TT-BYT)";
                        existingStaff.PracticeLicenseIssuer = Services.HospitalIdentityDefaults.LicenseIssuer;
                        staffSeedChanged = true;
                    }
                    if (string.IsNullOrWhiteSpace(existingStaff.PracticeLicenseNumber))
                    {
                        existingStaff.PracticeLicenseNumber = docInfo.licenseNo;
                        existingStaff.PracticeLicenseDate = docInfo.licenseDate;
                        existingStaff.PracticeLicenseIssuer = Services.HospitalIdentityDefaults.LicenseIssuer;
                        existingStaff.ScopeOfPractice = $"Khám bệnh, chữa bệnh chuyên khoa {docInfo.deptName.Replace("Khoa ", "")} (theo TT 32/2023/TT-BYT)";
                        existingStaff.NationalPractitionerId = docInfo.practitionerId;
                        existingStaff.DegreeLevel = docInfo.degree;
                        existingStaff.PracticeStatus = "Active";
                        staffSeedChanged = true;
                    }
                }
            }
            if (staffSeedChanged)
            {
                await context.SaveChangesAsync();
            }
        }

        // 3c. Seed Master DanhMucThuoc & DanhMucDichVuYTe (Đồng nhất Thuốc - CLS toàn viện)
        if (!await context.DrugCatalogs.AnyAsync())
        {
            await context.DrugCatalogs.AddRangeAsync(MasterCatalogDefaults.CreateDefaultDrugs());
            await context.SaveChangesAsync();
        }
        if (!await context.MedicalServiceCatalogs.AnyAsync())
        {
            await context.MedicalServiceCatalogs.AddRangeAsync(MasterCatalogDefaults.CreateDefaultServices());
            await context.SaveChangesAsync();
        }

        // 4. Seed Default Patients
        if (!await context.Patients.AnyAsync())
        {
            var initialPatients = new[]
            {
                new Patient
                {
                    PatientCode = "BN2026000001",
                    FullName = "Nguyễn Văn An",
                    Gender = "Nam",
                    DateOfBirth = new DateTime(1990, 5, 15),
                    IdentityCardNumber = "038090001234",
                    HealthInsuranceNumber = "DN40101234567",
                    Address = "123 Đại lộ Bình Dương, P. Phú Cường, TP. Thủ Dầu Một, Bình Dương",
                    EmergencyContactName = "Nguyễn Văn Bình",
                    EmergencyContactPhone = "0903112233",
                    EmergencyContactRelation = "Cha ruột",
                    CreatedAt = DateTime.UtcNow.AddDays(-30)
                },
                new Patient
                {
                    PatientCode = "BN2026000002",
                    FullName = "Trần Thị Bình",
                    Gender = "Nữ",
                    DateOfBirth = new DateTime(1985, 11, 20),
                    IdentityCardNumber = "038185005678",
                    HealthInsuranceNumber = "GD40109876543",
                    Address = "45 Cách Mạng Tháng Tám, P. Lái Thiêu, TP. Thuận An, Bình Dương",
                    EmergencyContactName = "Trần Văn Cường",
                    EmergencyContactPhone = "0908887766",
                    EmergencyContactRelation = "Chồng",
                    CreatedAt = DateTime.UtcNow.AddDays(-20)
                },
                new Patient
                {
                    PatientCode = "BN2026000003",
                    FullName = "Lê Hoàng Nam",
                    Gender = "Nam",
                    DateOfBirth = new DateTime(2012, 8, 4),
                    IdentityCardNumber = "038212009876",
                    HealthInsuranceNumber = "TE40105554433",
                    Address = "88 Nguyễn Huệ, TP. Bến Cát, Bình Dương",
                    EmergencyContactName = "Lê Văn Hoàng",
                    EmergencyContactPhone = "0933445566",
                    EmergencyContactRelation = "Cha ruột",
                    CreatedAt = DateTime.UtcNow.AddDays(-10)
                },
                new Patient
                {
                    PatientCode = "BN2026000004",
                    FullName = "Phạm Thu Cúc",
                    Gender = "Nữ",
                    DateOfBirth = new DateTime(1995, 2, 18),
                    IdentityCardNumber = "038195003456",
                    HealthInsuranceNumber = "DN40107778899",
                    Address = "12 Lý Thường Kiệt, TP. Dĩ An, Bình Dương",
                    EmergencyContactName = "Phạm Văn Hùng",
                    EmergencyContactPhone = "0909998877",
                    EmergencyContactRelation = "Anh ruột",
                    CreatedAt = DateTime.UtcNow.AddDays(-2)
                }
            };

            await context.Patients.AddRangeAsync(initialPatients);
            await context.SaveChangesAsync();
        }

        // 5. Seed Default Queue Tickets
        if (!await context.QueueTickets.AnyAsync())
        {
            var firstDept = await context.Departments.FirstOrDefaultAsync();
            var firstPatient = await context.Patients.FirstOrDefaultAsync();

            if (firstDept != null && firstPatient != null)
            {
                var sampleQueue = new[]
                {
                    new QueueTicket
                    {
                        PatientId = firstPatient.Id,
                        DepartmentId = firstDept.Id,
                        SequenceNumber = 101,
                        Status = "Examining",
                        Priority = "Normal",
                        CreatedAt = DateTime.UtcNow
                    }
                };

                await context.QueueTickets.AddRangeAsync(sampleQueue);
                await context.SaveChangesAsync();
            }
        }

        // 6. Seed Default Examinations
        if (!await context.Examinations.AnyAsync())
        {
            var doctor = await context.Users.FirstOrDefaultAsync(u => u.Username == "dr.duy");
            var patient = await context.Patients.FirstOrDefaultAsync();

            if (doctor != null && patient != null)
            {
                var sampleExam = new Examination
                {
                    ExaminationCode = "LK20260802-01",
                    PatientId = patient.Id,
                    DoctorId = doctor.Id,
                    DepartmentName = "Khoa Nội Tổng Hợp",
                    ExaminationDate = DateTime.UtcNow.AddDays(-1),
                    Subjective = "Bệnh nhân sốt nhẹ 38.0°C, ho khan 3 ngày nay, đau họng khi nuốt.",
                    PulseRate = 82,
                    Temperature = 38.0m,
                    BloodPressure = "120/80",
                    RespiratoryRate = 18,
                    Weight = 65.5m,
                    Height = 170.0m,
                    Assessment = "Viêm họng cấp tính",
                    ICD10Code = "J02.9",
                    ICD10Name = "Viêm họng cấp tính, không đặc hiệu",
                    Plan = "Nghỉ ngơi, uống nhiều nước ấm, duy trì uống thuốc đúng liều 7 ngày.",
                    Status = "Hoàn thành",
                    PrescriptionDetails = new List<PrescriptionDetail>
                    {
                        new PrescriptionDetail { MedicineName = "Paracetamol 500mg", NationalDrugCode = "PARA-500", ActiveIngredient = "Paracetamol", Concentration = "500mg", DosageForm = "Viên nén", AdministrationRoute = "Uống", Unit = "Viên", Quantity = 20, DosageInstruction = "Uống 1 viên khi sốt >= 38.5°C, cách mỗi 6 giờ", UnitPrice = 1500 },
                        new PrescriptionDetail { MedicineName = "Augmentin 1g", NationalDrugCode = "AUG-1G", ActiveIngredient = "Amoxicillin + Acid clavulanic", Concentration = "875mg + 125mg", DosageForm = "Viên nén bao phim", AdministrationRoute = "Uống", Unit = "Viên", Quantity = 14, DosageInstruction = "Uống 1 viên sau ăn sáng và tối", UnitPrice = 18500 }
                    },
                    ServiceOrderDetails = new List<ServiceOrderDetail>
                    {
                        new ServiceOrderDetail { ServiceName = "Công thức máu toàn phần (CBC)", ServiceCategory = "Xét nghiệm", Price = 85000, Result = "Bạch cầu WBC 11.2 G/L (Tăng nhẹ)", Status = "Đã có kết quả" }
                    }
                };

                await context.Examinations.AddAsync(sampleExam);
                await context.SaveChangesAsync();
            }
        }

        // 7. Tự động đồng bộ các tài khoản Patient chưa có bản ghi trong bảng BenhNhan
        var patientUsersWithoutProfile = await context.Users
            .Include(u => u.UserRoles)
            .ThenInclude(ur => ur.Role)
            .Where(u => u.UserRoles.Any(ur => ur.Role != null && ur.Role.Name == "Patient"))
            .Where(u => !context.Patients.Any(p => p.UserId == u.Id))
            .ToListAsync();

        foreach (var u in patientUsersWithoutProfile)
        {
            var currentYear = DateTime.Now.Year;
            var prefix = $"BN{currentYear}";
            var count = await context.Patients.CountAsync(p => p.PatientCode.StartsWith(prefix));
            var pCode = $"{prefix}{(count + 1):D6}";
            var cccd = !string.IsNullOrWhiteSpace(u.PhoneNumber) ? u.PhoneNumber.Trim() : $"CD{(count + 1):D9}";
            if (await context.Patients.AnyAsync(p => p.IdentityCardNumber == cccd))
            {
                cccd = $"P{DateTime.UtcNow.Ticks % 1000000000000:D12}";
            }

            context.Patients.Add(new Patient
            {
                Id = Guid.NewGuid(),
                UserId = u.Id,
                PatientCode = pCode,
                FullName = !string.IsNullOrWhiteSpace(u.FullName) && u.FullName != "Bệnh nhân mới"
                    ? u.FullName
                    : (!string.IsNullOrWhiteSpace(u.PhoneNumber) ? $"Bệnh nhân {u.PhoneNumber}" : "Bệnh nhân mới"),
                Gender = "Nam",
                DateOfBirth = DateTime.UtcNow.AddYears(-20),
                IdentityCardNumber = cccd,
                Address = "Chưa cập nhật",
                CreatedAt = DateTime.UtcNow
            });
        }
        if (patientUsersWithoutProfile.Any())
        {
            await context.SaveChangesAsync();
        }

        // 8. Seed Default Invoices (Dữ liệu Hóa đơn Viện phí & BHYT)
        if (!await context.Billings.AnyAsync())
        {
            var p1 = await context.Patients.FirstOrDefaultAsync(p => p.FullName.Contains("Nguyễn Văn An")) ?? await context.Patients.FirstOrDefaultAsync();
            var p2 = await context.Patients.Skip(1).FirstOrDefaultAsync() ?? p1;
            var p3 = await context.Patients.Skip(2).FirstOrDefaultAsync() ?? p1;

            if (p1 != null)
            {
                var seedBillings = new List<Billing>
                {
                    new Billing
                    {
                        Id = Guid.NewGuid(),
                        PatientId = p1.Id,
                        BillingType = "Registration",
                        TotalAmount = 150000,
                        Status = "Unpaid",
                        PaymentCode = "HAI00000001",
                        CreatedAt = DateTime.UtcNow.AddHours(-3),
                        Items = new List<BillingItem>
                        {
                            new BillingItem { ItemName = "Khám chuyên khoa Nội Tổng Hợp", UnitPrice = 150000, Quantity = 1, TotalPrice = 150000 }
                        }
                    },
                    new Billing
                    {
                        Id = Guid.NewGuid(),
                        PatientId = p2?.Id ?? p1.Id,
                        BillingType = "ServiceOrder",
                        TotalAmount = 235000,
                        Status = "Unpaid",
                        PaymentCode = "HAI00000002",
                        CreatedAt = DateTime.UtcNow.AddHours(-2),
                        Items = new List<BillingItem>
                        {
                            new BillingItem { ItemName = "Chụp X-quang Ngực thẳng (Kỹ thuật số)", UnitPrice = 150000, Quantity = 1, TotalPrice = 150000 },
                            new BillingItem { ItemName = "Tổng phân tích tế bào máu ngoại vi (CBC)", UnitPrice = 85000, Quantity = 1, TotalPrice = 85000 }
                        }
                    },
                    new Billing
                    {
                        Id = Guid.NewGuid(),
                        PatientId = p3?.Id ?? p1.Id,
                        BillingType = "Prescription",
                        TotalAmount = 283000,
                        Status = "Paid",
                        PaymentCode = "HAI00000003",
                        PaymentMethod = "Tiền mặt",
                        PaidAt = DateTime.UtcNow.AddHours(-1),
                        CreatedAt = DateTime.UtcNow.AddHours(-2),
                        Items = new List<BillingItem>
                        {
                            new BillingItem { ItemName = "Augmentin 1g (Hộp 14 viên)", UnitPrice = 259000, Quantity = 1, TotalPrice = 259000 },
                            new BillingItem { ItemName = "Paracetamol 500mg (Vỉ 10 viên)", UnitPrice = 12000, Quantity = 2, TotalPrice = 24000 }
                        }
                    },
                    new Billing
                    {
                        Id = Guid.NewGuid(),
                        PatientId = p1.Id,
                        BillingType = "ServiceOrder",
                        TotalAmount = 450000,
                        Status = "Paid",
                        PaymentCode = "HAI00000004",
                        PaymentMethod = "Chuyển khoản VietQR",
                        PaidAt = DateTime.UtcNow.AddMinutes(-40),
                        CreatedAt = DateTime.UtcNow.AddHours(-1),
                        Items = new List<BillingItem>
                        {
                            new BillingItem { ItemName = "Siêu âm Doppler Tim màu đa chiều", UnitPrice = 350000, Quantity = 1, TotalPrice = 350000 },
                            new BillingItem { ItemName = "Đo điện tim gắng sức (ECG 12 cần)", UnitPrice = 100000, Quantity = 1, TotalPrice = 100000 }
                        }
                    },
                    new Billing
                    {
                        Id = Guid.NewGuid(),
                        PatientId = p2?.Id ?? p1.Id,
                        BillingType = "Registration",
                        TotalAmount = 120000,
                        Status = "Unpaid",
                        PaymentCode = "HAI00000005",
                        CreatedAt = DateTime.UtcNow.AddMinutes(-30),
                        Items = new List<BillingItem>
                        {
                            new BillingItem { ItemName = "Khám chuyên khoa Nhi Tổng Quát", UnitPrice = 120000, Quantity = 1, TotalPrice = 120000 }
                        }
                    },
                    new Billing
                    {
                        Id = Guid.NewGuid(),
                        PatientId = p3?.Id ?? p1.Id,
                        BillingType = "Prescription",
                        TotalAmount = 320000,
                        Status = "Unpaid",
                        PaymentCode = "HAI00000006",
                        CreatedAt = DateTime.UtcNow.AddMinutes(-15),
                        Items = new List<BillingItem>
                        {
                            new BillingItem { ItemName = "Nexium 40mg (Hộp 28 viên)", UnitPrice = 320000, Quantity = 1, TotalPrice = 320000 }
                        }
                    }
                };

                await context.Billings.AddRangeAsync(seedBillings);
                await context.SaveChangesAsync();
            }
        }
    }

    /// <summary>
    /// Tự động cập nhật Schema cho các trường mới theo Thông tư 32/2023, TT 06/2026, TT 26/2025
    /// Sử dụng sp_getapplock để ngăn ngừa race condition và lock deadlock khi nhiều container khởi động đồng thời.
    /// </summary>
    public static async Task EnsureSchemaUpdatedAsync(HospitalDbContext context, bool throwOnFailure = false)
    {
        if (!context.Database.IsRelational())
        {
            return;
        }

        bool lockAcquired = false;
        try
        {
            try
            {
                await context.Database.ExecuteSqlRawAsync(
                    "EXEC sp_getapplock @Resource = 'HospitalAI_DbMigrationLock', @LockMode = 'Exclusive', @LockOwner = 'Session', @LockTimeout = 30000;");
                lockAcquired = true;
            }
            catch
            {
                // Nếu DB không hỗ trợ sp_getapplock (ví dụ Sqlite), tiếp tục thực hiện DDL thông thường
            }

            var alterHoSoNhanVien = @"
                IF OBJECT_ID('dbo.TaiKhoan', 'U') IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.TaiKhoan') AND name = 'TokenVersion')
                BEGIN
                    ALTER TABLE dbo.TaiKhoan ADD TokenVersion INT NOT NULL DEFAULT 1;
                END;
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.HoSoNhanVien') AND name = 'PracticeLicenseNumber')
                BEGIN
                    ALTER TABLE dbo.HoSoNhanVien ADD
                        PracticeLicenseNumber NVARCHAR(50) NULL,
                        PracticeLicenseDate NVARCHAR(20) NULL,
                        PracticeLicenseIssuer NVARCHAR(150) NULL,
                        ScopeOfPractice NVARCHAR(255) NULL,
                        NationalPractitionerId NVARCHAR(50) NULL,
                        DegreeLevel NVARCHAR(50) NULL,
                        PracticeStatus NVARCHAR(30) NULL DEFAULT 'Active';
                END;
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.HoSoNhanVien') AND name = 'SoChungChiHanhNghe')
                BEGIN
                    ALTER TABLE dbo.HoSoNhanVien ADD
                        SoChungChiHanhNghe NVARCHAR(50) NULL,
                        NgayCapChungChi NVARCHAR(20) NULL,
                        NoiCapChungChi NVARCHAR(150) NULL,
                        PhamViHanhNghe NVARCHAR(255) NULL,
                        MaDinhDanhNhanVienYTe NVARCHAR(50) NULL,
                        HocHamHocVi NVARCHAR(50) NULL,
                        TrangThaiHanhNghe NVARCHAR(30) NULL DEFAULT 'Active';
                END;";

            var alterLuotKhamBenh = @"
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.LuotKhamBenh') AND name = 'IsDigitallySigned')
                BEGIN
                    ALTER TABLE dbo.LuotKhamBenh ADD
                        IsDigitallySigned BIT NULL DEFAULT 0,
                        SignedAt DATETIME2 NULL,
                        DoctorLicenseNumber NVARCHAR(50) NULL,
                        SignatureCertificateSerial NVARCHAR(100) NULL,
                        SignatureHash NVARCHAR(256) NULL;
                END;
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.LuotKhamBenh') AND name = 'ICD10ChapterCode')
                BEGIN
                    ALTER TABLE dbo.LuotKhamBenh ADD
                        ICD10ChapterCode NVARCHAR(50) NULL,
                        ICD10ChapterName NVARCHAR(255) NULL,
                        SecondaryDiagnosesJson NVARCHAR(MAX) NULL,
                        DiseaseStage NVARCHAR(50) NULL,
                        DiagnosisType NVARCHAR(50) NULL,
                        IsEpidemicAlert BIT NOT NULL DEFAULT 0,
                        NationalPrescriptionCode NVARCHAR(50) NULL,
                        FacilityCode NVARCHAR(50) NULL,
                        FacilityName NVARCHAR(255) NULL,
                        NationalSyncStatus NVARCHAR(50) NULL,
                        NationalTransactionId NVARCHAR(100) NULL,
                        NationalSyncTimestamp DATETIME2 NULL,
                        NationalSyncMessage NVARCHAR(500) NULL,
                        NationalLookupQR NVARCHAR(500) NULL,
                        DoctorScopeOfPractice NVARCHAR(500) NULL,
                        DoctorDegreeLevel NVARCHAR(50) NULL,
                        DoctorIssuer NVARCHAR(255) NULL,
                        IsPracticeScopeCompliant BIT NOT NULL DEFAULT 1,
                        PrescriptionDispenseStatus NVARCHAR(50) NULL DEFAULT N'Chờ cấp phát',
                        PrescriptionDispensedAt DATETIME2 NULL,
                        PrescriptionDispensedBy NVARCHAR(100) NULL;
                END;
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.LuotKhamBenh') AND name = 'MaGiayHenTaiKham')
                BEGIN
                    ALTER TABLE dbo.LuotKhamBenh ADD
                        MaGiayHenTaiKham NVARCHAR(100) NULL,
                        MaBenhAnCu NVARCHAR(100) NULL,
                        MucDoDapUng NVARCHAR(100) NULL,
                        DienTienLamSang NVARCHAR(1000) NULL;
                END;
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.LuotKhamBenh') AND name = 'PrescriptionDispenseStatus')
                BEGIN
                    ALTER TABLE dbo.LuotKhamBenh ADD
                        PrescriptionDispenseStatus NVARCHAR(50) NULL DEFAULT N'Chờ cấp phát',
                        PrescriptionDispensedAt DATETIME2 NULL,
                        PrescriptionDispensedBy NVARCHAR(100) NULL;
                END;";

            var alterChiTietDonThuoc = @"
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ChiTietDonThuoc') AND name = 'NationalDrugCode')
                BEGIN
                    ALTER TABLE dbo.ChiTietDonThuoc ADD
                        NationalDrugCode NVARCHAR(50) NULL,
                        BrandName NVARCHAR(150) NULL,
                        ActiveIngredient NVARCHAR(150) NULL,
                        Concentration NVARCHAR(100) NULL,
                        DosageForm NVARCHAR(100) NULL,
                        AdministrationRoute NVARCHAR(100) NULL,
                        DurationDays INT NOT NULL DEFAULT 5,
                        MorningDose NVARCHAR(50) NULL,
                        NoonDose NVARCHAR(50) NULL,
                        AfternoonDose NVARCHAR(50) NULL,
                        EveningDose NVARCHAR(50) NULL;
                END;";

            var ensureVitalSignsAndBilling = @"
                IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ChiSoSinhHieu')
                BEGIN
                    CREATE TABLE dbo.ChiSoSinhHieu (
                        Id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
                        LuotKhamId UNIQUEIDENTIFIER NOT NULL,
                        Mach INT NOT NULL,
                        NhietDo DECIMAL(4,2) NOT NULL,
                        HuyetApTamThu INT NULL,
                        HuyetApTamTruong INT NULL,
                        CanNang DECIMAL(5,2) NOT NULL,
                        ChieuCao DECIMAL(5,2) NOT NULL,
                        ThoiDiemDo DATETIME2 NOT NULL DEFAULT GETUTCDATE()
                    );
                END;
                IF OBJECT_ID('dbo.HoaDon', 'U') IS NOT NULL
                BEGIN
                    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.HoaDon') AND name = 'NguoiThuTienId')
                    BEGIN
                        ALTER TABLE dbo.HoaDon ADD NguoiThuTienId UNIQUEIDENTIFIER NULL;
                    END;
                    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.HoaDon') AND name = 'MaGiaoDich')
                    BEGIN
                        ALTER TABLE dbo.HoaDon ADD MaGiaoDich NVARCHAR(100) NULL;
                    END;
                    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.HoaDon') AND name = 'LichHenId')
                    BEGIN
                        ALTER TABLE dbo.HoaDon ADD LichHenId UNIQUEIDENTIFIER NULL;
                    END;
                    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.HoaDon') AND name = 'MaThanhToan')
                    BEGIN
                        ALTER TABLE dbo.HoaDon ADD MaThanhToan NVARCHAR(20) NULL;
                    END;
                    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.HoaDon') AND name = 'GhiChuDoiSoat')
                    BEGIN
                        ALTER TABLE dbo.HoaDon ADD GhiChuDoiSoat NVARCHAR(500) NULL;
                    END;
                END;
                IF OBJECT_ID('dbo.NhatKyGiaoDichSePay', 'U') IS NULL
                BEGIN
                    CREATE TABLE dbo.NhatKyGiaoDichSePay (
                        Id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
                        SepayTransactionId BIGINT NOT NULL,
                        ReferenceCode NVARCHAR(100) NULL,
                        Gateway NVARCHAR(50) NULL,
                        TransactionDate NVARCHAR(40) NULL,
                        AccountNumber NVARCHAR(50) NULL,
                        SubAccount NVARCHAR(50) NULL,
                        TransferType NVARCHAR(20) NULL,
                        TransferAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
                        ExpectedAmount DECIMAL(18,2) NULL,
                        DiscrepancyAmount DECIMAL(18,2) NULL,
                        PaymentCode NVARCHAR(30) NULL,
                        BillingId UNIQUEIDENTIFIER NULL,
                        ProcessingStatus NVARCHAR(50) NOT NULL,
                        Note NVARCHAR(500) NULL,
                        WebhookTimestamp BIGINT NOT NULL DEFAULT 0,
                        ReceivedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
                        CONSTRAINT FK_NhatKyGiaoDichSePay_HoaDon FOREIGN KEY (BillingId) REFERENCES dbo.HoaDon(Id)
                    );
                END;";

            var ensureBillingBackfillAndIndexes = @"
                IF OBJECT_ID('dbo.HoaDon', 'U') IS NOT NULL
                BEGIN
                    UPDATE h
                    SET MaThanhToan = 'HAI' + UPPER(LEFT(REPLACE(CAST(h.Id AS NVARCHAR(36)), '-', ''), 8))
                    FROM dbo.HoaDon h
                    WHERE h.MaThanhToan IS NULL
                      AND NOT EXISTS (
                          SELECT 1 FROM dbo.HoaDon x
                          WHERE x.MaThanhToan = 'HAI' + UPPER(LEFT(REPLACE(CAST(h.Id AS NVARCHAR(36)), '-', ''), 8))
                      );

                    IF EXISTS (SELECT 1 FROM dbo.HoaDon WHERE MaThanhToan IS NULL)
                    BEGIN
                        UPDATE dbo.HoaDon
                        SET MaThanhToan = 'HAI' + UPPER(LEFT(REPLACE(CAST(NEWID() AS NVARCHAR(36)), '-', ''), 8))
                        WHERE MaThanhToan IS NULL;
                    END;

                    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_HoaDon_MaGiaoDich' AND object_id = OBJECT_ID('dbo.HoaDon'))
                    BEGIN
                        CREATE UNIQUE NONCLUSTERED INDEX IX_HoaDon_MaGiaoDich ON dbo.HoaDon(MaGiaoDich) WHERE MaGiaoDich IS NOT NULL;
                    END;
                    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_HoaDon_MaThanhToan' AND object_id = OBJECT_ID('dbo.HoaDon'))
                    BEGIN
                        CREATE UNIQUE NONCLUSTERED INDEX IX_HoaDon_MaThanhToan ON dbo.HoaDon(MaThanhToan) WHERE MaThanhToan IS NOT NULL;
                    END;
                    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_HoaDon_LichHenId_Registration' AND object_id = OBJECT_ID('dbo.HoaDon'))
                    BEGIN
                        CREATE UNIQUE NONCLUSTERED INDEX IX_HoaDon_LichHenId_Registration ON dbo.HoaDon(LichHenId, LoaiHoaDon) WHERE LichHenId IS NOT NULL AND LoaiHoaDon = 'Registration' AND TrangThai <> 'Cancelled';
                    END;
                END;
                IF OBJECT_ID('dbo.NhatKyGiaoDichSePay', 'U') IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_NhatKyGiaoDichSePay_SepayTransactionId' AND object_id = OBJECT_ID('dbo.NhatKyGiaoDichSePay'))
                BEGIN
                    CREATE UNIQUE NONCLUSTERED INDEX IX_NhatKyGiaoDichSePay_SepayTransactionId ON dbo.NhatKyGiaoDichSePay(SepayTransactionId);
                END;";

            var ensureMasterCatalogTables = @"
                IF OBJECT_ID('dbo.DanhMucThuoc', 'U') IS NULL
                BEGIN
                    CREATE TABLE dbo.DanhMucThuoc (
                        Id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
                        DrugCode NVARCHAR(50) NOT NULL,
                        NationalDrugCode NVARCHAR(50) NOT NULL,
                        RegistrationNumber NVARCHAR(50) NULL,
                        Name NVARCHAR(200) NOT NULL,
                        ActiveIngredient NVARCHAR(200) NOT NULL,
                        Concentration NVARCHAR(100) NOT NULL DEFAULT '',
                        Unit NVARCHAR(30) NOT NULL DEFAULT N'Viên',
                        DosageForm NVARCHAR(100) NOT NULL DEFAULT N'Viên nén',
                        AdministrationRoute NVARCHAR(100) NOT NULL DEFAULT N'Uống',
                        Category NVARCHAR(100) NOT NULL DEFAULT N'Khác',
                        StockQuantity INT NOT NULL DEFAULT 0,
                        MinThreshold INT NOT NULL DEFAULT 100,
                        UnitPrice DECIMAL(18,2) NOT NULL DEFAULT 0,
                        Manufacturer NVARCHAR(150) NOT NULL DEFAULT '',
                        OriginCountry NVARCHAR(100) NOT NULL DEFAULT N'Việt Nam',
                        LotNumber NVARCHAR(50) NOT NULL DEFAULT '',
                        ExpiryDate NVARCHAR(20) NOT NULL DEFAULT '',
                        Packaging NVARCHAR(100) NULL,
                        PrescriptionRequired BIT NOT NULL DEFAULT 1,
                        IsBhytCovered BIT NOT NULL DEFAULT 1,
                        BhytCoveredRate DECIMAL(5,2) NOT NULL DEFAULT 1.00,
                        StandardDosage NVARCHAR(300) NULL,
                        IsActive BIT NOT NULL DEFAULT 1,
                        UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
                    );
                    CREATE UNIQUE NONCLUSTERED INDEX IX_DanhMucThuoc_DrugCode ON dbo.DanhMucThuoc(DrugCode);
                END;
                IF OBJECT_ID('dbo.DanhMucDichVuYTe', 'U') IS NULL
                BEGIN
                    CREATE TABLE dbo.DanhMucDichVuYTe (
                        Id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
                        ServiceCode NVARCHAR(30) NOT NULL,
                        ServiceName NVARCHAR(200) NOT NULL,
                        Category NVARCHAR(100) NOT NULL DEFAULT N'Xét nghiệm',
                        DepartmentName NVARCHAR(150) NOT NULL DEFAULT N'Khoa Khám Bệnh',
                        UnitPrice DECIMAL(18,2) NOT NULL DEFAULT 0,
                        BhytPrice DECIMAL(18,2) NOT NULL DEFAULT 0,
                        IsBhytCovered BIT NOT NULL DEFAULT 1,
                        Unit NVARCHAR(30) NOT NULL DEFAULT N'Lần',
                        ExecutionRoom NVARCHAR(150) NULL,
                        PreparationNotes NVARCHAR(300) NULL,
                        IsActive BIT NOT NULL DEFAULT 1,
                        UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
                    );
                    CREATE UNIQUE NONCLUSTERED INDEX IX_DanhMucDichVuYTe_ServiceCode ON dbo.DanhMucDichVuYTe(ServiceCode);
                END;";

            await context.Database.ExecuteSqlRawAsync(alterHoSoNhanVien);
            await context.Database.ExecuteSqlRawAsync(alterLuotKhamBenh);
            await context.Database.ExecuteSqlRawAsync(alterChiTietDonThuoc);
            await context.Database.ExecuteSqlRawAsync(ensureVitalSignsAndBilling);
            await context.Database.ExecuteSqlRawAsync(ensureBillingBackfillAndIndexes);
            await context.Database.ExecuteSqlRawAsync(ensureMasterCatalogTables);

            // Gán dữ liệu mẫu CCHN TT 32/2023 cho nhân sự nếu chưa có và chuẩn hóa tên BV Bình Dương
            var updateDefaultLicense = @"
                UPDATE dbo.HoSoNhanVien SET PracticeStatus = 'Active' WHERE PracticeStatus IS NULL;
                UPDATE dbo.LuotKhamBenh SET IsDigitallySigned = 0 WHERE IsDigitallySigned IS NULL;
                UPDATE dbo.LuotKhamBenh SET IsEpidemicAlert = 0 WHERE IsEpidemicAlert IS NULL;
                UPDATE dbo.LuotKhamBenh SET IsPracticeScopeCompliant = 1 WHERE IsPracticeScopeCompliant IS NULL;
                UPDATE dbo.LuotKhamBenh SET FacilityCode = '74001' WHERE FacilityCode IS NULL;
                UPDATE dbo.LuotKhamBenh SET FacilityName = N'Bệnh viện Đa khoa D-Medical Bình Dương'
                WHERE FacilityName IS NULL OR FacilityName LIKE N'%Thủ Dầu Một - Hospital AI%' OR FacilityName = N'Bệnh viện Đa khoa D-Medical';
                UPDATE dbo.LuotKhamBenh SET NationalSyncStatus = 'NotSynced' WHERE NationalSyncStatus IS NULL;
                UPDATE dbo.ChiTietDonThuoc SET DurationDays = 7 WHERE DurationDays IS NULL;

                UPDATE dbo.HoSoNhanVien 
                SET PracticeLicenseNumber = '004568/BD-GPHN',
                    PracticeLicenseDate = '15/04/2018',
                    PracticeLicenseIssuer = N'Sở Y tế Tỉnh Bình Dương',
                    ScopeOfPractice = N'Khám bệnh, chữa bệnh chuyên khoa Nội Tổng Hợp (theo TT 32/2023/TT-BYT)',
                    NationalPractitionerId = 'BYT-CCHN-74001-001',
                    DegreeLevel = 'BS.CKII',
                    PracticeStatus = 'Active'
                WHERE (PracticeLicenseNumber IS NULL OR ScopeOfPractice LIKE N'%Tim mạch%') AND HoTen LIKE N'%Duy%';

                -- Đồng bộ giá khám chuyên khoa (2.000 - 3.000 đ) trên CSDL đã tồn tại để quét VietQR SePay tiền thật
                UPDATE dbo.DanhMucDichVuYTe
                SET UnitPrice = 2000, BhytPrice = 2000, UpdatedAt = GETUTCDATE()
                WHERE ServiceCode IN ('KB-NOI-01', 'KB-NHI-01', 'KB-MAT-01', 'KB-RHM-01', 'KB-DL-01') AND UnitPrice > 3000;

                UPDATE dbo.DanhMucDichVuYTe
                SET UnitPrice = 2500, BhytPrice = 2500, UpdatedAt = GETUTCDATE()
                WHERE ServiceCode IN ('KB-TMH-01', 'KB-TH-01', 'KB-NGOAI-01', 'KB-SAN-01') AND UnitPrice > 3000;

                UPDATE dbo.DanhMucDichVuYTe
                SET UnitPrice = 3000, BhytPrice = 3000, UpdatedAt = GETUTCDATE()
                WHERE ServiceCode IN ('KB-TIM-01', 'KB-CC-01') AND UnitPrice > 3000;
            ";
            await context.Database.ExecuteSqlRawAsync(updateDefaultLicense);
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[Database Migration Warning] Schema check/update warning: {ex.Message}");
            if (throwOnFailure)
            {
                throw;
            }
        }
        finally
        {
            if (lockAcquired)
            {
                try
                {
                    await context.Database.ExecuteSqlRawAsync(
                        "EXEC sp_releaseapplock @Resource = 'HospitalAI_DbMigrationLock', @LockOwner = 'Session';");
                }
                catch { }
            }
        }
    }
}
