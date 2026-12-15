using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using HospitalAI.Domain.Entities;
using HospitalAI.Infrastructure.Data;
using HospitalAI.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HospitalAI.ExaminationService.Controllers
{
    public class MedicineInventoryItem
    {
        public string DrugCode { get; set; } = string.Empty;
        public string? NationalDrugCode { get; set; }
        public string? RegistrationNumber { get; set; }
        public string Name { get; set; } = string.Empty;
        public string ActiveIngredient { get; set; } = string.Empty;
        public string? Concentration { get; set; }
        public string Unit { get; set; } = "Viên";
        public string? DosageForm { get; set; }
        public string? AdministrationRoute { get; set; }
        public string Category { get; set; } = "Khác";
        public int StockQuantity { get; set; }
        public int MinThreshold { get; set; } = 100;
        public decimal UnitPrice { get; set; }
        public string Manufacturer { get; set; } = "Việt Nam";
        public string? OriginCountry { get; set; }
        public string LotNumber { get; set; } = "LOT-2026-01";
        public string ExpiryDate { get; set; } = "12/2027";
        public string? Packaging { get; set; }
        public bool PrescriptionRequired { get; set; } = true;
        public bool IsBhytCovered { get; set; } = true;
        public decimal BhytCoveredRate { get; set; } = 1.00m;
        public string? StandardDosage { get; set; }
    }

    [ApiController]
    [Route("api/pharmacy")]
    [Authorize]
    public class PharmacyController : ControllerBase
    {
        private readonly HospitalDbContext _dbContext;
        private static readonly ConcurrentDictionary<Guid, SemaphoreSlim> _dispenseLocks = new();

        public PharmacyController(HospitalDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        private async Task EnsureMasterCatalogsSeededAsync()
        {
            if (!await _dbContext.DrugCatalogs.AnyAsync())
            {
                await _dbContext.DrugCatalogs.AddRangeAsync(MasterCatalogDefaults.CreateDefaultDrugs());
                await _dbContext.SaveChangesAsync();
            }

            if (!await _dbContext.MedicalServiceCatalogs.AnyAsync())
            {
                await _dbContext.MedicalServiceCatalogs.AddRangeAsync(MasterCatalogDefaults.CreateDefaultServices());
                await _dbContext.SaveChangesAsync();
            }
        }

        private static MedicineInventoryItem MapToInventoryDto(DrugCatalogItem item) => new()
        {
            DrugCode = item.DrugCode,
            NationalDrugCode = item.NationalDrugCode,
            RegistrationNumber = item.RegistrationNumber,
            Name = item.Name,
            ActiveIngredient = item.ActiveIngredient,
            Concentration = item.Concentration,
            Unit = item.Unit,
            DosageForm = item.DosageForm,
            AdministrationRoute = item.AdministrationRoute,
            Category = item.Category,
            StockQuantity = item.StockQuantity,
            MinThreshold = item.MinThreshold,
            UnitPrice = item.UnitPrice,
            Manufacturer = item.Manufacturer,
            OriginCountry = item.OriginCountry,
            LotNumber = item.LotNumber,
            ExpiryDate = item.ExpiryDate,
            Packaging = item.Packaging,
            PrescriptionRequired = item.PrescriptionRequired,
            IsBhytCovered = item.IsBhytCovered,
            BhytCoveredRate = item.BhytCoveredRate,
            StandardDosage = item.StandardDosage
        };

        /// <summary>
        /// Lấy danh mục và tồn kho thuốc thống nhất toàn viện (SQL Server: dbo.DanhMucThuoc)
        /// </summary>
        [HttpGet("inventory")]
        [Authorize(Roles = "Pharmacy,Doctor,Admin,Nurse")]
        public async Task<IActionResult> GetInventory()
        {
            await EnsureMasterCatalogsSeededAsync();

            var items = await _dbContext.DrugCatalogs
                .AsNoTracking()
                .Where(d => d.IsActive)
                .OrderBy(d => d.Category)
                .ThenBy(d => d.Name)
                .ToListAsync();

            return Ok(items.Select(MapToInventoryDto).ToList());
        }

        /// <summary>
        /// Lấy danh mục dịch vụ khám &amp; cận lâm sàng chuẩn hóa (Thông tư 22/2023 &amp; 21/2024/TT-BYT)
        /// </summary>
        [HttpGet("services")]
        [AllowAnonymous]
        public async Task<IActionResult> GetServices([FromQuery] string? category = null)
        {
            await EnsureMasterCatalogsSeededAsync();

            var query = _dbContext.MedicalServiceCatalogs
                .AsNoTracking()
                .Where(s => s.IsActive);

            if (!string.IsNullOrWhiteSpace(category))
            {
                var cat = category.Trim();
                query = query.Where(s => s.Category == cat);
            }

            var services = await query
                .OrderBy(s => s.Category)
                .ThenBy(s => s.ServiceCode)
                .ToListAsync();

            return Ok(services);
        }

        /// <summary>
        /// Lấy danh sách đơn thuốc ngoại trú cần cấp phát hoặc đã cấp phát tại Nhà thuốc
        /// </summary>
        [HttpGet("prescriptions")]
        [Authorize(Roles = "Pharmacy,Doctor,Admin,Nurse")]
        public async Task<IActionResult> GetPrescriptions([FromQuery] string? status = null)
        {
            await EnsureMasterCatalogsSeededAsync();

            var query = _dbContext.Examinations
                .Include(e => e.Patient)
                .Include(e => e.Doctor)
                .Include(e => e.PrescriptionDetails)
                .Where(e => e.PrescriptionDetails.Any())
                .AsNoTracking();

            if (!string.IsNullOrWhiteSpace(status))
            {
                var target = status.Trim();
                if (target.Equals("Chờ cấp phát", StringComparison.OrdinalIgnoreCase))
                {
                    query = query.Where(e =>
                        string.IsNullOrEmpty(e.PrescriptionDispenseStatus) ||
                        e.PrescriptionDispenseStatus == "Chờ cấp phát");
                }
                else
                {
                    query = query.Where(e => e.PrescriptionDispenseStatus == target);
                }
            }

            var exams = await query
                .OrderByDescending(e => e.ExaminationDate)
                .Take(100)
                .ToListAsync();

            var examIds = exams.Select(e => e.Id).ToList();
            var rxBills = await _dbContext.Billings
                .AsNoTracking()
                .Where(b => b.ExaminationId.HasValue && examIds.Contains(b.ExaminationId.Value) &&
                            b.BillingType == "Prescription" && b.Status != "Cancelled")
                .ToListAsync();

            var billMap = rxBills
                .GroupBy(b => b.ExaminationId!.Value)
                .ToDictionary(g => g.Key, g => g.OrderByDescending(b => b.CreatedAt).First());

            var doctorIds = exams.Select(e => e.DoctorId).Where(id => id != Guid.Empty).Distinct().ToList();
            var staffMap = await _dbContext.StaffProfiles
                .AsNoTracking()
                .Where(s => doctorIds.Contains(s.UserId) || doctorIds.Contains(s.Id))
                .ToListAsync();

            var drugCatalog = await _dbContext.DrugCatalogs.AsNoTracking().ToListAsync();

            var result = exams.Select(e =>
            {
                billMap.TryGetValue(e.Id, out var rxBill);
                var docStaff = staffMap.FirstOrDefault(s => s.UserId == e.DoctorId || s.Id == e.DoctorId);
                var doctorName = !string.IsNullOrWhiteSpace(docStaff?.FullName)
                    ? docStaff.FullName
                    : (!string.IsNullOrWhiteSpace(e.Doctor?.FullName) ? e.Doctor.FullName : "Bác sĩ điều trị");

                var grossTotal = e.PrescriptionDetails.Sum(p => p.UnitPrice * p.Quantity);
                var itemRates = e.PrescriptionDetails.Select(p =>
                {
                    var cat = FindCatalogMatch(p.NationalDrugCode, p.MedicineName, drugCatalog);
                    return (p.UnitPrice * p.Quantity, cat?.BhytCoveredRate ?? 1.00m);
                });
                var bhytSplit = BhytPolicyHelper.CalculateBillSplit(e.Patient?.HealthInsuranceNumber, itemRates);

                return new
                {
                    id = e.Id,
                    examinationCode = e.ExaminationCode,
                    examinationDate = e.ExaminationDate,
                    departmentName = e.DepartmentName,
                    icd10Code = e.ICD10Code ?? string.Empty,
                    icd10Name = e.ICD10Name ?? string.Empty,
                    patientId = e.PatientId,
                    patientCode = e.Patient?.PatientCode ?? string.Empty,
                    patientName = e.Patient?.FullName ?? "Bệnh nhân",
                    patientGender = e.Patient?.Gender ?? string.Empty,
                    healthInsuranceNumber = e.Patient?.HealthInsuranceNumber,
                    bhytBenefitRate = (int)(bhytSplit.EffectiveRate * 100),
                    doctorName,
                    doctorLicenseNumber = !string.IsNullOrWhiteSpace(e.DoctorLicenseNumber)
                        ? e.DoctorLicenseNumber
                        : docStaff?.PracticeLicenseNumber,
                    status = e.Status,
                    dispenseStatus = string.IsNullOrWhiteSpace(e.PrescriptionDispenseStatus) ? "Chờ cấp phát" : e.PrescriptionDispenseStatus,
                    dispensedAt = e.PrescriptionDispensedAt,
                    dispensedBy = e.PrescriptionDispensedBy,
                    totalAmount = grossTotal,
                    bhytCoveredAmount = bhytSplit.BhytCoveredAmount,
                    patientPayableAmount = rxBill?.TotalAmount ?? bhytSplit.PatientPayableAmount,
                    billingId = rxBill?.Id,
                    billingStatus = rxBill?.Status ?? (bhytSplit.PatientPayableAmount == 0m && !string.IsNullOrWhiteSpace(e.Patient?.HealthInsuranceNumber) ? "Paid" : "Pending"),
                    paymentCode = rxBill?.PaymentCode,
                    nationalPrescriptionCode = e.NationalPrescriptionCode,
                    nationalSyncStatus = e.NationalSyncStatus,
                    items = e.PrescriptionDetails.Select(p =>
                    {
                        var cat = FindCatalogMatch(p.NationalDrugCode, p.MedicineName, drugCatalog);
                        return new
                        {
                            id = p.Id,
                            medicineName = p.MedicineName,
                            drugCode = !string.IsNullOrWhiteSpace(p.NationalDrugCode) ? p.NationalDrugCode : (cat?.DrugCode ?? string.Empty),
                            nationalDrugCode = cat?.NationalDrugCode ?? p.NationalDrugCode ?? string.Empty,
                            activeIngredient = !string.IsNullOrWhiteSpace(p.ActiveIngredient) ? p.ActiveIngredient : (cat?.ActiveIngredient ?? string.Empty),
                            unit = p.Unit,
                            quantity = p.Quantity,
                            unitPrice = p.UnitPrice,
                            dosageInstruction = p.DosageInstruction,
                            isBhytCovered = cat?.IsBhytCovered ?? true,
                            currentStock = cat?.StockQuantity
                        };
                    }).ToList()
                };
            }).ToList();

            return Ok(result);
        }

        /// <summary>
        /// Dược sĩ thực hiện xuất kho &amp; cấp phát đơn thuốc (Có khóa phân tán &amp; kiểm tra thanh toán viện phí + hạn sử dụng)
        /// </summary>
        [HttpPost("prescriptions/{id:guid}/dispense")]
        [Authorize(Roles = "Pharmacy")]
        public async Task<IActionResult> DispensePrescription(Guid id)
        {
            if (id == Guid.Empty)
                return BadRequest(new { message = "Mã đơn thuốc / lượt khám không hợp lệ." });

            await EnsureMasterCatalogsSeededAsync();

            var gate = _dispenseLocks.GetOrAdd(id, _ => new SemaphoreSlim(1, 1));
            await gate.WaitAsync();
            try
            {
                Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction? tx = null;
                if (_dbContext.Database.IsRelational())
                {
                    tx = await _dbContext.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);
                }

                try
                {
                    var exam = await _dbContext.Examinations
                        .Include(e => e.PrescriptionDetails)
                        .FirstOrDefaultAsync(e => e.Id == id);

                    if (exam == null)
                    {
                        if (tx != null) await tx.RollbackAsync();
                        return NotFound(new { message = $"Không tìm thấy đơn thuốc cho lượt khám {id}" });
                    }

                    if (string.Equals(exam.PrescriptionDispenseStatus, "Đã hủy", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(exam.PrescriptionDispenseStatus, "Cancelled", StringComparison.OrdinalIgnoreCase))
                    {
                        if (tx != null) await tx.RollbackAsync();
                        return BadRequest(new { message = "Đơn thuốc đã bị Bác sĩ hủy lệnh trước đó, không thể cấp phát." });
                    }

                    if (string.Equals(exam.PrescriptionDispenseStatus, "Đã cấp phát", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(exam.PrescriptionDispenseStatus, "Dispensed", StringComparison.OrdinalIgnoreCase))
                    {
                        if (tx != null) await tx.RollbackAsync();
                        return Conflict(new { message = "Đơn thuốc này đã được cấp phát hoàn tất trước đó." });
                    }

                    if (exam.PrescriptionDetails == null || !exam.PrescriptionDetails.Any())
                    {
                        if (tx != null) await tx.RollbackAsync();
                        return BadRequest(new { message = "Lượt khám không có danh mục thuốc nào để cấp phát." });
                    }

                    // Kiểm tra thanh toán đơn thuốc tại Thu ngân (nếu có hóa đơn chưa thanh toán)
                    var unpaidRxBill = await _dbContext.Billings
                        .AsNoTracking()
                        .FirstOrDefaultAsync(b => b.ExaminationId == exam.Id &&
                                                  b.BillingType == "Prescription" &&
                                                  b.Status != "Paid" &&
                                                  b.Status != "Cancelled");

                    if (unpaidRxBill != null && unpaidRxBill.TotalAmount > 0m)
                    {
                        if (tx != null) await tx.RollbackAsync();
                        return BadRequest(new
                        {
                            message = $"Đơn thuốc chưa được thanh toán viện phí tại Quầy Thu ngân (Số tiền cần thu: {unpaidRxBill.TotalAmount:N0}đ). Vui lòng hướng dẫn bệnh nhân hoàn tất thanh toán trước khi nhận thuốc!"
                        });
                    }

                    var catalogDrugs = await _dbContext.DrugCatalogs.ToListAsync();
                    var deductedLog = new List<object>();

                    foreach (var p in exam.PrescriptionDetails)
                    {
                        var stockItem = FindCatalogMatch(p.NationalDrugCode, p.MedicineName, catalogDrugs);
                        if (stockItem == null) continue;

                        if (IsExpiredDate(stockItem.ExpiryDate))
                        {
                            if (tx != null) await tx.RollbackAsync();
                            return BadRequest(new
                            {
                                message = $"Thuốc '{stockItem.Name}' (Lô: {stockItem.LotNumber}) đã hết hạn sử dụng ({stockItem.ExpiryDate}). Tuyệt đối không được cấp phát cho bệnh nhân!"
                            });
                        }

                        if (stockItem.StockQuantity < p.Quantity)
                        {
                            if (tx != null) await tx.RollbackAsync();
                            return BadRequest(new
                            {
                                message = $"Không đủ tồn kho thuốc '{stockItem.Name}' (Cần: {p.Quantity}, Tồn hiện tại: {stockItem.StockQuantity})."
                            });
                        }

                        stockItem.StockQuantity -= p.Quantity;
                        stockItem.UpdatedAt = DateTime.UtcNow;
                        deductedLog.Add(new
                        {
                            drugCode = stockItem.DrugCode,
                            medicineName = stockItem.Name,
                            quantityDispensed = p.Quantity,
                            remainingStock = stockItem.StockQuantity
                        });
                    }

                    var pharmacistName = User.FindFirst("name")?.Value
                        ?? User.FindFirst(ClaimTypes.Name)?.Value
                        ?? User.Identity?.Name
                        ?? "Dược sĩ Nhà thuốc";

                    exam.PrescriptionDispenseStatus = "Đã cấp phát";
                    exam.PrescriptionDispensedAt = DateTime.UtcNow;
                    exam.PrescriptionDispensedBy = $"{pharmacistName} ({HospitalIdentityDefaults.ShortName})";

                    await _dbContext.SaveChangesAsync();
                    if (tx != null) await tx.CommitAsync();

                    return Ok(new
                    {
                        message = "Đã xuất kho và cấp phát đơn thuốc thành công!",
                        examinationId = exam.Id,
                        examinationCode = exam.ExaminationCode,
                        dispenseStatus = exam.PrescriptionDispenseStatus,
                        dispensedAt = exam.PrescriptionDispensedAt,
                        dispensedBy = exam.PrescriptionDispensedBy,
                        deductedItems = deductedLog
                    });
                }
                catch
                {
                    if (tx != null) await tx.RollbackAsync();
                    throw;
                }
            }
            finally
            {
                gate.Release();
            }
        }

        /// <summary>
        /// Bác sĩ kê đơn hủy y lệnh đơn thuốc trước khi cấp phát
        /// </summary>
        [HttpPost("prescriptions/{id:guid}/cancel")]
        [Authorize(Roles = "Doctor")]
        public async Task<IActionResult> CancelPrescription(Guid id, [FromQuery] string? reason = null)
        {
            if (id == Guid.Empty)
                return BadRequest(new { message = "Mã lượt khám không hợp lệ." });

            Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var doctorUserId);
            if (doctorUserId == Guid.Empty)
                return Unauthorized(new { message = "Không xác định được danh tính Bác sĩ đăng nhập." });

            var exam = await _dbContext.Examinations.FirstOrDefaultAsync(e => e.Id == id);
            if (exam == null)
                return NotFound(new { message = $"Không tìm thấy lượt khám với ID {id}" });

            var isOwner = exam.DoctorId == doctorUserId ||
                          await _dbContext.StaffProfiles.AsNoTracking()
                              .AnyAsync(s => s.Id == exam.DoctorId && s.UserId == doctorUserId);

            if (!isOwner)
                return Forbid();

            if (string.Equals(exam.PrescriptionDispenseStatus, "Đã cấp phát", StringComparison.OrdinalIgnoreCase))
                return Conflict(new { message = "Đơn thuốc đã được Dược sĩ cấp phát cho bệnh nhân, không thể hủy." });

            exam.PrescriptionDispenseStatus = "Đã hủy";
            exam.PrescriptionDispensedAt = DateTime.UtcNow;
            exam.PrescriptionDispensedBy = !string.IsNullOrWhiteSpace(reason)
                ? $"Bác sĩ hủy: {reason.Trim()}"
                : "Bác sĩ lâm sàng hủy đơn";

            // Hủy hóa đơn Prescription chưa thanh toán đi kèm (nếu có)
            var unpaidRxBills = await _dbContext.Billings
                .Where(b => b.ExaminationId == exam.Id && b.BillingType == "Prescription" && b.Status == "Unpaid")
                .ToListAsync();
            foreach (var bill in unpaidRxBills)
            {
                bill.Status = "Cancelled";
                bill.DiscrepancyNote = "Đã hủy theo lệnh hủy đơn thuốc của Bác sĩ.";
            }

            await _dbContext.SaveChangesAsync();

            return Ok(new
            {
                message = "Đã hủy đơn thuốc thành công.",
                examinationId = exam.Id,
                dispenseStatus = exam.PrescriptionDispenseStatus
            });
        }

        /// <summary>
        /// Dược sĩ thêm mới hoặc nhập lô thuốc vào CSDL Kho Dược (SQL Server: dbo.DanhMucThuoc)
        /// </summary>
        [HttpPost("inventory")]
        [Authorize(Roles = "Pharmacy")]
        public async Task<IActionResult> AddOrUpdateInventoryDrug([FromBody] MedicineInventoryItem dto)
        {
            if (dto == null || string.IsNullOrWhiteSpace(dto.DrugCode) || string.IsNullOrWhiteSpace(dto.Name))
                return BadRequest(new { message = "Mã thuốc (DrugCode) và Tên thuốc không được để trống." });

            if (dto.StockQuantity < 0 || dto.UnitPrice < 0m)
                return BadRequest(new { message = "Số lượng tồn kho và đơn giá không được âm." });

            await EnsureMasterCatalogsSeededAsync();

            var cleanCode = dto.DrugCode.Trim().ToUpperInvariant();
            var existing = await _dbContext.DrugCatalogs.FirstOrDefaultAsync(d => d.DrugCode == cleanCode);

            if (existing == null)
            {
                var created = new DrugCatalogItem
                {
                    Id = Guid.NewGuid(),
                    DrugCode = cleanCode,
                    NationalDrugCode = !string.IsNullOrWhiteSpace(dto.NationalDrugCode)
                        ? dto.NationalDrugCode.Trim()
                        : $"VN-BYT-{cleanCode.Replace("-", "")}",
                    RegistrationNumber = string.IsNullOrWhiteSpace(dto.RegistrationNumber) ? null : dto.RegistrationNumber.Trim(),
                    Name = dto.Name.Trim(),
                    ActiveIngredient = string.IsNullOrWhiteSpace(dto.ActiveIngredient) ? dto.Name.Trim() : dto.ActiveIngredient.Trim(),
                    Concentration = dto.Concentration?.Trim() ?? string.Empty,
                    Unit = string.IsNullOrWhiteSpace(dto.Unit) ? "Viên" : dto.Unit.Trim(),
                    DosageForm = string.IsNullOrWhiteSpace(dto.DosageForm) ? "Viên nén" : dto.DosageForm.Trim(),
                    AdministrationRoute = string.IsNullOrWhiteSpace(dto.AdministrationRoute) ? "Uống" : dto.AdministrationRoute.Trim(),
                    Category = string.IsNullOrWhiteSpace(dto.Category) ? "Khác" : dto.Category.Trim(),
                    StockQuantity = dto.StockQuantity,
                    MinThreshold = dto.MinThreshold > 0 ? dto.MinThreshold : 100,
                    UnitPrice = dto.UnitPrice,
                    Manufacturer = string.IsNullOrWhiteSpace(dto.Manufacturer) ? "Việt Nam" : dto.Manufacturer.Trim(),
                    OriginCountry = string.IsNullOrWhiteSpace(dto.OriginCountry) ? "Việt Nam" : dto.OriginCountry.Trim(),
                    LotNumber = string.IsNullOrWhiteSpace(dto.LotNumber) ? $"LOT-{DateTime.UtcNow:yyyyMM}" : dto.LotNumber.Trim(),
                    ExpiryDate = string.IsNullOrWhiteSpace(dto.ExpiryDate) ? "12/2027" : dto.ExpiryDate.Trim(),
                    Packaging = dto.Packaging?.Trim(),
                    PrescriptionRequired = dto.PrescriptionRequired,
                    IsBhytCovered = dto.IsBhytCovered,
                    BhytCoveredRate = dto.IsBhytCovered ? (dto.BhytCoveredRate > 0m ? dto.BhytCoveredRate : 1.00m) : 0.00m,
                    StandardDosage = dto.StandardDosage?.Trim(),
                    IsActive = true,
                    UpdatedAt = DateTime.UtcNow
                };

                _dbContext.DrugCatalogs.Add(created);
                await _dbContext.SaveChangesAsync();
                return Ok(MapToInventoryDto(created));
            }

            existing.Name = dto.Name.Trim();
            if (!string.IsNullOrWhiteSpace(dto.ActiveIngredient)) existing.ActiveIngredient = dto.ActiveIngredient.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Unit)) existing.Unit = dto.Unit.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Category)) existing.Category = dto.Category.Trim();
            existing.StockQuantity = dto.StockQuantity;
            if (dto.MinThreshold > 0) existing.MinThreshold = dto.MinThreshold;
            if (dto.UnitPrice >= 0m) existing.UnitPrice = dto.UnitPrice;
            if (!string.IsNullOrWhiteSpace(dto.Manufacturer)) existing.Manufacturer = dto.Manufacturer.Trim();
            if (!string.IsNullOrWhiteSpace(dto.LotNumber)) existing.LotNumber = dto.LotNumber.Trim();
            if (!string.IsNullOrWhiteSpace(dto.ExpiryDate)) existing.ExpiryDate = dto.ExpiryDate.Trim();
            existing.IsBhytCovered = dto.IsBhytCovered;
            existing.BhytCoveredRate = dto.IsBhytCovered ? (dto.BhytCoveredRate > 0m ? dto.BhytCoveredRate : 1.00m) : 0.00m;
            existing.UpdatedAt = DateTime.UtcNow;

            await _dbContext.SaveChangesAsync();
            return Ok(MapToInventoryDto(existing));
        }

        /// <summary>
        /// Dược sĩ điều chỉnh tồn kho, số lô, hạn sử dụng hoặc giá thuốc trong SQL Server
        /// </summary>
        [HttpPut("inventory/{drugCode}")]
        [Authorize(Roles = "Pharmacy")]
        public async Task<IActionResult> UpdateInventoryStock(string drugCode, [FromBody] MedicineInventoryItem dto)
        {
            if (string.IsNullOrWhiteSpace(drugCode))
                return BadRequest(new { message = "Mã thuốc không hợp lệ." });

            if (dto.StockQuantity < 0 || dto.UnitPrice < 0m)
                return BadRequest(new { message = "Số lượng tồn kho và đơn giá không được âm." });

            await EnsureMasterCatalogsSeededAsync();

            var cleanCode = drugCode.Trim().ToUpperInvariant();
            var existing = await _dbContext.DrugCatalogs.FirstOrDefaultAsync(d => d.DrugCode == cleanCode);
            if (existing == null)
                return NotFound(new { message = $"Không tìm thấy mã thuốc {cleanCode} trong Kho Dược." });

            existing.StockQuantity = dto.StockQuantity;
            if (dto.UnitPrice > 0m) existing.UnitPrice = dto.UnitPrice;
            if (dto.MinThreshold > 0) existing.MinThreshold = dto.MinThreshold;
            if (!string.IsNullOrWhiteSpace(dto.LotNumber)) existing.LotNumber = dto.LotNumber.Trim();
            if (!string.IsNullOrWhiteSpace(dto.ExpiryDate)) existing.ExpiryDate = dto.ExpiryDate.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Name)) existing.Name = dto.Name.Trim();
            existing.IsBhytCovered = dto.IsBhytCovered;
            existing.BhytCoveredRate = dto.IsBhytCovered ? (dto.BhytCoveredRate > 0m ? dto.BhytCoveredRate : 1.00m) : 0.00m;
            existing.UpdatedAt = DateTime.UtcNow;

            await _dbContext.SaveChangesAsync();
            return Ok(MapToInventoryDto(existing));
        }

        private static DrugCatalogItem? FindCatalogMatch(
            string? drugCodeOrNational,
            string? medicineName,
            IReadOnlyCollection<DrugCatalogItem> catalog)
        {
            if (!string.IsNullOrWhiteSpace(drugCodeOrNational))
            {
                var clean = drugCodeOrNational.Trim();
                var byCode = catalog.FirstOrDefault(d =>
                    d.DrugCode.Equals(clean, StringComparison.OrdinalIgnoreCase) ||
                    d.NationalDrugCode.Equals(clean, StringComparison.OrdinalIgnoreCase));
                if (byCode != null) return byCode;
            }

            if (!string.IsNullOrWhiteSpace(medicineName))
            {
                var cleanName = medicineName.Trim();
                var exact = catalog.FirstOrDefault(d =>
                    d.Name.Equals(cleanName, StringComparison.OrdinalIgnoreCase) ||
                    d.DrugCode.Equals(cleanName, StringComparison.OrdinalIgnoreCase));
                if (exact != null) return exact;

                var starts = catalog.FirstOrDefault(d =>
                    d.Name.StartsWith(cleanName, StringComparison.OrdinalIgnoreCase) ||
                    cleanName.StartsWith(d.Name, StringComparison.OrdinalIgnoreCase));
                if (starts != null) return starts;
            }

            return null;
        }

        private static bool IsExpiredDate(string? rawExpiry)
        {
            if (string.IsNullOrWhiteSpace(rawExpiry)) return false;
            var trimmed = rawExpiry.Trim();

            if (DateTime.TryParseExact(trimmed, new[] { "MM/yyyy", "M/yyyy", "dd/MM/yyyy", "yyyy-MM-dd" },
                    CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
            {
                if (trimmed.Length <= 7)
                {
                    var endOfMonth = new DateTime(parsed.Year, parsed.Month, DateTime.DaysInMonth(parsed.Year, parsed.Month), 23, 59, 59, DateTimeKind.Utc);
                    return endOfMonth < DateTime.UtcNow;
                }
                return parsed.Date < DateTime.UtcNow.Date;
            }

            if (DateTime.TryParse(trimmed, CultureInfo.InvariantCulture, DateTimeStyles.None, out var generalParsed))
            {
                return generalParsed.Date < DateTime.UtcNow.Date;
            }

            return false;
        }
    }
}
