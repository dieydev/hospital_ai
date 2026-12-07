# 00 — TÓM TẮT ĐIỀU HÀNH KIỂM TOÁN KỸ THUẬT HOSPITAL AI (EXECUTIVE SUMMARY)

> **Tài liệu tổng hợp Vòng 1** — Phục vụ chuẩn hóa toàn bộ báo cáo tốt nghiệp (~128 trang Word) theo đúng mã nguồn, cấu hình, cơ sở dữ liệu và minh chứng thực nghiệm hiện có.

---

## 1. Thông tin Phiên bản & Phạm vi Kiểm toán (Baseline Snapshot)

| Thông số | Giá trị kiểm chứng | Phân cấp |
|---|---|---|
| **Tên đề tài** | Xây dựng hệ thống quản lý quá trình khám chữa bệnh và hồ sơ bệnh án cho bệnh viện đa khoa có tích hợp AI hỗ trợ đội ngũ y tế (**Hospital AI / D-Medical**) | `E1`, `E2` |
| **Workspace kiểm toán** | `D:\DATN\Hospital_AI` | `E1` |
| **Git Branch** | `audit/post-second-audit-hardening` | `E1` |
| **Git Commit SHA tham chiếu** | `590edb20fd20a48fcd332f48b90b168b51b7d556` (`590edb2`) | `E1` |
| **Trạng thái Working Tree** | Sạch trước khi kiểm toán; trong Vòng 1 chỉ tạo 11 tệp báo cáo mới trong `docs/thesis-audit/`, **không sửa mã nguồn, không ghi/sửa CSDL, không chạy test/container, không commit/push**. | `E1` |
| **Nguồn dữ liệu kiểm toán** | Backend `.NET 9` (`HospitalAI.sln`), Web React/TS (`src/web-admin`), Mobile Flutter (`src/mobile-patient`), Docker Compose, Script SQL/DataSeeder, Metadata SQL Server cục bộ (`.\SQLEXPRESS` `HospitalAI_DB`), tài liệu & log trong `docs/`, `tests/`. | `E1`–`E4` |

**Thang phân loại chức năng:** `IMPLEMENTED` (đã triển khai đầu-cuối có bằng chứng mã nguồn), `PARTIAL` (mới triển khai một phần hoặc bị ngắt quãng giữa UI/API/DB), `SIMULATED` (mô phỏng bằng dữ liệu mẫu, RAM hoặc `localStorage`), `PLANNED` (chỉ có khung/tài liệu dự kiến), `NOT IMPLEMENTED` (chưa triển khai), `UNVERIFIED` (`E0` — chưa đủ căn cứ kiểm chứng runtime ở Vòng 1).

---

## 2. Đánh giá Tổng quan Thực trạng Triển khai

### 2.1. Tổng hợp theo 21 Luồng Nghiệp vụ Chính (`04_BUSINESS_WORKFLOWS.md`)

| Trạng thái | Số lượng | Danh sách luồng tiêu biểu (`E1`, `E2`) |
|---|---:|---|
| **`IMPLEMENTED`** | **6 / 21** | (1) Đăng ký khám trực tiếp Walk-in; (2) Đặt lịch khám trực tuyến; (4) Check-in bằng QR Kiosk/App; (5) Quản lý hàng chờ SignalR; (7) Khám bệnh SOAP; (15) Thanh toán VNPay Sandbox. |
| **`PARTIAL`** | **13 / 21** | (3) Quota & Đặt lịch đồng thời (lệch `sp_getapplock` vs `_cachedSlots`); (6) Sàng lọc sinh hiệu (Web ghi `localStorage`); (8) Tái khám (`followup_appointment` local); (9) Chỉ định CLS & (10) Trả KQ CLS (Web Admin không có màn hình gọi `/cls-result`); (11) Kê đơn (`sync-national-erx` không tồn tại ở BE); (12) EMR (`emrDataBuilder` tự sinh dữ liệu thiếu); (13) Khóa EMR (HMAC đối xứng, thiếu kiểm tra PIN & CLS trước ký); (14) Quản lý viện phí (Mobile tĩnh); (16) VietQR (`payTransfer` ở Web thiếu `transactionRef`); (17) Cấp phát thuốc (Web `PharmacyPage` không nối `/api/pharmacy`); (19) Thông báo (file JSON + HTTP polling, chưa có FCM thật); (20) Mobile App (3 module sức khỏe/thuốc/vaccine mô phỏng). |
| **`SIMULATED`** | **2 / 21** | (18) Quản lý kho & tồn kho (5 thuốc RAM `_inventory` ở BE, `localStorage` ở FE); (21) Báo cáo & thống kê (trộn hằng số cố định và mảng biểu đồ tĩnh). |

