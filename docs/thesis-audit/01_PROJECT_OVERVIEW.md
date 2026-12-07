# 01 — TỔNG QUAN DỰ ÁN HOSPITAL AI (PROJECT OVERVIEW)

> **Thông tin tham chiếu kiểm toán (Vòng 1):**
> - **Workspace:** `D:\DATN\Hospital_AI`
> - **Git Branch:** `audit/post-second-audit-hardening`
> - **Git Commit SHA:** `590edb20fd20a48fcd332f48b90b168b51b7d556` (ngắn gọn: `590edb2`)
> - **Working Tree trước kiểm toán:** Sạch (`git status --short` rỗng; trong phiên chỉ tạo mới trong `docs/thesis-audit/`)
> - **Tệp báo cáo Word đối chiếu:** `docs/15_NguyenThanhDuy.docx` — Kích thước: `4.131.230` bytes (~3,94 MB) — Sửa đổi gần nhất: `2026-08-05T10:37:43.4516810+07:00` — SHA-256: `9519A3F6B4401498261B1764CD52440FAD60933967FA528D6421F6D66424CF80`
> - **Tệp Excel phạm vi đề tài:** `docs/BCTN_2026_Xac dinh pham vi chuc nang de tai.xlsx` — Kích thước: `14.300` bytes — Sửa đổi gần nhất: `2026-07-30T21:50:58.4433165+07:00` — SHA-256: `0EDB923C713C56DF9FD3341447E6E931BBDF8C14808D9E606A486B84EF75B4CF`
> - **Tệp SQL thiết kế:** `docs/HospitalAI_DB.sql` — Kích thước: `41.611` bytes — Sửa đổi gần nhất: `2026-11-21T12:24:53.7079288+07:00` — SHA-256: `41FAE89C3F4B4A7B5B3644199CB9A6A73A85E380F793573F25D3373970DF66C9`

---

## 1. Cấu trúc thư mục thực tế của Repository (`E1`)

```text
Hospital_AI/
├── .dockerignore
├── .env.example                                  # Mẫu biến môi trường (không chứa secret thật)
├── .gitignore
├── docker-compose.yml                            # Định nghĩa 8 container triển khai cục bộ
├── LICENSE
├── README.md
├── TEST_REPORT.json
├── run_comprehensive_test.js                     # Kịch bản kiểm thử NodeJS tổng hợp
├── scripts/
│   └── generate_swimlane_diagrams.py             # Script sinh sơ đồ SVG swimlane từ đặc tả
├── docs/
│   ├── 15_NguyenThanhDuy.docx                    # Bản thảo báo cáo tốt nghiệp Word
│   ├── BCTN_2026_Xac dinh pham vi chuc nang de tai.xlsx
│   ├── HospitalAI_DB.sql                         # Script DDL/Seed CSDL SQL Server
│   ├── Hospital_AI_Postman_Collection.json
│   ├── SEED_REAL_DOCTORS_DEPARTMENTS.sql
│   ├── reset_patient_test_data.sql
│   ├── diagrams/                                 # File .puml và .svg quy trình khám mới / tái khám
│   ├── load-testing/                             # Kịch bản JMeter .jmx + PowerShell runner
│   └── uat-evidence/                             # Log chạy test và ảnh chụp minh chứng
├── src/
│   ├── backend/
│   │   ├── HospitalAI.sln                        # Solution .NET gồm 8 dự án + 1 dự án test
│   │   ├── HospitalAI.Domain/                    # Thực thể nghiệp vụ (Entities)
│   │   ├── HospitalAI.Application/               # DTOs & Interfaces
│   │   ├── HospitalAI.Infrastructure/            # DbContext, MongoDbContext, Middlewares, Services
│   │   └── services/
│   │       ├── HospitalAI.Gateway/               # API Gateway (YARP Reverse Proxy - Port 5000)
│   │       ├── HospitalAI.IdentityService/       # Dịch vụ Định danh & Phân quyền (Port 5001)
│   │       ├── HospitalAI.PatientService/        # Dịch vụ Hồ sơ Bệnh nhân (Port 5002)
│   │       ├── HospitalAI.QueueService/          # Dịch vụ Lịch hẹn, Kiosk, Hàng chờ, SignalR & Thông báo (Port 5003)
│   │       └── HospitalAI.ExaminationService/    # Dịch vụ Khám SOAP, CLS, EMR, Viện phí, VNPay, Nhà thuốc, AI (Port 5004)
│   ├── web-admin/                                # Ứng dụng Web React/Vite/TS (Admin, Bác sĩ, NVYT & Cổng Bệnh nhân + Kiosk)
│   └── mobile-patient/                           # Ứng dụng di động Flutter cho Bệnh nhân (Android/iOS)
└── tests/
    ├── HospitalAI.Tests/                         # Bộ kiểm thử xUnit (.NET 9) gồm 9 tệp .cs
    ├── live_ui_test.cjs
    ├── sprint1_business_workflow.test.js
    ├── test_flow.cjs
    └── TEST_REPORT_SPRINT1.json
```

