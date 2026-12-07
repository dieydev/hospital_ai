# 03 — CHI TIẾT THAY ĐỔI & GIT DIFF CÔ LẬP KIỂM THỬ SQL (`FIX-02`)

> **Phạm vi sửa đổi:** Chỉ trong `tests/HospitalAI.Tests/` (`0` tệp nghiệp vụ, `0` cấu hình SQL/Docker bị chỉnh sửa).  
> **Bằng chứng đối chiếu:** [fix02_RealSqlServerValidationTests.patch](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/evidence/fix02_RealSqlServerValidationTests.patch) | [round2b_fail_closed_probe_console.txt](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/evidence/round2b_fail_closed_probe_console.txt)

---

## 1. Xác minh Đường dẫn & Trạng thái Git Tracking (`V`)

- Đường dẫn kiểm tra trước đó từ phía ngoài là `tests/RealSqlServerValidationTests.cs` -> **không tồn tại**.
- Đường dẫn chính xác đang được track trên GitHub (`branch audit/post-second-audit-hardening`, commit `590edb2`) là:
  - **`tests/HospitalAI.Tests/RealSqlServerValidationTests.cs`** (xác minh qua `git ls-files tests/`).

---

## 2. Danh sách Tệp & Đối chiếu 11 Yêu cầu của `FIX-02`

| Yêu cầu `FIX-02` | Cách triển khai thực tế | Vị trí mã nguồn |
|---|---|---|
| 1. Loại bỏ `WorkingConn` hardcoded | Xóa hoàn toàn hằng số `WorkingConn` trỏ `.\SQLEXPRESS;Database=HospitalAI_DB`. | `RealSqlServerValidationTests.cs` |
| 2. Đọc từ `HOSPITALAI_TEST_SQL_CONN` | Hàm `ResolveAndValidate()` đọc `Environment.GetEnvironmentVariable("HOSPITALAI_TEST_SQL_CONN")`. | `IsolatedSqlTestConnectionGuard.cs` |
| 3. Không fallback về `HospitalAI_DB` | Tuyệt đối không có fallback; thiếu biến là ném `InvalidOperationException` ngay. | `IsolatedSqlTestConnectionGuard.cs` |
| 4. Thiết lập fail-closed | Đã kiểm chứng thực nghiệm chạy thiếu biến env -> thất bại ngay tại dòng `ResolveAndValidate` trước mọi kết nối SQL (`round2b_fail_closed_probe_console.txt`). | `IsolatedSqlTestConnectionGuard.cs`, `SqlTestIsolationGuardTests.cs` |
| 5 & 6. Parse `SqlConnectionStringBuilder`, chỉ cho `.\SQLEXPRESS01` & `HospitalAI_TestDB` | Kiểm tra `AttachDBFilename` rỗng, `DataSource` khớp chính xác `.\SQLEXPRESS01` và `InitialCatalog` khớp chính xác `HospitalAI_TestDB` trước khi `new SqlConnection(...)`. | `IsolatedSqlTestConnectionGuard.cs` |
| 7. Kiểm tra lại sau khi mở kết nối, trước mọi thao tác ghi | `VerifyConnectedTargetBeforeWrite(DbConnection, DbTransaction?)` thực thi `SELECT SERVERPROPERTY('InstanceName'), DB_NAME()` ngay sau khi mở kết nối (hỗ trợ cả bên trong EF transaction). | `IsolatedSqlTestConnectionGuard.cs`, `RealSqlServerValidationTests.cs` |
| 8. Kiểm tra cấu hình kết nối 2 tiến trình con | Test `MultiProcess` gán `psi1` & `psi2` `ConnectionStrings__DefaultConnection = IsolatedSqlTestConnectionGuard.ResolveAndValidate(connStr)` (chặn hoàn toàn việc rớt về DB khác). | `RealSqlServerValidationTests.cs` |
| 9. Cô lập `DATA_DIR` từng tiến trình | Tạo 2 thư mục `%TEMP%` riêng biệt (`hospitalai_child_alpha_<guid>` và `hospitalai_child_beta_<guid>`), xác nhận khác nhau, gắn `psi1.Environment["DATA_DIR"]` và `psi2.Environment["DATA_DIR"]`, dọn sạch trong `finally`. | `RealSqlServerValidationTests.cs` |
| 10. Kiểm thử chống kết nối nhầm | Thêm lớp mới `SqlTestIsolationGuardTests.cs` (16 trường hợp unit test không kết nối SQL thật). | `SqlTestIsolationGuardTests.cs` |
| 11. Không đổi mục đích & tiêu chí test nghiệp vụ | Giữ nguyên 5 bài test và toàn bộ assertion nghiệp vụ; chỉ bổ sung tạo dữ liệu tổng hợp dự phòng (Dept/Staff/User) trong Test 4 để chạy được trên DB trống. | `RealSqlServerValidationTests.cs` |