### 2.2. Tổng hợp 14 Chức năng Nghi ngờ (`07_UI_FEATURE_MATRIX.md`)

| Phân loại | Số lượng | Chi tiết |
|---|---:|---|
| **`IMPLEMENTED`** | **2 / 14** | Kiosk tự phục vụ đầu-cuối (`KioskPage` + `KioskController`); Sao chép đơn thuốc cũ ở phía Client. |
| **`PARTIAL`** | **5 / 14** | Push Notification FCM (`notifications.json`, HTTP polling); Danh mục ICD-10 (tĩnh ở FE); Cảnh báo thuốc hết hạn; Xuất Excel/PDF (CSV + `window.print()`); Đóng gói Android/iOS (đã có `app-release.apk` `59,13 MB`, nhưng `widget_test.dart` hỏng, iOS cần macOS). |
| **`SIMULATED`** | **2 / 14** | Gửi OTP SMS (RAM + console log Dev); Phiếu thủ thuật & Biên bản hội chẩn (chỉ đọc thuộc tính trình diễn nếu có). |
| **`NOT IMPLEMENTED`** | **5 / 14** | Import Excel; Đính kèm lưu ảnh y tế vào bảng `DinhKemBenhAn`; Quản lý vật tư tiêu hao; Tự động tạo phiếu xuất kho; Quy trình phê duyệt & xuất kho. |

---

## 3. Top 12 Điểm Sai lệch Nghiêm trọng Giữa Báo cáo/Tài liệu Cũ và Mã nguồn Thực tế

