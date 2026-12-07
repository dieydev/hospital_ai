# 00 — BÁO CÁO TỔNG HỢP NGHIỆM THU VÒNG 2B (EXECUTIVE SUMMARY)

> **Phạm vi:** Thực thi **Nhóm 0 — Thiết lập môi trường kiểm thử cô lập, thực hiện `FIX-02` và xác lập Baseline Unit/InMemory & SQL Server** (`Vòng 2B.1`, `2B.2`, `2B.3`).  
> **Trạng thái nghiệm thu:** Đạt toàn bộ điều kiện mục XI — có log console & TRX đầy đủ, bảo vệ nguyên vẹn `HospitalAI_DB` trên `.\SQLEXPRESS`, không chỉnh sửa mã nguồn nghiệp vụ và không commit/push.

---

## 1. Bàn giao Chuẩn Quy trình GitHub (10 Hạng mục Bắt buộc)

| Hạng mục | Giá trị xác minh thực tế |
|---|---|
| **1. Branch hiện tại** | `audit/post-second-audit-hardening` |
| **2. Commit SHA baseline** | `590edb20fd20a48fcd332f48b90b168b51b7d556` (`590edb2`) |
| **3. Git status (Trước -> Sau)** | **Trước Vòng 2B:** `?? docs/thesis-audit/` (mã nguồn sạch).<br>**Sau Vòng 2B:** `M tests/HospitalAI.Tests/RealSqlServerValidationTests.cs` + untracked `docs/thesis-audit/` (có thêm `round-2b/`), `tests/HospitalAI.Tests/IsolatedSqlTestConnectionGuard.cs`, `tests/HospitalAI.Tests/SqlTestIsolationGuardTests.cs`. |
| **4. Danh sách tệp đã chỉnh sửa / thêm mới** | - **Sửa (1 tệp kiểm thử):** `tests/HospitalAI.Tests/RealSqlServerValidationTests.cs`<br>- **Thêm mới (2 tệp kiểm thử):** `tests/HospitalAI.Tests/IsolatedSqlTestConnectionGuard.cs`, `tests/HospitalAI.Tests/SqlTestIsolationGuardTests.cs`<br>- **Thêm mới (Tài liệu & Bằng chứng Vòng 2B):** `docs/thesis-audit/round-2b/*.md` (8 tệp) và `docs/thesis-audit/round-2b/evidence/*` (8 tệp log/TRX/patch).<br>- **Mã nguồn nghiệp vụ / Frontend / Mobile / SQL Script gốc / Word:** **`0` tệp bị sửa.** |
| **5. `git diff --stat`** | `tests/HospitalAI.Tests/RealSqlServerValidationTests.cs \| 217 +++++++++++----------` (`1 file changed, 110 insertions(+), 107 deletions(-)`). |
| **6. Nội dung thay đổi và lý do** | Triển khai **`FIX-02`**: Xóa bỏ hằng số `WorkingConn` trỏ cứng vào `.\SQLEXPRESS -> HospitalAI_DB`; đọc bắt buộc từ `HOSPITALAI_TEST_SQL_CONN` theo cơ chế fail-closed; kiểm tra bằng `SqlConnectionStringBuilder` trước kết nối và xác minh `SERVERPROPERTY('InstanceName')`/`DB_NAME()` sau kết nối để chỉ cho phép `.\SQLEXPRESS01` & `HospitalAI_TestDB`; truyền cấu hình kiểm tra và cô lập `DATA_DIR` riêng cho 2 tiến trình con trong bài test đa tiến trình; bổ sung 16 unit test bảo vệ guard `FIX-02`. |
| **7. Danh sách kiểm thử thực tế đã chạy** | 1) **Unit/InMemory Baseline (`590edb2`, trước khi thêm guard mới):** `110` cases -> **`109 Passed, 1 Failed, 0 Skipped` (`8.7201s`)**.<br>2) **Guard `FIX-02` (`SqlTestIsolationGuardTests`, 0 DB connection):** `16` cases -> **`16 Passed, 0 Failed, 0 Skipped` (`0.7144s`)**.<br>3) **Thử nghiệm Fail-Closed (`RealSqlServerValidationTests` khi thiếu env):** `1` case -> bị chặn ngay lập tức (`InvalidOperationException`, `276 ms`).<br>4) **SQL Server Cô lập (`RealSqlServerValidationTests` trên `.\SQLEXPRESS01 -> HospitalAI_TestDB`):** `5` cases -> **`5 Passed, 0 Failed, 0 Skipped` (`6.1650s`)**. |
| **8. Các thay đổi chưa đồng bộ lên GitHub** | Toàn bộ thay đổi của Vòng 1 & Vòng 2B hiện chỉ ở working tree cục bộ (`docs/thesis-audit/`, `docs/thesis-audit/round-2b/`, `IsolatedSqlTestConnectionGuard.cs`, `SqlTestIsolationGuardTests.cs`, sửa đổi `RealSqlServerValidationTests.cs`), **chưa commit và chưa push lên `origin`**. |
| **9. Đường dẫn tương đối tệp bằng chứng** | - `docs/thesis-audit/round-2b/evidence/round2b_unit_inmemory_console.txt`<br>- `docs/thesis-audit/round-2b/evidence/round2b_unit_inmemory.trx`<br>- `docs/thesis-audit/round-2b/evidence/round2b_fix02_guard_console.txt`<br>- `docs/thesis-audit/round-2b/evidence/round2b_fix02_guard.trx`<br>- `docs/thesis-audit/round-2b/evidence/round2b_fail_closed_probe_console.txt`<br>- `docs/thesis-audit/round-2b/evidence/round2b_sqlserver_console.txt`<br>- `docs/thesis-audit/round-2b/evidence/round2b_sqlserver.trx`<br>- `docs/thesis-audit/round-2b/evidence/fix02_RealSqlServerValidationTests.patch`<br>- `docs/thesis-audit/round-2b/00_ROUND_2B_EXECUTIVE_SUMMARY.md` .. `07_NEXT_PHASE_APPROVAL_REQUEST.md` |
| **10. Phân biệt Baseline vs Working Tree** | - **Baseline `590edb2` (không sửa code):** Đã đo bằng lượt chạy 110 test Unit/InMemory trước `FIX-02` (`109/110 Passed`, `1 Failed`: `Appointments_CheckInWithQr_ShouldUpdateStatusToCompletedInSql` do lỗi lệch múi giờ UTC vs `UTC+7` lúc 00:03 AM).<br>- **Working Tree sau `FIX-02`:** Chỉ mở rộng lớp cô lập SQL Server trong `tests/HospitalAI.Tests/` (`16/16 Guard Passed`, `5/5 SQL Server Passed` trên `HospitalAI_TestDB`). Mã nguồn ứng dụng tại `src/` vẫn nguyên bản 100% của commit `590edb2`. |

