# 02 — KẾT QUẢ BASELINE UNIT / INMEMORY / SECURITY / KIOSK (VÒNG 2B.1)

> **Lệnh chạy chính thức:**
> ```powershell
> $env:DATA_DIR = "$env:TEMP\hospitalai_r2b_unit_<timestamp>"
> dotnet test tests/HospitalAI.Tests/HospitalAI.Tests.csproj --no-build --filter "FullyQualifiedName!~RealSqlServerValidationTests" --results-directory D:\DATN\Hospital_AI\docs\thesis-audit\round-2b\evidence --logger "trx;LogFileName=round2b_unit_inmemory.trx" --logger "console;verbosity=normal" -- xUnit.ParallelizeTestCollections=false
> ```
> **Bằng chứng lưu trữ:** [round2b_unit_inmemory_console.txt](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/evidence/round2b_unit_inmemory_console.txt) | [round2b_unit_inmemory.trx](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/evidence/round2b_unit_inmemory.trx)

---

## 1. Kiểm kê Trước Thực thi (`IV.1` – `IV.5`)

- **Test Discovery (`--list-tests --filter "FullyQualifiedName!~RealSqlServerValidationTests"`):** Khám phá đúng **110 test cases** (trùng khớp con số 110 ước tính trước đó; trước khi thêm `SqlTestIsolationGuardTests.cs` của `FIX-02`).
- **Tách biệt tĩnh & kiểm tra tác động phụ:**
  - Tất cả 8 lớp kiểm thử trong phạm vi dùng `UseInMemoryDatabase(...)` hoặc RAM/Reflection; không có `UseSqlServer`, không gọi HTTP ra Internet (`VNPayService` chỉ tạo URL kiểm tra chuỗi, không gửi request).
  - Các test gọi `QueueService`, `AppointmentsController`, `FcmNotificationService` có ghi `appointments_data.json`, `time_slots_quota.json`, `queue_priority_audit.json` vào biến `DATA_DIR` -> Đã cô lập vào `%TEMP%\hospitalai_r2b_unit_20261126_000331` (ghi tổng 3 tệp JSON: `appointments_data.json` `12.544 B`, `queue_priority_audit.json` `8.417 B`, `time_slots_quota.json` `2.532 B`, sau đó đã dọn sạch).
  - Tham số `-- xUnit.ParallelizeTestCollections=false` tắt chạy song song giữa các collection để tránh xung đột các biến tĩnh (`PharmacyController._inventory`, `AppointmentsController._cachedAppointments`, `Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", ...)` trong `SecurityHardeningRegressionTests`).

---

## 2. Kết quả Thực thi Nhóm 110 Test Baseline (Tại Commit `590edb2`)

| Chỉ số TRX (`round2b_unit_inmemory.trx`) | Giá trị thực tế |
|---|---|
| **Thời điểm bắt đầu -> kết thúc** | `2026-11-26T00:03:31.9441596+07:00` -> `2026-11-26T00:03:40.6771967+07:00` |
| **Total (Executed)** | **110** |
| **Passed** | **109** |
| **Failed** | **1** |
| **Skipped (NotExecuted)** | **0** |
| **Duration** | **8.7201 giây** |

### Chi tiết theo từng lớp kiểm thử

| Lớp kiểm thử | Số lượng | Passed | Failed | Skipped | Ghi chú (`round2b_unit_inmemory.trx`) |
|---|---:|---:|---:|---:|---|
| `PatientValidationTests` | 9 | 9 | 0 | 0 | DataAnnotations CCCD, SĐT, Họ tên. |
| `RbacRolePolicyTests` | 29 | 29 | 0 | 0 | Chính sách role In-Memory/Claim helpers. |
| `QrCodeParserAndValidationTests` | 9 | 9 | 0 | 0 | Parse `MEDQR\|...` và JSON Exam Pass. |
| `KioskWorkflowTests` | 7 | 7 | 0 | 0 | CCCD parse, board PII mask, walk-in prepay, CLS return. |
| `QueueConcurrencyAndIdempotencyTests` | 8 | 8 | 0 | 0 | Ghi & đọc kiểm chứng `queue_priority_audit.json` trong `DATA_DIR` cô lập. |
| `SecurityHardeningRegressionTests` | 16 | 16 | 0 | 0 | Backdoor pass, OTP lockout, CCCD takeover, IDOR, Open Redirect, HMAC verify, `ClinicalGuardrails`. |
| `TrueConcurrencyStressTests` | 10 | 10 | 0 | 0 | `Task.WhenAll` contention InMemory, Luật KCB 2023, Admin billing block. |
| `ClinicalAndBusinessLogicTests` | 22 | **21** | **1** | 0 | **FAIL 1 bài:** `Appointments_CheckInWithQr_ShouldUpdateStatusToCompletedInSql` (xem chi tiết tại [05_FAILED_TEST_ROOT_CAUSE.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/05_FAILED_TEST_ROOT_CAUSE.md)). |
| **Tổng cộng Baseline 590edb2** | **110** | **109** | **1** | **0** | Không sửa assertion hay business code để ép PASS. |

---

## 3. Kết quả Kiểm thử Đơn vị Bổ sung cho Guard `FIX-02` (`SqlTestIsolationGuardTests`)

Sau khi triển khai `FIX-02`, lớp test mới [SqlTestIsolationGuardTests.cs](file:///d:/DATN/Hospital_AI/tests/HospitalAI.Tests/SqlTestIsolationGuardTests.cs) được chạy tách biệt (không mở bất kỳ kết nối SQL Server nào):

- **Bằng chứng:** [round2b_fix02_guard_console.txt](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/evidence/round2b_fix02_guard_console.txt) | [round2b_fix02_guard.trx](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/evidence/round2b_fix02_guard.trx)
- **Kết quả:** **Total: 16 | Passed: 16 | Failed: 0 | Skipped: 0 | Duration: 0.7144s** (`2026-11-26T00:09:36` -> `00:09:37`).
- Xác nhận từ chối fail-closed đối với: thiếu biến `HOSPITALAI_TEST_SQL_CONN`, chuỗi rỗng/lỗi cú pháp, `.\SQLEXPRESS`, `localhost\SQLEXPRESS`, `HospitalAI_DB`, `.\SQLEXPRESS01` trỏ `master`/`HospitalAI_DB`, `localhost\SQLEXPRESS01`, cấu hình `AttachDbFilename`, và metadata thực tế sau kết nối lệch `SQLEXPRESS01` / `HospitalAI_TestDB`.

---

## 4. Giới hạn của Bộ Unit/InMemory Hiện tại

1. Không dùng cơ sở dữ liệu quan hệ nên EF Core InMemory bỏ qua Transaction `IsolationLevel.Serializable`, khóa `sp_getapplock`, Foreign Key `DeleteBehavior.Restrict` và Unique Index.
2. `ClinicalAndBusinessLogicTests` chia sẻ chung từ điển tĩnh `PharmacyController._inventory` trong suốt tiến trình test (có thể bị lệch tồn kho nếu thêm nhiều test trừ kho liên tiếp).
3. Chưa bao gồm build/test giao diện React (`src/web-admin`) hay Flutter (`src/mobile-patient/test/widget_test.dart`).
