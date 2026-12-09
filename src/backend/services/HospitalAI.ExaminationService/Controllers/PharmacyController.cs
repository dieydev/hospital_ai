using HospitalAI.Domain.Entities;
using HospitalAI.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;

namespace HospitalAI.ExaminationService.Controllers
{
    public class MedicineInventoryItem
    {
        public string DrugCode { get; set; } = string.Empty;
        public string DrugName { get; set; } = string.Empty;
        public string ActiveIngredient { get; set; } = string.Empty;
        public string BatchNumber { get; set; } = string.Empty;
        public DateTime ExpiryDate { get; set; }
        public int StockQuantity { get; set; }
        public string Unit { get; set; } = "Viên";
        public decimal UnitPrice { get; set; }
    }

    [ApiController]
    [Route("api/pharmacy")]
    [Authorize]
    public class PharmacyController : ControllerBase
    {
        private readonly HospitalDbContext _dbContext;
        private static readonly SemaphoreSlim _dispenseLock = new(1, 1);

        // Kho dược quản lý tồn kho theo số lô và hạn dùng (Batch & Expiry tracking)
        private static readonly ConcurrentDictionary<string, MedicineInventoryItem> _inventory = new(
            new Dictionary<string, MedicineInventoryItem>(StringComparer.OrdinalIgnoreCase)
            {
                ["PARA-500"] = new() { DrugCode = "PARA-500", DrugName = "Paracetamol 500mg", ActiveIngredient = "Paracetamol", BatchNumber = "LOT-2026-PARA01", ExpiryDate = DateTime.UtcNow.AddMonths(18), StockQuantity = 2400, Unit = "Viên", UnitPrice = 1500m },
                ["EFFER-250"] = new() { DrugCode = "EFFER-250", DrugName = "Paracetamol 250mg gói sủi (Efferalgan 250mg)", ActiveIngredient = "Paracetamol 250mg", BatchNumber = "LOT-2026-EFF01", ExpiryDate = DateTime.UtcNow.AddMonths(16), StockQuantity = 850, Unit = "Gói", UnitPrice = 3200m },
                ["AMOX-500"] = new() { DrugCode = "AMOX-500", DrugName = "Amoxicillin 500mg", ActiveIngredient = "Amoxicillin", BatchNumber = "LOT-2026-AMOX02", ExpiryDate = DateTime.UtcNow.AddMonths(12), StockQuantity = 1200, Unit = "Viên", UnitPrice = 3000m },
                ["AUG-1G"] = new() { DrugCode = "AUG-1G", DrugName = "Augmentin 1g (Amoxicillin/Clavulanate)", ActiveIngredient = "Amoxicillin 875mg + Clavulanate 125mg", BatchNumber = "LOT-2026-AUG01", ExpiryDate = DateTime.UtcNow.AddMonths(14), StockQuantity = 1250, Unit = "Viên", UnitPrice = 18500m },
                ["KLACID-500"] = new() { DrugCode = "KLACID-500", DrugName = "Klacid 500mg (Clarithromycin)", ActiveIngredient = "Clarithromycin 500mg", BatchNumber = "LOT-2026-KLA01", ExpiryDate = DateTime.UtcNow.AddMonths(16), StockQuantity = 420, Unit = "Viên", UnitPrice = 28500m },
                ["AZI-500"] = new() { DrugCode = "AZI-500", DrugName = "Zithromax 500mg (Azithromycin)", ActiveIngredient = "Azithromycin 500mg", BatchNumber = "LOT-2026-AZI01", ExpiryDate = DateTime.UtcNow.AddMonths(18), StockQuantity = 380, Unit = "Viên", UnitPrice = 22000m },
                ["IBU-400"] = new() { DrugCode = "IBU-400", DrugName = "Ibuprofen 400mg", ActiveIngredient = "Ibuprofen", BatchNumber = "LOT-2026-IBU03", ExpiryDate = DateTime.UtcNow.AddMonths(15), StockQuantity = 640, Unit = "Viên", UnitPrice = 2500m },
                ["CEF-500"] = new() { DrugCode = "CEF-500", DrugName = "Cefuroxime 500mg", ActiveIngredient = "Cefuroxime", BatchNumber = "LOT-2026-CEF04", ExpiryDate = DateTime.UtcNow.AddMonths(24), StockQuantity = 520, Unit = "Viên", UnitPrice = 8500m },
                ["MELOX-7.5"] = new() { DrugCode = "MELOX-7.5", DrugName = "Meloxicam 7.5mg (Mobic)", ActiveIngredient = "Meloxicam 7.5mg", BatchNumber = "LOT-2026-MEL01", ExpiryDate = DateTime.UtcNow.AddMonths(18), StockQuantity = 600, Unit = "Viên", UnitPrice = 6500m },
                ["COLCH-1"] = new() { DrugCode = "COLCH-1", DrugName = "Colchicin 1mg", ActiveIngredient = "Colchicine 1mg", BatchNumber = "LOT-2026-COL01", ExpiryDate = DateTime.UtcNow.AddMonths(16), StockQuantity = 450, Unit = "Viên", UnitPrice = 4500m },
                ["CELE-200"] = new() { DrugCode = "CELE-200", DrugName = "Celebrex 200mg (Celecoxib)", ActiveIngredient = "Celecoxib 200mg", BatchNumber = "LOT-2026-CEL01", ExpiryDate = DateTime.UtcNow.AddMonths(20), StockQuantity = 360, Unit = "Viên", UnitPrice = 22500m },
                ["ALPHA-CHY"] = new() { DrugCode = "ALPHA-CHY", DrugName = "Alpha Chymotrypsine 4.2mg", ActiveIngredient = "Chymotrypsine 4200 IU", BatchNumber = "LOT-2026-ALP01", ExpiryDate = DateTime.UtcNow.AddMonths(15), StockQuantity = 1600, Unit = "Viên", UnitPrice = 3000m },
                ["AMLO-5"] = new() { DrugCode = "AMLO-5", DrugName = "Amlodipine 5mg (Amlor)", ActiveIngredient = "Amlodipine 5mg", BatchNumber = "LOT-2026-AML01", ExpiryDate = DateTime.UtcNow.AddMonths(22), StockQuantity = 1500, Unit = "Viên", UnitPrice = 4200m },
                ["LOSAR-50"] = new() { DrugCode = "LOSAR-50", DrugName = "Losartan 50mg (Cozaar)", ActiveIngredient = "Losartan potassium 50mg", BatchNumber = "LOT-2026-LOS01", ExpiryDate = DateTime.UtcNow.AddMonths(20), StockQuantity = 920, Unit = "Viên", UnitPrice = 7000m },
                ["CONCOR-2.5"] = new() { DrugCode = "CONCOR-2.5", DrugName = "Concor 2.5mg (Bisoprolol)", ActiveIngredient = "Bisoprolol 2.5mg", BatchNumber = "LOT-2026-CON01", ExpiryDate = DateTime.UtcNow.AddMonths(20), StockQuantity = 780, Unit = "Viên", UnitPrice = 5500m },
                ["ROSU-10"] = new() { DrugCode = "ROSU-10", DrugName = "Crestor 10mg (Rosuvastatin)", ActiveIngredient = "Rosuvastatin 10mg", BatchNumber = "LOT-2026-ROS01", ExpiryDate = DateTime.UtcNow.AddMonths(24), StockQuantity = 740, Unit = "Viên", UnitPrice = 18000m },
                ["ATOR-20"] = new() { DrugCode = "ATOR-20", DrugName = "Atorvastatin 20mg (Lipitor)", ActiveIngredient = "Atorvastatin 20mg", BatchNumber = "LOT-2026-ATO01", ExpiryDate = DateTime.UtcNow.AddMonths(22), StockQuantity = 840, Unit = "Viên", UnitPrice = 12500m },
                ["PLAVIX-75"] = new() { DrugCode = "PLAVIX-75", DrugName = "Plavix 75mg (Clopidogrel)", ActiveIngredient = "Clopidogrel 75mg", BatchNumber = "LOT-2026-PLA01", ExpiryDate = DateTime.UtcNow.AddMonths(20), StockQuantity = 680, Unit = "Viên", UnitPrice = 22000m },
                ["ESOM-40"] = new() { DrugCode = "ESOM-40", DrugName = "Esomeprazole 40mg (Nexium)", ActiveIngredient = "Esomeprazole 40mg", BatchNumber = "LOT-2026-ESO01", ExpiryDate = DateTime.UtcNow.AddMonths(18), StockQuantity = 900, Unit = "Viên", UnitPrice = 24000m },
                ["OMEP-20"] = new() { DrugCode = "OMEP-20", DrugName = "Omeprazole 20mg", ActiveIngredient = "Omeprazole", BatchNumber = "LOT-2026-OMEP05", ExpiryDate = DateTime.UtcNow.AddMonths(20), StockQuantity = 1200, Unit = "Viên", UnitPrice = 2000m },
                ["PHOS-GEL"] = new() { DrugCode = "PHOS-GEL", DrugName = "Phosphalugel (Thuốc dạ dày chữ P)", ActiveIngredient = "Aluminium phosphate", BatchNumber = "LOT-2026-PHO01", ExpiryDate = DateTime.UtcNow.AddMonths(18), StockQuantity = 820, Unit = "Gói", UnitPrice = 5500m },
                ["MOTIL-10"] = new() { DrugCode = "MOTIL-10", DrugName = "Motilium-M 10mg (Domperidone)", ActiveIngredient = "Domperidone 10mg", BatchNumber = "LOT-2026-MOT01", ExpiryDate = DateTime.UtcNow.AddMonths(18), StockQuantity = 650, Unit = "Viên", UnitPrice = 3800m },
                ["MET-500"] = new() { DrugCode = "MET-500", DrugName = "Glucophage 500mg (Metformin)", ActiveIngredient = "Metformin 500mg", BatchNumber = "LOT-2026-MET01", ExpiryDate = DateTime.UtcNow.AddMonths(24), StockQuantity = 1800, Unit = "Viên", UnitPrice = 2500m },
                ["FEXO-180"] = new() { DrugCode = "FEXO-180", DrugName = "Telfast HD 180mg (Fexofenadine)", ActiveIngredient = "Fexofenadine 180mg", BatchNumber = "LOT-2026-FEX01", ExpiryDate = DateTime.UtcNow.AddMonths(20), StockQuantity = 580, Unit = "Viên", UnitPrice = 14500m },
                ["ACETYL-200"] = new() { DrugCode = "ACETYL-200", DrugName = "Acemuc 200mg (Acetylcysteine)", ActiveIngredient = "Acetylcysteine 200mg", BatchNumber = "LOT-2026-ACE01", ExpiryDate = DateTime.UtcNow.AddMonths(18), StockQuantity = 1100, Unit = "Gói", UnitPrice = 3200m },
                ["SYMBICORT"] = new() { DrugCode = "SYMBICORT", DrugName = "Symbicort Turbuhaler 160/4.5mcg", ActiveIngredient = "Budesonide + Formoterol", BatchNumber = "LOT-2026-SYM01", ExpiryDate = DateTime.UtcNow.AddMonths(16), StockQuantity = 95, Unit = "Ống", UnitPrice = 420000m },
                ["VENTOLIN-100"] = new() { DrugCode = "VENTOLIN-100", DrugName = "Ventolin Inhaler 100mcg", ActiveIngredient = "Salbutamol 100mcg", BatchNumber = "LOT-2026-VEN01", ExpiryDate = DateTime.UtcNow.AddMonths(16), StockQuantity = 140, Unit = "Chai", UnitPrice = 95000m },
                ["VIT-C-500"] = new() { DrugCode = "VIT-C-500", DrugName = "Vitamin C 500mg", ActiveIngredient = "Acid ascorbic 500mg", BatchNumber = "LOT-2026-VTC01", ExpiryDate = DateTime.UtcNow.AddMonths(24), StockQuantity = 3200, Unit = "Viên", UnitPrice = 1200m },
                ["FER-VIT"] = new() { DrugCode = "FER-VIT", DrugName = "Fumafer B9 (Sắt & Acid Folic)", ActiveIngredient = "Ferrous fumarate + Acid Folic", BatchNumber = "LOT-2026-FER01", ExpiryDate = DateTime.UtcNow.AddMonths(20), StockQuantity = 1400, Unit = "Viên", UnitPrice = 2200m },
                ["CALCI-D3"] = new() { DrugCode = "CALCI-D3", DrugName = "Canxi Nano D3MK7", ActiveIngredient = "Calcium + Vitamin D3 + MK7", BatchNumber = "LOT-2026-CAL01", ExpiryDate = DateTime.UtcNow.AddMonths(20), StockQuantity = 960, Unit = "Viên", UnitPrice = 4800m },
                ["SANLEIN-01"] = new() { DrugCode = "SANLEIN-01", DrugName = "Sanlein 0.1% (Nước mắt nhân tạo)", ActiveIngredient = "Sodium hyaluronate 0.1%", BatchNumber = "LOT-2026-SAN01", ExpiryDate = DateTime.UtcNow.AddMonths(18), StockQuantity = 280, Unit = "Lọ", UnitPrice = 78000m }
            }
        );