---

## 2. Stack công nghệ & Phiên bản thực tế (`E1`, `E2`)

### 2.1 Backend (.NET Solution `src/backend/HospitalAI.sln`)
| Thành phần | Phiên bản / Gói thực tế | Tệp chứng minh (`E1`, `E2`) |
|---|---|---|
| Nền tảng Runtime / SDK | `.NET 9.0` (`<TargetFramework>net9.0</TargetFramework>`) | `src/backend/**/*.csproj` |
| ORM & CSDL Quan hệ | `Microsoft.EntityFrameworkCore.SqlServer 9.0.2`, `Microsoft.EntityFrameworkCore.Design 9.0.2` | `src/backend/HospitalAI.Infrastructure/HospitalAI.Infrastructure.csproj`, `services/*/*.csproj` |
| Xác thực JWT | `Microsoft.AspNetCore.Authentication.JwtBearer 9.0.2` | `HospitalAI.Infrastructure.csproj`, `services/*/*.csproj` |
| Google OAuth Verification | `Google.Apis.Auth 1.77.0` | `HospitalAI.Infrastructure.csproj` |
| API Gateway | `Yarp.ReverseProxy 2.2.0` | `src/backend/services/HospitalAI.Gateway/HospitalAI.Gateway.csproj` |
| NoSQL Audit Log | `MongoDB.Driver 3.12.0`, `MongoDB.Bson 3.12.0` | `HospitalAI.Infrastructure.csproj`, `HospitalAI.Domain.csproj` |
| Tài liệu API & Thời gian thực | `Swashbuckle.AspNetCore 7.2.0`, ASP.NET Core SignalR | `services/*/*.csproj`, `HospitalAI.QueueService/Program.cs:30` |

### 2.2 Frontend Web (`src/web-admin/package.json`)
| Thư viện | Phiên bản khai báo | Mục đích thực tế (`E1`, `E2`) |
|---|---|---|
| `react`, `react-dom` | `^18.2.0` | Giao diện SPA dùng chung cho Portal Quản trị, Cổng Bệnh nhân và Kiosk |
| `typescript`, `vite` | `^5.2.2`, `^5.1.0` | Biên dịch và đóng gói build (`vite.config.ts`) |
| `react-router-dom` | `^6.22.0` | Điều hướng đa vai trò (`src/web-admin/src/routes/AppRoutes.tsx`) |
| `antd`, `@ant-design/icons` | `^5.14.0`, `^5.3.0` | Thư viện UI chính |
| `zustand` | `^4.5.0` | Quản lý trạng thái Auth / Theme (`src/store/`) |
| `axios` | `^1.6.7` | Giao tiếp HTTP Gateway (`src/services/api.ts`) |
| `@microsoft/signalr` | `^10.0.11` | Nhận cập nhật hàng chờ thời gian thực (`src/services/signalrService.ts`) |
| `@react-oauth/google` | `^0.13.5` | Đăng nhập Google trên Web |
| `qrcode.react`, `jsqr` | `^4.2.0`, `^1.4.0` | Tạo mã QR (`MEDQR|...`) và giải mã QR qua webcam/ảnh trên Kiosk |
| `recharts`, `sweetalert2`, `tailwindcss` | `^2.12.0`, `^11.26.25`, `^3.4.19` | Biểu đồ Dashboard, hộp thoại thông báo, lớp CSS tiện ích |

### 2.3 Mobile App (`src/mobile-patient/pubspec.yaml`)
| Thư viện | Phiên bản khai báo | Ghi chú kiểm toán (`E1`, `E2`) |
|---|---|---|
| Dart SDK / Flutter | `sdk: '>=3.0.0 <4.0.0'` | **Giới hạn môi trường:** Máy kiểm toán không cài `flutter`/`dart` CLI (`NOT_FOUND`) |
| `dio`, `provider` | `^5.4.0`, `^6.1.1` | HTTP client và State Management (`lib/services/api_service.dart`, `lib/providers/*`) |
| `flutter_secure_storage`, `shared_preferences` | `^9.0.0`, `^2.2.2` | Lưu token an toàn và cấu hình cục bộ |
| `qr_flutter`, `webview_flutter`, `local_auth` | `^4.1.0`, `^4.8.0`, `^2.3.0` | Render mã QR lịch hẹn/vé, mở thanh toán WebView VNPay, sinh trắc học cục bộ |
| `google_fonts`, `intl`, `cupertino_icons` | `^6.1.0`, `^0.19.0`, `^1.0.6` | Font chữ, định dạng ngày/tiền tệ |