1. **Ngộ nhận "Microservices thuần túy + CQRS/MediatR" (`02_SYSTEM_ARCHITECTURE.md`):** Thực tế gồm `Gateway` + 4 host dịch vụ `.NET 9` dùng **chung 1 `HospitalDbContext`, 1 CSDL `HospitalAI_DB`**, chia sẻ volume `queue_data`, có static RAM state và **không có CQRS/MediatR hay Message Broker** -> Chuẩn xác là **Service-Split Shared-DB / Distributed Monolith phía sau YARP Gateway**.
2. **Sai số lượng Container, Cổng thanh toán & Công nghệ nền (`01`, `02` vs `README.md`):** `docker-compose.yml` chạy **8 containers** (không phải 7); **không có Redis**; **không có MoMo** (hệ thống tích hợp **VNPay Sandbox + VietQR**).
3. **Phóng đại Model Gemini & Cơ chế RAG / DDI (`06_AI_INTEGRATION.md`):** Mã nguồn dùng chuỗi `gemini-2.0-flash -> gemini-1.5-flash-latest -> gemini-flash-latest` (**không dùng `Gemini 1.5 Pro`**); RAG không đọc bảng SQL `TaiLieuPhacDo` mà chèn 2 ca bệnh mẫu từ `RAG_EMR_CONTEXT_DATABASE`; kiểm tra tương tác thuốc (`/check-drug-interactions`) là **5 cặp luật cứng `if/else`**, không gọi LLM.
4. **Phóng đại Chữ ký số RSA (`09`, `10` vs `DE_XUAT_CAP_NHAT...md`):** Ký bệnh án thực tế dùng **`HMAC-SHA256` đối xứng** mức hệ thống, chưa có cặp khóa bất đối xứng RSA/PKI hay HSM/SmartCA; `dto.PinCode` không được kiểm tra ở Backend (`MedicalRecordsPage` truyền `'123456'`).
5. **Vai trò `LabTech` không tồn tại & Ranh giới 8 Actor (`03_ACTORS_AND_RBAC.md`):** Backend chỉ có 8 role: `Admin`, `Doctor`, `Receptionist`, `Triage`, `Pharmacy`, `Nurse`, `Cashier`, `Patient`. Không có role `LabTech`; API `cls-result` thuộc `Nurse, Doctor` và Web chưa có trang CLS riêng (`/cls-pacs` trỏ về `ExaminationsPage`).
6. **Xung đột Phân quyền giữa Web UI (`usePermissions.ts`) và Backend (`03_ACTORS_AND_RBAC.md`):** `usePermissions.ts` mở giao diện cho `Admin` và `Receptionist`, nhưng Backend **chặn `Admin`** tại khám/kê đơn/ký EMR/CLS/thu phí/cấp phát thuốc và **giới hạn `Receptionist`** chỉ được thu hóa đơn `Registration`.
7. **Độ vênh 3 nguồn Lược đồ CSDL (`05_DATABASE_DICTIONARY.md`):** `docs/HospitalAI_DB.sql` thiết kế **25 bảng**, `HospitalDbContext` ánh xạ **25 `DbSet`**, nhưng `HospitalAI_DB` thực tế trên `.\SQLEXPRESS` (`E4`) chỉ có **22 bảng nghiệp vụ + `sysdiagrams`** (thiếu `HoaDon`, `ChiTietHoaDon`, `ChiTietChiDinhDV`), **0 ràng buộc CHECK**, bảng `LuotKhamBenh` và `ChiTietDonThuoc` chỉ có 6 cột gốc; ngoài ra **10 bảng SQL** chưa có API tạo/đọc/ghi đầy đủ (8 bảng hoàn toàn "chết" trong code).
8. **Đứt gãy Đầu-Cuối tại Sàng lọc, CLS, Nhà thuốc, VietQR (`04`, `07`):** Web Admin lưu sinh hiệu sàng lọc vào `localStorage`, không gọi `/vital-signs`; `PharmacyPage` hoàn toàn chạy `localStorage` ngắt với `PharmacyController` (RAM 5 thuốc); `billingService.payTransfer` gọi API thiếu `transactionRef` gây 400 rồi fallback `localStorage`.
9. **Đứt gãy trong Luồng AI Vision Ảnh mẫu & Mobile (`06`, `07`):** 3 ảnh X-quang mẫu ở `AIAssistantPage` truyền URL Unsplash thay vì Base64 -> luôn rơi về kết quả offline (`ConfidenceScore = 88`), ảnh thật luôn gán cứng `ConfidenceScore = 91`. Trên Mobile Flutter (`app-release.apk` `59,13 MB`), 4 màn hình `HospitalPayment`, `HealthMonitor`, `MedicationReminder`, `Vaccine` là dữ liệu tĩnh.
10. **Còn câu lỗi thời trong Đề cương `15_NguyenThanhDuy.docx` (`10`):** Đề cương ngày `05/08/2026` vẫn ghi *"3 tầng"* và *"không tích hợp cổng thanh toán trực tuyến"*.
11. **Số liệu Kiểm thử & Tải mâu thuẫn (`08_TESTING_AND_UAT.md`):** Tài liệu cũ trích dẫn lẫn lộn `35/35`, `19/19`, `77/77`, `83/83`, `88/88`, `91/91`; thực tế trong `tests/HospitalAI.Tests/` tại `590edb2` có **115 test cases** (110 Unit/InMemory + 5 SQL Server thật), bài test Flutter `widget_test.dart` hỏng, và bảng tải **`1.000 users / 10.1s / 0% lỗi`** mới chỉ là số liệu mẫu (`E0`).
12. **Ảnh Minh chứng UAT bị lỗi (`10_THESIS_CORRECTION_MATRIX.md`):** Trong `docs/uat-evidence/`, 2 ảnh `02_reception_page.png` và `05_examinations_queue.png` (`14/11`, `104.551 B`) là màn hình **`404 - Không Tìm Thấy Trang`**; ảnh `08_soap_modal.png` (`13/11`) chứa **thông báo lỗi đỏ hệ thống**, mã GUID thô và badge `Fallback` -> Bắt buộc chụp lại trước khi đưa vào Chương 4 báo cáo Word.

---

## 4. Top 10 Rủi ro Bảo mật & Giới hạn Kỹ thuật (`09_SECURITY_AND_LIMITATIONS.md`)

