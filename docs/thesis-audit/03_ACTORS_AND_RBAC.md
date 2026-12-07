# 03 — TÁC NHÂN VÀ PHÂN QUYỀN (ACTORS & RBAC MATRIX)

> **Tham chiếu:** Commit `590edb2` | Nhánh `audit/post-second-audit-hardening` | Phân cấp bằng chứng: `E1` (Mã nguồn), `E2` (Cấu hình/Seed), `E0` (Chưa đủ bằng chứng).
> **Cập nhật theo kiểm toán mã nguồn thực tế — không giữ suy đoán từ tài liệu thiết kế ban đầu nếu mã nguồn không hỗ trợ.**

---

## 1. Danh sách tác nhân thực tế & Đối chiếu tài liệu (`E1`, `E2`)

### 1.1. Tám vai trò chuẩn trong CSDL & Backend (`E1`, `E2`)

Trong `DataSeeder.SeedAsync` (`src/backend/HospitalAI.Infrastructure/Data/DataSeeder.cs#L19`), `AuthController` (`AuthController.cs`), `usePermissions.ts` (`src/web-admin/src/hooks/usePermissions.ts#L41-L48`) và `MainLayout.tsx` (`src/web-admin/src/layouts/MainLayout.tsx#L192-L198`), hệ thống định nghĩa **8 vai trò kỹ thuật** (`Roles` trong bảng `VaiTro`):

| STT | Role kỹ thuật (DB/JWT Claim) | Tên hiển thị tiếng Việt trong mã nguồn | Đối chiếu Excel `BCTN_2026...xlsx` | Đối chiếu hệ thống thực tế | Trạng thái |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | `Admin` | Quản trị viên Hệ thống | Có (`Quản trị viên`) | Web Admin (`MainLayout.tsx#L192`) + Backend `[Authorize(Roles="Admin")]` | `IMPLEMENTED` (`E1`, `E2`) |
| 2 | `Doctor` | Bác sĩ lâm sàng | Có (`Bác sĩ`) | Web Admin (`ExaminationsPage`, `MedicalRecordsPage`, `AIAssistantPage`) + Backend | `IMPLEMENTED` (`E1`, `E2`) |
| 3 | `Receptionist` | Nhân viên tiếp nhận / Lễ tân | Có (`Lễ tân`) | Web Admin (`ReceptionPage`, `AppointmentsPage`, `BillingPage` giới hạn `Registration`) + Backend | `IMPLEMENTED` (`E1`, `E2`) |
| 4 | `Triage` | Nhân viên sàng lọc bệnh | Tách từ `Điều dưỡng` | Web Admin (`ReceptionPage`, `AppointmentsPage`) + Backend (`UpdateVitalSigns`, `IssueTicket` cấp cứu) | `IMPLEMENTED` (`E1`, `E2`) |
| 5 | `Nurse` | Nhân viên Y tế / Điều dưỡng | Có (`Điều dưỡng`) | Web Admin (`/reception`, `/examinations`, `/emr`, `/cls-pacs` trỏ về `ExaminationsPage`) + Backend (`cls-result`, `vital-signs`) | `PARTIAL` (`E1`, `E2`) |
| 6 | `Pharmacy` | Nhà thuốc / Dược sĩ | Chưa nêu ở sheet Excel | Web Admin (`PharmacyPage` dùng `localStorage`) vs Backend `PharmacyController` (tồn kho RAM) | `PARTIAL` (`E1`, `E2`) |
| 7 | `Cashier` | Thu ngân | Chưa nêu ở sheet Excel | Web Admin (`BillingPage`, `ReportsPage`) + Backend `BillingController` | `IMPLEMENTED` (`E1`, `E2`) |
| 8 | `Patient` | Bệnh nhân | Có (Mobile App + Portal) | Flutter `src/mobile-patient` + Web Portal (`/home`, `/booking`) + IDOR ở API | `IMPLEMENTED` (`E1`, `E2`) |
| *(Phi người)* | *Kiosk Terminal* | *Trạm Kiosk Sảnh tự phục vụ* | *Chưa nêu* | *Xác thực bằng `X-Kiosk-Terminal-Id` + `X-Kiosk-Terminal-Secret` (`KioskTerminalValidator`)* | `IMPLEMENTED` (`E1`, `E2`) |

