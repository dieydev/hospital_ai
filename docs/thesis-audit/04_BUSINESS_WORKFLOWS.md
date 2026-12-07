# 04 — KIỂM TOÁN 21 LUỒNG NGHIỆP VỤ (BUSINESS WORKFLOWS AUDIT)

> **Tham chiếu:** Commit `590edb2` | Nhánh `audit/post-second-audit-hardening` | Phân cấp bằng chứng: `E1` (Mã nguồn), `E2` (Cấu hình/Seed), `E0` (Chưa đủ bằng chứng).
> **Nguyên tắc:** Mọi trạng thái phân loại (`IMPLEMENTED` / `PARTIAL` / `SIMULATED` / `NOT IMPLEMENTED` / `UNVERIFIED`) dựa trên kiểm tra đường đi thực tế End-to-End từ UI -> API -> CSDL, chỉ rõ các nút thắt, mock fallback hoặc ngắt kết nối.

---

## Tóm tắt tổng quan 21 luồng nghiệp vụ

| STT | Luồng nghiệp vụ | Trạng thái | Tóm tắt thực tế (`E1`, `E2`) |
| :-: | :--- | :--- | :--- |
| 1 | Đăng ký khám trực tiếp (Walk-in) | `IMPLEMENTED` | Chạy qua Quầy Tiếp nhận & Kiosk Sảnh (`/api/queue/issue`, `/api/kiosk/walkin-issue`), chung bảng `HangDoiKhamBenh`; Walk-in quầy chưa tự tạo hóa đơn `Registration` ở SQL Server. |
| 2 | Đặt lịch khám trực tuyến | `IMPLEMENTED` | Mobile/Web Portal gọi `POST /api/appointments`, tự tạo hồ sơ `BenhNhan` nếu chưa có; dùng song song SQL `Appointments` + JSON cache `appointments_data.json`. |
| 3 | Kiểm soát quota & đặt lịch đồng thời | `PARTIAL` | `POST /api/appointments` có `sp_getapplock` + `Serializable` check bảng SQL `LichLamViecBacSi` (`MaxPatients=20`); nhưng **bỏ qua** cấu hình khóa/hạn mức `_cachedSlots` (`MaxCapacity=5`, `IsLocked`) mà UI quản trị và `RescheduleAppointment` đang dùng. |
| 4 | Check-in bằng QR | `IMPLEMENTED` | Hỗ trợ định dạng gọn `MEDQR|...` qua `/api/appointments/checkin-qr` và `/api/kiosk/checkin`; kiểm tra IDOR chính chủ, ngày giờ VN (`<= 17:30` tại Kiosk) và công nợ `Registration`. |
| 5 | Quản lý hàng chờ | `IMPLEMENTED` | Cấp STT duy nhất theo khoa/ngày trong `Serializable` Tx + retry; sắp xếp `Emergency -> Priority -> Normal -> SequenceNumber`; đẩy sự kiện `SignalR` thời gian thực. |
| 6 | Sàng lọc và đo sinh hiệu | `PARTIAL` | Backend có `POST /api/examinations/{id}/vital-signs` lưu `ChiSoSinhHieu` (`Triage,Nurse,Doctor`) và xác nhận `Emergency` tại `QueueController`; nhưng **UI `ReceptionPage.tsx` chỉ lưu sinh hiệu vào `localStorage`**, chưa gọi API `/vital-signs`. |
| 7 | Khám bệnh | `IMPLEMENTED` | `Doctor` tạo/sửa lượt khám SOAP tại `POST/PUT /api/examinations`, sinh mã `LKyyyyMMdd-xxxx` dưới lock `Serializable`; lưu sinh hiệu kèm theo; chặn sửa nếu đã ký số. |
| 8 | Tái khám | `PARTIAL` | Kiosk & SQL hỗ trợ tìm theo `HEN-...` (`FollowUpAppointmentCode`), giữ nguyên `PatientId` cũ và gắn `VisitType="FollowUp"`; nhưng `ExaminationsPage` hiện lưu chi tiết giấy hẹn `followup_appointment_{maBN}` vào `localStorage` thay vì đồng bộ lịch hẹn tái khám qua API, và `ReceptionPage` lưu `previous_exam_{id}` mẫu vào `localStorage`. |
| 9 | Chỉ định cận lâm sàng (CLS) | `PARTIAL` | Bác sĩ chỉ định vào `ChiTietDichVuKham` (`ServiceOrderDetails`) từ danh mục tĩnh ở `ExaminationsPage`; chuyển vé sang `WaitingCLS`; không tự động sinh bản ghi `ServiceOrders` hay hóa đơn `Billing` mới ở Backend. |
| 10 | Trả kết quả cận lâm sàng | `PARTIAL` | Backend có `PUT /api/examinations/{id}/cls-result` (`Nurse,Doctor`) và Kiosk `/api/kiosk/cls-return` chuyển vé thành `ParaclinicalResult` (`Priority`); nhưng **Web Admin không có màn hình hay lời gọi API `/cls-result` nào**. |
| 11 | Kê đơn thuốc | `PARTIAL` | Lưu đơn thuốc vào `ChiTietDonThuoc` cùng lượt khám; nhưng nút **"Liên thông Đơn thuốc Quốc gia (TT 26/2025)"** gọi `/sync-national-erx` **không tồn tại ở Backend**, rơi vào nhánh `catch` sinh mã giả ở client; thuốc chọn từ danh mục tĩnh TS (`drugCatalogData.ts`). |
| 12 | Hồ sơ bệnh án điện tử (EMR) | `PARTIAL` | Lưu và truy vấn `Examinations` có IDOR theo `UserId`; nhưng `MedicalRecordsPage` dùng `emrDataBuilder.ts` tự sinh 2-3 đợt khám mẫu hoặc điền giả trường khám cơ quan/xét nghiệm nếu dữ liệu thật chưa đủ; xuất PDF dùng `window.print()`. |
| 13 | Khóa và xác nhận EMR | `PARTIAL` | `Doctor` ký số HMAC-SHA256 mô phỏng SmartCA (`POST /sign`), khóa `PUT` và `DELETE`; điểm hở: `SignExaminationAsync` không chặn nếu gọi ký lại lần 2 và không kiểm tra CLS còn pending trước khi ký (dù có kiểm tra ở `UpdateExaminationAsync`). |
| 14 | Quản lý viện phí | `PARTIAL` | Backend có `Billings` + `BillingItems` + phân quyền `Cashier/Receptionist`; nhưng **không có cơ chế Backend tự động sinh hóa đơn mới từ đơn thuốc hoặc chỉ định CLS** khi bác sĩ lưu khám (ngoài `KioskController.walkin-issue` và `DataSeeder`); màn hình Mobile `HospitalPaymentView` hoàn toàn dùng dữ liệu mẫu tĩnh. |
| 15 | Thanh toán VNPay | `IMPLEMENTED` | `PaymentController` tạo URL HMAC-SHA512 chống Open Redirect, cố định số tiền theo `Billing` SQL, đối soát IPN/Return (`SettleBillingTransactionAsync`) + chống Replay. Với booking chưa có `Billing` GUID vẫn cho tạo URL theo số tiền client gửi (`10k–50M`). |
| 16 | Đối soát chuyển khoản (VietQR) | `PARTIAL` | VietQR chỉ tạo ảnh `img.vietqr.io` (không có webhook ngân hàng); đối soát thủ công qua `pay-transfer?transactionRef=...`; **lỗi nặng tại Web Admin `billingService.ts#L164`** gọi `pay-transfer` thiếu `transactionRef` gây 400 và fallback `localStorage`. |
| 17 | Cấp phát thuốc | `PARTIAL` | Backend `PharmacyController.DispensePrescription` triển khai tốt khóa 2 lớp chống cấp phát trùng (`409 Conflict`), trừ kho & rollback; nhưng **Web Admin `PharmacyPage.tsx` hoàn toàn ngắt kết nối Backend**, dùng `drugCatalogData.ts` + `localStorage`. |
| 18 | Quản lý kho và tồn kho | `SIMULATED` | Kho thuốc Backend `PharmacyController._inventory` chỉ là `ConcurrentDictionary` **5 mặt hàng cố định trên RAM**, không có bảng SQL Server, mất sạch biến động tồn kho khi khởi động lại container; Web Admin `PharmacyPage` dùng danh mục tĩnh/localStorage độc lập. |
| 19 | Thông báo | `PARTIAL` | Lưu và trả thông báo qua JSON file (`notifications.json`) + polling HTTP `/my-notifications`; **không có FCM thật** trên Mobile (`pubspec.yaml` không cài `firebase_messaging`) và có lỗi gán nhầm `IdentityCardNumber` vào `RecipientPhoneOrId` ở `CallNextPatientAsync`/`SignExaminationAsync`. |
| 20 | Ứng dụng bệnh nhân (Mobile Flutter) | `PARTIAL` | Đăng nhập, hồ sơ, đặt lịch, xem lịch sử khám & hàng chờ gọi API thật; nhưng các màn hình **Thanh toán viện phí (`HospitalPaymentView`), Theo dõi sức khỏe (`HealthMonitorView`), Nhắc uống thuốc (`MedicationReminderView`), Tiêm chủng (`VaccineView`)** hoàn toàn dùng dữ liệu mẫu tĩnh trong code. |
| 21 | Báo cáo và thống kê | `SIMULATED` | Không có Backend Reports API; `ReportsPage.tsx` trộn số liệu nền cố định (`1980` bệnh nhân, `560.000.000đ`) với `examinations`; tất cả biểu đồ `DashboardPage.tsx` và `ReportsPage.tsx` đều là mảng dữ liệu tĩnh (`hardcoded`). |

