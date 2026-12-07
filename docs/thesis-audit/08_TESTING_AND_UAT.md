# 08 — KIỂM TOÁN KIỂM THỬ VÀ MINH CHỨNG UAT (TESTING & UAT AUDIT)

> **Tham chiếu:** Commit `590edb2` | Nhánh `audit/post-second-audit-hardening` | Phân cấp bằng chứng: `E1` (Mã nguồn test), `E2` (Cấu hình test/JMeter), `E3` (Log/JSON đã có sẵn trong repo).
> **Tuân thủ Quyền 2 (Vòng 1):** Không chạy lại `dotnet test`, `npm test`, script Node, Flutter test hay load test trong vòng kiểm toán này. Mọi số liệu quá khứ được đối chiếu theo ngày tạo tệp log và cấu trúc mã nguồn test hiện hành.

---

## 1. Kiểm kê toàn bộ tài sản kiểm thử trong Repository (`E1`, `E3`)

### 1.1. Bộ kiểm thử xUnit C# (`tests/HospitalAI.Tests/HospitalAI.Tests.csproj` — .NET 9, xUnit 2.9.2, EF InMemory 9.0.0, Moq 4.21.0)

Thống kê tĩnh từ các thuộc tính `[Fact]`, `[Theory]` và `[InlineData]` trong 9 tệp nguồn `.cs` tại commit `590edb2`:

| STT | Tệp kiểm thử | Loại kiểm thử thực tế | CSDL / Hạ tầng sử dụng | `[Fact]` | `[Theory]` (`[InlineData]`) | Tổng Test Cases hiện có | Khả năng làm thay đổi CSDL thật | Sửa đổi gần nhất |
| :-: | :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| 1 | `PatientValidationTests.cs` | Unit Test (DataAnnotations DTO) | RAM thuần (`Validator.TryValidateObject`) | 2 | 2 (7) | **9** | Không | `2026-11-21` |
| 2 | `RbacRolePolicyTests.cs` | Unit Test (Reflection `[Authorize]` Attribute) | Không dùng DB (chỉ đọc metadata thuộc tính class/method Controller) | 0 | 4 (29) | **29** | Không | `2026-11-21` |
| 3 | `QrCodeParserAndValidationTests.cs` | Unit Test (`KioskQrParser` & JSON/MEDQR) | RAM thuần | 3 | 2 (6) | **9** | Không | `2026-11-25` |
| 4 | `KioskWorkflowTests.cs` | Integration Test (Logic Controller/Service) | `UseInMemoryDatabase` (`KioskController`, `QueueService`) | 5 | 1 (2) | **7** | Không *(ghi DB InMemory; có thể chạm JSON `/app/data` nếu chạy song song thư mục working)* | `2026-11-25` |
| 5 | `QueueConcurrencyAndIdempotencyTests.cs` | Integration + Concurrency Test (In-Process) | `UseInMemoryDatabase` + `SemaphoreSlim` RAM | 8 | 0 | **8** | Không *(tạo file JSON `queue_priority_audit.json` trong thư mục chạy)* | `2026-11-22` |
| 6 | `ClinicalAndBusinessLogicTests.cs` | Integration + Business Rule Test | `UseInMemoryDatabase` (`ExaminationService`, `AppointmentsController`, `PharmacyController`, `BillingController`, `ClinicalGuardrails`) | 22 | 0 | **22** | Không *(nhưng dùng chung static `_inventory` & `_cachedAppointments` trong tiến trình test)* | `2026-11-25` |
| 7 | `SecurityHardeningRegressionTests.cs` | Security Regression Test | `UseInMemoryDatabase` + Reflection (`ClinicalGuardrails`, `AuthService`, `PaymentController`, `QueueHub`, `BillingController`) | 12 | 1 (4) | **16** | Không | `2026-11-25` |
| 8 | `TrueConcurrencyStressTests.cs` | Multi-Thread Concurrency & Policy Test | `UseInMemoryDatabase` (`Task.WhenAll` nhiều Controller chung 1 InMemory DB) | 10 | 0 | **10** | Không | `2026-11-22` |
| 9 | `RealSqlServerValidationTests.cs` | **SQL Server Integration + Multi-Process Concurrency Test** | **`UseSqlServer` trỏ thẳng `localhost\SQLEXPRESS -> HospitalAI_DB`** + khởi chạy 2 tiến trình `dotnet exec` (`5110`, `5111`) | 5 | 0 | **5** | **CÓ — RẤT CAO:** Constructor chạy **`ALTER TABLE dbo.BenhNhan` & `HoSoNhanVien`**; các test tự **INSERT dữ liệu rác (`Departments`, `StaffProfiles`, `DoctorSchedules`, `Patients`, `Appointments`) mà không xóa sau khi chạy xong**! | `2026-11-25` |
| **Tổng** | **9 tệp `.cs`** | | | **67** | **10 (48)** | **115 cases** | | |

