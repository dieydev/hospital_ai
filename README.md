# D-Medical — Hệ Thống Quản Lý Khám Ngoại Trú & Bệnh Án Điện Tử Tích Hợp AI

> **Hospital AI System (`D-Medical`)** là nền tảng chuyển đổi số quy trình khám chữa bệnh ngoại trú toàn diện: kết nối **Web Portal & Quản trị (React)**, **Mobile App Bệnh nhân (Flutter)**, **Kiosk Tự phục vụ**, **Bệnh án Điện tử (EMR) Ký số**, **Trợ lý Y tế AI (Google Gemini)** và **Thanh toán VietQR / SePay Webhook tự động**.

[![.NET 9](https://img.shields.io/badge/.NET-9.0-512BD4?logo=dotnet&logoColor=white)](https://dotnet.microsoft.com/)
[![React 18](https://img.shields.io/badge/React-18.2-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Flutter 3](https://img.shields.io/badge/Flutter-3.x-02569B?logo=flutter&logoColor=white)](https://flutter.dev/)
[![SQL Server 2022](https://img.shields.io/badge/SQL_Server-2022-CC292B?logo=microsoftsqlserver&logoColor=white)](https://www.microsoft.com/sql-server)
[![MongoDB 7.0](https://img.shields.io/badge/MongoDB-7.0-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## 1. Kiến Trúc Tổng Thể & Microservices

Hệ thống triển khai theo kiến trúc **Microservices** kết hợp **Hybrid Database** (SQL Server 2022 + MongoDB 7.0), giao tiếp thời gian thực qua **SignalR** và định tuyến tập trung qua **YARP API Gateway**.

| Thành phần / Container | Công nghệ & Thư mục | Cổng | Nhiệm vụ chính |
| :--- | :--- | :---: | :--- |
| **`api-gateway`** | .NET 9 + YARP (`src/backend/services/HospitalAI.Gateway`) | `5000` | Reverse Proxy định tuyến `/api/*` và WebSocket `/hubs/queue` |
| **`identity-service`** | .NET 9 (`src/backend/services/HospitalAI.IdentityService`) | Nội bộ | Xác thực JWT, Google OAuth, OTP đăng ký, phân quyền RBAC |
| **`patient-service`** | .NET 9 (`src/backend/services/HospitalAI.PatientService`) | Nội bộ | Quản lý hồ sơ bệnh nhân, CCCD/BHYT, tra cứu lịch sử |
| **`queue-service`** | .NET 9 + SignalR (`src/backend/services/HospitalAI.QueueService`) | Nội bộ | Đặt lịch hẹn, check-in Kiosk (`KIOSK-*`), cấp STT & hàng chờ realtime |
| **`examination-service`** | .NET 9 (`src/backend/services/HospitalAI.ExaminationService`) | Nội bộ | Khám SOAP, ICD-10, CLS, Dược, Ký số EMR, Viện phí VietQR/SePay & AI |
| **`web-admin`** | React 18, TypeScript, Vite, Ant Design, Tailwind (`src/web-admin`) | `3000` | Cổng đặt lịch bệnh nhân, Kiosk UI, cổng nghiệp vụ y tế & quản trị BI |
| **`mobile-patient`** | Flutter 3 / Dart (`src/mobile-patient`) | Mobile | App Android/iOS: đăng ký OTP, đặt lịch, QR Check-in, hóa đơn, hàng chờ |
| **`sqlserver`** | Microsoft SQL Server 2022 (`HospitalAI_DB`) | `14333` | CSDL quan hệ chính cho bệnh nhân, lịch khám, EMR, dược & viện phí |
| **`mongodb`** | MongoDB 7.0 (`HospitalAI_AI_Logs`) | Nội bộ | Lưu vết Audit Log truy vấn & phản hồi AI đã khử định danh |

---

## 2. Phân Quyền RBAC Theo Vai Trò Thực Tế

Hệ thống phân tách nhiệm vụ chặt chẽ ở cả API (`[Authorize(Roles = ...)]`) và giao diện React (`usePermissions`):

- **Bệnh nhân (`Patient`)**: Đăng ký OTP, đặt lịch khám trên Web/App, nhận mã QR Check-in, theo dõi hàng chờ, xem hồ sơ & thanh toán viện phí.
- **Nhân viên tiếp nhận (`Receptionist`)**: Điều phối quầy lễ tân & Kiosk, quét QR cấp STT, tra cứu hồ sơ và kích hoạt tái khám 45 ngày.
- **Nhân viên sàng lọc y tế (`Triage`)**: Đo sinh hiệu (mạch, huyết áp, nhiệt độ, SpO2, nhịp thở, chiều cao, cân nặng, tự tính BMI) và phân luồng chuyên khoa.
- **Bác sĩ lâm sàng (`Doctor`)**: Thăm khám SOAP, chọn mã chẩn đoán ICD-10, chỉ định CLS, kê đơn thuốc, ký số EMR SmartCA, sử dụng Trợ lý AI lâm sàng.
- **Nhân viên y tế (`Nurse` - hỗ trợ phòng khám/CLS)**: Thực hiện & nhập kết quả cận lâm sàng (CLS), hỗ trợ đo sinh hiệu; bị khóa các thao tác kê đơn và ký số bệnh án.
- **Nhà thuốc (`Pharmacy`)**: Kiểm tra trạng thái thanh toán hóa đơn thuốc, cấp phát đơn một lần và tự động trừ tồn kho trong giao dịch an toàn.
- **Thu ngân (`Cashier`)**: Thu tiền mặt, xuất mã **VietQR (SePay)**, theo dõi đối soát Webhook / UserAPI và báo cáo tài chính.
- **Quản trị viên (`Admin`)**: Quản lý tài khoản, danh mục khoa/phòng/bác sĩ/thuốc/ICD-10, nhật ký kiểm toán Hybrid DB & báo cáo BI; bị chặn hoàn toàn thao tác thu tiền, kê đơn và ký bệnh án.

---

## 3. Điểm Nhấn Kỹ Thuật & Bảo Mật

### 3.1. Trợ lý Y tế AI (`ClinicalAIController`) & Bảo vệ Dữ liệu (PII/PHI Guardrails)
- **Bảo vệ API Key**: `GEMINI_API_KEY` chỉ cấu hình ở Backend `.env`, truyền qua HTTP Header `x-goog-api-key`, không đưa lên Frontend hoặc query string `?key=`.
- **Khử định danh PII/PHI**: Tự động ẩn danh SĐT, CCCD, BHYT, email, họ tên và địa chỉ trước khi gửi prompt tới Google Gemini.
- **Phạm vi dữ liệu tối thiểu**: Không hỗ trợ gửi hình ảnh y tế / phim X-Quang ra API AI bên ngoài; chỉ hỗ trợ nhân viên y tế tra cứu phác đồ, tóm tắt bệnh án, gợi ý ICD-10 và kiểm tra tương tác thuốc.
- **Chống Prompt Injection & Abuse**: System Prompt cố định trên Backend theo từng `ActionType`, kiểm định đầu vào/đầu ra (`ClinicalGuardrails`), giới hạn tần suất `ClinicalAiPerUserPolicy` và ghi Audit Log lên MongoDB không lưu PII/API Key.

### 3.2. Bệnh án Điện tử (EMR) & Ký số Toàn vẹn
- Hỗ trợ xem/in mẫu bệnh án A4 chuẩn và ký số xác thực OTP sử dụng khóa HMAC-SHA256 (`DIGITAL_SIGNATURE_SECRET`) để phát hiện chỉnh sửa trái phép.

### 3.3. Thanh toán VietQR & Đối soát Tự động SePay
- Tạo mã **VietQR** động theo cú pháp định danh giao dịch (`SEPAY_PAYMENT_PREFIX`, ví dụ `HAI...`), hỗ trợ BHYT chi trả & phần đồng chi trả của người bệnh.
- Hỗ trợ **3 cơ chế đối soát**:
  1. **SePay Webhook**: Xác thực `SEPAY_WEBHOOK_SECRET` và kiểm tra dung sai thời gian (`SEPAY_TIMESTAMP_TOLERANCE_SECONDS`), tự động gạch nợ hóa đơn và bắn sự kiện SignalR cập nhật UI.
  2. **SePay UserAPI** (`SEPAY_API_TOKEN`): Chủ động đồng bộ giao dịch ngân hàng từ `my.sepay.vn` khi cần kiểm tra tức thì.
  3. **Đối soát thủ công / Tiền mặt**: Phương án dự phòng cho thu ngân tại quầy có kiểm tra trùng mã giao dịch.

---

## 4. Cấu Trúc Thư Mục Dự Án

```text
Hospital_AI/
├── src/
│   ├── backend/
│   │   ├── HospitalAI.Domain/           # Entities, Enums, Domain Models
│   │   ├── HospitalAI.Application/      # DTOs, Interfaces, Business Contracts
│   │   ├── HospitalAI.Infrastructure/   # EF Core SQL Server, MongoDB, Auth, SePay, AI Services
│   │   └── services/
│   │       ├── HospitalAI.Gateway/            # YARP API Gateway (:5000)
│   │       ├── HospitalAI.IdentityService/    # Auth, RBAC, OTP, OAuth
│   │       ├── HospitalAI.PatientService/     # Patient Records
│   │       ├── HospitalAI.QueueService/       # Appointments, Kiosk, SignalR Hub
│   │       └── HospitalAI.ExaminationService/ # Clinical SOAP, EMR, Pharmacy, Billing, AI
│   ├── web-admin/                       # React + TypeScript + Vite Frontend (:3000)
│   └── mobile-patient/                  # Flutter Mobile App cho Bệnh nhân
├── tests/
│   └── HospitalAI.Tests/                # Unit & Integration Tests (.NET)
├── docs/                                # SQL Schema, Postman Collection, Diagrams & Video Demo
├── scripts/                             # Script hỗ trợ kiểm thử & vận hành
├── docker-compose.yml                   # Điều phối 8 containers Production/Local
└── .env.example                         # Mẫu biến môi trường hệ thống
```

---

## 5. Hướng Dẫn Cấu Hình & Chạy Dự Án

### 5.1. Chuẩn bị biến môi trường
Sao chép `.env.example` thành `.env` ở thư mục gốc và điền đầy đủ khóa bảo mật (tuyệt đối không commit file `.env` thật lên Git):

```bash
cp .env.example .env
```

Các biến quan trọng trong `.env`:
- `SQL_SA_PASSWORD`, `MONGO_INITDB_ROOT_USERNAME`, `MONGO_INITDB_ROOT_PASSWORD`
- `JWT_SECRET_KEY`, `DIGITAL_SIGNATURE_SECRET`, `INTERNAL_SERVICE_KEY`
- `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`
- `KIOSK_SECRET_A01`, `KIOSK_SECRET_B02`, `KIOSK_SECRET_C03`
- `SEPAY_ENVIRONMENT`, `SEPAY_BANK_CODE`, `SEPAY_BANK_BIN`, `SEPAY_ACCOUNT_NUMBER`, `SEPAY_ACCOUNT_NAME`, `SEPAY_PAYMENT_PREFIX`, `SEPAY_WEBHOOK_SECRET`
- `CORS_ALLOWED_ORIGINS`, `OTP_EXPOSE_DEMO` (`false` trên môi trường thật; `true` khi chạy demo không gắn SMS Gateway)

### 5.2. Chạy toàn bộ hệ thống bằng Docker Compose

```bash
docker compose up -d --build
docker compose ps
```

- **Web Portal & Admin:** `http://localhost:3000`
- **API Gateway & SignalR:** `http://localhost:5000`

### 5.3. Phát triển & Kiểm thử cục bộ

- **Frontend Web (`src/web-admin`):**
  ```bash
  cd src/web-admin
  npm install
  npm run dev      # Chạy dev server
  npm run build    # Kiểm tra TypeScript & build production
  ```
- **Backend & Test Suite (`src/backend` & `tests/HospitalAI.Tests`):**
  ```bash
  dotnet build src/backend/HospitalAI.sln
  dotnet test tests/HospitalAI.Tests/HospitalAI.Tests.csproj
  ```
- **Mobile Patient App (`src/mobile-patient`):**
  ```bash
  cd src/mobile-patient
  flutter pub get
  flutter analyze
  flutter build apk --release
  ```

---

## 6. Tài Nguyên Kèm Theo Trong `docs/`

- `docs/HospitalAI_DB.sql` & `DATABASE_SCHEMA.sql`: Script cấu trúc CSDL SQL Server.
- `docs/Hospital_AI_Postman_Collection.json`: Bộ API test Postman.
- `docs/diagrams/`: Sơ đồ quy trình khám chữa bệnh & tuần tự (PlantUML, SVG, PNG).
- `docs/demo-video/`: Video demo thực tế (`14_Nguyễn Thanh Duy_D22KTPM01_Video Demo.mp4`, `Hospital_AI_GioiThieu_30s.mp4`, các video thao tác Android APK & SePay).

---

Phát triển phục vụ Đồ án Tốt nghiệp — Hệ thống **D-Medical (Hospital AI)** (`https://dmedical.site`).
