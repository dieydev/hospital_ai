# 02 — KIẾN TRÚC HỆ THỐNG (SYSTEM ARCHITECTURE AUDIT)

> **Tài liệu kiểm toán Phần B** — Kiểm chứng thực tế ranh giới Microservices, Clean Architecture, YARP Gateway, giao tiếp giữa các dịch vụ, Authentication/Authorization, SignalR, SQL Server, MongoDB và xử lý giao dịch/lỗi.

---

## 1. Nhận định kiến trúc trung tâm: Microservices hay Kiến trúc tách dịch vụ dùng chung CSDL? (`E1`, `E2`)

Theo yêu cầu mục 3.2, báo cáo không dựa vào tên thư mục `services/` hay số lượng project `.csproj` để kết luận hệ thống đạt chuẩn Microservices. Kiểm toán trực tiếp giải pháp `src/backend/HospitalAI.sln` cho thấy:

### 1.1 Bằng chứng cấu trúc 5 host dịch vụ & YARP Gateway (`E1`, `E2`)
| Service / Project | Cổng (Docker/Kestrel) | Controllers / Hubs chứa thực tế | Dự án tham chiếu (`ProjectReference`) | Database dùng chung |
|---|---|---|---|---|
| `HospitalAI.Gateway` | `5000` | Reverse Proxy (`Yarp.ReverseProxy 2.2.0`), `/health`, `/api/health` | Không tham chiếu Domain/App/Infra | Không kết nối trực tiếp DB |
| `HospitalAI.IdentityService` | `5001` | `AuthController` (`/api/auth/*`) | `Application` + `Infrastructure` | `HospitalDbContext` (`HospitalAI_DB`) |
| `HospitalAI.PatientService` | `5002` | `PatientsController` (`/api/patients/*`) | `Application` + `Infrastructure` | `HospitalDbContext` (`HospitalAI_DB`) |
| `HospitalAI.QueueService` | `5003` | `AppointmentsController`, `KioskController`, `QueueController`, `NotificationsController`, `QueueHub` (`/hubs/queue`) | `Application` + `Infrastructure` | `HospitalDbContext` (`HospitalAI_DB`) + File JSON `/app/data` |
| `HospitalAI.ExaminationService` | `5004` | `ExaminationsController`, `BillingController`, `PaymentController`, `PharmacyController`, `ClinicalAIController`, `AILogsController` | `Application` + `Infrastructure` | `HospitalDbContext` (`HospitalAI_DB`) + MongoDB (`HospitalAI_AI_Logs`) + RAM `_inventory` |

### 1.2 Các tiêu chí phá vỡ nguyên tắc Microservices thuần túy (`E1`, `E2`)
1. **Không có Database-per-Service (Dùng chung 1 DB & 1 `DbContext`):**
   - Cả 4 dịch vụ nghiệp vụ đều đăng ký cùng một `HospitalDbContext` và cùng một chuỗi kết nối `ConnectionStrings:DefaultConnection` trỏ tới duy nhất `Database=HospitalAI_DB` (`docker-compose.yml:31,59,85,126`; `Program.cs` của cả 4 service).
   - Xâm phạm ranh giới sở hữu bảng chéo dịch vụ (Cross-service table access):
     - `QueueService/Controllers/KioskController.cs` (lines 173, 245, 381–389, 557, 855, 894) đọc/ghi trực tiếp bảng `Patients`, `Departments`, `QueueTickets`, `Billings`, `Examinations`, `ServiceOrders`, `Appointments`.
     - `ExaminationService/Controllers/BillingController.cs` (lines 136–152, 226–242) sửa trực tiếp cột `Status` của bảng `Examinations` và `ServiceOrders`.
     - `ExaminationService/Controllers/PharmacyController.cs` (lines 120–160, 193–283) đọc/ghi trực tiếp bảng `Examinations` và `PrescriptionDetails`.