        public PharmacyController(HospitalDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        /// <summary>
        /// Lấy danh mục thuốc trong kho viện (Kèm số lô, hạn sử dụng và số lượng tồn)
        /// </summary>
        [HttpGet("inventory")]
        [Authorize(Roles = "Pharmacy,Doctor,Admin,Nurse")]
        public IActionResult GetInventory()
        {
            return Ok(_inventory.Values.OrderBy(i => i.DrugName).ToList());
        }

        /// <summary>
        /// Lấy danh sách các đơn thuốc cần cấp phát (Nhà thuốc, Bác sĩ, Y tế, Quản trị)
        /// </summary>
        [HttpGet("prescriptions")]
        [Authorize(Roles = "Pharmacy,Doctor,Admin,Nurse")]
        public async Task<IActionResult> GetPrescriptions([FromQuery] string? status = null)
        {
            var query = _dbContext.Examinations
                .Include(e => e.Patient)
                .Include(e => e.Doctor)
                .Include(e => e.PrescriptionDetails)
                .Where(e => e.PrescriptionDetails.Any())
                .AsQueryable();

            if (!string.IsNullOrWhiteSpace(status) && status != "ALL" && status != "Tất cả")
            {
                query = query.Where(e => e.PrescriptionDispenseStatus == status);
            }

            var list = await query
                .OrderByDescending(e => e.ExaminationDate)
                .Select(e => new
                {
                    PrescriptionId = e.Id,
                    ExaminationCode = e.ExaminationCode,
                    PatientId = e.PatientId,
                    PatientName = e.Patient != null ? e.Patient.FullName : "Khách vãng lai",
                    PatientCode = e.Patient != null ? e.Patient.PatientCode : "",
                    PatientGender = e.Patient != null ? e.Patient.Gender : "Nam",
                    PatientAge = e.Patient != null ? Math.Max(1, DateTime.UtcNow.Year - e.Patient.DateOfBirth.Year) : 35,
                    HealthInsuranceNumber = e.Patient != null ? e.Patient.HealthInsuranceNumber : null,
                    IdentityCardNumber = e.Patient != null ? e.Patient.IdentityCardNumber : "",
                    DoctorName = e.Doctor != null ? e.Doctor.FullName : "Bác sĩ phụ trách",
                    DepartmentName = e.DepartmentName,
                    Diagnosis = e.ICD10Name,
                    ICD10Code = e.ICD10Code,
                    PrescribedDate = e.ExaminationDate.ToString("yyyy-MM-dd HH:mm"),
                    NationalPrescriptionCode = e.NationalPrescriptionCode,
                    Status = e.PrescriptionDispenseStatus ?? "Chờ cấp phát",
                    DispensedAt = e.PrescriptionDispensedAt != null ? e.PrescriptionDispensedAt.Value.ToString("yyyy-MM-dd HH:mm") : null,
                    DispensedBy = e.PrescriptionDispensedBy,
                    DoctorAdvice = e.DietaryAdvice ?? e.Plan,
                    Items = e.PrescriptionDetails.Select(p => new
                    {
                        NationalDrugCode = p.NationalDrugCode ?? "",
                        MedicineName = p.MedicineName,
                        Unit = p.Unit,
                        Quantity = p.Quantity,
                        DosageInstruction = p.DosageInstruction,
                        UnitPrice = p.UnitPrice,
                        TotalPrice = p.Quantity * p.UnitPrice
                    }).ToList()
                })
                .ToListAsync();

            return Ok(list);
        }

        /// <summary>
        /// Cấp phát đơn thuốc tại quầy Nhà thuốc (Atomic Concurrency Control & Double Dispense Prevention)
        /// Phân quyền nghiêm ngặt: Chỉ Dược sĩ / Nhà thuốc có chứng chỉ hành nghề mới được cấp phát.
        /// Quản trị viên (Admin) không có thẩm quyền chuyên môn dược lâm sàng nên không được cấp phát.
        /// </summary>
        [HttpPost("prescriptions/{id:guid}/dispense")]
        [Authorize(Roles = "Pharmacy")]
        public async Task<IActionResult> DispensePrescription(Guid id)
        {
            if (id == Guid.Empty)
            {
                return BadRequest(new { message = "Mã đơn thuốc không hợp lệ." });
            }

            // Đồng bộ khóa hai lớp (Two-Layer Locking):
            // 1. SemaphoreSlim cho in-memory lock tại tiến trình hiện hành.
            // 2. Database Serializable Transaction cho multi-container / multi-instance deployment.
            await _dispenseLock.WaitAsync();
            Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction? dbTx = null;
            if (_dbContext.Database.IsRelational())
            {
                dbTx = await _dbContext.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);
            }

            var deductedItems = new List<(MedicineInventoryItem StockItem, int Quantity)>();

            try
            {
                var exam = await _dbContext.Examinations
                    .Include(e => e.PrescriptionDetails)
                    .Include(e => e.Patient)
                    .FirstOrDefaultAsync(e => e.Id == id);

                if (exam == null)
                {
                    if (dbTx != null) await dbTx.RollbackAsync();
                    return NotFound(new { message = $"Không tìm thấy đơn thuốc tương ứng với mã {id}." });
                }

                // 1. Kiểm tra đơn thuốc đã bị hủy hoặc thay thế bởi Bác sĩ
                if (exam.PrescriptionDispenseStatus == "Đã hủy")
                {
                    if (dbTx != null) await dbTx.RollbackAsync();
                    return BadRequest(new { message = "Đơn thuốc này đã bị hủy hoặc thay thế bởi Bác sĩ lâm sàng. Không được phép cấp phát!" });
                }

                // 2. Chống cấp phát trùng lặp (Idempotency / Double Dispense Prevention) -> Trả về HTTP 409 Conflict
                if (exam.PrescriptionDispenseStatus == "Đã cấp phát")
                {
                    if (dbTx != null) await dbTx.RollbackAsync();
                    return Conflict(new
                    {
                        message = "Đơn thuốc này đã được cấp phát trước đó! Không thể cấp phát trùng lặp.",
                        dispensedAt = exam.PrescriptionDispensedAt,
                        dispensedBy = exam.PrescriptionDispensedBy
                    });
                }

                // 3. Kiểm tra số lượng tồn kho và hạn sử dụng từng loại thuốc theo lô (Batch & Expiry check)
                foreach (var detail in exam.PrescriptionDetails)
                {
                    var matchedStock = _inventory.Values.FirstOrDefault(i =>
                        i.DrugName.Contains(detail.MedicineName, StringComparison.OrdinalIgnoreCase) ||
                        detail.MedicineName.Contains(i.DrugName, StringComparison.OrdinalIgnoreCase) ||
                        (!string.IsNullOrEmpty(detail.NationalDrugCode) && i.DrugCode.Equals(detail.NationalDrugCode, StringComparison.OrdinalIgnoreCase)));

                    if (matchedStock != null)
                    {
                        // Kiểm tra hạn sử dụng
                        if (matchedStock.ExpiryDate <= DateTime.UtcNow)
                        {
                            if (dbTx != null) await dbTx.RollbackAsync();
                            return BadRequest(new
                            {
                                message = $"Thuốc '{matchedStock.DrugName}' thuộc lô {matchedStock.BatchNumber} đã hết hạn sử dụng ({matchedStock.ExpiryDate:dd/MM/yyyy}). Không thể xuất kho!",
                                drugName = matchedStock.DrugName,
                                batchNumber = matchedStock.BatchNumber
                            });
                        }

                        // Kiểm tra tồn kho
                        if (matchedStock.StockQuantity < detail.Quantity)
                        {
                            if (dbTx != null) await dbTx.RollbackAsync();
                            return BadRequest(new
                            {
                                message = $"Thuốc '{matchedStock.DrugName}' không đủ tồn kho để cấp phát (Tồn kho: {matchedStock.StockQuantity}, Cần: {detail.Quantity}).",
                                drugName = matchedStock.DrugName,
                                availableStock = matchedStock.StockQuantity,
                                requiredQuantity = detail.Quantity
                            });
                        }
                    }
                }

                // 4. Trừ tồn kho dược an toàn (có cơ chế rollback nếu xảy ra lỗi ghi DB)
                foreach (var detail in exam.PrescriptionDetails)
                {
                    var matchedStock = _inventory.Values.FirstOrDefault(i =>
                        i.DrugName.Contains(detail.MedicineName, StringComparison.OrdinalIgnoreCase) ||
                        detail.MedicineName.Contains(i.DrugName, StringComparison.OrdinalIgnoreCase) ||
                        (!string.IsNullOrEmpty(detail.NationalDrugCode) && i.DrugCode.Equals(detail.NationalDrugCode, StringComparison.OrdinalIgnoreCase)));

                    if (matchedStock != null)
                    {
                        matchedStock.StockQuantity -= detail.Quantity;
                        deductedItems.Add((matchedStock, detail.Quantity));
                    }
                }

                // 5. Cập nhật trạng thái cấp phát
                var currentUserName = User.FindFirstValue(ClaimTypes.Name) ?? "Nhà thuốc (D-Medical)";

                exam.PrescriptionDispenseStatus = "Đã cấp phát";
                exam.PrescriptionDispensedAt = DateTime.UtcNow;
                exam.PrescriptionDispensedBy = currentUserName;

                await _dbContext.SaveChangesAsync();

                if (dbTx != null)
                {
                    await dbTx.CommitAsync();
                }

                return Ok(new
                {
                    success = true,
                    message = "Cấp phát thuốc thành công và đã xuất kho an toàn.",
                    prescriptionId = exam.Id,
                    examinationCode = exam.ExaminationCode,
                    patientName = exam.Patient?.FullName,
                    dispensedAt = exam.PrescriptionDispensedAt,
                    dispensedBy = exam.PrescriptionDispensedBy
                });
            }
            catch (Exception ex)
            {
                // Hoàn lại tồn kho nếu quá trình lưu DB thất bại
                foreach (var (stockItem, qty) in deductedItems)
                {
                    stockItem.StockQuantity += qty;
                }

                if (dbTx != null)
                {
                    await dbTx.RollbackAsync();
                }

                Console.WriteLine($"[Pharmacy Dispense Error]: {ex.Message}");
                throw;
            }
            finally
            {
                _dispenseLock.Release();
            }
        }