### 1.2. Bộ kịch bản kiểm thử Node.js / Puppeteer & Flutter

| Tệp | Loại hình | Mục tiêu kết nối | Nhận xét kỹ thuật & Lệch cấu hình (`E1`) |
| :--- | :--- | :--- | :--- |
| `run_comprehensive_test.js` (`2026-11-06`) | HTTP API Smoke Test (11 checks) | `http://localhost:5000` (Gateway) & `3001` (Web) | Tạo thật lịch hẹn test vào SQL/JSON khi chạy; dùng mật khẩu cũ `admin / 123456` (`#L66`) nên sẽ lỗi nếu DB seed mật khẩu `HospitalAI@2026!`. |
| `tests/sprint1_business_workflow.test.js` (`2026-11-21`) | API E2E + SignalR WebSocket (19 checks) | `http://localhost:5000` (`/api/*`, `/hubs/queue`) | Chèn dữ liệu test (Bệnh nhân, Lịch hẹn, STT) trực tiếp qua API vào hệ thống đang chạy, không có bước cleanup. |
| `tests/test_flow.cjs` (`2026-11-22`) | Puppeteer Browser UI Script | `http://localhost:3000/login` | Đăng nhập `dr.duy / 123456` (`#L21-22`) để chụp ảnh UI quy trình Tiếp nhận Tái khám, CLS Return, SOAP. |
| `tests/live_ui_test.cjs` (`2026-11-22`) | Puppeteer Browser UI Script | `http://localhost:3000/login` | Đăng nhập `doctor01 / 123456` (`#L31-32` — **tài khoản `doctor01` không có trong `DataSeeder.cs`**), dẫn tới bị kẹt ngoài trang quản trị! |
| `src/mobile-patient/test/widget_test.dart` | Flutter Widget Test | `HospitalAiPatientApp` | **Vẫn giữ code mẫu Counter mặc định (`find.byIcon(Icons.add)`)** — không kiểm thử giao diện bệnh nhân thực tế và sẽ **FAIL** ngay khi chạy `flutter test`. |

---

## 2. Đối chiếu các báo cáo & log kiểm thử đã lưu (`E3`) vs Mã nguồn hiện tại (`E1`)

Trong các tài liệu trước đây và báo cáo Word có trích dẫn các con số như `35/35`, `19/19`, `83/83`, `91/91`, `10,1 giây`, hoặc bảng benchmark `1.000 users`. Kết quả đối chiếu từng nguồn bằng chứng cho thấy:

| Tài liệu / Log kiểm chứng | Ngày ghi nhận (`LastWriteTime`) | Số liệu trong Log/JSON (`E3`) | Đối chiếu với mã nguồn & thực tế (`E1`, `E2`) | Kết luận độ tin cậy |
| :--- | :---: | :--- | :--- | :--- |
| **`TEST_REPORT.json`** | `2026-11-06` | `11/11` PASS (`run_comprehensive_test.js`) | Log JSON sinh từ script chạy vào ngày `06/11`. Tại mục AI trả lời model `Hospital AI Local Medical Engine` (tức chạy nhánh Fallback offline, không có Gemini Key khi test). | `E3` cũ (nhiều hardening bảo mật đã thay đổi từ 06/11 đến 25/11). |
| **`tests/TEST_REPORT_SPRINT1.json`** | `2026-11-21` | `19/19` PASS (`100%`, `1.158 ms`) | Kết quả thực từ `sprint1_business_workflow.test.js` ngày `21/11`, đã có 8 role JWT, SignalR real-time & concurrency Kiosk `#107`/`#108`. | `E3` cũ (`21/11`, cần chạy lại sau khi đổi code ngày `25/11`). |
| **`docs/uat-evidence/concurrency_stress_log.txt`** | `2026-11-22 19:10:02` | `10/10` PASS (`TrueConcurrencyStressTests`, `2.2285s`) | Chạy bằng `UseInMemoryDatabase` + `Task.WhenAll`, **chưa đụng SQL Server thật & `sp_getapplock`** (`!IsRelational()` bỏ qua lock DB). | `E3` đúng với kịch bản `InMemory` ngày `22/11`; không chứng minh tranh chấp SQL đa container. |
| **`docs/uat-evidence/test_execution_log.txt`** | `2026-11-22 19:10:09` | `83/83` PASS (`2.5448s`) | Lúc `22/11`, suite gồm 83 test InMemory. Đến `25/11`, repo đã thêm/sửa `KioskWorkflowTests` (7), `SecurityHardeningRegressionTests` (16), `RealSqlServerValidationTests` (5) và mở rộng `ClinicalAndBusinessLogicTests` (từ ~18 lên 22) -> **hiện tại là `115` test cases C#** (số `83` hay `91` hay `35` đã lỗi thời). | `E3` đã lỗi thời so với commit `590edb2` (`25/11`). |
| **Số `91/91` & `10,1 giây` & `35/35`** | Trước `25/11` (`README.md`, báo cáo cũ) | `5 + 14 + 19 + 53 = 91`; `README` ghi `35/35` | Không tìm thấy log gốc nào ghi `91/91` hay `10,1s` hoặc `35/35` trong repo hiện tại (`test_execution_log.txt` ghi `83` trong `2.54s`, `TEST_REPORT_SPRINT1.json` ghi `19` trong `1.15s`). | **`E0` / Đã lỗi thời** — Tuyệt đối không đưa con số không có log xác thực vào báo cáo mới. |
| **Ảnh UAT `docs/uat-evidence/*.png`** | `13–14/11/2026` | 15 ảnh PNG UI & 2 sơ đồ | Hai tệp `02_reception_page.png` và `05_examinations_queue.png` (`14/11`) có **kích thước bằng hệt nhau (`104.551 bytes`)** trùng khớp thời gian `live_ui_test.cjs` dùng sai tài khoản `doctor01` (`#L31`). | Cần kiểm tra bằng mắt hoặc chụp lại ảnh mới trước khi chèn vào Chương 4 báo cáo Word. |
| **Load Testing `1.000 concurrent users` (`docs/load-testing/README.md#L37-46`)** | `05/10/2026` | Bảng số liệu `428.6 req/s`, `512.4 req/s`, `315.8 req/s`, `p95 < 165ms`, `Error 0.00%` | Tài liệu tự ghi chú đây là **"Bảng Số Liệu Mẫu Chuẩn (Để đưa vào Báo Cáo Tốt Nghiệp)"**. Không có file `BENCHMARK_RESULTS.md` hay `.jtl` kết quả chạy thật. Đặc biệt Gateway cấu hình `150 req/phút/IP` -> bắn 1.000 request từ 1 máy chắc chắn gặp `HTTP 429` trừ phi tắt rate-limit khi benchmark! | **`E0` (Chưa chạy/Số liệu mẫu)** — Phải loại khỏi phần "kết quả kiểm thử đã đạt" trong Luận văn nếu chưa chạy thật. |

---

## 3. Phân tích giới hạn kỹ thuật của bộ test hiện có (`E1`)

1. **Quá phụ thuộc `EF Core InMemoryDatabase`:** 77% bài test chức năng/đồng thời chạy trên `InMemoryDatabase` (110/115 cases nếu tính cả Unit Tests; 57/62 integration cases). EF InMemory bỏ qua Transaction `IsolationLevel.Serializable`, Stored Procedure `sp_getapplock`, ràng buộc Unique Index (`IX_HoaDon_MaGiaoDich`, `UQ_BenhNhan_SoCCCD`), và hành vi Foreign Key SQL Server.
2. **Test RBAC (`RbacRolePolicyTests`) chỉ dùng Reflection:** Kiểm tra xem thuộc tính `[Authorize(Roles = "...")]` trên Controller có khớp chuỗi mong muốn hay không, chưa test pipeline JWT Middleware / Gateway End-to-End cho mọi endpoint (ví dụ trường hợp `Receptionist` bị logic code bên trong `BillingController` chặn loại `ServiceOrder` dù `[Authorize]` vẫn cho qua!).
3. **Thiếu kiểm thử UI React (Vitest/Jest/Playwright) và Flutter thực thụ:** `src/web-admin` không có suite Vitest/React Testing Library nào; `src/mobile-patient/test/widget_test.dart` là test Counter mặc định bị hỏng.
4. **Rủi ro môi trường trên `RealSqlServerValidationTests`:** Chạy trực tiếp trên `.\SQLEXPRESS` `HospitalAI_DB` và làm biến đổi lược đồ (`ALTER TABLE`) + để lại dữ liệu rác test không rollback. *(Lịch sử tạo DB `.\SQLEXPRESS` ngày `05/08/2026` thiếu bảng `HoaDon` cũng cho thấy các bài test trong `RealSqlServerValidationTests` chỉ chạy phần `Appointments` / `StaffProfile` chứ chưa từng kiểm chứng `Billing`/`Examination` trên SQL Server thật tại máy cục bộ)*.