---

## Phân tích chi tiết từng luồng (1 – 21)

### Luồng 1: Đăng ký khám trực tiếp (Walk-in) — `IMPLEMENTED` (`E1`)
- **Tác nhân:** `Receptionist`, `Triage`, `Nurse`, `Admin` (quầy Tiếp nhận) hoặc Bệnh nhân tự thao tác tại Kiosk Sảnh (`Kiosk Terminal`).
- **Điều kiện trước:** Danh mục Khoa/Phòng khám (`Departments`) đã tồn tại; nếu đăng ký tại Kiosk cần header `X-Kiosk-Terminal-Id`/`X-Kiosk-Terminal-Secret` hợp lệ hoặc JWT Staff (`KioskController.cs#L53-L57`).
- **Luồng chính:**
  - *Kênh quầy Tiếp nhận:* Kiểm tra trùng CCCD (`GET /api/patients/identity/{cccd}`) hoặc SĐT (`GET /api/patients`) -> Tạo mới bệnh nhân (`POST /api/patients`) nếu chưa có (`ReceptionPage.tsx#L350-L382`) -> Gọi `POST /api/queue/issue` cấp STT.
  - *Kênh Kiosk Sảnh:* Nhập họ tên, CCCD (9–12 số), chọn khoa tại `KioskPage` -> `POST /api/kiosk/walkin-issue` (`KioskController.cs#L189-L332`) -> Tự tìm hoặc tạo `BenhNhan`, gắn `VisitType` = `"FollowUp"` nếu từng khám (`Examinations.AnyAsync`), phát STT qua cùng `IQueueService.IssueQueueTicketAsync` và broadcast SignalR.
- **Luồng thay thế:** Nếu Kiosk chọn chế độ khám dịch vụ có tạm ứng trước (`RequirePrepayment = true`) và bệnh nhân không có BHYT (`KioskController.cs#L263-L309`), Kiosk tự sinh `Billing` (`BillingType = "Registration"`, `150.000 VNĐ`, `Status = "Unpaid"`), trả `Outcome = "UNPAID_REQUIRED"` kèm VietQR/VNPay và auto-poll mỗi 3s.
- **Điều kiện từ chối:** CCCD không đủ 9–12 chữ số (`400 BadRequest`); Trạm Kiosk chưa xác thực (`401 Unauthorized`); Không tồn tại khoa (`400`).
- **Điều kiện sau:** Bản ghi `HangDoiKhamBenh` (`Status = "Waiting"`) được lưu vào SQL Server kèm `queue_priority_audit.json`, SignalR phát `"NewPatientInQueue"`, `"ReceiveQueueUpdate"`, `"ReceiveGlobalQueueUpdate"`.
- **API & Service xử lý:** `PatientsController`, `QueueController`, `KioskController` -> `PatientService`, `QueueService`.
- **Bảng dữ liệu liên quan:** `BenhNhan` (`Patients`), `HangDoiKhamBenh` (`QueueTickets`), `KhoaPhong` (`Departments`), `HoaDonVienPhi` (`Billings`), `ChiTietHoaDon` (`BillingItems`).
- **Quy tắc nghiệp vụ & Bất nhất:**
  - Hai kênh (Quầy Tiếp nhận và Kiosk) **dùng chung một bảng hàng chờ SQL Server và chung thuật toán sinh `SequenceNumber`** trong `QueueService.IssueQueueTicketAsync` (`QueueService.cs#L257-L298`), có khóa 2 lớp `SemaphoreSlim` + `Serializable` Tx + Idempotency.
  - *Bất nhất:* Walk-in từ `ReceptionPage` không tạo bản ghi `Billing` trong SQL Server; khi đó `QueueService.HydrateBillingStatusAsync` (`#L467-L470`) gán mặc định `PaymentStatus = "Paid"` cho mọi bệnh nhân chưa có BHYT và chưa có hóa đơn `Unpaid` trong 24h, dẫn đến bỏ lọt phí khám ban đầu nếu lễ tân chưa tự lập hóa đơn (mà Backend cũng không có API `POST /api/billing` để lễ tân tự tạo!).

---

### Luồng 2: Đặt lịch khám trực tuyến — `IMPLEMENTED` (`E1`)
- **Tác nhân:** `Patient` (Mobile Flutter / Web Portal `/booking`), hoặc nhân viên đặt hộ (`Receptionist`, `Triage`, `Admin`).
- **Điều kiện trước:** Đã đăng nhập JWT (`[Authorize]` tại `AppointmentsController.cs#L771`).
- **Luồng chính:** Chọn chuyên khoa / bác sĩ / gói khám / tái khám -> chọn ngày & khung giờ -> nhập thông tin -> `POST /api/appointments` (`CreateAppointment`, `#L772-L1103`). Nếu là `Patient`, Backend khóa `PatientPhone` theo SĐT xác thực của tài khoản để chống giả mạo (`#L793-L805`), tìm bệnh nhân theo thứ tự ưu tiên CCCD -> `PatientCode` -> SĐT -> `UserId` (`#L836-L870`), tự tạo `BenhNhan` mới nếu chưa tồn tại (`#L873-L901`), lưu vào SQL `LichHenKham` và ghi vào `_cachedAppointments` + `appointments_data.json`, trả kèm mã `MEDQR|{id}|{patientCode}[|FOLLOWUP]`.
- **Luồng thay thế:** Nếu đã có lịch hẹn chưa hủy cùng `PatientId` và cùng ngày, trả về ngay bản ghi hiện có (Idempotency, `#L1024-L1034`).
- **Điều kiện từ chối:** Thiếu họ tên/SĐT/ngày/giờ (`400 BadRequest`); Hết quota `DoctorSchedules.MaxPatients` (`400`); Lỗi xung đột khóa DB (`409` / `500`).
- **Điều kiện sau:** Lịch hẹn `Status = "Pending"`, `CheckInStatus = "PendingQR"`; phát SignalR `"ReceiveNewAppointment"`, `"NewPatientInQueue"`, `"ReceiveGlobalQueueUpdate"`.
- **API & Service xử lý:** `AppointmentsController.CreateAppointment` (`AppointmentsController.cs#L770-L1103`).
- **Bảng dữ liệu liên quan:** `LichHenKham` (`Appointments`), `BenhNhan` (`Patients`), `LichLamViecBacSi` (`DoctorSchedules`), `KhoaPhong` (`Departments`), `HoSoNhanVien` (`StaffProfiles`), tệp JSON `appointments_data.json`.
- **Quy tắc nghiệp vụ & Bất nhất:** Giao diện Portal `PatientBookingPage` giữ trạng thái thanh toán VNPay tạm thời trong `localStorage` (`pending_vnpay_apt`), và không tự động sinh bản ghi `Billing` trong SQL Server khi bệnh nhân đặt lịch qua `/api/appointments` (`E1`).

---

