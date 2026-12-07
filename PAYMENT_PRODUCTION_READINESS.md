# BÁO CÁO ĐÁNH GIÁ SẴN SÀNG THANH TOÁN PRODUCTION (SEPAY VIETQR & VNPAY) — D-MEDICAL

Ngày kiểm tra & cập nhật: `2026-12-07`  
Trạng thái tổng quan: **CHƯA SẴN SÀNG BẬT LIVE NGAY** (Codebase & bảo mật đã được chuẩn hóa cho Production, nhưng **chưa có thông tin tài khoản ngân hàng thật, `SEPAY_WEBHOOK_SECRET` thật của tài khoản ngân hàng nhận tiền, tên miền HTTPS công khai đang chạy Docker và giao dịch thử nghiệm tiền thật**).

---

## 1. Phân loại trạng thái thực tế

| Nhóm hạng mục | Trạng thái | Chi tiết |
| :--- | :--- | :--- |
| Chuẩn hóa Backend SePay VietQR, VA SubAccount, VNPay IPN, IDOR, SignalR & Fail-closed Live | **Đã hoàn thành** | Đã sửa trực tiếp trong source code và build Release thành công |
| Điều chỉnh luồng nghiệp vụ: Đặt lịch Online (`PendingTriage`) → Tiếp nhận → Sàng lọc phân khoa → Backend chốt phí → Hóa đơn → Thanh toán | **Đã hoàn thành** | Bỏ hoàn toàn `RequestedFeeAmount` tin cậy từ Client và bỏ tạo hóa đơn ngay lúc đặt lịch Online |
| Chuẩn hóa React Frontend (`BillingPage`, `PatientBookingPage`, `VnPayCheckoutModal`, `kioskService`, `signalrService`) | **Đã hoàn thành** | TypeScript + Vite build sạch |
| Loại bỏ thanh toán giả lập & nối API thật trên Flutter Mobile (`src/mobile-patient`) | **Đã hoàn thành** | `flutter analyze` (0 issues) + unit/security tests (3/3 pass) |
| Bổ sung cấu hình Docker, `ForwardedHeaders`, CORS CSV, `/health`, `.env.example` | **Đã hoàn thành** | `docker compose config --quiet` hợp lệ |
| Build lại container Docker (`docker compose config` & `docker compose build` 6 services) | **Đã kiểm thử (Pass)** | Cả 6 Docker images (`api-gateway`, `examination-service`, `queue-service`, `web-admin`, `identity-service`, `patient-service`) đã build sạch. Các container đang chạy hiện tại vẫn là image cũ (chưa `up -d` đè) |
| Kiểm thử đơn vị, đồng thời & SQL Server cô lập (177/177 xUnit tests) | **Đã kiểm thử (Pass)** | `177/177` Pass (`0` Failed, `0` Skipped) gồm InMemory, SQL Server `HospitalAI_TestDB` và kiểm thử đa tiến trình |
| Flutter `analyze`, `test/payment_security_test.dart`, `test/widget_test.dart` | **Pass bảo mật / Fail template cũ** | `flutter analyze`: 0 lỗi; `payment_security_test.dart`: `3/3` Pass; `widget_test.dart`: Fail do file template Counter mặc định chưa bọc `MultiProvider` (`flutter build apk` chưa chạy) |
| Kiểm thử trình duyệt E2E (`https://dmedical.site` với Nginx + HTTPS thật) | **Chưa kiểm thử** | Cần redeploy container (`docker compose up -d`) và domain HTTPS công khai thật |
| Đăng ký SePay thật, gắn STK nhận tiền, `CORS_ALLOWED_ORIGINS`, `SEPAY_WEBHOOK_SECRET` thật & chuyển khoản test thật | **Cần người dùng cung cấp thông tin** | Hiện `.env` vẫn đang để `SEPAY_ENVIRONMENT=Sandbox`, STK `0000000001`, và thiếu `CORS_ALLOWED_ORIGINS` cho domain Production |

---

## 2. Các lỗi & lỗ hổng phát hiện trước khi sửa

1. **Lỗ hổng Price Tampering & sai quy trình nghiệp vụ tại `AppointmentsController` & `PatientBookingPage`:**
   - `PatientBookingPage.tsx` gửi `requestedFeeAmount` lên `POST /api/appointments`.
   - `AppointmentsController.cs` có `ResolveAppointmentFee` đọc thẳng `model.RequestedFeeAmount` do Client gửi lên và gọi `GetOrCreateRegistrationBillingAsync` tạo hóa đơn ngay lúc đặt lịch cho `Package`/`FollowUp`, cho phép bệnh nhân tự chọn khoa/gói và can thiệp số tiền trước khi Tiếp nhận & Nhân viên Sàng lọc (Triage) phân khoa.
   - `KioskController.ProcessDbAppointmentCheckInAsync` cũng tự tạo hóa đơn ngay lúc quét QR check-in trước khi qua Triage.
   - `QueueController.IssueTicket` có `[Authorize]` (cho phép cả `Patient`), chưa kiểm tra `IsStaff()` khi cho phép tạo hóa đơn `Unpaid` hoặc kiểm tra quyền sở hữu `PatientId`.
