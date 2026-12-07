# 05 — PHÂN TÍCH NGUYÊN NHÂN GỐC TEST THẤT BẠI (VÒNG 2B)

> **Tuân thủ nguyên tắc Vòng 2B:** Không chỉnh sửa assertion trong test nghiệp vụ hoặc mã nguồn ứng dụng để ép test đạt PASS. Dưới đây là kết quả phân tích gốc đối với trường hợp FAIL thực tế ghi nhận được.

---

## 1. Trường hợp FAIL không sửa trong Vòng 2B (`Unit/InMemory Baseline — 1/110 FAIL`)

- **Tên test:** `HospitalAI.Tests.ClinicalAndBusinessLogicTests.Appointments_CheckInWithQr_ShouldUpdateStatusToCompletedInSql`
- **Bằng chứng log:** [round2b_unit_inmemory_console.txt](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/evidence/round2b_unit_inmemory_console.txt#L83-106) | [round2b_unit_inmemory.trx](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/evidence/round2b_unit_inmemory.trx)
- **Thông báo lỗi thực tế:**
  ```text
  Assert.IsType() Failure: Value is not the exact type
  Expected: typeof(Microsoft.AspNetCore.Mvc.OkObjectResult)
  Actual:   typeof(Microsoft.AspNetCore.Mvc.BadRequestObjectResult)
  at HospitalAI.Tests.ClinicalAndBusinessLogicTests.Appointments_CheckInWithQr_ShouldUpdateStatusToCompletedInSql()
     in D:\DATN\Hospital_AI\tests\HospitalAI.Tests\ClinicalAndBusinessLogicTests.cs:line 583
  ```

### Phân tích nguyên nhân gốc (Root Cause)
1. **Dữ liệu đầu vào của bài test (`ClinicalAndBusinessLogicTests.cs#L567`):**
   - Bài test tạo `Appointment` với ngày hẹn lấy theo **UTC**:
     `AppointmentDate = DateTime.UtcNow.Date.AddHours(9)`
   - Thời điểm thực thi Vòng 2B.1 là **`2026-11-26 00:03:31 +07:00`** (tương ứng **`2026-11-25 17:03:31 UTC`**).
   - Vì vậy `dbApt.AppointmentDate` bị gán ngày **`2026-11-25`**.
2. **Logic kiểm tra ngày trong `AppointmentsController.CheckInWithQr` (`AppointmentsController.cs#L1233-1248`):**
   - Controller quy đổi thời điểm hiện tại sang múi giờ Việt Nam (`Asia/Ho_Chi_Minh`, `UTC+7`) qua `GetVietnamNow()`:
     `todayVn = vnNow.Date` = **`2026-11-26`**.
   - Tại dòng `#L1245`: `if (aptDate.Date < todayVn)` (`2026-11-25 < 2026-11-26`) đúng -> Controller trả về `HTTP 400 BadRequestObjectResult` với thông điệp *"Lịch hẹn ngày 2026-11-25 đã quá hạn tiếp nhận (hết ngày khám)..."*.
3. **Kết luận tính chất lỗi:**
   - Đây là **lỗi lệch múi giờ (Timezone Flakiness) trong chính bài test (`TEST-TZ-01`)** kết hợp với việc một số chỗ trong hệ thống vẫn lưu `AppointmentDate` không chuẩn hóa múi giờ Việt Nam (`DateTime.UtcNow.Date` vs `GetVietnamNow().Date`).
   - Bài test này **chắc chắn FAIL trong khoảng từ `00:00` đến `06:59` sáng theo giờ Việt Nam**, và chỉ ngẫu nhiên PASS nếu chạy từ `07:00` đến `23:59` giờ Việt Nam. Đây cũng là nguyên nhân các log cũ chạy ban ngày (`19:10` ngày `22/11`) báo `PASS` mà không phát hiện ra lỗi tiềm ẩn này.
4. **Hành động tại Vòng 2B:** Giữ nguyên FAIL trong kết quả Baseline; bổ sung mã **`TEST-TZ-01`** vào Ma trận Khắc phục ([06_UPDATED_REMEDIATION_MATRIX.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/06_UPDATED_REMEDIATION_MATRIX.md)) để sửa ở giai đoạn tiếp theo (dùng ngày theo `GetVietnamNow().Date` và kiểm tra nhất quán chuẩn lưu ngày khám UTC vs VN).

---

## 2. Lỗi trung gian phát hiện & đã xử lý bên trong Mã Guard `FIX-02` (Vòng 2B.2 -> 2B.3)

- **Biểu hiện trong lần chạy nháp đầu của `RealSqlServerValidationTests` (`task-10791`):**
  - `TestAdoNetSpGetAppLock_InsideEfCoreTransaction` báo `System.InvalidOperationException: ExecuteReader requires the command to have a transaction when the connection assigned to the command is in a pending local transaction.` tại `IsolatedSqlTestConnectionGuard.cs`.
- **Nguyên nhân:** Test này bắt đầu EF Core `BeginTransactionAsync` trước khi gọi `IsolatedSqlTestConnectionGuard.VerifyConnectedTargetBeforeWrite(connection)`, trong khi phiên bản đầu tiên của guard tạo `SqlCommand` kiểm tra `DB_NAME()` mà chưa truyền `DbTransaction` hiện hành của connection.
- **Cách xử lý hợp lệ trong phạm vi `FIX-02`:** Mở rộng chữ ký `VerifyConnectedTargetBeforeWrite(DbConnection connection, DbTransaction? transaction = null)` trong `IsolatedSqlTestConnectionGuard.cs` và truyền `dbContext.Database.CurrentTransaction?.GetDbTransaction()` từ `RealSqlServerValidationTests.cs` (không đụng bất kỳ assertion nghiệp vụ hay code sản phẩm nào). Sau khi sửa, chạy lại `RealSqlServerValidationTests` đạt **5/5 PASS**.