1. **Bí mật & Khóa (`HIGH`):** `docker-compose.yml#L202` còn sót `MONGO_INITDB_ROOT_PASSWORD` viết cứng; tệp `docs/hospital-key.pem` nằm cục bộ trong `docs/`; lịch sử Git trước `590edb2` từng chứa cấu hình nhạy cảm cần xoay vòng khóa & làm sạch trước khi công khai.
2. **Giả mạo Priority ở `/api/queue/issue` (`HIGH`):** `QueueController` chỉ gạt `Emergency`, vẫn tin cờ `IsPregnant`/`IsDisabled`/`HasRevolutionaryMerit` từ JSON request của `Patient`.
3. **Chữ ký EMR đối xứng & Bỏ qua PIN (`HIGH`):** Dùng `HMAC-SHA256` chung toàn hệ thống thay cho PKI bất đối xứng từng bác sĩ; `SignExaminationAsync` không kiểm tra PIN và chưa chặn ký lại hoặc kiểm tra CLS pending trước khi ký.
4. **Lọt phí Walk-in & VietQR không Webhook (`HIGH`):** Walk-in quầy không tạo `Billing`, nên `HydrateBillingStatusAsync` trả nhầm `"Paid"`; VietQR chưa có IPN ngân hàng, cần đối soát `transactionRef` chuẩn.
5. **Trạng thái RAM & File cục bộ (`MEDIUM`):** `_otpStore`, `_inventory`, `_emergencyPriorityAudit`, `appointments_data.json`, `queue_priority_audit.json`, SignalR thiếu Redis backplane khiến không thể scale ngang nhiều replica.
6. **Xung đột Lịch hẹn & Mã BN (`MEDIUM`):** `CreateAppointment` không lọc `DepartmentId` và bỏ qua `_cachedSlots.IsLocked`; `PatientCode` (`Count() + 1`) có nguy cơ trùng khi tạo đồng thời.
7. **Rate Limiter tin `X-Forwarded-For` (`MEDIUM`):** Cần cấu hình `KnownProxies` cho Gateway/Identity tránh giả mạo header khi gọi trực tiếp cổng backend.
8. **Dockerfile chạy `root` & Lệch Migration (`MEDIUM`):** Chưa khai báo `USER` non-root trong Dockerfile; dùng `EnsureCreated` + `EnsureSchemaUpdatedAsync` thay cho EF Migrations chuẩn.
9. **Lạm dụng `localStorage` (61 điểm) & JWT không Revoke (`MEDIUM`):** Fallback âm thầm che giấu lỗi phân quyền/mất mạng; JWT chưa có Refresh Token/Blacklist khi khóa tài khoản.
10. **Mô phỏng OTP/FCM & Thiết bị y tế ngoài phạm vi (`LOW`):** Chưa tích hợp SMS Gateway, FCM SDK trên Mobile, máy xét nghiệm LIS (HL7/FHIR), PACS DICOM hay Cổng BHYT/Đơn thuốc QG chính thức.

---

## 5. Các Mục Chưa đủ Căn cứ Xác minh (`E0 — UNVERIFIED`) & Lộ trình Vòng 2

Do **Quyền 2 (Vòng 1)** cấm chạy thực thi kiểm thử và khởi động container/dịch vụ, các nội dung sau được xếp trạng thái `E0` và đề xuất xác minh ở **Vòng 2 (môi trường cô lập)**:
- **Kết quả thực thi 115 test cases xUnit trên commit `590edb2`:** Cần tách chạy 110 test InMemory/Unit trước, sau đó tạo DB cô lập `HospitalAI_TestDB` để chạy 5 bài `RealSqlServerValidationTests` (tránh làm bẩn `HospitalAI_DB` thật).
- **Khởi động sạch toàn bộ Docker Compose stack (`8 containers`) & `npm run build`:** Xác minh toàn bộ luồng End-to-End qua Gateway `:5000` (không còn chế độ `Fallback`), kiểm tra VNPAY callback thật, sửa & chạy `sprint1_business_workflow.test.js`.
- **Kiểm thử Mobile Flutter trên máy có SDK (`flutter analyze`, sửa `widget_test.dart`) & Chụp bộ ảnh sạch Chương 4:** Thay thế toàn bộ ảnh `404` / lỗi đỏ ngày `13–14/11`, chụp bổ sung Kiosk, Thu ngân VietQR, Dược, AI Vision và Mobile App thật.
- **Load Test JMeter (`docs/load-testing/`):** Chỉ công bố thông số TPS/latency khi thực sự chạy thử nghiệm trên môi trường cô lập và lưu tệp log `.jtl`.