### Luồng 3: Kiểm soát quota và đặt lịch đồng thời — `PARTIAL` (`E1`)
- **Tác nhân:** Hệ thống Backend (`AppointmentsController`), Admin/Tiếp nhận/Sàng lọc (cấu hình slot).
- **Điều kiện trước:** Tồn tại bản ghi `LichLamViecBacSi` (`DoctorSchedules`) hoặc tự khởi tạo lịch mặc định `MaxPatients = 20` (`AppointmentsController.cs#L934-L946`).
- **Luồng chính:** Khi nhiều request gọi `POST /api/appointments` đồng thời (`#L949-L1068`), hệ thống thực hiện khóa 2 lớp: (1) `_bookingLock.WaitAsync()` trong tiến trình `QueueService`, (2) `BeginTransactionAsync(IsolationLevel.Serializable)` + gọi Stored Procedure `EXEC sp_getapplock` với `@Resource = "QuotaLock_{schedule.Id}_{yyyyMMdd}_{slotStartTime}"`, `@LockMode = 'Exclusive'`, `@LockTimeout = 10000` (`#L959-L1002`), sau đó đếm `Appointments` (`Status != "Cancelled"`) trong SQL để chặn vượt ngưỡng `schedule.MaxPatients` (`#L1037-L1046`).
- **Luồng thay thế:** Quản trị cấu hình quota hoặc khóa khung giờ bằng `PUT /api/appointments/slots/{id}` và `toggle-lock` (`#L696-L768`), cập nhật `_cachedSlots` + `time_slots_quota.json` và bắn SignalR `"ReceiveTimeSlotUpdated"`.
- **Điều kiện từ chối:** Tranh chấp `sp_getapplock` (`retCode < 0`) hoặc SQL deadlock `1205` trả `409 Conflict` (`#L1004-L1014`); vượt `MaxPatients` trả `400`. Khi dời lịch (`RescheduleAppointment`, `#L1546-L1560`) kiểm tra `matchedSlot.IsLocked` và `MaxCapacity` trên RAM/JSON.
- **Điều kiện sau:** Số lượng đặt lịch trong `DoctorSchedule` không vượt `MaxPatients`.
- **API & Service xử lý:** `AppointmentsController` (`CreateAppointment`, `GetTimeSlots`, `UpdateSlot`, `ToggleSlotLock`, `RescheduleAppointment`).
- **Bảng dữ liệu liên quan:** `LichLamViecBacSi` (`DoctorSchedules`), `LichHenKham` (`Appointments`), tệp `time_slots_quota.json`.
- **Quy tắc nghiệp vụ & Lỗ hổng phân tích (`E1`):**
  - **Lệch nguồn dữ liệu nghiêm trọng (Split-Brain Quota):** `GetTimeSlots`, `UpdateSlot`, `ToggleSlotLock` đọc/ghi trên `_cachedSlots` (`MaxCapacity = 5`, `IsLocked`), nhưng `CreateAppointment` **KHÔNG hề kiểm tra `_cachedSlots` hay cờ `IsLocked`**! Kể cả khi Admin đã bấm **"Khóa khung giờ"** trên Web Admin, `POST /api/appointments` gọi trực tiếp vẫn đặt được cho tới `DoctorSchedule.MaxPatients` (mặc định `20`)!
  - Ngoài ra, truy vấn chọn `DoctorSchedule` tại `#L912-L917` **không lọc theo `DepartmentId`**, và có fallback `FirstOrDefaultAsync()`, nên nhiều chuyên khoa khác nhau cùng khung giờ có thể chia sẻ chung một `ScheduleId` / quota SQL!

---

### Luồng 4: Check-in bằng QR — `IMPLEMENTED` (`E1`)
- **Tác nhân:** `Patient`, `Receptionist`, `Triage` (tại Quầy/App) hoặc qua **Kiosk Sảnh**.
- **Điều kiện trước:** Mã QR dạng gọn `MEDQR|{id}|{patientCode}[|FOLLOWUP]`, hoặc UUID lịch hẹn, CCCD, Mã BN, SĐT, hoặc mã giấy hẹn `HEN-...` (`KioskQrParser.cs`).
- **Luồng chính:**
  - *Qua Kiosk (`POST /api/kiosk/checkin`, `KioskController.cs#L112-L187`):* Phân tích mã -> Tìm ưu tiên: (1) SQL `Appointments`, (2) `_cachedAppointments`, (3) `QueueTickets` trong ngày (`ALREADY_CHECKED_IN`), (4) `Examinations` có `FollowUpAppointmentCode` -> Kiểm tra khung giờ VN & công nợ `Registration` -> Gọi `IssueQueueTicketAsync` cấp STT -> Đổi `Appointment.Status = "CheckedIn"` & bắn SignalR.
  - *Qua Web/App (`POST /api/appointments/checkin-qr`, `AppointmentsController.cs#L1109-L1300`):* Giới hạn `[Authorize(Roles = "Receptionist,Triage,Patient")]`, kiểm tra IDOR nếu caller là `Patient` (`CallerMatchesAppointment` so sánh `UserId`, `PatientCode`, `IdentityCardNumber`, SĐT, `#L1183-L1206`) -> đổi trạng thái thành `"CheckedIn"` / `"CheckedInQR"`.
- **Luồng thay thế:** Nếu đã check-in trước đó, trả ngay kết quả cũ (Idempotency, `AppointmentsController.cs#L1227-L1230`, `KioskController.cs#L599`); nếu chưa thanh toán hóa đơn `Registration`, Kiosk trả `Outcome = "UNPAID_REQUIRED"` kèm mã VietQR/VNPay.
- **Điều kiện từ chối:** Không đúng chủ sở hữu (`403 Forbidden`); lịch đã `"Cancelled"` hoặc `"Completed"` (`400`); chưa đến hoặc đã quá ngày khám theo giờ VN (`400`); ngoài giờ Kiosk tự động sau 17:30 khi không phải Staff (`400`); không tìm thấy (`404`).
- **Điều kiện sau:** `LichHenKham.Status = "CheckedIn"`, tạo/trả `HangDoiKhamBenh`, phát SignalR.
- **API & Service xử lý:** `KioskController.CheckIn`, `AppointmentsController.CheckInWithQr`, `KioskQrParser`, `QueueService`.
- **Bảng dữ liệu liên quan:** `LichHenKham`, `BenhNhan`, `HangDoiKhamBenh`, `HoaDonVienPhi`, `LuotKhamBenh`.
- **Quy tắc nghiệp vụ & Lưu ý (`E1`):** `AppointmentsController.CheckInWithQr` (`#L1265-L1281`) chỉ cập nhật trạng thái lịch hẹn sang `"CheckedIn"`, **không tự sinh `QueueTicket`** (trừ khi Kiosk gọi `/api/kiosk/checkin`, nơi Kiosk vừa đánh dấu `CheckedIn` vừa gọi `IssueQueueTicketAsync`).

---

### Luồng 5: Quản lý hàng chờ — `IMPLEMENTED` (`E1`)
- **Tác nhân:** `Doctor`, `Receptionist`, `Triage`, `Nurse`, `Cashier`, `Admin`, `Patient` (xem), `Kiosk`.
- **Điều kiện trước:** Khoa/Phòng khám đã có trong `Departments`.
- **Luồng chính:** `QueueController.IssueTicket` -> `QueueService.IssueQueueTicketAsync` (`QueueService.cs#L127-L320`) sinh `SequenceNumber` tăng dần bắt đầu từ `101` theo từng khoa và từng ngày dưới `SemaphoreSlim` + `Serializable` Transaction (tối đa 3 lần retry nếu deadlock SQL). Sắp xếp ưu tiên cố định ở cả `GetTodayQueueTicketsAsync` và `CallNextPatientAsync`: `Emergency (0)` -> `Priority (1)` -> `Normal (2)` -> `SequenceNumber` tăng dần (`QueueService.cs#L118-L119, L379-L380`). Bác sĩ bấm gọi số tiếp theo qua `POST /api/queue/departments/{id}/call-next` (`Doctor, Admin`) chuyển trạng thái sang `Calling`.
- **Luồng thay thế:** Cập nhật thủ công trạng thái (`Waiting`, `Calling`, `Processing`, `WaitingCLS`, `Skipped`, `Finished`) qua `PUT /api/queue/{ticketId}/status`.
- **Điều kiện từ chối:** Idempotency chặn cấp vé thứ 2 trong ngày cho cùng `AppointmentId` hoặc cùng `(PatientId, DepartmentId)` khi đang còn vé active (`Waiting`, `Calling`, `Processing`, `WaitingCLS`) (`#L214-L247`); không phải `Triage/Doctor` gửi `Emergency` bị hạ về `Normal` (`QueueController.cs#L101-L125`); gọi loa khi trống hàng chờ trả `404`.
- **Điều kiện sau:** Trạng thái `HangDoiKhamBenh` cập nhật, bắn SignalR `ReceiveQueueStatusChanged` / `ReceiveCallingPatient` / `ReceiveGlobalQueueUpdate`, đồng thời kích hoạt gửi thông báo cho bệnh nhân đang gọi và 2 người kế tiếp.
- **API & Service xử lý:** `QueueController`, `QueueService`, `QueueHub`.
- **Bảng dữ liệu liên quan:** `HangDoiKhamBenh` (`QueueTickets`), tệp JSON `queue_priority_audit.json`.
- **Quy tắc nghiệp vụ & Bất nhất (`E1`):** Metadata phân loại (`PriorityReason`, `QueueType` = `"Exam"`/`"ParaclinicalResult"`, `VisitType`, `PreviousRecordCode`, `EmergencyConfirmedBy/At/Reason`) **chỉ lưu trên RAM và file `queue_priority_audit.json`**, không có cột lưu trong bảng SQL `HangDoiKhamBenh` (`E1`). Ngoài ra, `/api/queue/issue` cho phép caller `Patient` truyền `IsPregnant`/`IsDisabled`/`HasRevolutionaryMerit = true` để nhận mức `Priority` mà không cần nhân viên y tế xác thực (`QueueService.cs#L194-L210`).

---

