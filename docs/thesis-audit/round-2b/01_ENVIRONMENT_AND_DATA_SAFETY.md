# 01 — KIỂM CHỨNG MÔI TRƯỜNG, AN TOÀN DỮ LIỆU & GITHUB PUBLIC (VÒNG 2B)

> **Baseline tham chiếu:** Branch `audit/post-second-audit-hardening` | Commit `590edb20fd20a48fcd332f48b90b168b51b7d556` (`590edb2`)  
> **Nguyên tắc an toàn:** Chỉ truy vấn metadata cấu trúc (`sys.tables`, `sys.columns`, `sys.partitions`, `sys.databases`), tuyệt đối không truy vấn dữ liệu nghiệp vụ trên `HospitalAI_DB`, không đọc/xuất giá trị secret hay private key.

---

## 1. Hiện trạng Hạ tầng & Công cụ Cục bộ

| Thành phần | Trạng thái quan sát | Ghi chú |
|---|---|---|
| **Git Branch & Commit** | `audit/post-second-audit-hardening` (`590edb20fd20a48fcd332f48b90b168b51b7d556`) | Trùng khớp baseline GitHub (`https://github.com/dieydev/hospital_ai`). |
| **.NET SDK** | `9.0.310` | Build & chạy `HospitalAI.Tests` và `HospitalAI.QueueService` không lỗi, 0 warning. |
| **Docker Desktop** | **Đang tắt** (`dockerDesktopLinuxEngine` không phản hồi) | Không khởi động Docker trong Vòng 2B theo đúng ràng buộc mục III. |
| **Gateway & Services (`:5000–5004`, `3000`, `27017`)** | **Đều đang tắt** | `http://localhost:5000/health` timeout; không có port lắng nghe. |
| **SQL Server Instance 1 (`.\SQLEXPRESS`)** | Đang chạy (`LAPTOP-QG1C3DNG\SQLEXPRESS`), chứa **`HospitalAI_DB`** (`create_date: 2026-08-05`, `compat 160`) | **Database được bảo vệ tuyệt đối** trong Vòng 2B (`0` thao tác ghi/sửa/xóa/migration/DataSeeder). |
| **SQL Server Instance 2 (`.\SQLEXPRESS01`)** | Đang chạy (`LAPTOP-DIEYDEV\SQLEXPRESS01`) | Trước test chỉ có `master`, `model`, `msdb`, `tempdb`; được chọn để tạo **`HospitalAI_TestDB`** cô lập. |

---

## 2. Đối chiếu Trước & Sau Kiểm thử trên `.\SQLEXPRESS -> HospitalAI_DB`

Truy vấn chỉ đọc được chạy trước Vòng 2B.1 và sau khi hoàn tất toàn bộ Vòng 2B.3 (`Round 2B Final`). Kết quả **khớp 100% ở mọi bảng, số cột và số dòng ước lượng**:

| Tên bảng (`dbo.*`) | Số cột (Trước / Sau) | Số dòng ước lượng (Trước / Sau) | Kết luận |
|---|---:|---:|---|
| `BenhNhan` | 15 / 15 | 103 / 103 | Không thay đổi |
| `ChanDoanBenh` | 6 / 6 | 3 / 3 | Không thay đổi |
| `ChiDinhCanLamSang` | 7 / 7 | 1 / 1 | Không thay đổi |
| `ChiSoSinhHieu` | 9 / 9 | 2 / 2 | Không thay đổi |
| `ChiTietDonThuoc` | 6 / 6 | 4 / 4 | Không thay đổi |
| `DinhKemBenhAn` | 6 / 6 | 0 / 0 | Không thay đổi |
| `DiUngBenhNhan` | 5 / 5 | 1 / 1 | Không thay đổi |
| `DonThuoc` | 6 / 6 | 2 / 2 | Không thay đổi |
| `GhiChuSOAP` | 6 / 6 | 2 / 2 | Không thay đổi |
| `HoSoNhanVien` | 13 / 13 | 21 / 21 | Không thay đổi |
| `KetQuaCanLamSang` | 9 / 9 | 1 / 1 | Không thay đổi |
| `KhoaPhong` | 4 / 4 | 4 / 4 | Không thay đổi |
| `LichHenKham` | 6 / 6 | 44 / 44 | Không thay đổi |
| `LichLamViecBacSi` | 6 / 6 | 48 / 48 | Không thay đổi |
| `LuotKhamBenh` | 6 / 6 | 2 / 2 | Không thay đổi |
| `NhatKyGoiYAI` | 7 / 7 | 0 / 0 | Không thay đổi |
| `PhieuHangCho` | 8 / 8 | 2 / 2 | Không thay đổi |
| `QuyenTaiKhoan` | 2 / 2 | 3 / 3 | Không thay đổi |
| `sysdiagrams` | 5 / 5 | 0 / 0 | Không thay đổi |
| `TaiKhoan` | 8 / 8 | 3 / 3 | Không thay đổi |
| `TaiLieuPhacDo` | 5 / 5 | 1 / 1 | Không thay đổi |
| `TienSuBenhLy` | 5 / 5 | 1 / 1 | Không thay đổi |
| `VaiTro` | 3 / 3 | 3 / 3 | Không thay đổi |
| **Tổng (`sys.tables`)** | **23 bảng / 23 bảng** | **Khớp hoàn toàn** | **Không có dấu hiệu tác động lên `HospitalAI_DB`** |