2. **Không có giao tiếp liên dịch vụ (Zero Service-to-Service Communication):**
   - Quét toàn bộ `src/backend/**/*.cs` cho thấy **không có bất kỳ lời gọi HTTP nội bộ hay message broker (`RabbitMQ`, `Kafka`, `MassTransit`, `gRPC`) nào** giữa `identity-service`, `patient-service`, `queue-service` và `examination-service`.
   - `IHttpClientFactory` / `HttpClient` chỉ được dùng để gọi dịch vụ ngoài: Google Userinfo API (`AuthService.cs:185`), Google Gemini API (`ClinicalAIController.cs:91,137`), và FCM (`FcmNotificationService`).
3. **Dùng chung thư mục lưu trạng thái và khóa cục bộ trong RAM (Stateful Shared Volume & In-Process Locks):**
   - `docker-compose.yml:39,65,106,144` gắn chung volume `queue_data:/app/data` vào cả 4 container backend.
   - `AppointmentsController.cs:102,108-109` lưu danh sách lịch hẹn và slot mẫu trong biến tĩnh RAM (`_cachedAppointments`, `_cachedSlots`) kèm file JSON `appointments_data.json`, `time_slots_quota.json` tại `DATA_DIR`.
   - `QueueService.cs:19-23` lưu audit lý do ưu tiên trong biến tĩnh `_auditRecords` và file `queue_priority_audit.json`.
   - `PharmacyController.cs:34,37` lưu tồn kho thuốc `_inventory` hoàn toàn trong `static ConcurrentDictionary` trên RAM.
   - Do đó, **không thể scale ngang nhiều replica độc lập** cho `QueueService` hay `ExaminationService` nếu không bị lệch trạng thái bộ nhớ RAM (trừ phần kiểm tra quota đặt lịch đã dùng thêm `sp_getapplock` trên SQL Server).
4. **Phụ thuộc chặt vào gói dùng chung (`Monolithic Shared Kernel`):**
   - Thay vì đóng gói domain/application riêng từng bounded context, cả 4 service phụ thuộc cùng một `HospitalAI.Application` và `HospitalAI.Infrastructure`.
5. **Vi phạm Clean Architecture tại tầng Domain:**
   - `HospitalAI.Domain/HospitalAI.Domain.csproj` khai báo `<PackageReference Include="MongoDB.Bson" Version="3.12.0" />` để gắn attribute cho `MongoAILog.cs`. Điều này làm tầng Domain phụ thuộc trực tiếp vào thư viện cơ sở dữ liệu MongoDB.

### 1.3 Kết luận phân loại kiến trúc chuẩn xác cho báo cáo tốt nghiệp
> Hệ thống hiện tại triển khai theo mô hình **Kiến trúc đa dịch vụ dùng chung CSDL phía sau API Gateway (Service-Split / Modular Services Architecture with Shared Database behind YARP Gateway)** — trong kỹ thuật phần mềm thường được phân loại là *Shared-Database Service-Oriented Split* (hoặc *Distributed Monolith về mặt dữ liệu*).
> **Khuyến nghị sửa báo cáo Word:** Không khẳng định hệ thống là "Microservices thuần túy với Database riêng từng service" hay "CQRS", mà trình bày trung thực là *"kiến trúc tách dịch vụ theo phân hệ nghiệp vụ triển khai container độc lập qua YARP API Gateway, sử dụng chung CSDL tập trung SQL Server để bảo đảm tính nhất quán giao dịch ACID tức thời giữa tiếp nhận – khám – viện phí – dược, kết hợp MongoDB chuyên biệt cho AI Audit Log"*.

---

## 2. Chi tiết YARP API Gateway & Tuyến định tuyến (`E1`, `E2`)

Cấu hình trong `src/backend/services/HospitalAI.Gateway/Program.cs` và `src/backend/services/HospitalAI.Gateway/appsettings.json`:

- **Middleware tại Gateway (`Gateway/Program.cs`):**
  - Giới hạn kích thước request body: `25 MB` (`Kestrel MaxRequestBodySize`, line 10).
  - Timeout mặc định: `60 giây` (`AddRequestTimeouts`, lines 14–20).
  - Rate Limiting theo Client IP (`X-Forwarded-For` hoặc `RemoteIpAddress`): `150 requests / phút / IP`, `QueueLimit = 10`, HTTP `429` (`lines 23–55`), miễn trừ `/health` và `/api/health`.
  - Security Headers OWASP (`lines 88–100`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `X-XSS-Protection`, `Referrer-Policy`, `Permissions-Policy`, và `Strict-Transport-Security` ngoài Development.
  - CORS (`lines 58–80`): cho phép mọi origin ở `Development`, giới hạn `allowedOrigins` ở môi trường ngoài Development (`localhost:5173,3000,3001,3002,5000` nếu không cấu hình `Cors:AllowedOrigins`). **Lưu ý:** Nếu deploy production lên domain `dmedical.site` hoặc Vercel mà quên cấu hình biến `Cors__AllowedOrigins`, Gateway/Services sẽ từ chối CORS nếu không cùng origin Nginx.
- **Bảng định tuyến YARP (`Gateway/appsettings.json:10-156`):**
  - `auth-cluster` (`http://identity-service:5001/`, Timeout `45s`): `/api/auth/{**catch-all}`
  - `patient-cluster` (`http://patient-service:5002/`, Timeout `45s`): `/api/patients/{**catch-all}`
  - `queue-cluster` (`http://queue-service:5003/`, `ActivityTimeout: 12:00:00` cho WebSocket): `/api/queue`, `/api/queue/{**catch-all}`, `/api/kiosk`, `/api/kiosk/{**catch-all}`, `/api/appointments`, `/api/appointments/{**catch-all}`, `/hubs/queue`, `/hubs/queue/{**catch-all}`, `/api/notifications/{**catch-all}`
  - `examination-cluster` (`http://examination-service:5004/`, Timeout `1m`): `/api/examinations/{**catch-all}`, `/api/ailogs/{**catch-all}`, `/api/billing/{**catch-all}`, `/api/pharmacy/{**catch-all}`, `/api/payment/{**catch-all}`, `/api/ai/{**catch-all}`
- **Nhận xét bảo mật tại Gateway:** Gateway **không xác thực JWT** (không gọi `AddAuthentication`/`UseAuthentication` trong `Gateway/Program.cs`); việc xác thực JWT và kiểm tra `[Authorize]` được ủy quyền hoàn toàn xuống 4 dịch vụ backend phía sau.

---

## 3. Authentication, Authorization & SignalR (`E1`, `E2`)

- **Cơ chế Authentication chung ở 4 backend service:**
  - Cả `IdentityService`, `PatientService`, `QueueService` và `ExaminationService` đều cấu hình `JwtBearerDefaults.AuthenticationScheme` với cùng `Issuer = "HospitalAI.Backend"`, `Audience = "HospitalAI.Clients"`, khóa đối xứng HMAC-SHA từ `JwtSettings:SecretKey` hoặc biến môi trường `JWT_SECRET_KEY`.
  - Ngoài môi trường `Development`, cả 4 service ném `InvalidOperationException` khi khởi động nếu thiếu khóa bí mật >= 32 ký tự (`IdentityService/Program.cs:88-96`, `PatientService/Program.cs:63-71`, `QueueService/Program.cs:66-74`, `ExaminationService/Program.cs:68-76`).
  - Riêng `IdentityService` có thêm Rate Limiter cục bộ `"auth-limit"` (`30 requests / phút / IP`) áp dụng cho `AuthController`.
- **Cơ chế SignalR thời gian thực (`QueueService/Hubs/QueueHub.cs`, `QueueService/Program.cs:95-107`):**
  - Hub gắn `[Authorize]`, chỉ đọc `access_token` từ query string cho path `/hubs/queue` (phục vụ bắt tay WebSocket).
  - Hub chỉ cung cấp `JoinDepartmentQueue(departmentName)` và `LeaveDepartmentQueue(departmentName)` có giới hạn độ dài `<= 120`. Đã loại bỏ khả năng client tự gọi broadcast giả mạo; mọi sự kiện (`NewPatientInQueue`, `ReceiveNewAppointment`, `ReceiveGlobalQueueUpdate`, `ReceiveQueueUpdate`, `ReceiveQueueStatusChanged`, `ReceiveCallingPatient`, `ReceiveAppointmentCheckedIn`, `ReceiveAppointmentCancelled`, `ReceiveAppointmentRescheduled`) được backend chủ động phát qua `IHubContext<QueueHub>`.
  - **Hạn chế SignalR (`E1`):** Mọi controller/service hiện gọi `_hubContext.Clients.All.SendAsync(...)` phát broadcast toàn bộ kênh thay vì lọc theo group chuyên khoa hoặc từng bệnh nhân cụ thể; trên frontend nếu chưa đăng nhập (`token == null`), `signalrService.ts:73-77` bỏ qua kết nối SignalR và chuyển về polling.

---

## 4. Lưu trữ dữ liệu & Ranh giới giao dịch / Xử lý lỗi (`E1`, `E2`)

- **SQL Server (`HospitalDbContext`):**
  - Lưu trữ toàn bộ dữ liệu nghiệp vụ quan hệ (tài khoản, vai trò, bệnh nhân, lịch hẹn, hàng chờ, lượt khám, dấu hiệu sinh tồn, CLS, đơn thuốc, hóa đơn, nhật ký AI quan hệ `AILog`).
  - **Không sử dụng EF Core Migrations** (không có thư mục `Migrations` dù `.csproj` và `Program.cs` khai báo `MigrationsAssembly("HospitalAI.Infrastructure")`). Lược đồ được tạo bằng `EnsureCreated()` ở `IdentityService/Program.cs:152` và bổ sung cột/ràng buộc qua câu lệnh DDL thô trong `DataSeeder.EnsureSchemaUpdatedAsync` tại `ExaminationService/Program.cs:131`.
- **MongoDB (`MongoDbContext.cs`, `AILogService.cs`):**
  - Chỉ `ExaminationService` đăng ký `MongoDbContext` (Singleton) và `IAILogService` (`Program.cs:65-66`), ghi collection `"AILogs"` trong database `HospitalAI_AI_Logs`.
  - Lưu ý rủi ro cấu hình: `MongoDbContext.cs:16` khởi tạo `new MongoClient(connectionString)` ngay trong constructor mà không kiểm tra null/rỗng; nếu chạy ngoài Docker khi thiếu `MongoDb:ConnectionString` sẽ lỗi khi inject `IAILogService`, dù trong `ClinicalAIController.cs:212-215` đã bọc `try/catch` khi lưu log.
- **Ranh giới Transaction & Concurrency:**
  - `AppointmentsController.CreateAppointment`: `SemaphoreSlim _bookingLock` + SQL `IsolationLevel.Serializable` + `sp_getapplock`.
  - `QueueService.IssueQueueTicketAsync`: `SemaphoreSlim _ticketLock` + SQL `IsolationLevel.Serializable` với vòng lặp retry 3 lần chống deadlock (`QueueService.cs:250-310`).
  - `PharmacyController.DispensePrescription`: `SemaphoreSlim _dispenseLock` + SQL `IsolationLevel.Serializable` + hoàn trả biến RAM trong `catch`.
  - `PaymentController.SettleBillingTransactionAsync`: `SemaphoreSlim _vnpaySettleLock` + SQL `IsolationLevel.Serializable`.
  - **Xử lý lỗi toàn cục:** Cả 4 dịch vụ nghiệp vụ đều bật `app.UseGlobalExceptionHandler()` (`GlobalExceptionHandlerMiddleware.cs`), ẩn `StackTrace` khi không phải `Development` và trả JSON chuẩn hóa HTTP 500 kèm `traceId`. Riêng `AuthController` tự bắt `Exception` trong từng action và trả `BadRequest` (HTTP 400) kèm `ex.Message`.