        /// <summary>
        /// Bác sĩ lâm sàng hủy đơn thuốc (Ngăn chặn nhà thuốc cấp phát đơn lỗi).
        /// Thẩm quyền chuyên môn thuộc về Bác sĩ kê đơn.
        /// </summary>
        [HttpPost("prescriptions/{id:guid}/cancel")]
        [Authorize(Roles = "Doctor")]
        public async Task<IActionResult> CancelPrescription(Guid id, [FromQuery] string? reason = null)
        {
            if (id == Guid.Empty)
            {
                return BadRequest(new { message = "Mã đơn thuốc không hợp lệ." });
            }

            var exam = await _dbContext.Examinations.FirstOrDefaultAsync(e => e.Id == id);
            if (exam == null)
            {
                return NotFound(new { message = $"Không tìm thấy đơn thuốc với mã {id}." });
            }

            if (System.Security.Claims.ClaimTypes.NameIdentifier != null &&
                Guid.TryParse(User.FindFirstValue(System.Security.Claims.ClaimTypes.NameIdentifier), out var callerDocId) &&
                callerDocId != Guid.Empty &&
                exam.DoctorId != callerDocId)
            {
                var isLinkedStaff = await _dbContext.StaffProfiles
                    .AsNoTracking()
                    .AnyAsync(s => s.Id == exam.DoctorId && s.UserId == callerDocId);
                if (!isLinkedStaff)
                {
                    return Forbid();
                }
            }

            if (exam.PrescriptionDispenseStatus == "Đã cấp phát")
            {
                return BadRequest(new { message = "Đơn thuốc đã được Nhà thuốc cấp phát và xuất kho, không thể hủy!" });
            }

            exam.PrescriptionDispenseStatus = "Đã hủy";
            await _dbContext.SaveChangesAsync();

            return Ok(new
            {
                success = true,
                message = "Đã hủy đơn thuốc thành công.",
                prescriptionId = id,
                cancelReason = reason ?? "Bác sĩ lâm sàng điều chỉnh phác đồ hoặc thay thế đơn thuốc"
            });
        }
    }
}
