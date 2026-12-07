# 04 — KẾT QUẢ KIỂM THỬ SQL SERVER CÔ LẬP (`VÒNG 2B.3`)

> **Môi trường đích:** Instance **`.\SQLEXPRESS01`** (`LAPTOP-DIEYDEV\SQLEXPRESS01`) -> Database **`HospitalAI_TestDB`** (tạo mới hoàn toàn lúc `2026-11-26 00:07:29.707`).  
> **Bằng chứng thực thi:** [round2b_sqlserver_console.txt](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/evidence/round2b_sqlserver_console.txt) | [round2b_sqlserver.trx](file:///d:/DATN/Hospital_AI/docs/thesis-audit/round-2b/evidence/round2b_sqlserver.trx)

---

## 1. Xác minh Khởi tạo Lược đồ & Dữ liệu Tổng hợp trên `HospitalAI_TestDB`

Sau khi khởi tạo qua EF Core `EnsureCreated()` + `DataSeeder.EnsureSchemaUpdatedAsync()` và chạy xong 5 bài test SQL:

- **Tổng số bảng (`sys.tables`):** **25 bảng** khớp đầy đủ `HospitalDbContext` (gồm cả `HoaDon` 11 cột, `ChiTietHoaDon` 7 cột, `ChiTietChiDinhDV` 7 cột, `LuotKhamBenh` 60 cột, `ChiTietDonThuoc` 19 cột, `HoSoNhanVien` 20 cột).
- **Khóa & Ràng buộc:** **`25 PRIMARY KEY`**, **`33 FOREIGN KEY`**, **`169 Unique Index`** (bao gồm `IX_HoaDon_MaGiaoDich`).
- **Dữ liệu hiện có trong `HospitalAI_TestDB` (chỉ có dữ liệu tổng hợp do test tạo ra):**
  - `BenhNhan`: `12` dòng | `HoSoNhanVien`: `4` dòng | `KhoaPhong`: `1` dòng | `LichHenKham`: `6` dòng | `LichLamViecBacSi`: `6` dòng | `TaiKhoan`: `1` dòng | 19 bảng còn lại: `0` dòng (`0` dữ liệu thật sao chép từ `HospitalAI_DB`).

---

## 2. Kết quả Thực thi 5 Bài `RealSqlServerValidationTests` (Lần chạy cuối sau `FIX-02`)

| Chỉ số TRX (`round2b_sqlserver.trx`) | Giá trị thực tế |
|---|---|
| **Total (Executed)** | **5** |
| **Passed** | **5** |
| **Failed** | **0** |
| **Skipped** | **0** |
| **Duration** | **6.1650 giây** |

### Kết quả chi tiết từng bài kiểm thử

1. **`TestAdoNetSpGetAppLock_InsideEfCoreTransaction`** — **PASS** (`37 ms`)
   - Output: `sp_getapplock inside EF Core transaction: retCode = 0`. *(Ghi nhận: lần chạy đầu trước khi cập nhật `VerifyConnectedTargetBeforeWrite` hỗ trợ `DbTransaction`, bài này báo lỗi thiếu `Transaction` trên `SqlCommand` — đã sửa trong code guard `FIX-02` và chạy lại pass sạch.)*
2. **`RealSqlServer_SpGetAppLock_LockContention_ReturnsTimeoutCode`** — **PASS** (`522 ms`)
   - Output: `Conn1 Lock Result: 0 (Acquired)`, `Conn2 Lock Result: -1 (Expected -1 Timeout)`.
3. **`RealSqlServer_TwoConcurrentAppointments_ContendingForLastSlot_MustPreventOverbooking`** — **PASS** (`251 ms`)
   - Output: `Task 1 [Instance-Alpha]: BadRequestObjectResult`, `Task 2 [Instance-Beta]: OkObjectResult`, `Final DB Record Count in SQL Server: 1 (Quota Max: 1)`.
4. **`MultiProcess_TwoIndependentBackendProcesses_ContendingForSingleSlot_MustPreventOverbooking`** — **PASS** (`4 s`)
   - Output thực nghiệm từ `round2b_sqlserver_console.txt`:
     - `Child Alpha DATA_DIR: C:\Users\LENOVO\AppData\Local\Temp\hospitalai_child_alpha_a3f6d1e48d0746b8aefb3c3463140b46`
     - `Child Beta  DATA_DIR: C:\Users\LENOVO\AppData\Local\Temp\hospitalai_child_beta_ec13f043e03f4322b97ba1eedc0a8ac9`
     - `Instance Alpha [PID: 2304, URL: http://127.0.0.1:5110, Time: 2026-11-25 17:10:41.674]: HTTP 400 - "Khung giờ 21:28 - 21:59 vào ngày 2027-10-09 đã đủ số lượng khám (1/1)..."`
     - `Instance Beta  [PID: 19184, URL: http://127.0.0.1:5111, Time: 2026-11-25 17:10:41.674]: HTTP 200 - {"id":"1c5714c2-...", ...}`
     - `Multi-Process Final Count in SQL Server: 1 (Quota: 1)`
5. **`StaffProfile_PracticeLicenseFields_MustBePersistedAndReloadedSuccessfully_WithoutDataLoss`** — **PASS** (`80 ms`)
   - Output: `Successfully verified staff profile persistence with license 001963/BD-GPHN`.

---

## 3. Kiểm tra Kết thúc Tiến trình Con & Lưu giữ Bằng chứng (`VI.11`, `VI.12`)

- Kiểm tra cổng `5110` & `5111`: **`Listening_5110_5111_Count = 0`**.
- Kiểm tra WMI `Win32_Process` (`dotnet.exe` chứa `QueueService`): **0 tiến trình còn chạy**.
- `HospitalAI_TestDB` trên `.\SQLEXPRESS01` vẫn được giữ nguyên (chưa `DROP`) phục vụ đối chiếu và các bước tiếp theo đúng theo mục `VI.12`.