---

## 4. Kế hoạch chạy lại kiểm thử trong môi trường cô lập (Đề xuất cho Vòng 2)

Để có bộ minh chứng kiểm thử **trung thực 100%, không làm bẩn CSDL thật** phục vụ Chương 5 báo cáo tốt nghiệp, đề xuất quy trình cô lập 5 bước ở Vòng 2 (khi được phê duyệt):

1. **Cô lập cấp 1 — Unit & InMemory Suite (`dotnet test --filter "FullyQualifiedName!~RealSqlServerValidationTests"`):**
   - Tách riêng 110 test cases không chạm SQL Server thật; dọn sạch các file JSON sinh ra trong `bin/` trước & sau khi chạy để chứng minh `110` test cases Unit + InMemory + Security + Kiosk hiện hành ở commit `590edb2`.
2. **Cô lập cấp 2 — Dedicated Test SQL Server Database (`HospitalAI_TestDB`):**
   - Tạo database riêng `HospitalAI_TestDB` trên `.\SQLEXPRESS` hoặc Docker SQL Server container tách biệt (khởi tạo sạch bằng EF Core `EnsureCreatedAsync` + `EnsureSchemaUpdatedAsync` + `SeedAsync`).
   - Trỏ `RealSqlServerValidationTests` (qua biến môi trường test tạm thời hoặc copy cấu hình cô lập, không làm bẩn `HospitalAI_DB`) vào `HospitalAI_TestDB` -> chạy toàn bộ 5 test SQL Server thật (đặc biệt test `sp_getapplock` đa tiến trình `5110`/`5111`) -> ghi nhận tổng hợp `115/115` (nếu đạt) kèm log thực thi có timestamp + git commit SHA.
3. **Cô lập cấp 3 — API E2E + Concurrency + RBAC trên Docker Compose cô lập:**
   - Khởi chạy Docker Stack (Gateway `5000`, Identity `5001`, Patient `5002`, Queue `5003`, Exam `5004`, SQL, MongoDB) trỏ tới volume test riêng; cập nhật mật khẩu đăng nhập test theo biến môi trường `SEED_DEFAULT_PASSWORD` -> chạy `sprint1_business_workflow.test.js` & kịch bản E2E đầy đủ (bao gồm `PayTransfer` kèm `transactionRef`, `PharmacyController.Dispense`, `SignExamination`, `Kiosk`).
4. **Cô lập cấp 4 — Xác minh Build Frontend & Ảnh chụp màn hình chuẩn:**
   - Chạy `npm run build` (`vite build`) kiểm tra compile TypeScript/React Web Admin; dùng Playwright/Puppeteer với tài khoản `admin`, `dr.duy`, `cashier`... chụp bộ 23 ảnh giao diện thật cho Chương 4 báo cáo Word.
   - *(Lưu ý riêng Mobile)*: Cần máy có cài `flutter` SDK để chạy `flutter analyze`, cập nhật `widget_test.dart` và kiểm tra build APK debug.
5. **Cô lập cấp 5 — Load Test thực tế (nếu cần đưa số liệu hiệu năng vào Luận văn):**
   - Chỉ đưa bảng TPS / p95 Latency vào báo cáo nếu thực sự chạy `run_load_test.ps1` hoặc Apache JMeter trên môi trường Docker và xuất ra tệp log thực tế (ghi rõ cấu hình Rate Limit Gateway đang bật hay tạm mở khi benchmark nội bộ).