---

## 2. Danh sách Lệnh Thực sự Đã Chạy trong Vòng 2B

1. **Kiểm tra trước test (`Vòng 2B.1` — git, SDK, đường dẫn test, snapshot `HospitalAI_DB` BEFORE, kiểm tra `.\SQLEXPRESS01`):**
   - `git branch --show-current; git rev-parse HEAD; git status --short; dotnet --version; git ls-files tests/`
   - `dotnet test tests/HospitalAI.Tests/HospitalAI.Tests.csproj --list-tests --filter "FullyQualifiedName!~RealSqlServerValidationTests" --verbosity quiet` (kết quả: `110` tests)
   - `sqlcmd -S '.\SQLEXPRESS' -E -d HospitalAI_DB -Q "..."` (chỉ đọc metadata & `ApproxRows` BEFORE)
   - `sqlcmd -S '.\SQLEXPRESS01' -E -Q "SELECT @@SERVERNAME, SERVERPROPERTY('InstanceName'); SELECT name FROM sys.databases;"` (`HospitalAI_TestDB` chưa tồn tại)
2. **Chạy nhóm 110 test Unit/InMemory cô lập `DATA_DIR` (`Vòng 2B.1`):**
   - `dotnet test tests/HospitalAI.Tests/HospitalAI.Tests.csproj --no-build --filter "FullyQualifiedName!~RealSqlServerValidationTests" --results-directory D:\DATN\Hospital_AI\docs\thesis-audit\round-2b\evidence --logger "trx;LogFileName=round2b_unit_inmemory.trx" --logger "console;verbosity=normal" -- xUnit.ParallelizeTestCollections=false`
3. **Biên dịch & kiểm thử Guard `FIX-02` + Fail-closed probe + Tạo `HospitalAI_TestDB` (`Vòng 2B.2` & `2B.3`):**
   - `dotnet build src/backend/services/HospitalAI.QueueService/HospitalAI.QueueService.csproj -c Debug --nologo -v quiet` (`0 Warning, 0 Error`)
   - `sqlcmd -S '.\SQLEXPRESS01' -E -Q "CREATE DATABASE [HospitalAI_TestDB];"`
   - `dotnet build tests/HospitalAI.Tests/HospitalAI.Tests.csproj -c Debug --nologo -v quiet` (`0 Warning, 0 Error`)
   - `dotnet test tests/HospitalAI.Tests/HospitalAI.Tests.csproj --no-build --filter "FullyQualifiedName~SqlTestIsolationGuardTests" ...` (`16/16 Passed`)
   - `dotnet test tests/HospitalAI.Tests/HospitalAI.Tests.csproj --no-build --filter "FullyQualifiedName~RealSqlServerValidationTests.TestAdoNetSpGetAppLock_InsideEfCoreTransaction"` (khi unset `HOSPITALAI_TEST_SQL_CONN` -> chặn fail-closed sau `276 ms`)