2. **Lỗ hổng giả lập thanh toán nghiêm trọng trên Flutter Mobile (`src/mobile-patient`):**
   - `appointment_provider.dart`: hàm `getVnPayUrl` tự sinh `'orderId': 'LH...'` không gắn hóa đơn DB, `bookAppointment` tự sinh lịch giả offline khi lỗi mạng, `cancelAppointment` gọi nhầm `/status` (403 với Patient) rồi catch lỗi trả về `true` giả.
   - `book_appointment_view.dart`: hardcode gọi `getVnPayUrl(150000, ...)` ngay khi đặt lịch.
   - `vnpay_payment_view.dart`: chứa tab `"VNPAY-QR & Demo"` với giá cứng `"150.000 đ"`, QR giả `demo-payment-dmedical-150k` và nút `"XÁC NHẬN THANH TOÁN THÀNH CÔNG"` trả `true` mà không qua Backend.
   - `hospital_payment_view.dart`: dữ liệu hóa đơn `HD2026092601` / `MoMo` mock hoàn toàn, nút `"Đã thanh toán xong"` chỉ hiện `SnackBar`, chưa nối `/api/billing`, `/api/billing/{id}/status`, `/api/payment/qr-config`.
3. **Lỗ hổng VNPay & Web UI (`PaymentController.cs`, `PatientBookingPage.tsx`, `VnPayCheckoutModal.tsx`, `kioskService.ts`):**
   - `PaymentController.CreatePaymentUrl`: cho phép `OrderId` không phải GUID (chuỗi tự do + `Amount` client gửi), và `ResolveSafeReturnUrl` dùng wildcard `*.vercel.app` dễ bị lợi dụng Open Redirect.
   - `PaymentController.PaymentCallback` (`vnpay-return`): gạch nợ `SettleVnPayAsync` trực tiếp từ browser redirect trong cả Production thay vì chỉ dựa vào `vnpay-ipn`; `vnpay-ipn` lại trả `RspCode = "00"` khi `vnp_TxnRef` không phải GUID.
   - `PatientBookingPage.tsx` dòng 673 có điều kiện `matchedApt?.paymentStatus === 'Paid' || true` khiến trạng thái luôn bị coi là đã thanh toán ngay cả khi chưa xác minh được Backend.
   - `VnPayCheckoutModal.tsx` chứa `vnp_TmnCode=3EKPO0UC`, thẻ test `9704198526191432198`, OTP test `123456`, QR giả và nút `"Đánh Dấu Đã Thanh Toán"`.
   - `kioskService.ts` chứa nhánh magic test `'BN2026_UNPAID'` tạo `HAIOFFLINE01`.
4. **Lỗi hiển thị đối soát SePay trên Web Thu ngân (`BillingPage.tsx`):**
   - Tab `Nhật ký Đối soát SePay VietQR` kiểm tra `s === 'Matched'` / `'AmountMismatch'`, trong khi Backend lưu `Processed`, `Discrepancy_Underpaid`, `Discrepancy_Overpaid`, `Late_AfterPaid`, `Late_AfterCancelled`, `Ignored_*`.
5. **Thiếu cấu hình Production & đồng bộ Realtime giữa 2 Microservices:**
   - `docker-compose.yml` chưa truyền `Sepay__SubAccount`, `Sepay__QrUseSubAccount`, `Vnpay__AllowedReturnHostsCsv`, `Vnpay__SettleOnReturnInSandbox`, `Cors__AllowedOriginsCsv`, `InternalService__Key`; service `mongodb` còn hardcode mật khẩu `HospitalAIMongo2026SecurePass`.
   - `ExaminationService` & `QueueService` chưa kiểm tra fail-closed cấu hình SePay Live khi khởi động (`EnsureLiveConfigurationOrThrow`).
   - Tất cả service chưa cấu hình `UseForwardedHeaders()` và chưa có endpoint `/health` ở 4 microservice con; `ExaminationService/appsettings.json` và `docker-compose.yml` còn hardcode fallback `dmedical.site`.
   - Chưa có cơ chế đẩy SignalR từ `ExaminationService` sang `QueueService` (`/hubs/queue`) khi SePay Webhook / VNPay IPN / Thu ngân chốt hóa đơn.