### Luồng 6: Sàng lọc và đo sinh hiệu — `PARTIAL` (`E1`)
- **Tác nhân:** `Triage`, `Nurse`, `Doctor` (Backend) | `Receptionist`, `Triage`, `Nurse`, `Admin` (UI `ReceptionPage`).
- **Điều kiện trước:** Bệnh nhân đã có mặt trong hàng chờ (`QueueTickets`) hoặc đã có bản ghi `Examination` (với API `/vital-signs`).
- **Luồng chính:**
  - *Backend:* Hỗ trợ 2 cơ chế: (a) Xác nhận Cấp cứu `Emergency` khi cấp STT (`QueueController.cs#L103-L115`) yêu cầu JWT `Triage` hoặc `Doctor` + `EmergencyReason` không rỗng; (b) `POST /api/examinations/{id}/vital-signs` (`[Authorize(Roles = "Triage,Nurse,Doctor")]`, `ExaminationService.cs#L670-L705`) cập nhật sinh hiệu vào `LuotKhamBenh` và thêm bản ghi lịch sử vào `ChiSoSinhHieu` (`VitalSigns`).
  - *Frontend `ReceptionPage.tsx` (`#L140-L195`):* Nhân viên mở Bàn sàng lọc, nhập huyết áp, mạch, nhiệt độ, SpO2, nhịp thở, chiều cao, cân nặng, tính BMI, **nhưng lưu toàn bộ vào `localStorage`** (`hospital_triage_vital_signs` và `vitals_${patientCode}`).
- **Luồng thay thế:** Khi Bác sĩ mở form khám trong `ExaminationsPage.tsx#L1284, L1384`, trang này đọc lại từ `localStorage.getItem('vitals_' + maBN)` (chỉ hoạt động nếu dùng cùng trình duyệt/máy tính!).
- **Điều kiện từ chối:** Tại Backend, `Admin` hoặc `Receptionist` gọi `/vital-signs` nhận `403`; gọi khi chưa tạo `Examination` nhận `404` (`ExaminationService.cs#L673`).
- **Điều kiện sau:** Trên thực tế triển khai nhiều máy trạm (máy Sàng lọc khác máy Bác sĩ), dữ liệu sinh hiệu đo ở quầy Sàng lọc **không truyền qua máy chủ CSDL**.
- **API & Service xử lý:** `ExaminationsController.UpdateVitalSigns`, `ExaminationService.RecordVitalSignsAsync`, `QueueController.IssueTicket`.
- **Bảng dữ liệu liên quan:** `ChiSoSinhHieu` (`VitalSigns`), `LuotKhamBenh` (`Examinations`).
- **Quy tắc nghiệp vụ & Điểm gãy (`E1`):** API `POST /api/examinations/{id}/vital-signs` đòi hỏi phải có `examinationId` tồn tại trước, trong khi lúc bệnh nhân vừa qua bàn Sàng lọc trước khám thì bác sĩ chưa tạo `Examination`! Vì vậy đội phát triển đã để Frontend lưu tạm vào `localStorage`.

---

### Luồng 7: Khám bệnh — `IMPLEMENTED` (`E1`)
- **Tác nhân:** `Doctor` (Backend) | `Admin, Doctor, Nurse` (xem/vào trang `ExaminationsPage`, chỉ `Doctor` lưu được qua API).
- **Điều kiện trước:** Đăng nhập `Doctor`; bệnh nhân đã có trong bảng `BenhNhan` (`Patients`).
- **Luồng chính:** Bác sĩ gọi loa `call-next` -> Mở form khám SOAP trên `ExaminationsPage` -> Xem sinh hiệu/tiền sử -> Nhập S (triệu chứng), O (chỉ số sinh hiệu), A (chẩn đoán ICD-10 chính/phụ từ `ICD10_CATALOG` tĩnh + gợi ý AI), P (hướng xử trí, kê đơn, chỉ định CLS) -> Bấm lưu gọi `POST /api/examinations` (`ExaminationService.CreateExaminationAsync`, `#L89-L253`). Hệ thống tạo mã `LKyyyyMMdd-xxxx` dưới `_examCodeLock` + `Serializable` Tx, lưu `LuotKhamBenh`, `ChiTietDonThuoc`, `ChiTietDichVuKham`, đồng thời thêm 1 dòng `ChiSoSinhHieu`; sau đó UI cập nhật vé hàng chờ sang `WaitingCLS` (nếu có CLS chưa có kết quả) hoặc `Finished` (`ExaminationsPage.tsx#L819-L824`).
- **Luồng thay thế:** Cập nhật lượt khám đang dở bằng `PUT /api/examinations/{id}` (`UpdateExaminationAsync`, `#L255-L389`).
- **Điều kiện từ chối:** Không phải role `Doctor` nhận `403`; chỉnh sửa lượt khám đã ký số nhận `409 Conflict` (`#L266-L269`); cố đổi trạng thái thành `"Hoàn thành"` khi còn `ServiceOrderDetail` hoặc `ServiceOrder` chưa có kết quả hoặc chưa hủy nhận `409` (`#L294-L313`).
- **Điều kiện sau:** Lượt khám lưu vào SQL Server; Backend ghi đè `DoctorId` từ JWT `ClaimTypes.NameIdentifier` để chống giả mạo danh tính bác sĩ (`ExaminationsController.cs#L85-L89`).
- **API & Service xử lý:** `ExaminationsController` (`CreateExamination`, `UpdateExamination`), `ExaminationService`.
- **Bảng dữ liệu liên quan:** `LuotKhamBenh` (`Examinations`), `ChiSoSinhHieu` (`VitalSigns`), `ChiTietDonThuoc` (`PrescriptionDetails`), `ChiTietDichVuKham` (`ServiceOrderDetails`), `HangDoiKhamBenh` (`QueueTickets`).

---

### Luồng 8: Tái khám — `PARTIAL` (`E1`)
- **Tác nhân:** `Doctor`, `Receptionist`, `Patient` (qua Portal/App hoặc Kiosk).
- **Điều kiện trước:** Bệnh nhân đã có hồ sơ `BenhNhan` (hoặc giấy hẹn tái khám `HEN-...`, hoặc đợt khám cũ).
- **Luồng chính:**
  - *Tạo giấy hẹn cuối buổi khám:* Khi chọn `disposition = 'outpatient'` trên `ExaminationsPage.tsx#L860-L911`, Frontend tự sinh mã `HEN-...`, vẽ QR `MEDQR|HEN-...|{maBN}|...` để in và **lưu chi tiết giấy hẹn vào `localStorage` (`followup_appointment_${maBN}`)**; khi tạo khám mới `POST /api/examinations`, `FollowUpAppointmentCode` có trường trên Entity SQL (`Examination.cs`) nhưng cần được truyền trong DTO mới lưu được.
  - *Đặt lịch tái khám online:* App/Portal lọc các đợt khám/lịch hẹn cũ (`GET /api/appointments/followups/{patientCodeOrPhone}`) và đặt lại `appointmentType: "FollowUp"`.
  - *Tiếp nhận tái khám tại Kiosk (`KioskController.cs#L173-L176, L677-L730`):* Quét mã `HEN-...` tìm trong `Examinations.FollowUpAppointmentCode`, **giữ nguyên `PatientId` cũ**, đọc chẩn đoán/khoa lần trước (`PreviousExam`), cấp vé hàng chờ mới (`VisitType = "FollowUp"`) và tạo lượt khám mới (`New Encounter`) sau đó.
- **Luồng thay thế:** Quầy lễ tân (`ReceptionPage.tsx#L229-L312`) mở modal Tiếp nhận tái khám; tuy nhiên đoạn code `#L284-L292` ghi đè sẵn một bản ghi mẫu `previous_exam_{patientId}` (`icd10Code: 'K29.7'`, `plan: 'Uống thuốc 7 ngày...'`) vào `localStorage` để demo màn hình Bác sĩ.
- **Điều kiện từ chối:** Lịch hẹn/giấy hẹn không tồn tại (`404`); hóa đơn khám ban đầu chưa đóng tại Kiosk (`UNPAID_REQUIRED`).
- **Điều kiện sau:** Đảm bảo không tách trùng `PatientId` khi tra đúng CCCD/Mã BN/giấy hẹn; lượt khám mới liên kết lịch sử qua `PreviousRecordCode` và cùng `PatientId`.
- **API & Service xử lý:** `KioskController` (`FindFollowUpExaminationAsync`, `ProcessFollowUpExamCheckInAsync`), `AppointmentsController` (`GetPatientFollowUps`), `ExaminationsPage`, `ReceptionPage`.
- **Bảng dữ liệu liên quan:** `BenhNhan`, `LuotKhamBenh`, `LichHenKham`, `HangDoiKhamBenh`.

---