---

## 6. Mục lục Bộ 11 Báo cáo Kiểm toán (`docs/thesis-audit/`)

| STT | Tệp báo cáo | Phạm vi nội dung chính | Liên kết |
| :-: | :--- | :--- | :--- |
| **00** | `00_EXECUTIVE_SUMMARY.md` | Tóm tắt điều hành, thống kê 21 luồng & 14 chức năng nghi ngờ, Top 12 lệch chuẩn, Top 10 rủi ro, mục `E0` & lộ trình Vòng 2 | [00_EXECUTIVE_SUMMARY.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/00_EXECUTIVE_SUMMARY.md) |
| **01** | `01_PROJECT_OVERVIEW.md` | Cấu trúc thư mục, Git baseline `590edb2`, phiên bản `.NET 9`/React/Flutter, Docker Compose & phạm vi nghiệp vụ | [01_PROJECT_OVERVIEW.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/01_PROJECT_OVERVIEW.md) |
| **02** | `02_SYSTEM_ARCHITECTURE.md` | Giải phẫu Gateway YARP, 4 service dùng chung `HospitalDbContext`, SignalR, SQL+MongoDB, phản biện thuật ngữ Microservices/CQRS | [02_SYSTEM_ARCHITECTURE.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/02_SYSTEM_ARCHITECTURE.md) |
| **03** | `03_ACTORS_AND_RBAC.md` | 8 Actor & Role kỹ thuật, không có `LabTech`, bảng ma trận phân quyền Frontend vs Backend & quyền thu viện phí | [03_ACTORS_AND_RBAC.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/03_ACTORS_AND_RBAC.md) |
| **04** | `04_BUSINESS_WORKFLOWS.md` | Kiểm toán chi tiết **21 luồng nghiệp vụ** + **12 trọng tâm ưu tiên** (End-to-End API -> Service -> DB & bất nhất) | [04_BUSINESS_WORKFLOWS.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/04_BUSINESS_WORKFLOWS.md) |
| **05** | `05_DATABASE_DICTIONARY.md` | Từ điển 25 thực thể + MongoDB + RAM/JSON, đối chiếu 3 nguồn (`sql` vs `DbContext` vs live `.\SQLEXPRESS` `E4`) & 10 bảng chưa sử dụng đủ | [05_DATABASE_DICTIONARY.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/05_DATABASE_DICTIONARY.md) |
| **06** | `06_AI_INTEGRATION.md` | Chuỗi Gemini Flash, `ClinicalGuardrails`, RAG giả lập, DDI rule-based 5 cặp, lỗi Vision Unsplash & log MongoDB | [06_AI_INTEGRATION.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/06_AI_INTEGRATION.md) |
| **07** | `07_UI_FEATURE_MATRIX.md` | Ma trận toàn bộ màn hình Web Admin, Portal, Kiosk, Mobile Flutter & kết luận 14 chức năng nghi ngờ | [07_UI_FEATURE_MATRIX.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/07_UI_FEATURE_MATRIX.md) |
| **08** | `08_TESTING_AND_UAT.md` | Thống kê **115 test cases C#**, 4 JS, Flutter `widget_test`, vạch rõ số liệu cũ/mẫu (`91/91`, `1.000 users`) & kế hoạch test cô lập Vòng 2 | [08_TESTING_AND_UAT.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/08_TESTING_AND_UAT.md) |
| **09** | `09_SECURITY_AND_LIMITATIONS.md` | Biện pháp bảo mật đã vá (`E1`), lỗ hổng tồn tại (Priority, HMAC, `docker-compose:L202`, `hospital-key.pem`, RAM state) & đánh giá Production | [09_SECURITY_AND_LIMITATIONS.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/09_SECURITY_AND_LIMITATIONS.md) |
| **10** | `10_THESIS_CORRECTION_MATRIX.md` | Bản đồ chỉnh sửa chi tiết cho ~128 trang báo cáo Word, ma trận 4 cột, kế hoạch chụp lại ảnh Chương 4 & Checklist 15 điểm bảo vệ | [10_THESIS_CORRECTION_MATRIX.md](file:///d:/DATN/Hospital_AI/docs/thesis-audit/10_THESIS_CORRECTION_MATRIX.md) |