*Lưu ý quan trọng:* Trong `pubspec.yaml` **không có** `firebase_core` hay `firebase_messaging`; chức năng thông báo trong ứng dụng di động thực chất lấy dữ liệu qua API `/notifications/my-notifications` (`E1`, sẽ đối chiếu chi tiết tại Báo cáo 04 và 07).

---

## 3. Docker & Môi trường triển khai (`E2`, `E4`)

- Tệp `docker-compose.yml` cấu hình **8 container** (khác với con số "7 containers" nêu trong `README.md:46,57,145`!):
  1. `hospitalai-sqlserver` (`mcr.microsoft.com/mssql/server:2022-latest`, ánh xạ `14333:1433`, giới hạn RAM `1800M`)
  2. `hospitalai-mongodb` (`mongo:7.0`, DB `HospitalAI_AI_Logs`, giới hạn RAM `450M`)
  3. `hospitalai-identity-service` (`Dockerfile` ASP.NET 9, cổng `5001`, RAM `450M`)
  4. `hospitalai-patient-service` (`Dockerfile` ASP.NET 9, cổng `5002`, RAM `400M`)
  5. `hospitalai-queue-service` (`Dockerfile` ASP.NET 9, cổng `5003`, RAM `400M`)
  6. `hospitalai-examination-service` (`Dockerfile` ASP.NET 9, cổng `5004`, RAM `450M`)
  7. `hospitalai-api-gateway` (`Dockerfile` ASP.NET 9 YARP, ánh xạ `5000:5000`, RAM `400M`)
  8. `hospitalai-web-admin` (multi-stage `node:18-alpine` build + `nginx:alpine`, ánh xạ `3000:80`, RAM `250M`, proxy `/api/` và `/hubs/` sang `api-gateway:5000` theo `src/web-admin/nginx.conf`)
- **Môi trường ngoài Docker (`E2`, `E4`):**
  - `src/web-admin/vercel.json` cấu hình rewrite SPA + security headers khi deploy frontend lên Vercel.
  - `src/mobile-patient/lib/core/constants.dart:8,17` đang đặt mặc định `useProduction = true` trỏ về `https://dmedical.site/api`.
  - Tại thời điểm kiểm toán Vòng 1 trên máy Windows cục bộ: Docker Desktop daemon chưa chạy (`pipe/dockerDesktopLinuxEngine` không tồn tại), trong khi `.\SQLEXPRESS` đang chạy cục bộ và có cơ sở dữ liệu `HospitalAI_DB` (`create_date = 2026-08-05 14:09:57.823`) (`E4`).

---

## 4. Phạm vi nghiệp vụ thực tế vs. Tuyên bố tài liệu (`E1`, `E2`)

| Nội dung tuyên bố trong `README.md` | Sự thật kỹ thuật trong mã nguồn | Cấp độ & Trạng thái |
|---|---|---|
| "7 containers độc lập" (`README.md:46,57,145`) | `docker-compose.yml` có **8 containers** (`sqlserver`, `mongodb`, 4 service nghiệp vụ, `api-gateway`, `web-admin`). | `E2` — Sai lệch số lượng trong tài liệu |
| "Clean Architecture, CQRS" (`README.md:46`) | Không có thư viện/mẫu CQRS hay MediatR; controller gọi service hoặc `HospitalDbContext` trực tiếp; `HospitalAI.Domain` phụ thuộc trực tiếp `MongoDB.Bson`. | `E1` — **NOT IMPLEMENTED** (CQRS không tồn tại) |
| "Google Gemini Pro / Flash" (`README.md:24`) | `ClinicalAIController.cs:47-52` cấu hình cascade `gemini-2.0-flash`, `gemini-1.5-flash-latest`, `gemini-flash-latest` + fallback nội bộ từ khóa. | `E1` — **PARTIAL** (dùng Flash + fallback tĩnh, không dùng Gemini Pro) |
| "Thanh toán VietQR, VNPAY, MoMo" (`README.md:25`) | Có VNPay (`PaymentController`, `VNPayService`), VietQR qua URL `img.vietqr.io` + đối soát thủ công (`BillingController`, `KioskController`), Tiền mặt; **không có MoMo**. | `E1` — **NOT IMPLEMENTED** với MoMo |
| "35/35 Test Cases PASS" (`README.md:35,75`) | Bộ test hiện tại trong `tests/HospitalAI.Tests/` đã mở rộng lên 9 tệp với trên 100 test method/case (sẽ thống kê chi tiết trong `08_TESTING_AND_UAT.md`); con số `35/35` là số liệu cũ tháng 10/2026. | `E1`, `E3` — Số liệu lịch sử lỗi thời |