4. **Chạy 5 test SQL Server trên `HospitalAI_TestDB` & đối chiếu AFTER snapshot (`Vòng 2B.3`):**
   - `dotnet test tests/HospitalAI.Tests/HospitalAI.Tests.csproj --no-build --filter "FullyQualifiedName~RealSqlServerValidationTests" --results-directory D:\DATN\Hospital_AI\docs\thesis-audit\round-2b\evidence --logger "trx;LogFileName=round2b_sqlserver.trx" --logger "console;verbosity=detailed" -- xUnit.ParallelizeTestCollections=false` (với `$env:HOSPITALAI_TEST_SQL_CONN` trỏ `.\SQLEXPRESS01;Database=HospitalAI_TestDB` và `$env:DATA_DIR` cô lập)
   - `sqlcmd` kiểm tra metadata `HospitalAI_TestDB` (`25` bảng, `25 PK`, `33 FK`, `169 Unique Index`) & AFTER snapshot `HospitalAI_DB` trên `.\SQLEXPRESS` (`23` bảng, khớp `100%` với BEFORE) + kiểm tra `Listening_5110_5111_Count=0`.

---

## 3. Blocker, Cảnh báo Bảo mật GitHub & Những Phần Chưa Kiểm chứng

- **Cảnh báo An toàn GitHub Public (`VIII` — cần quyết định ở Vòng 2C):**
  - `HEAD` (`590edb2`) để trống secret trong 5 `appsettings.json`, nhưng **`docker-compose.yml#L202` còn mật khẩu MongoDB gán trực tiếp**; và lịch sử commit cũ trên repo Public (`9198aa3`, `f46d90c`, `2415f5e`) từng chứa chuỗi kết nối/mật khẩu/`HashSecret`/secret Kiosk không phải placeholder (`AIzaSy...` key thật = `0`, `.pem/.env` trong Git history = `0`, nhưng `docs/hospital-key.pem` vẫn nằm cục bộ trong `docs/`). Cần thu hồi/đổi mới mật khẩu & secret cũ và xử lý `docker-compose.yml#L202`.
- **Phát hiện Blocker/Test FAIL trung thực (`05_FAILED_TEST_ROOT_CAUSE.md`):**
  - `Appointments_CheckInWithQr_ShouldUpdateStatusToCompletedInSql` FAIL do lỗi múi giờ (`DateTime.UtcNow.Date` của test so với `GetVietnamNow().Date` của API lúc `00:03 AM +07:00`).
- **Những phần chưa kiểm chứng trong Vòng 2B (ngoài phạm vi Nhóm 0):**
  - Docker Compose 8 container, MongoDB runtime, Gateway YARP `:5000`, React `vite build`, 4 kịch bản Node.js/Puppeteer, JMeter load test, và Flutter `flutter analyze`/`widget_test.dart` chưa được chạy trong Vòng 2B.
  - Chưa chạy lại gộp chung 1 lượt cả 131 test (`110 + 16 + 5`) vì Vòng 2B tách cô lập từng nhóm và không sửa lỗi `TEST-TZ-01` để giữ trung thực baseline.

---

## 4. Hệ thống Báo cáo Vòng 2B (`docs/thesis-audit/round-2b/`)

- [00_ROUND_2B_EXECUTIVE_SUMMARY.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/00_ROUND_2B_EXECUTIVE_SUMMARY.md)
- [01_ENVIRONMENT_AND_DATA_SAFETY.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/01_ENVIRONMENT_AND_DATA_SAFETY.md)
- [02_UNIT_INMEMORY_BASELINE.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/02_UNIT_INMEMORY_BASELINE.md)
- [03_SQL_TEST_ISOLATION_DIFF.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/03_SQL_TEST_ISOLATION_DIFF.md)
- [04_SQL_SERVER_BASELINE.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/04_SQL_SERVER_BASELINE.md)
- [05_FAILED_TEST_ROOT_CAUSE.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/05_FAILED_TEST_ROOT_CAUSE.md)
- [06_UPDATED_REMEDIATION_MATRIX.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/06_UPDATED_REMEDIATION_MATRIX.md)
- [07_NEXT_PHASE_APPROVAL_REQUEST.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/07_NEXT_PHASE_APPROVAL_REQUEST.md)