*Giới hạn phương pháp xác minh:* So sánh trên dựa vào `sys.tables`, `sys.columns` và `sys.partitions.rows` (`ApproxRows`, thao tác chỉ đọc không khóa bảng và không đọc dữ liệu nghiệp vụ). Vì bộ lọc `FIX-02` từ chối mọi kết nối tới `.\SQLEXPRESS` / `HospitalAI_DB` ngay cả trước khi mở kết nối và kiểm tra lại sau khi mở kết nối, kết quả thống kê phản ánh chính xác việc `HospitalAI_DB` không bị chạm tới trong suốt Vòng 2B.

---

## 3. Kiểm tra An toàn Repository Public trên GitHub (Mục VIII)

Đã kiểm tra metadata `git ls-files`, `git log` và quét cấu trúc biến nhạy cảm **không đọc hoặc in nội dung khóa/mật khẩu**:

| Hạng mục kiểm tra | Trạng thái Git Tracking & Phạm vi | Rủi ro & Đề xuất cho chủ dự án |
|---|---|---|
| **Tệp `.env` gốc và `src/web-admin/.env*`** | Chưa track `.env` ở gốc (không tồn tại ở gốc, chỉ có `.env.example`). `src/web-admin/.env` (`134 B`) & `.env.production` (`142 B`) đang untracked/gitignored. | An toàn trên remote ở `HEAD`. |
| **Tệp khóa `docs/hospital-key.pem`** | Dung lượng `1.678 bytes`, sửa đổi `19/10/2026`. Đang ở trạng thái **untracked** do `.gitignore` có `*.pem`; kiểm tra `git log --all -- '*.pem' '*.key' '*.pfx'` cho kết quả **`0` commit từng track tệp `.pem/.key/.pfx`**. | Chưa từng đẩy lên GitHub. Đề xuất bạn tự quyết định chuyển file `.pem` ra ngoài thư mục `docs/` ở Vòng 2C. |
| **Tệp `docker-compose.yml` tại `HEAD` (`590edb2`)** | **Tracked trên GitHub Public.** Dòng `202` (`MONGO_INITDB_ROOT_PASSWORD`) vẫn chứa giá trị gán trực tiếp, chưa chuyển sang `${MONGO_INITDB_ROOT_PASSWORD:?...}`. | **Rủi ro lộ mật khẩu mặc định MongoDB trên repo Public.** Cần sửa ở Vòng 2C (`FIX-01`) và đổi mật khẩu MongoDB thật. |
| **Khóa Gemini API (`AIzaSy...`) trong lịch sử Git** | Kiểm tra `git log --all -G 'AIzaSy[A-Za-z0-9_-]{10,}'` trả về **0 kết quả** (các commit khớp từ khóa `AIzaSy` trong `ClinicalAIController.cs` và `geminiService.ts` chỉ là mã kiểm tra tiền tố `StartsWith("AIzaSy")`). | Không phát hiện key Gemini thật trong lịch sử Git. |
| **`appsettings.json` & `docker-compose.yml` trong lịch sử Git trước `590edb2`** | Ở `HEAD` (`590edb2`), tất cả 5 `appsettings.json` đều để trống secret. Tuy nhiên kiểm tra metadata lịch sử (`git log`) xác nhận tại các commit cũ (`9198aa3` ngày 19/10/2026, `f46d90c` ngày 24/10/2026, `2415f5e` ngày 25/11/2026), các tệp `docker-compose.yml` và `appsettings.json` (`ExaminationService`, `QueueService`) **từng chứa chuỗi kết nối/mật khẩu/`HashSecret`/mã secret Kiosk không phải placeholder**. | Vì repo hiện ở chế độ **Public** trên GitHub, mọi mật khẩu DB/VNPay HashSecret/Kiosk Secret/JWT Key từng dùng trong các commit cũ cần được **thu hồi và cấp mới (rotate)** khi triển khai, đồng thời cân nhắc làm sạch lịch sử hoặc giữ nguyên repo Public sau khi xoay vòng toàn bộ khóa. Không tự ý rewrite Git history trong Vòng 2B. |
| **Đường dẫn tệp `RealSqlServerValidationTests.cs` (Mục V)** | Đường dẫn thực tế được Git track là **`tests/HospitalAI.Tests/RealSqlServerValidationTests.cs`** (không phải `tests/RealSqlServerValidationTests.cs`). | Giải thích lý do ChatGPT không thấy file ở đường dẫn gốc `tests/`. |