### Luồng 9: Chỉ định cận lâm sàng (CLS) — `PARTIAL` (`E1`)
- **Tác nhân:** `Doctor` (Backend & UI `ExaminationsPage`).
- **Điều kiện trước:** Đang trong phiên khám bệnh (`ExaminationsPage`).
- **Luồng chính:** Trong tab *"III. Chỉ Định Cận Lâm Sàng"*, bác sĩ thêm dịch vụ từ mảng tĩnh `STANDARD_PARACLINICAL_CATALOG` (`ExaminationsPage.tsx#L192-L220`), chọn tên xét nghiệm/CĐHA -> bấm Lưu khám (`POST/PUT /api/examinations`). Các mục được lưu vào bảng `ChiTietDichVuKham` (`ServiceOrderDetails`) với trạng thái `"Đã chỉ định"` và hồ sơ khám giữ trạng thái `"Chờ kết quả CLS"`; vé hàng chờ chuyển sang `WaitingCLS` (`#L802-L824`).
- **Luồng thay thế:** Không có thêm chỉ định nào thì trạng thái mặc định `"Hoàn thành"`.
- **Điều kiện từ chối:** Chưa chọn bệnh nhân; không phải role `Doctor`.
- **Điều kiện sau:** Ghi nhận chi tiết chỉ định trong `ServiceOrderDetails`; `ExaminationsPage` hiện trạng thái chờ CLS.
- **API & Service xử lý:** `ExaminationService.CreateExaminationAsync` / `UpdateExaminationAsync`.
- **Bảng dữ liệu liên quan:** `LuotKhamBenh`, `ChiTietDichVuKham` (`ServiceOrderDetails`), `HangDoiKhamBenh`.
- **Quy tắc nghiệp vụ & Khoảng trống (`E1`):**
  - Hệ thống có 2 bảng CLS song song là `ServiceOrderDetails` (`ChiTietDichVuKham` — đang dùng) và `ServiceOrders`/`ServiceResults` (bảng quan hệ chuẩn trong `HospitalDbContext` và được `ExaminationService.UpdateExaminationAsync#L302` & `KioskController.ProcessClsReturn#L388` truy vấn). Tuy nhiên `CreateExaminationAsync` chỉ ghi vào `ServiceOrderDetails`, **không tạo dòng `ServiceOrders` và không tự sinh hóa đơn `Billing` loại `ServiceOrder`**!

---

### Luồng 10: Trả kết quả cận lâm sàng — `PARTIAL` (`E1`)
- **Tác nhân:** `Nurse`, `Doctor` (Backend) | Bệnh nhân tự quét quay lại phòng khám (Kiosk).
- **Điều kiện trước:** Lượt khám đã có `ServiceOrderDetails` hoặc `ServiceOrders`.
- **Luồng chính:**
  - *Bước nhập kết quả (Chỉ có API Backend, thiếu UI):* Backend cung cấp `PUT /api/examinations/{id}/cls-result` (`ExaminationsController.cs#L229-L250`, `[Authorize(Roles = "Nurse,Doctor")]`) -> `UpdateClsResultAsync` cập nhật `Result` và `Status = "Đã có kết quả"` trên `ServiceOrderDetail`. **Thực tế kiểm toán (`E1`): toàn bộ Web Admin KHÔNG có màn hình hay lời gọi API `/cls-result` nào; route `/cls-pacs` trỏ về `ExaminationsPage`!**
  - *Bước quay lại phòng khám đọc KQ CLS:* Bệnh nhân quét mã tại Kiosk (`POST /api/kiosk/cls-return`, `KioskController.cs#L335-L490`): kiểm tra hóa đơn `ServiceOrder` chưa thanh toán (`UNPAID_CLS`) -> kiểm tra các dịch vụ CLS có kết quả -> nếu `completedCount == 0` trả `PENDING_RESULTS` -> nếu có >= 1 kết quả gọi `MarkTicketAsParaclinicalReturnAsync` nâng vé thành `Priority` + `QueueType = "ParaclinicalResult"` và đưa lại vào hàng đợi ưu tiên bác sĩ. Trên `ExaminationsPage.tsx#L587-L654` cũng có modal *"Quét QR quay lại đọc KQ CLS"* nhưng chỉ cập nhật local state/queueService UI.
- **Luồng thay thế:** Không có kết quả -> `PENDING_RESULTS`; chưa thanh toán hóa đơn CLS -> `UNPAID_CLS` kèm VietQR/VNPay.
- **Điều kiện từ chối:** Role khác `Nurse`/`Doctor` gọi `/cls-result` bị `403`; chưa có chỉ định CLS trả `404` tại Kiosk.
- **Điều kiện sau:** Cho phép Bác sĩ kết luận hoàn tất lượt khám sau khi các CLS có kết quả hoặc đã hủy.
- **API & Service xử lý:** `ExaminationsController.UpdateClsResult`, `KioskController.ProcessClsReturn`, `QueueService.MarkTicketAsParaclinicalReturnAsync`.
- **Bảng dữ liệu liên quan:** `ChiTietDichVuKham` (`ServiceOrderDetails`), `PhieuChiDinhCLS` (`ServiceOrders`), `KetQuaCanLamSang` (`ServiceResults`), `HoaDonVienPhi` (`Billings`), `HangDoiKhamBenh`.

---

### Luồng 11: Kê đơn thuốc — `PARTIAL` (`E1`)
- **Tác nhân:** `Doctor`.
- **Điều kiện trước:** Đã chọn thuốc, liều dùng, số lượng trong phiên khám.
- **Luồng chính:** Bác sĩ chọn thuốc từ danh mục tĩnh `src/web-admin/src/data/drugCatalogData.ts` -> có thể bấm kiểm tra tương tác thuốc (`POST /api/ai/check-drug-interactions` — thực tế chạy đối chiếu 5 cặp tương tác hardcode tại Backend `ClinicalAIController.cs#L477-L560`) -> lưu đơn vào `PrescriptionDetails` khi gọi `POST/PUT /api/examinations` -> in đơn thuốc (`window.print()`).
- **Luồng thay thế:** Nút sao chép đơn đợt trước (`handleCopyPreviousPrescription`, `ExaminationsPage.tsx#L567-L574`) sao chép `previousExam.prescriptionDetails` vào state form.
- **Điều kiện từ chối:** Chặn cập nhật đơn nếu hồ sơ đã ký số (`IsDigitallySigned == true`).
- **Điều kiện sau:** Dữ liệu đơn thuốc nằm trong `ChiTietDonThuoc` (`PrescriptionDetails`), `Examination.PrescriptionDispenseStatus` mặc định là `"Chờ cấp phát"`.
- **API & Service xử lý:** `ExaminationService`, `ClinicalAIController`, `examinationService.ts`.
- **Bảng dữ liệu liên quan:** `ChiTietDonThuoc` (`PrescriptionDetails`), `LuotKhamBenh`.
- **Quy tắc nghiệp vụ & Điểm mô phỏng (`E1`):**
  - Chức năng *"Liên thông Đơn thuốc điện tử Quốc gia (TT 26/2025/TT-BYT)"* trên `ExaminationsPage.tsx#L720-L735` gọi `POST /api/examinations/{id}/sync-national-erx` (`examinationService.ts#L269`), nhưng **endpoint này không tồn tại trên Backend** -> luôn rơi vào khối `catch` (`#L271-L285`) để sinh mã ngẫu nhiên `74001_...` và đường dẫn giả `donthuocquocgia.vn`.
  - Việc kê đơn không trừ hay giữ chỗ tồn kho trước và không tự động sinh hóa đơn tiền thuốc (`BillingType = "Prescription"`).

---

### Luồng 12: Hồ sơ bệnh án điện tử (EMR) — `PARTIAL` (`E1`)
- **Tác nhân:** `Doctor`, `Nurse`, `Admin` (Web Admin `/emr`); `Patient` (Mobile App `MedicalHistoryView`).
- **Điều kiện trước:** Đã đăng nhập hợp lệ.
- **Luồng chính:**
  - *Web Admin (`MedicalRecordsPage.tsx`):* Tải danh sách bệnh nhân và lượt khám (`GET /api/patients`, `GET /api/examinations`).
  - *Mobile App (`PatientProvider.fetchMedicalHistory`):* Gọi `GET /api/examinations?patientId=...`, Backend lọc chặt theo `PatientUserId == currentUserId` (`ExaminationsController.cs#L42-L45`).
- **Luồng thay thế & Bất nhất nghiêm trọng (`E1`):** Trong `MedicalRecordsPage.tsx#L101`, mọi bệnh nhân đều đi qua `buildPatientComprehensiveEMR(patient, existingExams)` tại `src/web-admin/src/utils/emrDataBuilder.ts#L11-L27`: nếu bệnh nhân chưa có lượt khám nào trong SQL Server, **hàm `generateClinicalExamsForPatient(patient)` tự sinh ra 2–3 đợt khám giả**; còn nếu đã có lượt khám thật, `enrichExaminationWithStandards` tự điền thêm các trường khám tim mạch, hô hấp, xét nghiệm CBC, nơi ĐKCB ban đầu mặc định bằng văn bản mẫu cố định!
- **Xuất PDF (`E1`):** Chức năng *"Xuất EMR (PDF)"* trên Web Admin thực chất mở Modal xem trước bản in và gọi `window.print()` của trình duyệt (`MedicalRecordsPage.tsx#L1330`), không dùng thư viện tạo file PDF phía server/client. Trên Mobile App (`medical_history_view.dart`), cần kiểm tra chi tiết phần xuất PDF ở Phase 4 (chỉ có xem lịch sử + tái khám/nhắc thuốc).
- **API & Service xử lý:** `ExaminationsController.GetExaminations`, `emrDataBuilder.ts`.
- **Bảng dữ liệu liên quan:** `LuotKhamBenh`, `ChiSoSinhHieu`, `ChiTietDonThuoc`, `ChiTietDichVuKham`, `BenhNhan`.