### 1.2. Phát hiện bất nhất quan trọng về tác nhân Nhân viên Cận lâm sàng (`CLS / Xét nghiệm / CĐHA`) (`E1`)

- **Không tồn tại Role `LabTechnician`, `Paraclinical` hay `CLS` trong bảng `Roles` (`DataSeeder.cs#L19`), trong JWT Claims, hay trong `usePermissions.ts` / `MainLayout.tsx`.**
- Trên **Backend**, quyền cập nhật kết quả cận lâm sàng (`PUT /api/examinations/{id}/cls-result` tại `ExaminationsController.cs#L229-L230`) được gán cho `[Authorize(Roles = "Nurse,Doctor")]`.
- Trên **Web Admin**, mục menu **"Cận lâm sàng (CLS)"** (`/cls-pacs` tại `MainLayout.tsx#L298-L307`) chỉ render lại `<ExaminationsPage />` (`AppRoutes.tsx#L130-L132`), dành cho `Admin`, `Doctor`, `Nurse`; không có phân hệ màn hình riêng cho Kỹ thuật viên Xét nghiệm/Chẩn đoán hình ảnh nhập kết quả và không có lời gọi API nào tới `PUT /api/examinations/{id}/cls-result` từ Frontend (`E1`).
- **Kết luận đối chiếu với Báo cáo Word (8 tác nhân):** Nếu báo cáo Word liệt kê *"Nhân viên cận lâm sàng / Kỹ thuật viên xét nghiệm"* là một tác nhân độc lập, cần chỉnh lại cho khớp thực tế mã nguồn: chức năng thực hiện CLS do vai trò **`Nurse` (Nhân viên Y tế) và `Doctor`** đảm nhiệm ở tầng API, và giao diện Web cho `/cls-pacs` chưa tách trang riêng (mới chỉ là route trỏ chung về `ExaminationsPage`).

---

## 2. Khác biệt nghiêm trọng giữa phân quyền Frontend (`usePermissions.ts`) và Backend (`[Authorize]`) (`E1`)

Mã nguồn tồn tại **sự lệch quyền có chủ đích nhưng không đồng bộ thông báo UI** giữa `usePermissions.ts` (`src/web-admin/src/hooks/usePermissions.ts#L77-L98`) và các Controller Backend:

| Nghiệp vụ | Frontend `usePermissions.ts` | Backend Controller (`[Authorize]`) | Hệ quả thực tế khi `Admin` thao tác | Bằng chứng mã nguồn (`E1`) |
| :--- | :--- | :--- | :--- | :--- |
| Kê đơn, Khám SOAP, Ký số EMR | `canPrescribe = isAdmin \|\| isDoctor` (`#L81-L83`) | `[Authorize(Roles = "Doctor")]` (**Chặn `Admin`**) | `Admin` mở được form khám, bấm lưu/ký số nhận **HTTP 403 Forbidden** | `ExaminationsController.cs#L79, L108, L161` vs `usePermissions.ts#L81-L83` |
| Cấp phát thuốc theo đơn | `canDispenseMedicine = isAdmin \|\| isPharmacy` (`#L77`) | `[Authorize(Roles = "Pharmacy")]` (**Chặn `Admin`**) | UI `PharmacyPage` không gọi API `/api/pharmacy` nên chỉ lưu `localStorage`; gọi API thật sẽ bị **403** | `PharmacyController.cs#L171` vs `usePermissions.ts#L77`, `PharmacyPage.tsx#L131-L173` |
| Thu viện phí (Tiền mặt / VietQR) | `canProcessBilling = isAdmin \|\| isCashier \|\| isReceptionist` (`#L86`) | `[Authorize(Roles = "Cashier,Receptionist")]` (**Chặn `Admin`**) | `Admin` bấm thu tiền qua API bị **403**, nhưng `billingService.ts#L145-L176` nuốt lỗi và fallback `localStorage` | `BillingController.cs#L96, L163` vs `usePermissions.ts#L86`, `billingService.ts#L145-L176` |
| Thu tiền CLS & Toa thuốc của `Receptionist` | `canProcessBilling = true` cho `Receptionist` (`#L86`) | `BillingController` kiểm tra `if (billing.BillingType != "Registration") return BadRequest(...)` | `Receptionist` thấy toàn bộ nút thu tiền trên `BillingPage`, nhưng Backend chặn thu hóa đơn `ServiceOrder` & `Prescription` | `BillingController.cs#L113-L119, L180-L186` vs `BillingPage.tsx` |
| Nhập sinh hiệu (`vital-signs`) & Trả KQ CLS (`cls-result`) | `ReceptionPage` cho `Admin, Receptionist, Triage, Nurse`; `/cls-pacs` cho `Admin, Doctor, Nurse` | `vital-signs`: `Triage, Nurse, Doctor`; `cls-result`: `Nurse, Doctor` (**Chặn `Admin` và `Receptionist`**) | Frontend `ReceptionPage` lưu sinh hiệu vào `localStorage`, không gọi `/vital-signs`; Backend chặn `Admin` & `Receptionist` | `ExaminationsController.cs#L230, L255`, `ReceptionPage.tsx#L172` |
| Hủy đơn thuốc | Không kiểm tra role riêng ở UI | `[Authorize(Roles = "Doctor")]` | Chỉ Bác sĩ được hủy đơn thuốc ở Backend | `PharmacyController.cs#L327` |
| Xóa lượt khám chưa ký số | UI không có nút riêng | `[Authorize(Roles = "Admin")]` | Chỉ `Admin` được xóa lượt khám khi `IsDigitallySigned != true` | `ExaminationsController.cs#L133`, `ExaminationService.cs#L396` |
| Xác nhận Cấp cứu (`Emergency`) | `ReceptionPage` có dropdown `triageLevel` | `QueueController` kiểm tra `User.IsInRole("Triage") \|\| User.IsInRole("Doctor")` + `EmergencyReason` | Nếu `Receptionist`, `Admin` hoặc `Patient` gửi `Emergency`, Backend tự hạ xuống `Normal` | `QueueController.cs#L101-L125` |

---

## 3. Ma trận phân quyền chi tiết (RBAC Matrix) (`E1`)

> **Ký hiệu:** `✓` = Được phép hoàn toàn; `Có ĐK` = Có điều kiện ràng buộc (ví dụ: đúng chủ sở hữu IDOR hoặc chỉ loại hóa đơn `Registration`); `✗` = Bị chặn tại Backend hoặc không có quyền; `UI-Only` = Chỉ có trên giao diện/mock `localStorage`, không nối Backend.

### 3.1. Nhóm Xác thực, Tài khoản & Danh mục Bệnh nhân

