# 05 — TỪ ĐIỂN DỮ LIỆU VÀ KIỂM TOÁN CƠ SỞ DỮ LIỆU (DATABASE DICTIONARY & AUDIT)

> **Tham chiếu:** Commit `590edb2` | Nhánh `audit/post-second-audit-hardening` | Phân cấp bằng chứng: `E1` (Mã nguồn C#/EF Core), `E2` (`docs/HospitalAI_DB.sql`, `DataSeeder`, cấu hình), `E4` (Truy vấn `SELECT` chỉ đọc catalog metadata `sys.tables`, `sys.columns`, `sys.indexes`, `sys.foreign_keys`, `sys.check_constraints` trên SQL Server cục bộ `.\SQLEXPRESS` -> `HospitalAI_DB`).
> **Bảo mật & Tuân thủ:** Không truy vấn dữ liệu nghiệp vụ/PII và không xuất connection string hoặc mật khẩu DB.

---

## 1. Tổng quan ba nguồn lược đồ & Phát hiện lệch chuẩn trọng yếu (`E1`, `E2`, `E4`)

Khi đối chiếu **3 nguồn thực tế** của dự án gồm: (1) Tập lệnh SQL thiết kế `docs/HospitalAI_DB.sql`, (2) Mô hình EF Core `HospitalDbContext.cs` + `DataSeeder.EnsureSchemaUpdatedAsync`, và (3) CSDL SQL Server `HospitalAI_DB` đang có trên instance cục bộ `.\SQLEXPRESS` (`create_date: 2026-08-05 14:09:57.823`, `compatibility_level: 160`), kiểm toán ghi nhận **khoảng cách cấu trúc nghiêm trọng**:

| Tiêu chí | `docs/HospitalAI_DB.sql` (`E2`, 21/11/2026) | EF Core `HospitalDbContext` + `DataSeeder` (`E1`, `E2`) | Live `.\SQLEXPRESS` `HospitalAI_DB` (`E4`, 05/08/2026) | Phân loại & Hệ quả |
| :--- | :--- | :--- | :--- | :--- |
| **Số lượng bảng SQL** | **25 bảng** (`CREATE TABLE`) | **25 `DbSet`** ánh xạ 25 bảng SQL + 1 collection MongoDB | **22 bảng nghiệp vụ** + `sysdiagrams` (**23 bảng** `sys.tables`) | `PARTIAL` — Live SSMS thiếu 3 bảng (`HoaDon`, `ChiTietHoaDon`, `ChiTietChiDinhDV`) |
| **Cơ chế quản lý phiên bản** | Drop/Create lại DB từ đầu (`#L67-76`) hoặc đoạn migration đang bị comment (`#L5-62`) | **Không có thư mục `Migrations/`**; dùng `EnsureCreatedAsync()` + `EnsureSchemaUpdatedAsync()` (`ALTER TABLE` thủ công) | **Không có `__EFMigrationsHistory`** | `PARTIAL` — `EnsureCreatedAsync()` bỏ qua hoàn toàn khi DB đã tồn tại bảng cũ |
| **Bảng `LuotKhamBenh`** | 29 cột (chuẩn hóa + trường mở rộng TT 06/2026, không có cột Tiếng Anh `PatientId`, `DoctorId`, `Subjective`, `ICD10Code`...) | Kết hợp cột map Tiếng Việt (`MaLuotKham`, `LyDoVaoVien`...) + cột mặc định Tiếng Anh (`PatientId`, `Subjective`, `ICD10Code`, `PrescriptionDispenseStatus`...) | Chỉ có **6 cột gốc** (`Id`, `BenhNhanId`, `BacSiId`, `PhieuHangChoId`, `NgayKham`, `TrangThaiLuotKham`) | **Nguy cơ lỗi runtime `Invalid column name`** nếu Backend hiện tại trỏ vào DB `.\SQLEXPRESS` hoặc DB tạo thuần từ `HospitalAI_DB.sql` |
| **Bảng `ChiTietDonThuoc`** | 27 cột (theo `DonThuocId`, bổ sung trường TT 26/2025) | Ánh xạ phẳng theo `ExaminationId`, `MedicineName`, `Unit`, `Quantity`, `DosageInstruction`, `UnitPrice` + 11 cột TT 26/2025 | Chỉ có **6 cột gốc** (`Id`, `DonThuocId`, `TenThuoc`, `SoLuong`, `LieuLuongDung`, `HuongDanCachUong`) | Lệch mô hình: EF không dùng bảng `DonThuoc` mà nối trực tiếp `ChiTietDonThuoc.ExaminationId` |
| **Bảng `HoSoNhanVien`** | Có cả 7 cột `PracticeLicense*` (Anh) và 7 cột `SoChungChiHanhNghe*` (Việt) | EF chỉ map 7 cột `PracticeLicense*` (Anh); `DataSeeder.EnsureSchemaUpdatedAsync#L545-567` vẫn `ALTER` thêm cả 14 cột Anh + Việt | Đã có 6 cột gốc + 7 cột `PracticeLicense*` (Anh) | Trùng lặp ngữ nghĩa giữa 2 bộ cột Anh/Việt trong script `HospitalAI_DB.sql` & `DataSeeder` |
| **Hành vi `DeleteBehavior`** | `ON DELETE CASCADE` trên 12 FK bảng con | Dòng `#L427-430` trong `OnModelCreating` **ghi đè TẤT CẢ FK thành `DeleteBehavior.Restrict`** (`NO_ACTION`) | `CASCADE` trên 12 FK (khớp `HospitalAI_DB.sql`) | Code EF khác với SQL Script & SSMS thực tế |
| **CSDL NoSQL MongoDB** | Không định nghĩa trong `.sql` | `MongoDbContext` -> DB `HospitalAI_AI_Logs`, collection `AILogs` (`MongoAILog`) | Không áp dụng (nằm trên MongoDB server riêng) | Song song: bảng SQL `NhatKyGoiYAI` tồn tại nhưng **không có code đọc/ghi** |

---

## 2. Kết quả 11 điểm kiểm chứng chuyên sâu CSDL (`E1`, `E2`, `E4`)

1. **Đối chiếu Schema dự kiến (`HospitalAI_DB.sql`) vs EF Core (`HospitalDbContext`) vs CSDL chạy (`.\SQLEXPRESS`):**
   - Trong Docker (`docker-compose.yml`), nếu container `sqlserver` khởi động từ volume rỗng, dịch vụ `IdentityService` gọi `EnsureCreatedAsync()` trước rồi `ExaminationService` chạy `EnsureSchemaUpdatedAsync()`, khi đó CSDL trong Docker mang **lược đồ EF Core** (chủ yếu tên cột EF cho `LuotKhamBenh`, `ChiTietDonThuoc`, `ChiTietChiDinhDV`, `HoaDon`, `ChiTietHoaDon`).
   - Ngược lại, trên instance Windows cục bộ `.\SQLEXPRESS`, `HospitalAI_DB` được tạo ngày `2026-08-05 14:09:57.823` theo bản SQL thiết kế cũ (22 bảng, thiếu `HoaDon`, `ChiTietHoaDon`, `ChiTietChiDinhDV` và thiếu hơn 30 cột của `LuotKhamBenh`/`ChiTietDonThuoc`), **không tương thích trực tiếp với EF Core ở commit `590edb2`**.
   - Ngay cả tệp `docs/HospitalAI_DB.sql` (`21/11/2026`) tuy có tạo `ChiTietChiDinhDV`, `HoaDon`, `ChiTietHoaDon` (`#L440-481`), nhưng bảng `LuotKhamBenh` và `ChiTietDonThuoc` trong file `.sql` này **vẫn thiếu các cột mà `ExaminationService.cs` bắt buộc đọc/ghi** (`MaLuotKham`, `PatientId`, `DoctorId`, `Subjective`, `Assessment`, `ICD10Code`, `IsDigitallySigned`, `PrescriptionDispenseStatus`, `ExaminationId` trên `ChiTietDonThuoc`...).

2. **Các bảng SQL tồn tại nhưng chưa có Service/API đọc-ghi ở Backend (`E1`):**
   Qua rà soát toàn bộ `*.cs` trong `src/backend`:
   - **0 lượt tham chiếu đọc/ghi ở Controller/Service (`Dead/Unused Tables` trong code chạy):**
     1. `TienSuBenhLy` (`MedicalHistories`) — `0` tham chiếu ngoài `DbContext`.
     2. `GhiChuSOAP` (`SoapNotes`) — `0` tham chiếu (dữ liệu SOAP lưu trực tiếp trên `LuotKhamBenh`).
     3. `ChanDoanBenh` (`Diagnoses`) — `0` tham chiếu (ICD-10 chính lưu trên `LuotKhamBenh.ICD10Code`, bệnh kèm lưu JSON trong `SecondaryDiagnosesJson`).
     4. `DonThuoc` (`Prescriptions`) — `0` tham chiếu (`ChiTietDonThuoc` nối trực tiếp tới `ExaminationId`, bỏ qua `DonThuoc`).
     5. `DinhKemBenhAn` (`MedicalAttachments`) — `0` tham chiếu (chưa có chức năng upload/lưu ảnh đính kèm bệnh án xuống SQL).
     6. `KetQuaCanLamSang` (`ServiceResults`) — `0` lượt ghi; chỉ được `KioskController.cs#L389` `.Include(s => s.Results)` khi đọc `ChiDinhCanLamSang`.
     7. `TaiLieuPhacDo` (`MedicalGuidelines`) — `0` tham chiếu (RAG AI không đọc từ bảng này).
     8. `NhatKyGoiYAI` (`AILogs` trong SQL) — `0` tham chiếu ở Backend (toàn bộ `AILogService.cs` ghi vào MongoDB `MongoAILog`, hoàn toàn không ghi vào `HospitalDbContext.AILogs`!).
   - **Chỉ tham chiếu trong `DTO`/`Service` đặc biệt, chưa có luồng ghi đầy đủ:**
     - `DiUngBenhNhan` (`PatientAllergies`): `0` truy vấn DB (`_dbContext.PatientAllergies` không xuất hiện; chỉ trùng tên thuộc tính DTO trong `ClinicalAIController`).
     - `ChiDinhCanLamSang` (`ServiceOrders`): **Không có chỗ nào tạo bản ghi mới** (dù `UpdateExaminationAsync#L302`, `BillingController#L149,239`, `PaymentController#L317`, `KioskController#L389` có truy vấn). Chỉ định CLS thực tế từ `ExaminationsPage` đang ghi vào bảng phẳng `ChiTietChiDinhDV` (`ServiceOrderDetails`).

3. **Tình trạng tách bảng song song ("Chuẩn 3NF" vs "Bảng phẳng đơn giản"):**
   - Hệ thống mang dấu vết thay đổi thiết kế giữa chừng: thiết kế chuẩn hóa (`LuotKhamBenh -> GhiChuSOAP, ChanDoanBenh, DonThuoc -> ChiTietDonThuoc, ChiDinhCanLamSang -> KetQuaCanLamSang`) vẫn nằm trong `HospitalAI_DB.sql` và `HospitalDbContext`, nhưng nghiệp vụ runtime trong `ExaminationService.cs` lại đọc/ghi thẳng vào bảng phẳng `LuotKhamBenh`, `ChiTietDonThuoc`, `ChiTietChiDinhDV` (riêng `ChiSoSinhHieu` có ghi lịch sử mỗi lần tạo/cập nhật khám hoặc gọi `/vital-signs`).

4. **Bảng `HoaDon` (`Billings`) và `ChiTietHoaDon` (`BillingItems`) (`E1`, `E2`, `E4`):**
   - **Vắng mặt** trên CSDL thực tế `.\SQLEXPRESS` `HospitalAI_DB` (`E4`).
   - Có trong `HospitalDbContext.cs#L390-425`, `DataSeeder.SeedAsync#L417-514` và `docs/HospitalAI_DB.sql#L453-481`.
   - `DataSeeder.EnsureSchemaUpdatedAsync#L652-663` chạy `ALTER TABLE dbo.HoaDon` thêm `NguoiThuTienId`, `MaGiaoDich` và tạo Unique Filtered Index `IX_HoaDon_MaGiaoDich`, nhưng **không có lệnh `IF NOT EXISTS ... CREATE TABLE dbo.HoaDon`** (nên nếu chạy lên DB cũ như `.\SQLEXPRESS` sẽ gặp warning bỏ qua tại `catch` dòng `#L693-695`).

5. **Dữ liệu nằm ngoài CSDL (RAM / JSON trên ổ đĩa / `localStorage`) (`E1`):**
   - **Kho thuốc & Tồn kho:** `PharmacyController._inventory` giữ 5 thuốc cố định trong `ConcurrentDictionary` trên RAM. `PharmacyPage.tsx` giữ danh mục & đơn cấp phát trong `localStorage`.
   - **Metadata hàng chờ & Cấp cứu:** `QueueService._auditRecords` lưu `PriorityReason`, `ConfirmedBy/At`, `EmergencyReason`, `QueueType` (`"Exam"`/`"ParaclinicalResult"`), `VisitType`, `PreviousRecordCode` vào tệp `queue_priority_audit.json` (volume `/app/data`).
   - **Lịch hẹn đồng bộ & Hạn mức khung giờ UI:** `AppointmentsController._cachedAppointments` (`appointments_data.json`) và `_cachedSlots` (`time_slots_quota.json`).
   - **OTP xác thực SĐT:** `AuthService._otpStore` (`ConcurrentDictionary` trong RAM tiến trình `IdentityService`).
   - **Device Token & Thông báo:** `FcmNotificationService._deviceTokens` (`device_tokens.json`) và `_notificationStore` (`notifications.json`, tối đa 500 mục).
   - **Sinh hiệu sàng lọc, Giấy hẹn tái khám & Hóa đơn fallback trên Web:** `localStorage` của trình duyệt (`hospital_triage_vital_signs`, `vitals_*`, `previous_exam_*`, `followup_appointment_*`, `hospital_billing_invoices`).

6. **Ràng buộc duy nhất (Unique Constraints / Indexes) — Có & Còn thiếu (`E1`, `E2`, `E4`):**
   - **Đã có trên CSDL/EF:** `TaiKhoan.TenDangNhap` (`UQ_TaiKhoan_TenDangNhap`), `VaiTro.TenVaiTro` (`UQ_VaiTro_TenVaiTro`), `BenhNhan.MaBenhNhan` (`UQ_BenhNhan_MaBenhNhan`), `BenhNhan.SoCCCD` (`UQ_BenhNhan_SoCCCD`), `HoaDon.MaGiaoDich` (`IX_HoaDon_MaGiaoDich` filtered `WHERE MaGiaoDich IS NOT NULL`). Trên EF bổ sung index tìm kiếm `(DepartmentId, CreatedAt)` và `(PatientId, DepartmentId, CreatedAt)` ở `PhieuHangCho` (`HospitalDbContext.cs#L76-77`), cùng FK index tự động.
   - **Còn thiếu ở tầng SQL Server:** Không có `CHECK CONSTRAINT` nào trong toàn bộ CSDL (`sys.check_constraints` trả 0 dòng tại `E4`); `TaiKhoan.SoDienThoai` chưa có Unique Index ở DB (dù `AuthService` check ở tầng ứng dụng); `PhieuHangCho` chưa có Unique Index chống trùng `(KhoaPhongId, Ngay, SoThuTu)`; `LuotKhamBenh.MaLuotKham` chưa khai báo Unique Index trong `HospitalDbContext`.

7. **Cơ chế khởi tạo và nâng cấp Schema (`E1`):**
   - Không sử dụng EF Core Migrations (`Add-Migration` / `dotnet ef database update`).
   - Dựa vào `EnsureCreatedAsync()` (chỉ có tác dụng với DB trống 0 bảng) + `DataSeeder.EnsureSchemaUpdatedAsync` dưới `sp_getapplock` (`HospitalAI_DbMigrationLock`, timeout 30s) để vá cột mở rộng. Lỗi DDL trong `EnsureSchemaUpdatedAsync` bị nuốt vào `Console.WriteLine` (`DataSeeder.cs#L693-695`), làm hệ thống vẫn khởi động tiếp dù schema thiếu cột/bảng.

8. **Quan hệ SQL Server vs MongoDB thực tế (`E1`, `E2`):**
   - **SQL Server (`HospitalAI_DB`):** Đóng vai trò CSDL giao dịch cho tài khoản, bệnh nhân, lịch hẹn, hàng chờ, lượt khám, đơn thuốc, CLS và viện phí.
   - **MongoDB (`HospitalAI_AI_Logs`, collection `AILogs`):** Chỉ lưu nhật ký truy vấn & phản hồi của Trợ lý AI (`MongoAILog`: prompt đã che PII/hoặc một phần, response rút gọn 500 ký tự, `modelUsed`, `latencyMs`, `sources`, `status`). Bảng `NhatKyGoiYAI` ở SQL Server hoàn toàn không được dùng.

9. **Cascade Delete vs Restrict (`E1`, `E2`, `E4`):**
   - Ở `.\SQLEXPRESS` và `HospitalAI_DB.sql`, 12 khóa ngoại bảng con (như `ChiSoSinhHieu`, `ChiTietDonThuoc`, `QuyenTaiKhoan`, `KetQuaCanLamSang`...) đặt `CASCADE`.
   - Trong `HospitalDbContext.cs#L427-430`, vòng lặp cuối `OnModelCreating` đặt lại toàn bộ FK thành `DeleteBehavior.Restrict`, dẫn đến **khi xóa bệnh nhân (`DELETE /api/patients/{id}`) hoặc lượt khám (`DELETE /api/examinations/{id}`) trên DB tạo mới từ EF sẽ cần xóa thủ công bảng con hoặc gặp lỗi ràng buộc FK** nếu bảng con còn dữ liệu.

10. **Nhất quán giữa `HospitalDbContext` và `Domain/Entities` (`E1`):**
    - `User` có 4 thuộc tính `FullName`, `Specialty`, `Title`, `AvatarUrl` bị `entity.Ignore(...)` (`HospitalDbContext.cs#L95-98`), không lưu vào `dbo.TaiKhoan` (`AuthService` phải đọc/lưu sang `HoSoNhanVien` hoặc `BenhNhan`, riêng `AvatarUrl` trả về từ DiceBear mặc định nếu không tìm thấy).
    - `Examination.DoctorId` trong EF liên kết tới `TaiKhoan(Id)` (`User`), trong khi `HospitalAI_DB.sql` & `.\SQLEXPRESS` lại đặt FK `BacSiId` tham chiếu `HoSoNhanVien(Id)`! Nếu lấy `DoctorId` từ JWT `ClaimTypes.NameIdentifier` (`TaiKhoan.Id`) mà chèn vào DB tạo bởi `HospitalAI_DB.sql`, SQL Server sẽ **báo lỗi vi phạm khóa ngoại `FK_LuotKhamBenh_BacSi`**!

---

## 3. Từ điển dữ liệu chi tiết 25 bảng SQL Server & MongoDB + Lưu trữ ngoài CSDL (`E1`, `E2`, `E4`)

### 3.1. Nhóm Định danh & Phân quyền (`TaiKhoan`, `VaiTro`, `QuyenTaiKhoan`, `KhoaPhong`, `HoSoNhanVien`)

| Tên bảng SQL (`Entity`) | Trạng thái trên SSMS (`E4`) | Cột chính & Kiểu dữ liệu (`E1`/`E2`/`E4`) | Khóa, Ràng buộc & Ghi chú kỹ thuật |
| :--- | :--- | :--- | :--- |
| **`dbo.TaiKhoan`** (`User`) | Có (8 cột) | `Id` (`uniqueidentifier`, PK), `TenDangNhap` (`varchar(50)`, UQ), `MatKhauMaHoa` (`varchar(255)`), `Email` (`varchar(100)`, NULL), `SoDienThoai` (`varchar(20)`), `TrangThaiKichHoat` (`bit`, DF 1), `BaoMatHaiLop` (`bit`, DF 0), `NgayTao` (`datetime`) | EF `Ignore` 4 cột (`FullName`, `Specialty`, `Title`, `AvatarUrl`). `SoDienThoai` chưa có `UQ` tại DB. |
| **`dbo.VaiTro`** (`Role`) | Có (3 cột) | `Id` (`uniqueidentifier`, PK), `TenVaiTro` (`varchar(50)`, UQ), `MoTa` (`nvarchar(255/510)`, NULL) | Chứa 8 role: `Admin`, `Doctor`, `Receptionist`, `Triage`, `Pharmacy`, `Nurse`, `Cashier`, `Patient`. |
| **`dbo.QuyenTaiKhoan`** (`UserRole`) | Có (2 cột) | `TaiKhoanId` (`uniqueidentifier`), `VaiTroId` (`uniqueidentifier`) | Composite PK `(TaiKhoanId, VaiTroId)`; FK tới `TaiKhoan` & `VaiTro` (`CASCADE` ở SQL, `Restrict` ở EF). |
| **`dbo.KhoaPhong`** (`Department`) | Có (4 cột) | `Id` (`uniqueidentifier`, PK), `TenKhoaPhong` (`nvarchar(100/200)`), `ViTri` (`nvarchar(150/300)`), `LoaiPhong` (`varchar(20)`) | Chứa 12 khoa/phòng mặc định (`Clinical`, `Emergency`, `Lab`). |
| **`dbo.HoSoNhanVien`** (`StaffProfile`) | Có (13 cột) | `Id` (`PK`), `TaiKhoanId` (`FK->TaiKhoan`), `KhoaPhongId` (`FK->KhoaPhong`), `HoTen`, `ChucDanh`, `TrangThaiSanSang` (`bit`) + 7 cột CCHN TT 32/2023 (`PracticeLicenseNumber`, `PracticeLicenseDate`, `PracticeLicenseIssuer`, `ScopeOfPractice`, `NationalPractitionerId`, `DegreeLevel`, `PracticeStatus`) | `EnsureSchemaUpdatedAsync` và `HospitalAI_DB.sql` còn thêm 7 cột tiếng Việt tương ứng (`SoChungChiHanhNghe`...) gây dư thừa cột nếu chạy DDL bổ sung. |

### 3.2. Nhóm Bệnh nhân, Lịch hẹn & Hàng chờ (`BenhNhan`, `DiUngBenhNhan`, `TienSuBenhLy`, `LichLamViecBacSi`, `LichHenKham`, `PhieuHangCho`)

| Tên bảng SQL (`Entity`) | Trạng thái trên SSMS (`E4`) | Cột chính & Kiểu dữ liệu (`E1`/`E2`/`E4`) | Khóa, Ràng buộc & Ghi chú kỹ thuật |
| :--- | :--- | :--- | :--- |
| **`dbo.BenhNhan`** (`Patient`) | Có (15 cột) | `Id` (`PK`), `TaiKhoanId` (`FK->TaiKhoan`, NULL), `MaBenhNhan` (`varchar(20)`, UQ), `HoTen` (`nvarchar(100/200)`), `GioiTinh` (`varchar(10)`), `NgaySinh` (`date`), `SoCCCD` (`varchar(20)`, UQ), `MaTheBHYT` (`varchar(20)`, NULL), `DiaChi` (`nvarchar`), `TenNguoiThan`, `QuanHeNguoiThan`, `SoDienThoaiNguoiThan`, `NgayTao`, `NgheNghiep`, `DiaChiNguoiThan` | Chống trùng hồ sơ qua `UQ_BenhNhan_MaBenhNhan` và `UQ_BenhNhan_SoCCCD`. |
| **`dbo.DiUngBenhNhan`** (`PatientAllergy`) | Có (5 cột) | `Id` (`PK`), `BenhNhanId` (`FK->BenhNhan`), `LoaiDiUng`, `TenChatDiUng`, `MucDoDiUng` | **Chưa sử dụng bởi API/Service (`0` truy vấn DB)**. |
| **`dbo.TienSuBenhLy`** (`MedicalHistory`) | Có (5 cột) | `Id` (`PK`), `BenhNhanId` (`FK->BenhNhan`), `TenBenhNen`, `NgayPhatBenh`, `GhiChu` | **Chưa sử dụng bởi API/Service (`0` truy vấn DB)**. |
| **`dbo.LichLamViecBacSi`** (`DoctorSchedule`) | Có (6 cột) | `Id` (`PK`), `NhanVienId` (`FK->HoSoNhanVien`), `KhoaPhongId` (`FK->KhoaPhong`), `NgayLamViec` (`date`), `KhungGioKham` (`varchar(50)`), `SoCaToiDa` (`int`, DF 20) | Dùng cho khóa quota `sp_getapplock` ở `AppointmentsController`; lưu ý query chưa lọc `KhoaPhongId`. |
| **`dbo.LichHenKham`** (`Appointment`) | Có (6 cột) | `Id` (`PK`), `BenhNhanId` (`FK->BenhNhan`), `LichLamViecId` (`FK->LichLamViecBacSi`), `NgayDatHen` (`datetime`), `GhiChuTrieuChung`, `TrangThaiLichHen` (`varchar(20)`, DF `'Pending'`) | Song song với cache RAM + file JSON `appointments_data.json`. Chưa lưu trực tiếp trường `AppointmentType`/`FollowUpNotes` ở cột riêng trong SQL. |
| **`dbo.PhieuHangCho`** (`QueueTicket`) | Có (8 cột) | `Id` (`PK`), `BenhNhanId` (`FK`), `KhoaPhongId` (`FK`), `LichHenId` (`FK`, NULL), `SoThuTu` (`int`), `TrangThaiHangCho` (`varchar(20)`, DF `'Waiting'`), `MucDoUuTien` (`varchar(20)`, DF `'Normal'`), `NgayTao` (`datetime`) | EF có thêm 2 Non-clustered Index theo `(DepartmentId, CreatedAt)` & `(PatientId, DepartmentId, CreatedAt)`. Thiếu Unique Index theo ngày/STT. |

### 3.3. Nhóm Khám bệnh, Bệnh án EMR & Cận lâm sàng

| Tên bảng SQL (`Entity`) | Trạng thái trên SSMS (`E4`) | Thực trạng cột & Ánh xạ EF vs SQL (`E1`, `E2`, `E4`) | Ghi chú kiểm toán |
| :--- | :--- | :--- | :--- |
| **`dbo.LuotKhamBenh`** (`Examination`) | Có trên SSMS **chỉ 6 cột** (`Id`, `BenhNhanId`, `BacSiId`, `PhieuHangChoId`, `NgayKham`, `TrangThaiLuotKham`) | EF `Examination` cần **~48 cột**: map 16 cột sang tên tiếng Việt (`MaLuotKham`, `ThoiGianTiepNhan`, `LyDoVaoVien`, `MaGiayHenTaiKham`, `MaBenhAnCu`, `ChuKySo`...) + **32 cột giữ nguyên tên tiếng Anh** (`PatientId`, `DoctorId`, `DepartmentName`, `Subjective`, `PulseRate`, `Temperature`, `BloodPressure`, `RespiratoryRate`, `Weight`, `Height`, `Assessment`, `ICD10Code`, `ICD10Name`, `Plan`, `Status`, `IsDigitallySigned`, `SignedAt`, `SignatureHash`, `PrescriptionDispenseStatus`...) | **Điểm bất nhất lớn nhất toàn CSDL**: DB `.\SQLEXPRESS` và `HospitalAI_DB.sql` vẫn giữ FK `BacSiId -> HoSoNhanVien`, còn EF dùng `DoctorId -> TaiKhoan`. |
| **`dbo.ChiSoSinhHieu`** (`VitalSign`) | Có (9 cột) | `Id` (`PK`), `LuotKhamId` (`FK`), `Mach`, `NhietDo` (`decimal(4,2)`), `HuyetApTamThu`, `HuyetApTamTruong`, `CanNang` (`decimal(5,2)`), `ChieuCao` (`decimal(5,2)`), `ThoiDiemDo` | Được ghi khi tạo/cập nhật lượt khám hoặc qua API `/vital-signs`. |
| **`dbo.GhiChuSOAP`** (`SoapNote`) | Có (6 cột) | `Id` (`PK`), `LuotKhamId` (`FK`), `TrieuChungChuQuan`, `KhamKhachQuan`, `DanhGiaLamSang`, `KeHoachXuTri` | **Chưa dùng ở code** (SOAP đang lưu phẳng trong `LuotKhamBenh`). |
| **`dbo.ChanDoanBenh`** (`Diagnosis`) | Có (6 cột trên SSMS; 12 cột ở `.sql`) | `Id` (`PK`), `LuotKhamId` (`FK`), `MaICD10`, `TenBenhICD10`, `LaBenhChinh`, `GhiChuChiTiet` (+ 6 cột TT 06/2026 trong `.sql`) | **Chưa dùng ở code** (chẩn đoán đang lưu phẳng trong `LuotKhamBenh`). |
| **`dbo.DonThuoc`** (`Prescription`) | Có (6 cột trên SSMS; 16 cột ở `.sql`) | `Id` (`PK`), `LuotKhamId` (`FK`), `BacSiId` (`FK`), `ThoiGianKy`, `ChuKySoBacSi`, `LoiDanBacSi` (+ trường TT 26/2025 trong `.sql`) | **Chưa dùng ở code**. |
| **`dbo.ChiTietDonThuoc`** (`PrescriptionDetail`) | Có trên SSMS **6 cột** (theo `DonThuocId`) | EF map `ExaminationId`, `MedicineName`, `Unit`, `Quantity`, `DosageInstruction`, `UnitPrice` (`decimal(18,2)`) + 11 cột TT 26/2025 (`NationalDrugCode`, `BrandName`, `DurationDays`...) | **Lệch mô hình:** EF nối `ExaminationId`, còn SQL `.sql`/SSMS nối `DonThuocId`. |
| **`dbo.DinhKemBenhAn`** (`MedicalAttachment`) | Có (6 cột) | `Id` (`PK`), `LuotKhamId` (`FK`), `DinhDangFile`, `DuongDanFile`, `MoTaFile`, `ThoiGianTaiLen` | **Chưa dùng ở code** (chưa có API/upload file đính kèm y khoa). |
| **`dbo.ChiDinhCanLamSang`** (`ServiceOrder`) | Có (7 cột) | `Id` (`PK`), `LuotKhamId` (`FK`), `BacSiChiDinhId` (`FK`), `MaDichVu`, `TenDichVu`, `TrangThaiChiDinh`, `ThoiGianChiDinh` | Chỉ được **đọc** ở 4 chỗ (`UpdateExamination`, `BillingController`, `PaymentController`, `KioskController`); **không có code Insert**. |
| **`dbo.KetQuaCanLamSang`** (`ServiceResult`) | Có (9 cột) | `Id` (`PK`), `ChiDinhId` (`FK`), `KyThuatVienId` (`FK`), `TenChiSo`, `GiaTriDo`, `KhoangThamChieu`, `CoBatThuong`, `KetLuanHinhAnh`, `ThoiGianKyDuyet` | **Không có API ghi kết quả vào bảng này** (chỉ `.Include` khi đọc ở `KioskController`). |
| **`dbo.ChiTietChiDinhDV`** (`ServiceOrderDetail`) | **KHÔNG TỒN TẠI trên SSMS (`E4`)** | `Id` (`PK`), `ExaminationId` (`FK->LuotKhamBenh`), `ServiceName`, `ServiceCategory`, `Price` (`decimal(18,2)`), `Result`, `Status` | Bảng thực sự lưu chỉ định & kết quả CLS từ `ExaminationsPage` -> `ExaminationService` / `/cls-result`. |

### 3.4. Nhóm Viện phí, AI & Hệ thống ngoài CSDL SQL Server

| Tên bảng / Kho dữ liệu | Nơi lưu trữ thực tế | Cấu trúc trường dữ liệu (`E1`, `E2`, `E4`) | Thực trạng hoạt động & Sai lệch |
| :--- | :--- | :--- | :--- |
| **`dbo.TaiLieuPhacDo`** (`MedicalGuideline`) | SQL Server (Có trên SSMS: 5 cột) | `Id` (`PK`), `TieuDe`, `NoiDungTho`, `ChuyenKhoa`, `NgayCapNhat` | **Không có code đọc/ghi**. Chỉ có 3 bản ghi mẫu trong `.sql`. |
| **`dbo.NhatKyGoiYAI`** (`AILog`) | SQL Server (Có trên SSMS: 7 cột) | `Id` (`PK`), `LuotKhamId` (`FK`), `LoaiTroLyAI`, `DuLieuDauVao`, `KetQuaGoiYAI`, `PhanHoiBacSi`, `ThoiGianTao` | **Không có code đọc/ghi**. Nhiệm vụ audit AI đã chuyển sang MongoDB. |
| **`dbo.HoaDon`** (`Billing`) | **KHÔNG TỒN TẠI trên SSMS (`E4`)**; có trong EF & `.sql` | `Id` (`PK`), `BenhNhanId` (`FK`), `LuotKhamId` (`FK`, NULL), `LoaiHoaDon` (`Registration`/`ServiceOrder`/`Prescription`), `TongTien` (`decimal(18,2)`), `TrangThai` (`Unpaid`/`Paid`/`Cancelled`), `NgayTao`, `NgayThanhToan`, `PhuongThucThanhToan`, `MaGiaoDich` (`IX_HoaDon_MaGiaoDich` unique filtered), `NguoiThuTienId` | Trên EF chỉ được tạo qua `DataSeeder` & `KioskController.walkin-issue`. Không tự tạo từ đơn thuốc hay chỉ định CLS. |
| **`dbo.ChiTietHoaDon`** (`BillingItem`) | **KHÔNG TỒN TẠI trên SSMS (`E4`)**; có trong EF & `.sql` | `Id` (`PK`), `HoaDonId` (`FK->HoaDon`), `TenDichVu`, `DonGia` (`decimal(18,2)`), `SoLuong`, `ThanhTien` (`decimal(18,2)`), `ThamChieuId` | `BillingController` & `PaymentController` dùng `ThamChieuId` của item đầu tiên để đổi trạng thái `ChiDinhCanLamSang`. |
| **`HospitalAI_AI_Logs.AILogs`** (`MongoAILog`) | **MongoDB 7.0** | `_id` (`ObjectId`), `timestamp`, `userRole`, `doctorName`, `actionType`, `modelUsed`, `promptText`, `responseText`, `latencyMs`, `piiRedacted`, `redactedCategories`, `sources`, `status` | Hoạt động thật qua `AILogService.cs` (`POST`/`GET /api/ailogs`). Cắt tối đa `500` ký tự prompt/response ở `ClinicalAIController`; `GetLogsAsync` lấy top 100 mới nhất. |
| **Kho tệp JSON dùng chung (`/app/data`)** | Docker volume `queue_data` | `appointments_data.json`, `time_slots_quota.json`, `queue_priority_audit.json`, `device_tokens.json`, `notifications.json` | Đọc/ghi tệp JSON đồng bộ từ cache RAM của service `QueueService`; **dễ xung đột ghi đè hoặc mất dữ liệu nếu chạy nhiều replica hoặc chia container trên nhiều node**. |
| **Lưu trữ thuần RAM** | Bộ nhớ tiến trình .NET | `AuthService._otpStore` (OTP 6 số, 5 phút), `PharmacyController._inventory` (5 thuốc mẫu) | **Mất toàn bộ dữ liệu** khi khởi động lại service/container. |