---

### Luồng 13: Khóa và xác nhận EMR — `PARTIAL` (`E1`)
- **Tác nhân:** `Doctor` (chỉ role `Doctor` được ký số; `Admin` bị chặn HTTP 403); Bất kỳ ai (quét QR xác thực công khai).
- **Điều kiện trước:** Tồn tại lượt khám `Examinations` trong SQL Server.
- **Luồng chính:** Bác sĩ bấm Ký số -> `POST /api/examinations/{id}/sign` (`[Authorize(Roles = "Doctor")]`, `ExaminationService.cs#L488-L558`). Hệ thống ghép chuỗi `ExaminationCode|PatientCode|ICD10Code|Subjective|Assessment|Plan|prescriptionSummary|ExaminationDate`, băm SHA-256 -> ký HMAC-SHA256 bằng khóa bí mật cấu hình (`BYT.SMARTCA.{base64}`), gán `IsDigitallySigned = true`, `SignedAt = DateTime.UtcNow`, `Status = "Hoàn thành"`, lưu SQL. Endpoint công khai `GET /api/examinations/{id}/verify-signature` (`[AllowAnonymous]`, rate limit 60 req/phút/IP) tính lại hash & HMAC bằng `FixedTimeEquals` để kiểm chứng toàn vẹn và che PII người bệnh/bác sĩ (`#L568-L650`).
- **Luồng thay thế:** Khi `IsDigitallySigned == true`, `UpdateExaminationAsync` (`#L266-L269`) và `DeleteExaminationAsync` (`#L396-L399`) ném `InvalidOperationException` -> HTTP `409 Conflict`.
- **Điều kiện từ chối / Lỗ hổng kiểm chứng (`E1`):**
  1. `SignExaminationAsync` (`#L488-L527`) **không kiểm tra `if (exam.IsDigitallySigned == true)` trước khi ký**, nên cùng bác sĩ (hoặc bác sĩ khác) có thể ký đè lại hồ sơ đã khóa.
  2. `SignExaminationAsync` **không thực thi kiểm tra CLS còn pending** (khác với `UpdateExaminationAsync#L294-L313`) và trực tiếp set `exam.Status = "Hoàn thành"`.
  3. Cơ chế mật mã là **HMAC-SHA256 dùng khóa đối xứng chung của máy chủ** (`SmartCA Demo`), không dùng chứng thư số PKI/RSA cá nhân hay HSM/USB Token của từng bác sĩ (mã nguồn cũng tự ghi chú rõ ràng tại `#L554-L556, L648`).
  4. Frontend `MedicalRecordsPage.tsx#L134` truyền cứng mã PIN `'123456'`, và `SignExaminationRequestDto.PinCode` cũng không được kiểm tra giá trị tại Backend (`#L510-L517` không hề đọc `dto.PinCode`!).

---

### Luồng 14: Quản lý viện phí — `PARTIAL` (`E1`)
- **Tác nhân:** `Cashier`, `Receptionist` (xem và thu); `Patient` (xem hóa đơn của mình); `Admin` (bị chặn thu tại Backend).
- **Điều kiện trước:** Bản ghi `Billings` + `BillingItems` đã có trong SQL Server (hiện chỉ được tạo từ `DataSeeder.SeedAsync` hoặc `KioskController.WalkInIssue` với `RequirePrepayment = true`).
- **Luồng chính:**
  - `GET /api/billing` (`BillingController.cs#L33-L90`) trả danh sách hóa đơn (`Patient` chỉ thấy hóa đơn có `Patient.UserId == parsedUserId`).
  - Thu tiền mặt: `POST /api/billing/{id}/pay-cash` (`Cashier` thu mọi loại; `Receptionist` chỉ thu `BillingType == "Registration"`) -> cập nhật `Billing.Status = "Paid"`, `PaidAt`, `PaymentMethod = "Tiền mặt"`, nếu `BillingType == "Registration"` & có `ExaminationId` thì set `Examination.Status = "Paid"`, nếu `ServiceOrder` có `ReferenceId` thì set `ServiceOrder.Status = "Paid"`.
- **Luồng thay thế:** Trên Web Admin `BillingPage.tsx`, nếu API lỗi thì `billingService.ts` rơi về `hospital_billing_invoices` trong `localStorage`.
- **Điều kiện từ chối:** Hóa đơn đã `Paid` (`400`); `Receptionist` thu loại khác `Registration` (`400`); `Admin` hoặc role lâm sàng thu (`403`).
- **Điều kiện sau:** `HoaDonVienPhi.Status = "Paid"`.
- **API & Service xử lý:** `BillingController`.
- **Bảng dữ liệu liên quan:** `HoaDonVienPhi` (`Billings`), `ChiTietHoaDon` (`BillingItems`), `LuotKhamBenh`, `PhieuChiDinhCLS`.
- **Khoảng trống lớn (`E1`):**
  - **Không có cơ chế sinh hóa đơn tự động khi Bác sĩ kê đơn thuốc (`Prescription`) hoặc chỉ định CLS (`ServiceOrder`)!** Hóa đơn xem trong Demo chủ yếu từ `DataSeeder` hoặc thu tạm ứng `Registration` 150.000đ tại Kiosk.
  - Trên **Mobile App (`hospital_payment_view.dart#L19-L74`)**, màn hình Thanh toán viện phí chỉ hiển thị danh sách `_pendingBills` và `_paidBills` cố định (hardcode), chưa kết nối `GET /api/billing`.
  - Màn hình Web *"Giám định BHYT 79a"* (`/insurance`) trỏ thẳng về `BillingPage` (`AppRoutes.tsx#L155`), chỉ nhân `totalRevenue * 0.7` hiển thị ước tính (`BillingPage.tsx#L110`), chưa có nghiệp vụ tính đồng chi trả 80%/95%/100% hay xuất XML 79a/4210.

---

### Luồng 15: Thanh toán VNPay — `IMPLEMENTED` (`E1`)
- **Tác nhân:** `Patient`, `Staff`, hoặc `Kiosk Terminal`; Hệ thống cổng VNPay Sandbox (`sandbox.vnpayment.vn`).
- **Điều kiện trước:** Phiên đã đăng nhập JWT hoặc có header trạm Kiosk hợp lệ (`PaymentController.cs#L71-L78`); hóa đơn `Billing` chưa `Paid`.
- **Luồng chính:**
  - Gọi `POST /api/payment/create-payment-url`: Kiểm tra quyền sở hữu `Billing` nếu `OrderId` là `Guid` (`#L105-L157`), **lấy `TotalAmount` từ SQL Server** (không tin số tiền client với hóa đơn GUID), kiểm tra `ReturnUrl` theo whitelist domain (`ResolveSafeReturnUrl`, `#L38-L64`), tạo URL có chữ ký HMAC-SHA512 (`VNPayService.cs`).
  - Sau khi thanh toán trên VNPay, VNPay gọi về `vnpay-return` (`#L166`) hoặc server-to-server webhook `vnpay-ipn` (`#L212`, `[AllowAnonymous]`).
  - `SettleBillingTransactionAsync` (`PaymentController.cs#L257-L335`) xác thực chữ ký HMAC bằng `CryptographicOperations.FixedTimeEquals` (`VNPayService.cs`), mở khóa 2 lớp `_vnpaySettleLock` + `Serializable` Tx, kiểm tra `actualPaidAmount >= billing.TotalAmount` (`RspCode "04"`), chống Replay bằng `TransactionRef` dạng `VNPAY-{TxnNo}`, cập nhật `Billing.Status = "Paid"` + cập nhật `Examination`/`ServiceOrder`.
- **Luồng thay thế:** Khi đặt khám mới trên Portal/App chưa có bản ghi `Billing` GUID trong SQL (`OrderId` là chuỗi không phải GUID, `PaymentController.cs#L88-L103`), hệ thống chấp nhận số tiền client gửi trong khoảng `10.000 – 50.000.000 VNĐ` để tạo URL VNPay — nhưng khi callback về, vì `vnp_TxnRef` không parse thành `Billing.Id` (`Guid`), hàm `SettleBillingTransactionAsync` không được gọi ở `vnpay-return`/`vnpay-ipn` (`#L190, L232`).
- **Điều kiện từ chối:** Chưa xác thực (`401`); xem/trả hóa đơn người khác (`403`); chữ ký sai (`400`/`RspCode 97`); thiếu tiền (`04`); replay (`REPLAY`/`02`).
- **Điều kiện sau:** Hóa đơn GUID chuyển `Paid`, Kiosk tự mở khóa cấp STT trong vòng 3 giây.
- **API & Service xử lý:** `PaymentController`, `VNPayService`.
- **Bảng dữ liệu liên quan:** `HoaDonVienPhi` (`Billings`), `ChiTietHoaDon`, `LuotKhamBenh`, `PhieuChiDinhCLS`.