6. **Các lỗi bổ sung phát hiện và đã sửa trong lượt kiểm tra độc lập:**
   - **`docker-compose.yml` lệch khóa HMAC SignalR nội bộ (`queue-service` vs `examination-service`):** khi `.env` không khai báo `INTERNAL_SERVICE_KEY`, `examination-service` suy xuất khóa từ `DIGITAL_SIGNATURE_SECRET`, còn `queue-service` không được truyền `DigitalSignature__SecretKey` nên khóa rỗng và trả `401 Unauthorized` cho `/api/queue/internal/payment-settled`. Đã bổ sung `DigitalSignature__SecretKey=${DIGITAL_SIGNATURE_SECRET:?Configure DIGITAL_SIGNATURE_SECRET in .env}` cho `queue-service` và bổ sung test xác nhận.
   - **`VnpayConfig.IsConfigured` thiếu kiểm tra `Vnpay:ReturnUrl`:** nếu `VNPAY_RETURN_URL` rỗng, Mobile gọi `/api/payment/create-payment-url` (không truyền `returnUrl`) có thể tạo URL thiếu `vnp_ReturnUrl`. Đã yêu cầu `Vnpay:ReturnUrl` hợp lệ (`http`/`https`, không chứa `CHANGE_ME`) ở cả `VnpayConfig.IsConfigured` và fail-closed `503` trong `PaymentController.CreatePaymentUrl`.
   - **Kiểm tra STK demo trong `PaymentQrHelper.ValidateLiveConfiguration`:** thay điều kiện `TrimStart('0').Length <= 1` dễ từ chối nhầm STK có nhiều số `0` ở đầu bằng kiểm tra tường minh `normalizedAcc.Length < 6 || normalizedAcc == "0000000001" || normalizedAcc.All(c => c == '0')`.
   - **`HospitalAI.Gateway/appsettings.json`:** bổ sung route khớp chính xác `"billing-exact"` (`/api/billing`) đồng bộ với `queue-exact` và `appointments-exact`.
   - **Flutter Mobile (`VnPayPaymentView`, `AppointmentProvider`, `HospitalPaymentView`, `MyAppointmentsView`):** chuyển tiếp tham số `vnpay-return` lên Gateway đang kết nối (`forwardVnPayReturn`) trước khi poll `/api/billing/{id}/status`; hiển thị rõ nhãn `Số TK (VA SePay)` khi dùng VA, xử lý thông báo nếu hóa đơn chuyển `Cancelled` khi đang mở QR, và format dấu chấm hàng nghìn ở `MyAppointmentsView`.
   - **React Web (`PatientBookingPage.tsx`, `BillingPage.tsx`):** đồng bộ mô tả quy trình Sàng lọc cho mọi loại đặt lịch online (`PendingTriage`), và hiển thị thẻ `VA` trên modal VietQR của Thu ngân khi `qrUseSubAccount=true`.
   - **Cô lập biến môi trường SQL test (`SqlTestIsolationGuardTests`, `SepaySqlServerValidationTests`, `RealSqlServerValidationTests`):** đưa cả 3 class vào cùng xUnit `[Collection("IsolatedSqlServerTests")]` vì chạy song song gây race condition khi test fail-closed tạm xóa `HOSPITALAI_TEST_SQL_CONN`.

---

## 3. Danh sách file đã chỉnh sửa & tạo mới