---

## 3. Git Diff (`tests/HospitalAI.Tests/RealSqlServerValidationTests.cs`) & Giải thích

**`git diff --stat`:**
```text
 tests/HospitalAI.Tests/RealSqlServerValidationTests.cs | 217 +++++++++++----------
 1 file changed, 110 insertions(+), 107 deletions(-)
```
*(Cùng 2 tệp mới chưa track trong `tests/HospitalAI.Tests/`: `IsolatedSqlTestConnectionGuard.cs` và `SqlTestIsolationGuardTests.cs`.)*

### Giải thích từng nhóm thay đổi (`fix02_RealSqlServerValidationTests.patch`)

1. **Thay `WorkingConn` và bỏ `EnsureSchemaAligned()` trong Constructor (`-9..+91`):**
   - Xóa `private const string WorkingConn = "Server=localhost\\SQLEXPRESS;Database=HospitalAI_DB;...";` và bỏ `catch { }` nuốt lỗi trong constructor.
   - Thêm `EnsureIsolatedSchemaReady()`: gọi `IsolatedSqlTestConnectionGuard.ResolveAndValidate()`, mở kết nối xác minh `VerifyConnectedTargetBeforeWrite`, sau đó mới chạy `schemaContext.Database.EnsureCreated()` + `DataSeeder.EnsureSchemaUpdatedAsync(schemaContext)` một lần duy nhất cho phiên test.
2. **Bảo vệ cả bên trong Transaction đang mở (`Test 1` & `Test 2`, `OpenVerifiedSqlConnection`):**
   - Truyền `dbContext.Database.CurrentTransaction?.GetDbTransaction()` cho `VerifyConnectedTargetBeforeWrite` để câu lệnh kiểm tra `SERVERPROPERTY('InstanceName'), DB_NAME()` chạy hợp lệ bên trong `IsolationLevel.Serializable`.
3. **Bỏ `ALTER TABLE` hardcoded trong `Test 3` & `Test 5`:**
   - Thay thế các đoạn mở `SqlConnection(WorkingConn)` chạy `ALTER TABLE` trực tiếp bằng `EnsureIsolatedSchemaReady()`.
4. **Cập nhật `Test 4` (`MultiProcess_...`) hỗ trợ DB cô lập trống & tách `DATA_DIR`:**
   - Thêm đoạn tạo synthetic `Department`, `User`, `StaffProfile` nếu `HospitalAI_TestDB` chưa có bản ghi nào (tránh `NullReferenceException` trên DB sạch, không dùng dữ liệu bệnh nhân thật).
   - Tạo 2 thư mục `%TEMP%` độc lập cho `psi1` (`5110`) và `psi2` (`5111`), truyền qua `DATA_DIR` và truyền `ConnectionStrings__DefaultConnection` đã qua `ResolveAndValidate`.
   - Khối `finally` bổ sung `WaitForExit(5000)` sau `Kill(true)` và xóa 2 thư mục tạm.

### Thử nghiệm Fail-Closed thực tế (khi không đặt `HOSPITALAI_TEST_SQL_CONN`)
- Chạy `TestAdoNetSpGetAppLock_InsideEfCoreTransaction` khi đã xóa biến môi trường `HOSPITALAI_TEST_SQL_CONN` -> kết thúc sau `276 ms` với `System.InvalidOperationException: Thiếu biến môi trường 'HOSPITALAI_TEST_SQL_CONN'. Bộ kiểm thử từ chối chạy theo cơ chế fail-closed để bảo vệ cơ sở dữ liệu làm việc.` (Bằng chứng: [round2b_fail_closed_probe_console.txt](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/evidence/round2b_fail_closed_probe_console.txt)).