---

### Luồng 16: Đối soát chuyển khoản (VietQR) — `PARTIAL` (`E1`)
- **Tác nhân:** `Cashier`, `Receptionist` (đối soát thủ công).
- **Điều kiện trước:** Hóa đơn ở trạng thái `Unpaid`; bệnh nhân đã chuyển khoản qua ảnh QR `img.vietqr.io`.
- **Luồng chính (Backend):** Thu ngân (hoặc Tiếp nhận đối với phí `Registration`) kiểm tra giao dịch ngân hàng bên ngoài rồi gọi `POST /api/billing/{id}/pay-transfer?transactionRef=<MÃ_CHUẨN_CHI>` (`BillingController.cs#L162-L254`). Backend bắt buộc `transactionRef >= 6` ký tự, từ chối các chuỗi giữ chỗ (`123456`, `string`, `transactionref`, `test`, `null`), kiểm tra trùng lặp `TransactionRef` bằng DB query + ràng buộc `Unique Index` catch `DbUpdateException` -> `409 Conflict`. Sau đó cập nhật `Billing.Status = "Paid"`.
- **Điều kiện từ chối:** Thiếu/sai `transactionRef` (`400`); trùng mã giao dịch (`409`); `Admin` gọi (`403`); `Receptionist` đối soát hóa đơn ngoài `Registration` (`400`).
- **Lỗi đồng bộ Frontend & Thông tin ngân hàng (`E1`):**
  1. **Không có Webhook ngân hàng/Sao kê tự động:** Mọi giao dịch VietQR đều cần đối soát thủ công hoặc qua luồng VNPay; riêng nút *"Tôi đã chuyển khoản"* trong `PatientBookingPage` cần được đối chiếu thêm ở Phase 4 nhưng ở `BillingPage` chắc chắn là đối soát thủ công.
  2. **Lỗi gãy kết nối tại Web Admin:** `BillingPage.tsx#L74` gọi `billingService.payTransfer(id)` (`billingService.ts#L164`) **không gửi tham số `transactionRef`**, làm Backend luôn từ chối `400 BadRequest` và `billingService` tự fallback ghi vào `localStorage`!
  3. **Bất nhất số tài khoản nhận VietQR:** `KioskController.cs#L36-L38` & `kioskService.ts#L331` dùng MB Bank `0336022526` (`BENH VIEN DA KHOA D-MEDICAL`), trong khi `BillingPage.tsx#L263` & `PatientBookingPage.tsx#L3498` dùng MB Bank `1990002026` (`BV DA KHOA HOSPITAL AI`).

---

### Luồng 17: Cấp phát thuốc — `PARTIAL` (`E1`)
- **Tác nhân:** `Pharmacy` (Backend & UI); `Doctor` (chỉ có quyền hủy đơn ở Backend).
- **Điều kiện trước:** Đơn thuốc (`Examinations` + `PrescriptionDetails`) tồn tại; `PrescriptionDispenseStatus == "Chờ cấp phát"`.
- **Luồng chính (Backend API):** `POST /api/pharmacy/prescriptions/{id}/dispense` (`[Authorize(Roles = "Pharmacy")]`, `PharmacyController.cs#L170-L320`) dùng khóa 2 lớp (`_dispenseLock` + `Serializable` Tx): kiểm tra đơn chưa `"Đã hủy"`, chưa `"Đã cấp phát"` (nếu đã cấp phát trả **`409 Conflict` — chống cấp phát 2 lần**), kiểm tra hạn sử dụng & đủ số lượng tồn trong `_inventory` -> trừ tồn kho -> gán `PrescriptionDispenseStatus = "Đã cấp phát"`, `PrescriptionDispensedAt`, `PrescriptionDispensedBy` và `SaveChangesAsync()`. Nếu lưu SQL thất bại thì hoàn lại `_inventory` và `RollbackAsync()`.
- **Luồng thay thế:** `POST /api/pharmacy/prescriptions/{id}/cancel` (`[Authorize(Roles = "Doctor")]`, `#L326-L355`) đổi trạng thái sang `"Đã hủy"` (không hủy được đơn đã cấp phát).
- **Thực trạng tách rời UI (`E1`):**
  - **Web Admin `PharmacyPage.tsx` KHÔNG gọi bất kỳ API `/api/pharmacy/*` nào (`E1`)!** Trang này đọc/ghi hoàn toàn trên `localStorage` với danh sách mẫu `SAMPLE_DISPENSING_PRESCRIPTIONS` & `HOSPITAL_DRUG_CATALOG` (`drugCatalogData.ts`). Do đó, đơn thuốc bác sĩ vừa kê từ `ExaminationsPage` lưu vào SQL Server sẽ **không hiển thị sang `PharmacyPage`** trừ khi viết lại kết nối API.
- **API & Service xử lý:** `PharmacyController` (Backend), `PharmacyPage.tsx` (UI cục bộ).
- **Bảng dữ liệu liên quan:** `LuotKhamBenh` (`Examinations` — 3 cột trạng thái cấp phát), `ChiTietDonThuoc` (`PrescriptionDetails`).

---

### Luồng 18: Quản lý kho và tồn kho — `SIMULATED` (`E1`)
- **Tác nhân:** `Pharmacy`, `Admin`, `Doctor` (xem tồn kho).
- **Thực tế triển khai:**
  - **Backend (`PharmacyController.cs#L37-L111`):** Kho thuốc `_inventory` là một `static readonly ConcurrentDictionary<string, MedicineInventoryItem>` khởi tạo sẵn **5 mã thuốc cố định** (`PARA-500`, `AMOX-500`, `IBU-400`, `CEF-500`, `OMEP-20`). **Không có bảng Kho thuốc, Lô thuốc, Phiếu nhập/xuất kho hay Vật tư y tế nào trong SQL Server (`HospitalDbContext`)**. Mọi biến động trừ kho khi cấp phát qua API sẽ **mất hoàn toàn khi restart service** và không đồng bộ nếu scale > 1 container `ExaminationService`. Không có API nhập kho (`POST inventory`), điều chỉnh tồn hay phê duyệt phiếu xuất kho.
  - **Frontend (`PharmacyPage.tsx`, `CatalogsPage.tsx`):** Dùng mảng danh mục thuốc `HOSPITAL_DRUG_CATALOG` trong RAM/JSON trình duyệt + `localStorage`. Việc nhập/sửa thuốc ở Frontend không ghi xuống Backend.

---

### Luồng 19: Thông báo — `PARTIAL` (`E1`)
- **Tác nhân:** Hệ thống Backend (`QueueService`, `ExaminationService`), `Admin` (`test-push`), `Patient` (Mobile App & Web Portal).
- **Luồng chính:**
  - Khi gọi loa bệnh nhân (`QueueService.CallNextPatientAsync#L388-L428`) hoặc ký số EMR (`ExaminationService.SignExaminationAsync#L532-L541`), Backend gọi `FcmNotificationService` lưu `PushNotificationDto` vào `_notificationStore` + file JSON `notifications.json` (giới hạn 500 bản ghi, `FcmNotificationService.cs#L58`), đồng thời nếu có cấu hình `Firebase:ServerKey` / `FIREBASE_SERVER_KEY` thì gửi HTTP POST đến legacy endpoint `https://fcm.googleapis.com/fcm/send` (`#L158-L188`).
  - Mobile App (`NotificationsView` -> `api_service.dart#L258-L277`) lấy danh sách bằng HTTP GET `/api/notifications/my-notifications?phoneOrId=...` và đánh dấu đã đọc `/mark-read/{id}`.
- **Giới hạn & Lỗi kỹ thuật thực tế (`E1`):**
  1. **Không có Push Notification thật trên Mobile App:** Kiểm tra toàn bộ `src/mobile-patient/lib/` không chứa thư viện Firebase (`firebase_core`, `firebase_messaging`) và `.env.example` / `docker-compose.yml` không cấu hình `FIREBASE_SERVER_KEY`. Hơn nữa API `fcm.googleapis.com/fcm/send` sử dụng là **FCM Legacy HTTP API** (Google đã ngừng hỗ trợ từ 06/2024 để chuyển sang FCM HTTP v1 OAuth2).
  2. **Lệch khóa định danh gửi thông báo (`E1`):** `QueueService.cs#L392, L421` và `ExaminationService.cs#L536` truyền `Patient.IdentityCardNumber` vào tham số `RecipientPhoneOrId`, trong khi `NotificationsController.RegisterToken` lại đăng ký khóa chính từ `MobilePhone`/`Name`/`NameIdentifier` (mặc dù khi người dùng tự kéo refresh `GET /my-notifications`, `ResolveCallerIdentifiersAsync` có gom đủ SĐT + CCCD + UserId + Mã BN nên vẫn xem được khi pull thủ công).
  3. **Web Admin chuông thông báo (`MainLayout.tsx#L104-L129`):** Dữ liệu 3 thông báo trên thanh topbar Web Admin là mảng mẫu tĩnh (*"Trần Văn Nam"*, *"BN20260001"*), không gọi API Backend.