### Backend (.NET 9 Microservices)
1. [IPaymentService.cs](file:///d:/DATN/Hospital_AI/src/backend/HospitalAI.Application/Interfaces/IPaymentService.cs) — Bổ sung interface `IPaymentRealtimeNotifier`.
2. [SepayDtos.cs](file:///d:/DATN/Hospital_AI/src/backend/HospitalAI.Application/DTOs/SepayDtos.cs) — Thêm `SubAccount`, `QrUseSubAccount`, `VnpayEnabled`, `VnpayIsSandbox` vào `PaymentQrPublicConfigDto`.
3. [PaymentQrHelper.cs](file:///d:/DATN/Hospital_AI/src/backend/HospitalAI.Infrastructure/Services/PaymentQrHelper.cs) — Hỗ trợ `SEPAY_QR_USE_SUBACCOUNT`, `EffectiveQrAccountNumber`, `ValidateLiveConfiguration`, `EnsureLiveConfigurationOrThrow`.
4. [VNPayService.cs](file:///d:/DATN/Hospital_AI/src/backend/HospitalAI.Infrastructure/Services/VNPayService.cs) — Bổ sung `vnp_ExpireDate`, chuẩn hóa làm tròn `vnp_Amount`, thêm helper `VnpayConfig` (`IsConfigured`, `IsSandbox`, `AllowSettleOnReturn`).
5. [DepartmentFeeCatalog.cs](file:///d:/DATN/Hospital_AI/src/backend/HospitalAI.Infrastructure/Services/DepartmentFeeCatalog.cs) — Vô hiệu hóa pre-billing online (`IsPreBilledOnlineVisit => false`), giữ Backend là nguồn xác định phí duy nhất sau Triage.
6. [HttpPaymentRealtimeNotifier.cs](file:///d:/DATN/Hospital_AI/src/backend/HospitalAI.Infrastructure/Services/HttpPaymentRealtimeNotifier.cs) *(mới)* — Đồng bộ trạng thái thanh toán ký HMAC-SHA256 từ `ExaminationService` sang `QueueHub`.
7. [ServiceHostExtensions.cs](file:///d:/DATN/Hospital_AI/src/backend/HospitalAI.Infrastructure/Services/ServiceHostExtensions.cs) *(mới)* — Chuẩn hóa CORS Production (hỗ trợ `CORS_ALLOWED_ORIGINS`, cấm wildcard `*`), `ForwardedHeadersOptions`, và xác thực HMAC nội bộ.
8. [DataSeeder.cs](file:///d:/DATN/Hospital_AI/src/backend/HospitalAI.Infrastructure/Data/DataSeeder.cs) — Ngăn seed tài khoản với `SEED_DEFAULT_PASSWORD` chứa `CHANGE_ME` hoặc < 10 ký tự trong Production.
9. [PaymentController.cs](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.ExaminationService/Controllers/PaymentController.cs) — Bắt buộc GUID `BillingId`/`AppointmentId`, chặn khi chưa cấu hình Merchant (`503`), bỏ wildcard `.vercel.app` khỏi `AllowedReturnHosts`, không gạch nợ từ `vnpay-return` trong Production, phát SignalR khi Webhook/IPN thành công, kiểm tra cấu hình Live ở `sepay-webhook`.
10. [BillingController.cs](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.ExaminationService/Controllers/BillingController.cs) — Bắn thông báo SignalR realtime khi `PayCash`/`PayTransfer` thành công.
11. [AppointmentsController.cs](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.QueueService/Controllers/AppointmentsController.cs) — Bỏ `ResolveAppointmentFee` và bỏ qua `RequestedFeeAmount`, đặt mọi lịch mới vào `PendingTriage`, bảo vệ hóa đơn `Paid` khi hủy lịch, kiểm tra hợp lệ chuyển trạng thái `UpdateStatus`.
12. [KioskController.cs](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.QueueService/Controllers/KioskController.cs) — Bỏ tự tạo hóa đơn ở bước Kiosk QR check-in trước khi qua Triage.
13. [QueueController.cs](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.QueueService/Controllers/QueueController.cs) — Kiểm tra quyền `IsStaff()` / chống IDOR ở `IssueTicket`, thêm endpoint nội bộ `/api/queue/internal/payment-settled` có xác thực HMAC phát sự kiện `ReceiveBillingStatusChanged` qua `QueueHub`.
14. `Program.cs` của 5 service ([Gateway](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.Gateway/Program.cs), [ExaminationService](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.ExaminationService/Program.cs), [QueueService](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.QueueService/Program.cs), [IdentityService](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.IdentityService/Program.cs), [PatientService](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.PatientService/Program.cs)) — Dùng `UseForwardedHeaders()`, `Cors:AllowedOriginsCsv`, endpoint `/health`, và gọi `EnsureLiveConfigurationOrThrow` tại `ExaminationService` & `QueueService`.
15. [appsettings.json (ExaminationService)](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.ExaminationService/appsettings.json) — Bỏ hardcode `https://dmedical.site/...` trong `Vnpay:ReturnUrl`.

16. [appsettings.json (Gateway)](file:///d:/DATN/Hospital_AI/src/backend/services/HospitalAI.Gateway/appsettings.json) — Bổ sung route `"billing-exact"` cho `/api/billing`.

### Frontend React (`src/web-admin`)
17. [appointmentService.ts](file:///d:/DATN/Hospital_AI/src/web-admin/src/services/appointmentService.ts) — Xóa `requestedFeeAmount`.
18. [billingService.ts](file:///d:/DATN/Hospital_AI/src/web-admin/src/services/billingService.ts) — Bổ sung `subAccount`, `qrUseSubAccount`, `vnpayEnabled`, `vnpayIsSandbox`.
19. [signalrService.ts](file:///d:/DATN/Hospital_AI/src/web-admin/src/services/signalrService.ts) — Lắng nghe `ReceiveBillingStatusChanged`.
20. [BillingPage.tsx](file:///d:/DATN/Hospital_AI/src/web-admin/src/pages/BillingPage.tsx) — Sửa hiển thị `ProcessingStatus` thật của SePay, tự reload qua SignalR, hiện cảnh báo nếu Live thiếu cấu hình QR, hiển thị nhãn VA khi `qrUseSubAccount=true`.
21. [PatientBookingPage.tsx](file:///d:/DATN/Hospital_AI/src/web-admin/src/pages/PatientBookingPage.tsx) — Bỏ gửi `requestedFeeAmount`, đưa đặt lịch Online về `PendingTriage`, sửa lỗi `|| true` khi callback VNPay return, ẩn/tắt VNPay khi `vnpayEnabled=false`.
22. [VnPayCheckoutModal.tsx](file:///d:/DATN/Hospital_AI/src/web-admin/src/components/VnPayCheckoutModal.tsx) — Loại bỏ hoàn toàn thẻ test, OTP `123456`, QR giả, `3EKPO0UC`, và nút giả lập thanh toán.
23. [kioskService.ts](file:///d:/DATN/Hospital_AI/src/web-admin/src/services/kioskService.ts) — Xóa magic demo `BN2026_UNPAID` / `HAIOFFLINE01`.
24. [nginx.conf](file:///d:/DATN/Hospital_AI/src/web-admin/nginx.conf) — Thêm `/health`.

### Mobile Flutter (`src/mobile-patient`)
25. [constants.dart](file:///d:/DATN/Hospital_AI/src/mobile-patient/lib/core/constants.dart) — Cho phép cấu hình `API_BASE_URL`, `USE_PRODUCTION`, `DEV_HOST_IP` qua `--dart-define`.
26. [appointment_provider.dart](file:///d:/DATN/Hospital_AI/src/mobile-patient/lib/providers/appointment_provider.dart) — Sửa `cancelAppointment` dùng đúng `/cancel`, bỏ tạo lịch offline giả khi lỗi, bỏ `LH...`, thêm `fetchPaymentQrConfig`, `fetchMyBillings`, `fetchBillingStatus`, `forwardVnPayReturn`, cập nhật `getVnPayUrl(billingId)`.
27. [book_appointment_view.dart](file:///d:/DATN/Hospital_AI/src/mobile-patient/lib/views/appointment/book_appointment_view.dart) — Chống double-submit `_isSubmitting`, bỏ `getVnPayUrl(150000)`, chuyển luồng đặt lịch về chờ Tiếp nhận & Sàng lọc phân khoa.
28. [vnpay_payment_view.dart](file:///d:/DATN/Hospital_AI/src/mobile-patient/lib/views/booking/vnpay_payment_view.dart) — Xóa tab demo, xóa QR giả, xóa nút `"XÁC NHẬN THANH TOÁN THÀNH CÔNG"`, chuyển tiếp `vnpay-return` về Gateway rồi chỉ xác thực trạng thái `Paid` từ Backend API `/billing/{id}/status`.
29. [hospital_payment_view.dart](file:///d:/DATN/Hospital_AI/src/mobile-patient/lib/views/booking/hospital_payment_view.dart) — Thay toàn bộ danh sách & modal giả bằng dữ liệu thật từ `/api/billing`, `/api/payment/qr-config`, QR VietQR thật, copy STK/mã CK, hiển thị nhãn VA và trạng thái `Cancelled`, auto-poll 3s `/billing/{id}/status`, xử lý chênh lệch/hủy/mất mạng.
30. [my_appointments_view.dart](file:///d:/DATN/Hospital_AI/src/mobile-patient/lib/views/appointment/my_appointments_view.dart) — Hiển thị nút thanh toán VietQR khi Triage đã chốt hóa đơn (`Unpaid`) và khóa tự hủy sau `CheckedIn`.

### Docker, Env & Tests
31. [.env.example](file:///d:/DATN/Hospital_AI/.env.example) & [docker-compose.yml](file:///d:/DATN/Hospital_AI/docker-compose.yml) — Mapping đầy đủ `SEPAY_SUB_ACCOUNT`, `SEPAY_QR_USE_SUBACCOUNT`, `CORS_ALLOWED_ORIGINS`, `VNPAY_ALLOWED_RETURN_HOSTS`, `VNPAY_SETTLE_ON_RETURN_IN_SANDBOX`, `INTERNAL_SERVICE_KEY` (kèm `DigitalSignature__SecretKey` fallback cho `queue-service`), bỏ mật khẩu hardcode MongoDB & hardcode domain.
32. [SepayPaymentIntegrationTests.cs](file:///d:/DATN/Hospital_AI/tests/HospitalAI.Tests/SepayPaymentIntegrationTests.cs), [SecurityHardeningRegressionTests.cs](file:///d:/DATN/Hospital_AI/tests/HospitalAI.Tests/SecurityHardeningRegressionTests.cs), [SqlTestIsolationGuardTests.cs](file:///d:/DATN/Hospital_AI/tests/HospitalAI.Tests/SqlTestIsolationGuardTests.cs), [SepaySqlServerValidationTests.cs](file:///d:/DATN/Hospital_AI/tests/HospitalAI.Tests/SepaySqlServerValidationTests.cs), [RealSqlServerValidationTests.cs](file:///d:/DATN/Hospital_AI/tests/HospitalAI.Tests/RealSqlServerValidationTests.cs), [payment_security_test.dart](file:///d:/DATN/Hospital_AI/src/mobile-patient/test/payment_security_test.dart) — Bổ sung đầy đủ các ca kiểm thử bảo mật, đồng bộ SignalR nội bộ, `ReturnUrl` bắt buộc, VA SubAccount, đồng thời và cô lập SQL test collection.

---

## 4. Luồng thanh toán & đăng ký khám sau khi hoàn thiện

1. **Đặt lịch Online (Web / Flutter) hoặc Walk-in chờ Sàng lọc (`Kiosk`):**
   - Bệnh nhân đăng ký lịch hẹn kèm **triệu chứng & nguyện vọng khám**.
   - Backend tạo lịch hẹn với trạng thái `Status = "Pending"`, `PaymentStatus = "PendingTriage"`, **không tạo trước hóa đơn**.
2. **Tiếp nhận & Sàng lọc (Triage):**
   - Tiếp nhận check-in QR tại Kiosk / Quầy → cấp STT vào bàn Sàng lọc.
   - Nhân viên Sàng lọc đo sinh hiệu và phân chuyên khoa chính thức (`PUT /api/queue/{ticketId}/triage-route`).
   - Backend tính mức phí chính thức từ `DepartmentFeeCatalog` và gọi `BillingSettlementService.TriageAssignOrUpdateRegistrationBillingAsync` để tạo/cập nhật đúng **1 hóa đơn `Registration`** với mã thanh toán `HAI` + 8 ký tự hex (`[A-F0-9]{8}`) (trừ đối tượng BHYT / Cấp cứu được miễn tạm ứng).
   - Nếu Sàng lọc đổi khoa khi hóa đơn còn `Unpaid`: cập nhật số tiền trên **cùng 1 hóa đơn**, giữ nguyên mã `HAI...`. Nếu hóa đơn đã `Paid`: giữ nguyên hóa đơn cũ và ghi nhận chênh lệch vào `DiscrepancyNote`.
3. **Thanh toán SePay VietQR (hoặc VNPay khi cấu hình Merchant):**
   - Web Thu ngân, Web Bệnh nhân và Flutter Mobile lấy ảnh VietQR từ `img.vietqr.io`, STK + nội dung `HAI...` từ Backend.
   - Khi chuyển khoản vào ngân hàng thật, SePay gọi `POST https://<domain>/api/payment/sepay-webhook` qua API Gateway.
   - `PaymentController` + `BillingSettlementService` kiểm tra raw body HMAC-SHA256 (`X-SePay-Signature`, `X-SePay-Timestamp`), replay window, `transferType == "in"`, khớp `AccountNumber` (+ `SubAccount` VA nếu cấu hình), trích mã `HAI...`, kiểm tra `TransferAmount == billing.TotalAmount` trong transaction `Serializable` + `sp_getapplock` + khóa `SepayTransactionId`.
   - Khớp đúng: chốt `Status = "Paid"`, `TransactionRef = "SEPAY-{Id}"`, phát SignalR `ReceiveBillingStatusChanged` tới `QueueHub` và các màn hình polling 3s tự cập nhật.
   - Sai lệch số tiền / thanh toán trễ sau khi đã `Paid` hoặc `Cancelled`: ghi log vào `NhatKyGiaoDichSePay` & `DiscrepancyNote` để Thu ngân đối soát, tuyệt đối không chốt `Paid` sai.

---

## 5. Kết quả build & kiểm thử thực tế

### Build thực tế (đều chạy sau lần chỉnh sửa cuối cùng)
- `dotnet build src/backend/HospitalAI.sln -c Release`: **Pass (`0 Warning, 0 Error`)** cho toàn bộ solution (`Gateway`, `ExaminationService`, `QueueService`, `IdentityService`, `PatientService`, `Domain`, `Application`, `Infrastructure`, `Tests`).
- `npx tsc --noEmit && npm run build` tại `src/web-admin`: **Pass** (`tsc` 0 lỗi, Vite built `3988 modules` trong `13.28s`).
- `flutter analyze` tại `src/mobile-patient`: **Pass** (`No issues found` trong `10.1s`).
- `docker compose config --quiet`: **Pass (`COMPOSE_CONFIG_VALID=True`)**.
- `docker compose build` (`api-gateway`, `examination-service`, `queue-service`, `web-admin` với `--no-cache`, cùng `identity-service`, `patient-service`): **Pass** (cả 6 Docker images dựng thành công, `0 Error`). *Lưu ý: các container đang chạy hiện thời trên máy được dựng từ 10 giờ – 10 ngày trước nên chưa áp dụng code mới cho tới khi chạy `docker compose up -d`.*

### Kết quả kiểm thử thực tế sau lần chỉnh sửa cuối cùng (20 kịch bản + bổ sung)

| # | Kịch bản kiểm thử | Kết quả | Minh chứng / Ghi chú |
| :--- | :--- | :--- | :--- |
| 1 | Webhook SePay hợp lệ | **Pass** | `SepayWebhook_ValidExactTransaction_ShouldSettleBillingAppointmentAndExam_AndSupportFractionalDecimal` & `SepaySqlServerValidationTests` |
| 2 | Webhook sai chữ ký / sửa raw body | **Pass** | `SepayWebhook_InvalidSignature_AndRawBodyTampering_MustReject401` |
| 3 | Webhook thiếu header xác thực | **Pass** | `SepayWebhook_MissingHeaders_MustReject401` |
| 4 | Timestamp hết hạn / bypass tolerance=0 | **Pass** | `SepayWebhook_ExpiredTimestamp_AndZeroToleranceBypassAttempt_MustReject401` |
| 5 | Webhook gửi trùng (`SepayTransactionId` lặp) | **Pass** | `SepayWebhook_LateRetryWithinSePayWindow_MustVerifyAndHandleIdempotently` |
| 6 | Hai Webhook xử lý đồng thời | **Pass** | `SepayWebhook_TwoSimultaneousWebhooksSameTxn_MustSettleOnce` & `Concurrency_SimultaneousSepayAndCashAndManualTransfer_OnlyOneSettles` |
| 7 | Sai tài khoản nhận tiền / VA SubAccount | **Pass** | `SepayWebhook_WrongAccount_InvalidCode_AndOutTransfer_MustIgnoreWithoutSettling` & `SepayWebhook_SubAccountVA_MatchingAndQrGeneration` |
| 8 | Sai mã thanh toán | **Pass** | `SepayWebhook_WrongAccount_InvalidCode_AndOutTransfer_MustIgnoreWithoutSettling` |
| 9 | Chuyển đúng số tiền | **Pass** | `SepayWebhook_ValidExactTransaction_...` |
| 10 | Chuyển thiếu tiền | **Pass** | `SepayWebhook_Underpaid_And_Overpaid_MustRecordDiscrepancyAndKeepUnpaid` |
| 11 | Chuyển thừa tiền | **Pass** | `SepayWebhook_Underpaid_And_Overpaid_MustRecordDiscrepancyAndKeepUnpaid` |
| 12 | Hóa đơn đã thanh toán | **Pass** | `SepayWebhook_CancelledOrAlreadyPaidCash_MustRecordAuditWithoutOverwritingBilling` |
| 13 | Hóa đơn đã hủy | **Pass** | `SepayWebhook_CancelledOrAlreadyPaidCash_MustRecordAuditWithoutOverwritingBilling` |
| 14 | Hóa đơn không tồn tại | **Pass** | `SepayWebhook_NonExistentBillingCode_MustIgnoreNotFoundWithoutError` |
| 15 | Người dùng truy cập hóa đơn người khác (IDOR) | **Pass** | `BillingController_And_PaymentController_MustPreventCrossPatientIdor_403` |
| 16 | Client gửi số tiền sai (`RequestedFeeAmount`, `LH...`, `Amount=1`) | **Pass** | `Booking_Kiosk_Cashier_VnPay_MustShareSingleBillingWithoutDuplicates` & `PaymentController_MustRejectAnonymousNonKioskCaller_AndBlockOpenRedirect` |
| 17 | Mobile không thể giả lập thanh toán thành công trong Production | **Pass** | `flutter test test/payment_security_test.dart` (`3/3` pass) & kiểm tra mã nguồn Web `VnPayCheckoutModal.tsx` |
| 18 | Thiếu cấu hình SePay Live (và cho phép STK bắt đầu bằng nhiều số `0` hợp lệ) | **Pass** | `PaymentQrHelper_LiveWithMissingOrDemoConfig_MustFailClosed` & `PaymentQrHelper_DemoSentinelRejected_And_ValidPaddedAccountAllowed` |
| 19 | VNPay chưa có Merchant / ReturnUrl (`503`) & Return URL không tự chốt `Paid` | **Pass** | `Vnpay_NotConfigured_Returns503_And_ProductionReturnUrlDoesNotMarkPaidWithoutIpn` & `VnpayConfig_MissingReturnUrl_MustReportNotConfiguredAndReject503` |
| 20 | Mất kết nối / lỗi CSDL trong quá trình thanh toán | **Pass** | `SepayWebhook_WhenDatabaseSaveFails_MustReturn500AndNeverSuccessTrue` & UI handling trên `HospitalPaymentView`/`VnPayPaymentView` |
| 21 | Cầu nối SignalR nội bộ (`ExaminationService` → `QueueService` qua HMAC fallback) | **Pass** | `InternalRealtimeBridge_DerivedKeyFallback_MustSignVerifyAndBroadcastSignalR` |

- **Backend xUnit Suite đầy đủ (có `HOSPITALAI_TEST_SQL_CONN` trỏ tới SQL Server cô lập `.\SQLEXPRESS01\HospitalAI_TestDB`):** **`177/177 Passed` (`0 Failed`, `0 Skipped`)** — bao gồm toàn bộ unit/integration tests (`SepayPaymentIntegrationTests`, `SecurityHardeningRegressionTests`, `KioskWorkflowTests`, `ClinicalAndBusinessLogicTests`), `TrueConcurrencyStressTests` (gồm cả `Concurrency_TwoIndependentBackendInstances`), `RealSqlServerValidationTests` (5/5 test SQL Server & đa tiến trình `QueueService`), `SepaySqlServerValidationTests` (1/1), và `SqlTestIsolationGuardTests` (18/18).
- **Mobile Flutter:** `flutter test test/payment_security_test.dart`: **`3/3 Passed`**; `flutter test test/widget_test.dart`: **`0/1` Failed** (file template Counter mặc định không bọc `MultiProvider` và không khớp app hiện tại; không thuộc module thanh toán). (`flutter build apk` chưa chạy ở lượt này).

---

## 6. Vấn đề ngoài phạm vi thanh toán (Báo cáo riêng)

1. Các Docker container đang chạy trên máy (`hospitalai-web-admin`, `hospitalai-api-gateway`, `hospitalai-examination-service`, `hospitalai-queue-service`, `hospitalai-identity-service`, `hospitalai-patient-service`) hiện vẫn đang chạy image cũ (dựng từ 10 giờ – 10 ngày trước) dù 6 image mới đã build xong; chưa tự động chạy `docker compose up -d` để tránh gián đoạn DB/hệ thống đang chạy.
2. Trong `.env` hiện tại: đã giữ `SEPAY_ENVIRONMENT=Sandbox` và STK `0000000001`, nhưng **chưa khai báo `CORS_ALLOWED_ORIGINS`** (Compose sẽ fallback về `http://localhost:3000,http://localhost:5000`, gây lỗi CORS nếu truy cập từ domain HTTPS thật), chưa khai báo `SEPAY_SUB_ACCOUNT` / `SEPAY_QR_USE_SUBACCOUNT` / `INTERNAL_SERVICE_KEY` / `VNPAY_ALLOWED_RETURN_HOSTS`, và đang bật `SEED_DEFAULT_PASSWORD` + `VNPAY_RETURN_URL=https://dmedical.site/...` trong khi `VNPAY_TMN_CODE`/`VNPAY_HASH_SECRET` đang để trống.
3. `src/mobile-patient/test/widget_test.dart` vẫn là file template Counter mặc định của Flutter tạo sẵn (bị lỗi khi chạy `flutter test` do thiếu `MultiProvider` và widget counter `'0'`).
4. Màn hình Sàng lọc trong `ReceptionPage.tsx` vẫn lưu tạm bản sao sinh hiệu vào `localStorage` phía trình duyệt song song với API `triage-route`.

---

## 7. Cấu hình người dùng cần tự cung cấp & Hướng dẫn chuyển Live

### Thông tin bạn cần chuẩn bị trước khi chuyển `Sandbox` → `Live`:
1. Tài khoản ngân hàng thật nhận viện phí và tài khoản SePay đã liên kết ngân hàng đó (`my.sepay.vn`).
2. `SEPAY_BANK_CODE` (ví dụ `MB`, `ACB`, `VCB`, `TCB`), `SEPAY_BANK_BIN` (ví dụ `970422`), `SEPAY_ACCOUNT_NUMBER` (STK gốc), `SEPAY_ACCOUNT_NAME` (tên chủ TK viết hoa không dấu). Nếu dùng Tài khoản ảo (VA), chuẩn bị thêm `SEPAY_SUB_ACCOUNT` và đặt `SEPAY_QR_USE_SUBACCOUNT=true`.
3. `SEPAY_WEBHOOK_SECRET` (khóa HMAC-SHA256 lấy trên `my.sepay.vn`, dài tối thiểu 16 ký tự).
4. Domain công khai có HTTPS hợp lệ (ví dụ qua Nginx + Let's Encrypt hoặc Cloudflare Tunnel) trỏ vào cổng `3000` (Nginx) hoặc `5000` (API Gateway).
5. *(Tùy chọn nếu dùng VNPay)* Hợp đồng Merchant VNPay thật để lấy `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_BASE_URL` Production; nếu chưa có hãy giữ trống để hệ thống tự ẩn/vô hiệu hóa VNPay và chỉ thu bằng SePay VietQR + Tiền mặt.

### Cấu hình SePay trên `my.sepay.vn`
1. Đăng nhập `my.sepay.vn` → kết nối ngân hàng nhận tiền.
2. Vào **Tích hợp Webhooks → Thêm Webhook**:
   - **URL:** `https://<domain-cua-ban>/api/payment/sepay-webhook`
   - **Sự kiện:** Chỉ kích hoạt khi có tiền vào (`in`).
   - **Kiểu xác thực:** Chọn **HMAC-SHA256** (gửi header `X-SePay-Signature` và `X-SePay-Timestamp`). *Không chọn chế độ Apikey vì backend hiện xác thực HMAC-SHA256 trên raw body.*
   - Sao chép **Webhook Secret** dán vào `SEPAY_WEBHOOK_SECRET` trong `.env`.

### Cấu hình `.env` mẫu (KHÔNG commit `.env` lên Git)
```dotenv
PUBLIC_DOMAIN=ten-mien-cua-ban.com
CORS_ALLOWED_ORIGINS=https://ten-mien-cua-ban.com,https://www.ten-mien-cua-ban.com
INTERNAL_SERVICE_KEY=<chuoi-ngau-nhien-it-nhat-32-ky-tu>

SEPAY_ENVIRONMENT=Live
SEPAY_BANK_CODE=MB
SEPAY_BANK_BIN=970422
SEPAY_ACCOUNT_NUMBER=<so-tai-khoan-ngan-hang-goc-that>
SEPAY_SUB_ACCOUNT=<de-trong-neu-khong-dung-VA>
SEPAY_QR_USE_SUBACCOUNT=false
SEPAY_ACCOUNT_NAME=<TEN CHU TAI KHOAN VIET HOA>
SEPAY_PAYMENT_PREFIX=HAI
SEPAY_WEBHOOK_SECRET=<hmac-secret-tu-my.sepay.vn>
SEPAY_TIMESTAMP_TOLERANCE_SECONDS=3600

# Giữ trống nếu chưa có Merchant VNPay thật (hệ thống tự tắt nút VNPay)
VNPAY_TMN_CODE=
VNPAY_HASH_SECRET=
VNPAY_BASE_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
VNPAY_RETURN_URL=https://ten-mien-cua-ban.com/api/payment/vnpay-return
VNPAY_ALLOWED_RETURN_HOSTS=ten-mien-cua-ban.com,www.ten-mien-cua-ban.com
VNPAY_SETTLE_ON_RETURN_IN_SANDBOX=false
```

### Lệnh Docker cần chạy sau khi bật Docker Desktop & cập nhật `.env`
```powershell
docker compose config --quiet
docker compose build identity-service patient-service queue-service examination-service api-gateway web-admin
docker compose up -d
docker compose logs -f examination-service queue-service api-gateway
```
*(Nếu `SEPAY_ENVIRONMENT=Live` mà cấu hình thiếu STK hoặc `SEPAY_WEBHOOK_SECRET` sai chuẩn, `examination-service` và `queue-service` sẽ chủ động chặn khởi động và in lỗi rõ ra log).*

### Build lại Flutter Mobile cho domain thật
```powershell
cd src/mobile-patient
flutter build apk --release --dart-define=USE_PRODUCTION=true --dart-define=API_BASE_URL=https://ten-mien-cua-ban.com/api
```

### Checklist trước khi mở Sandbox → Live & Test giao dịch thật giá trị nhỏ
- [ ] Khởi động đồng bộ giờ NTP trên máy chủ (tránh lệch quá 60s làm `X-SePay-Timestamp` bị từ chối `401`).
- [ ] Kiểm tra `https://<domain>/api/health` và `https://<domain>/api/payment/qr-config` trả `HTTP 200`, `isSandbox: false`, `isConfigured: true`, đúng STK nhận tiền.
- [ ] Đổi mật khẩu toàn bộ tài khoản Admin/Nhân viên và bỏ mật khẩu seed mặc định.
- [ ] Tạo 1 lịch hẹn thật → Tiếp nhận check-in → Sàng lọc (Triage) phân khoa → Thu ngân mở QR hóa đơn giá nhỏ (hoặc test hóa đơn `2.000đ - 5.000đ`).
- [ ] Dùng app ngân hàng quét mã VietQR chuyển **đúng số tiền** và giữ nguyên nội dung `HAIxxxxxxxx`.
- [ ] Kiểm tra log SePay gửi Webhook nhận `HTTP 200`, trạng thái hóa đơn trên Web Thu ngân & Flutter tự động nhảy `Đã thanh toán` (`Paid`) và tab **Nhật ký Đối soát SePay VietQR** hiển thị `Khớp thành công`.
- [ ] Thử nghiệm thêm 1 giao dịch chuyển thiếu/thừa 1.000đ (nếu cần kiểm chứng thực tế) để xác nhận hóa đơn **vẫn giữ `Unpaid`** và hiện cảnh báo sai lệch cho Thu ngân.