| Actor | Role kỹ thuật | Chức năng | Quyền xem | Quyền thực hiện | Quyền xác nhận | Endpoint | Bằng chứng mã nguồn (`E1`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Tất cả / Khách** | Public / Authenticated | Đăng nhập mật khẩu, Google OAuth, OTP SĐT, Quên MK | `✗` | `✓` (Đăng ký mới khóa role `"Patient"`) | `✓` (Xác thực OTP/JWT) | `POST /api/auth/login`, `google-login`, `register`, `send-otp`, `verify-otp` | `AuthController.cs#L26-L157` |
| **Người dùng bất kỳ** | `[Authorize]` (8 roles) | Xem/cập nhật hồ sơ cá nhân, ảnh đại diện, đổi mật khẩu | Chỉ bản thân (`✓`) | `✓` | `✓` (`complete-profile` chống chiếm CCCD) | `GET /api/auth/me`, `POST /api/auth/complete-profile`, `PUT /api/auth/profile` | `AuthController.cs#L175-L267`, `AuthService.cs#L760-L785` |
| **Quản trị viên** | `Admin` | Quản lý tài khoản nhân viên, khóa/mở khóa, xem Nhật ký AI MongoDB | Toàn bộ (`✓`) | Tạo user, khóa/mở khóa (`✓`); Xem UI `CatalogsPage` (`UI-Only`) | Kích hoạt/vô hiệu hóa (`✓`) | `GET/POST /api/auth/users`, `PUT .../toggle-status`, `GET /api/ailogs` | `AuthController.cs#L307-L344`, `AILogsController.cs#L24-L25` |
| **Nhân sự y tế** | `Admin, Doctor, Nurse, Receptionist, Triage, Pharmacy, Cashier` | Tra cứu danh sách bệnh nhân | Toàn bộ (`✓`) | Chỉ `Admin, Receptionist, Triage, Nurse, Doctor` được tạo (`✓`); Tất cả nhân sự sửa (`✓`); Chỉ `Admin` xóa (`✓`) | `✗` | `GET /api/patients`, `POST /api/patients`, `PUT /api/patients/{id}`, `DELETE /api/patients/{id}` | `PatientsController.cs#L41-L178` |
| **Bệnh nhân** | `Patient` | Xem & cập nhật hồ sơ bệnh nhân của bản thân | Chỉ hồ sơ `UserId == currentUserId` (IDOR) | Chỉ cập nhật hồ sơ của chính mình (`PUT`); Không tạo/xóa (`✗`) | `✗` | `GET /api/patients/{id}`, `code/{code}`, `identity/{cccd}`, `PUT /api/patients/{id}` | `PatientsController.cs#L30-L36, L54-L153` |

### 3.2. Nhóm Đặt lịch, Tiếp nhận, Check-in QR, Sàng lọc & Hàng chờ

| Actor | Role kỹ thuật | Chức năng | Quyền xem | Quyền thực hiện | Quyền xác nhận | Endpoint | Bằng chứng mã nguồn (`E1`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Bệnh nhân** | `Patient` | Đặt lịch, hủy/đổi lịch hẹn, tự check-in QR lịch hẹn của mình | Chỉ lịch hẹn khớp `CallerAppointmentScope` (`UserId`/SĐT/Mã BN) | Đặt, hủy, dời lịch (`✓`); Gửi `POST /api/queue/issue` (`✓` — nhưng bị tước `Emergency`) | Check-in QR (`✓` với khung giờ VN <= 17:30) | `GET/POST /api/appointments`, `checkin-qr`, `cancel`, `reschedule`, `POST /api/queue/issue` | `AppointmentsController.cs#L493-L578, L770, L1110, L1386, L1488`, `QueueController.cs#L92-L133` |
| **Bệnh nhân** | `Patient` | Xem hàng chờ trong ngày | Chỉ thấy rõ vé của mình; vé người khác bị che PII | Không gọi loa (`✗`), không đổi trạng thái (`✗`) | `✗` | `GET /api/queue` | `QueueController.cs#L54-L87` |
| **NV Tiếp nhận** | `Receptionist` | Quản lý lịch hẹn, mở/khóa slot, tiếp nhận & cấp STT, check-in QR | Toàn bộ (`✓`) | Mở/khóa slot, tạo/đổi trạng thái lịch hẹn, check-in QR, cấp STT (`✓`) | Xác nhận lịch hẹn (`✓`); Không xác nhận Cấp cứu (`✗` — hạ về `Normal`) | `PUT /api/appointments/slots/{id}`, `toggle-lock`, `PUT /{id}/status`, `POST /api/queue/issue`, `PUT /api/queue/{id}/status` | `AppointmentsController.cs#L697, L741, L1110, L1306`, `QueueController.cs#L103-L125, L161` |
| **NV Sàng lọc** | `Triage` | Phân luồng, đo sinh hiệu, xác nhận Cấp cứu (`Emergency`), khóa slot | Toàn bộ (`✓`) | Cấp STT, mở/khóa slot, đo sinh hiệu qua API (`✓`) | Xác nhận `Emergency` (`✓` khi có `EmergencyReason`), Check-in QR (`✓`) | `QueueController.cs#L103-L115`, `POST /api/examinations/{id}/vital-signs`, `AppointmentsController.cs#L697, L741, L1110` | `QueueController.cs#L103-L116`, `ExaminationsController.cs#L255` |
| **Điều dưỡng / YT** | `Nurse` | Xem lịch hẹn, đổi trạng thái lịch hẹn/hàng chờ, nhập sinh hiệu | Toàn bộ (`✓`) | Đổi trạng thái hàng chờ (`✓`), ghi sinh hiệu (`✓`); UI không nút riêng cho `/vital-signs` | Không xác nhận Cấp cứu (`✗`), không Check-in QR (`✗` trên `/appointments/checkin-qr`) | `PUT /api/queue/{id}/status`, `PUT /api/appointments/{id}/status`, `POST /api/examinations/{id}/vital-signs` | `AppointmentsController.cs#L1110, L1306`, `QueueController.cs#L161`, `ExaminationsController.cs#L255` |
| **Bác sĩ** | `Doctor` | Gọi loa bệnh nhân tiếp theo, xác nhận Cấp cứu, nhập sinh hiệu | Toàn bộ (`✓`) | Gọi loa `call-next` (`✓`), đổi trạng thái hàng chờ/lịch hẹn (`✓`) | Xác nhận `Emergency` (`✓`); Check-in QR (`/checkin-qr` chỉ cho `Receptionist,Triage,Patient` -> `✗`) | `POST /api/queue/departments/{id}/call-next`, `QueueController.cs#L103, L193` | `QueueController.cs#L103, L161, L193` |
| **Quản trị viên** | `Admin` | Xem hàng chờ, gọi loa, khóa slot, cập nhật trạng thái lịch hẹn | Toàn bộ (`✓`) | Cấu hình slot (`✓`), gọi loa (`✓`), đổi trạng thái (`✓`) | Không xác nhận Cấp cứu (`✗`), bị loại khỏi `checkin-qr` (`✗`) | `QueueController.cs#L161, L193`, `AppointmentsController.cs#L697, L741, L1306` | `QueueController.cs#L103, L193`, `AppointmentsController.cs#L1110` |
| **Trạm Kiosk** | Kiosk Secret / Staff JWT | Check-in QR, Walk-in CCCD, CLS Return, xem bảng chờ che PII & trạng thái hóa đơn | Che tên PII công khai (`✓`) | Phát STT walk-in / check-in (`✓`), đẩy lại hàng chờ đọc KQ CLS (`✓`) | Không xác nhận `Emergency` (`✗` -> `Priority` theo tuổi/BHYT/Luật 15/2023) | `GET /api/kiosk/{terminals,board,billing/{id}/status}`, `POST /api/kiosk/{parse-scan,checkin,walkin-issue,cls-return}` | `KioskController.cs#L65-L493`, `KioskTerminalValidator.cs` |

### 3.3. Nhóm Khám bệnh, Cận lâm sàng, EMR, Kho Dược, Tài chính & AI

| Actor | Role kỹ thuật | Chức năng | Quyền xem | Quyền thực hiện | Quyền xác nhận | Endpoint | Bằng chứng mã nguồn (`E1`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Bác sĩ** | `Doctor` | Khám SOAP, chẩn đoán ICD-10, kê đơn, chỉ định CLS, ký số EMR, hủy đơn, dùng Trợ lý AI | Toàn bộ lượt khám/EMR/kho thuốc (`✓`) | Tạo/sửa khám, chỉ định CLS, kê đơn, hủy đơn, gọi `/api/ai/*`, ghi `ailogs` (`✓`) | Ký số EMR `POST /sign` & khóa sửa/xóa (`✓`) | `ExaminationsController.cs#L79,L108,L161,L230,L255`, `PharmacyController.cs#L327`, `ClinicalAIController.cs#L39` | `ExaminationsController.cs#L78-L255`, `ClinicalAIController.cs#L39` |
| **Điều dưỡng / YT** | `Nurse` | Trả kết quả CLS (`cls-result`), nhập sinh hiệu (`vital-signs`), xem bệnh án/khám | Toàn bộ (`✓`) | Ghi kết quả CLS, ghi sinh hiệu (`✓`); Không được tạo/sửa phiếu khám hay kê đơn (`✗`) | Xác nhận kết quả CLS (cập nhật `Status`/`Result`) (`✓`) | `PUT /api/examinations/{id}/cls-result`, `POST /api/examinations/{id}/vital-signs` | `ExaminationsController.cs#L230, L255` |
| **Dược sĩ / Nhà thuốc** | `Pharmacy` | Xem đơn thuốc, xem tồn kho thuốc RAM, cấp phát đơn thuốc | Toàn bộ đơn & tồn kho (`✓`) | Cấp phát đơn thuốc 1 lần & trừ tồn kho RAM (`✓`); Không được hủy đơn (`✗`) | Xác nhận đã cấp phát (`Đã cấp phát`, HTTP 409 nếu lặp) (`✓`) | `GET /api/pharmacy/inventory`, `GET /prescriptions`, `POST .../dispense` | `PharmacyController.cs#L107, L117, L171` |
| **Thu ngân** | `Cashier` | Xem hóa đơn, thu tiền mặt, đối soát chuyển khoản VietQR (mọi loại hóa đơn) | Toàn bộ hóa đơn (`✓`) | Thu tiền mặt & đối soát chuyển khoản kèm `transactionRef` >= 6 ký tự (`✓`) | Xác nhận đã thanh toán (`Registration`, `ServiceOrder`, `Prescription`) (`✓`) | `GET /api/billing`, `POST /api/billing/{id}/pay-cash`, `pay-transfer` | `BillingController.cs#L33, L96, L163` |
| **NV Tiếp nhận** | `Receptionist` | Xem hóa đơn, **CHỈ thu phí khám ban đầu (`Registration`)** | Toàn bộ hóa đơn (`✓`) | Thu tiền mặt & đối soát VietQR **chỉ khi `BillingType == "Registration"`** (`Có ĐK`) | Chỉ xác nhận phí khám ban đầu (`✓`); Bị chặn thu `ServiceOrder`/`Prescription` (`✗` - HTTP 400) | `POST /api/billing/{id}/pay-cash`, `pay-transfer` | `BillingController.cs#L113-L119, L180-L186` |
| **Quản trị viên** | `Admin` | Xóa lượt khám chưa ký số, xem AI logs MongoDB, test push, gọi AI (`ClinicalAI`) | Toàn bộ (`✓`) | Xóa lượt khám chưa ký (`✓`), test push (`✓`), dùng AI (`✓`); **Bị chặn** khám/kê đơn/ký EMR, cấp phát thuốc, thu viện phí (`✗`) | Không xác nhận lâm sàng/tài chính/dược (`✗` - HTTP 403) | `DELETE /api/examinations/{id}`, `GET /api/ailogs`, `POST /api/notifications/test-push`, `POST /api/ai/*` | `ExaminationsController.cs#L133`, `PharmacyController.cs#L171`, `BillingController.cs#L96, L163` |
| **Bệnh nhân** | `Patient` | Xem EMR/đơn thuốc của mình, xem hóa đơn của mình, tạo URL VNPay, kiểm tra chữ ký EMR | Chỉ dữ liệu của bản thân (IDOR trên `Examinations`, `Billing`, `CreatePaymentUrl`) | Tạo link VNPay (`✓`), xem thông báo cá nhân (`✓`) | Không tự xác nhận thanh toán (`✗` — do cổng VNPay IPN/Return HMAC-SHA512 hoặc Thu ngân xác nhận) | `GET /api/examinations`, `GET /api/billing`, `POST /api/payment/create-payment-url`, `GET /verify-signature` | `ExaminationsController.cs#L42-L70, L192`, `BillingController.cs#L42-L53`, `PaymentController.cs#L67-L164` |

---

## 4. Xác minh trọng tâm: Ai được phép thu phí khám ban đầu & xác nhận thanh toán? (`E1`)

Đây là câu hỏi kiểm toán bắt buộc ở Phần C. Kết luận chính xác 100% từ mã nguồn Backend (`E1`):

1. **Thu tiền mặt tại quầy (`POST /api/billing/{id}/pay-cash`) và Xác nhận đối soát chuyển khoản VietQR (`POST /api/billing/{id}/pay-transfer?transactionRef=...`):**
   - Thuộc quyền của `[Authorize(Roles = "Cashier,Receptionist")]` (`BillingController.cs#L96, #L163`).
   - **`Cashier` (Thu ngân):** Được thu & xác nhận thanh toán **tất cả các loại hóa đơn** (`Registration`, `ServiceOrder`, `Prescription`).
   - **`Receptionist` (Nhân viên tiếp nhận):** Bị ràng buộc nghiệp vụ tại `BillingController.cs#L113-L119` và `#L180-L186`: **chỉ được phép thu và xác nhận thanh toán đối với `BillingType == "Registration"` (phí khám ban đầu)**. Nếu nhân viên tiếp nhận gửi yêu cầu thu hóa đơn `ServiceOrder` (Cận lâm sàng) hoặc `Prescription` (Toa thuốc), API trả về `HTTP 400 BadRequest` với thông báo yêu cầu chuyển sang quầy Thu ngân.
   - **`Admin` (Quản trị viên):** **Bị từ chối hoàn toàn (HTTP 403 Forbidden)** ở cả hai endpoint thu tiền mặt và đối soát chuyển khoản tại Backend (`BillingController.cs#L93, #L96, #L160, #L163`), nhằm đảm bảo nguyên tắc tách bạch nhiệm vụ quản trị và tài chính. *(Lưu ý bất nhất: Frontend `usePermissions.ts#L86` hiện vẫn để `canProcessBilling = isAdmin || isCashier || isReceptionist`, nên giao diện không ẩn/khóa nút đối với `Admin`)*.
2. **Thanh toán trực tuyến VNPay (`POST /api/payment/create-payment-url`, `GET /api/payment/vnpay-return`, `GET /api/payment/vnpay-ipn`):**
   - Người gọi tạo URL thanh toán có thể là `Patient` (chính chủ hóa đơn hoặc đặt khám online), `Staff`, hoặc **Trạm Kiosk hợp lệ** (`KioskTerminalValidator`).
   - Tuy nhiên, quyền **xác nhận hóa đơn chuyển sang `Paid`** không thuộc về bất kỳ tài khoản người dùng nào gửi cờ trạng thái, mà phụ thuộc vào **chữ ký HMAC-SHA512 của VNPay (`VNPayService.ValidateSignature`)** tại `PaymentController.cs#L170, #L217` kèm kiểm tra số tiền `actualPaidAmount >= billing.TotalAmount` và chống Replay (`SettleBillingTransactionAsync`).
3. **Thanh toán VietQR ở Kiosk & Web Booking Portal:**
   - **Không có webhook ngân hàng tự động.** Mã VietQR chỉ sinh URL ảnh `img.vietqr.io`; Kiosk (`KioskPage.tsx#L373-L413`) polling `GET /api/kiosk/billing/{billingId}/status` mỗi 3 giây cho đến khi **`Cashier`/`Receptionist` xác nhận thủ công** trên `BillingController` hoặc giao dịch hoàn tất qua **VNPay** (`PaymentController`).
   - *Cảnh báo lỗi Frontend nghiêm trọng (`E1`):* Trong Web Admin `BillingPage.tsx#L74` -> `billingService.ts#L164`, hàm `payTransfer(id)` gửi `POST /billing/${id}/pay-transfer` **không truyền `transactionRef`**, nên Backend `BillingController.PayTransfer` (`#L189-L192`) luôn trả `400 BadRequest`, sau đó `billingService.ts#L166-L175` bắt lỗi và ghi giả vào `localStorage`. Vì vậy, đối soát chuyển khoản VietQR từ màn hình `BillingPage` thực tế đang bị lỗi đồng bộ xuống SQL Server trừ phi gọi trực tiếp API kèm `?transactionRef=...`!