---

### Luồng 20: Ứng dụng bệnh nhân (Mobile Flutter & Web Portal) — `PARTIAL` (`E1`)
- **Tác nhân:** `Patient`.
- **Những phần hoạt động thật với Backend (`E1`):**
  - Đăng nhập / Đăng ký / OTP (console dev) / Google OAuth / Hoàn thiện hồ sơ CCCD (`auth_provider.dart`, `api_service.dart`).
  - Đặt lịch khám mới & tái khám, xem/hủy lịch của mình (`appointment_provider.dart` — có fallback vé offline cục bộ khi mất mạng).
  - Xem lịch sử khám bệnh & đơn thuốc (`patient_provider.dart` -> `GET /api/examinations`).
  - Theo dõi hàng chờ khám (`queue_provider.dart`).
  - Thanh toán VNPay qua `webview_flutter` (`vnpay_payment_view.dart`) & nhận thông báo qua HTTP API (`notifications_view.dart`).
- **Những màn hình trên Mobile Flutter hiện đang là UI mẫu tĩnh (`SIMULATED` / Mock, `E1`):**
  - `HospitalPaymentView` (`hospital_payment_view.dart#L19-L74, L593-L649`): Danh sách hóa đơn chờ trả/đã trả và modal VietQR hoàn toàn là dữ liệu tĩnh cố định; bấm *"Đã thanh toán xong"* chỉ hiện `SnackBar`!
  - `HealthMonitorView` (`health_monitor_view.dart#L13-L99`): Huyết áp, đường huyết, SpO2, nhịp tim, nhiệt độ là mảng dữ liệu mẫu tĩnh tháng 09/2026.
  - `MedicationReminderView` (`medication_reminder_view.dart#L26-L99`): Danh sách 5 cử uống thuốc cố định (`Augmentin`, `Paracetamol`...) chỉ đánh dấu trong state RAM, không đọc đơn thuốc thật từ API và không có local notification scheduler.
  - `VaccineView` (`vaccine_view.dart#L18-L100`): Sổ tiêm chủng và lịch tiêm đều là dữ liệu mẫu tĩnh.

---

### Luồng 21: Các chức năng báo cáo và thống kê — `SIMULATED` (`E1`)
- **Tác nhân:** `Admin`, `Doctor`, `Cashier`.
- **Thực tế triển khai (`E1`):**
  - **Không tồn tại bất kỳ Controller hay API Endpoint nào cho Báo cáo / Thống kê / Dashboard ở tầng Backend.**
  - **`ReportsPage.tsx`:** Trộn chỉ số cộng thêm giả (`const totalPatients = 1980 + exams.length`, `totalRevenue = 560000000 + ...` như đã kiểm tra) với các mảng biểu đồ hoàn toàn tĩnh (`patientData`, `diseaseCategoryData`, `hourlyLoadData`, `departmentData`), chỉ hỗ trợ xuất file CSV phía client.
  - **`DashboardPage.tsx#L80-L196`:** Toàn bộ `chartData`, `receptionSourceData`, `clinicRooms` (P101–P308, PER) đều là mảng hằng số tĩnh trên giao diện; kết nối SignalR chỉ in log console (`DashboardPage.tsx#L74`) chứ không cập nhật lại dữ liệu biểu đồ/phòng khám.
  - **`AuditLogPage.tsx`:** Tab *"Nhật ký hệ thống SQL"* dùng mảng mẫu tĩnh trên client; chỉ tab *"Nhật ký AI MongoDB"* gọi API thật `GET /api/ailogs` (giới hạn top 100 bản ghi).

---

## Tổng hợp 12 điểm kiểm chứng nghiệp vụ trọng tâm (Yêu cầu mục 3.3)

| STT | Điểm kiểm chứng trọng tâm | Kết luận kiểm toán | Bằng chứng mã nguồn (`E1`) |
| :-: | :--- | :--- | :--- |
| 1 | Đặt lịch đồng thời & giới hạn quota | Có `sp_getapplock` + `Serializable` ở SQL (`MaxPatients=20`), **nhưng `CreateAppointment` bỏ qua khóa/hạn mức `_cachedSlots` (`IsLocked`, `MaxCapacity=5`) và không lọc `DepartmentId` ở `DoctorSchedules`** | `AppointmentsController.cs#L655-L768, L912-L1068, L1546-L1560` |
| 2 | Check-in QR & quyền sở hữu lịch hẹn | Đã chặn IDOR trên `POST /api/appointments/checkin-qr` (`CallerMatchesAppointment`), khóa theo ngày & giờ VN (`<=17:30`), trả `403` nếu không phải chủ | `AppointmentsController.cs#L1183-L1254` |
| 3 | Hai kênh tiếp nhận dùng chung hàng chờ | Quầy Tiếp nhận & Kiosk cùng ghi vào `HangDoiKhamBenh` qua `QueueService.IssueQueueTicketAsync`; nhưng dữ liệu `PriorityReason`/`QueueType` lại tách ra file JSON `queue_priority_audit.json` | `QueueService.cs#L127-L320`, `KioskController.cs#L316, L578` |
| 4 | Quyền xác nhận mức ưu tiên | `Emergency` chỉ cho `Triage` hoặc `Doctor` kèm lý do chuyên môn; **tuy nhiên cờ `IsPregnant`/`IsDisabled`/`HasRevolutionaryMerit` nhận từ client chưa giới hạn role staff** | `QueueController.cs#L101-L133`, `QueueService.cs#L151-L211` |
| 5 | Tái khám giữ `PatientId` & tạo `Encounter` mới | Kiosk & `CreateAppointment` giữ đúng `PatientId` theo CCCD/Mã BN/`HEN-...` và tạo `QueueTicket`/`Examination` mới; nhưng giấy hẹn từ `ExaminationsPage` lưu `localStorage` | `KioskController.cs#L677-L730`, `ExaminationsPage.tsx#L869` |
| 6 | Điều kiện khóa và đóng EMR | Chặn `Update`/`Delete` khi `IsDigitallySigned == true`; **nhưng `SignExaminationAsync` cho phép ký lại lần 2 đè chữ ký cũ và bỏ qua check CLS pending** | `ExaminationService.cs#L266, L396, L488-L528` |
| 7 | Chỉ định cận lâm sàng bắt buộc | `UpdateExaminationAsync` chặn đổi sang `"Hoàn thành"` nếu còn `ServiceOrderDetail` hoặc `ServiceOrder` chưa có kết quả/chưa hủy; **không kiểm tra ở `CreateExaminationAsync` hay `SignExaminationAsync`** | `ExaminationService.cs#L294-L313, L526` |
| 8 | Đối soát VietQR thủ công | Backend bắt buộc `transactionRef >= 6` ký tự, chặn placeholder/trùng lặp bằng Unique Index (`409`); **Frontend `billingService.payTransfer` gọi API thiếu `transactionRef` gây 400 & fallback `localStorage`** | `BillingController.cs#L189-L250`, `billingService.ts#L162-L176`, `BillingPage.tsx#L74` |
| 9 | Cấp phát thuốc một lần | Backend `DispensePrescription` dùng `Serializable` Tx + `_dispenseLock`, trả `409 Conflict` nếu cấp lại; **nhưng Web Admin `PharmacyPage` chưa gọi API này (chỉ sửa `localStorage`)** | `PharmacyController.cs#L170-L221`, `PharmacyPage.tsx#L131-L175` |
| 10 | Giao dịch trừ tồn kho | Có logic check HSD, check đủ tồn, trừ và hoàn trả trong `catch`; **nhưng kho `_inventory` chỉ gồm 5 thuốc cứng trong RAM (không lưu SQL Server)** | `PharmacyController.cs#L37-L96, L223-L306` |
| 11 | Gemini AI & Kiểm soát an toàn | Chạy cascade `gemini-2.0-flash -> 1.5 -> flash-latest` có PII redaction & prompt guardrail; có fallback rule cục bộ hardcoded `ConfidenceScore` khi thiếu Key/offline; `check-drug-interactions` hoàn toàn rule-based 5 cặp | `ClinicalAIController.cs#L66-L560`, `ClinicalGuardrails.cs` |
| 12 | Đồng bộ nhiều container (Real-time & Cache) | SignalR chỉ chạy nội bộ trong `QueueService` (không Redis Backplane), không đẩy liên dịch vụ; nhiều dữ liệu trọng yếu lưu JSON/RAM/volume dùng chung (`appointments_data.json`, `time_slots_quota.json`, `queue_priority_audit.json`, `_inventory`, `_otpStore`, `notifications.json`) | `docker-compose.yml`, `AppointmentsController.cs`, `QueueService.cs`, `PharmacyController.cs`, `AuthService.cs`, `FcmNotificationService.cs` |
