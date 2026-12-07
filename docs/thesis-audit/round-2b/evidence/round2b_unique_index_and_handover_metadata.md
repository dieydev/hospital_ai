# METADATA KIỂM CHỨNG UNIQUE INDEX, CÁCH ĐẾM CHỐNG TRÙNG & PHẠM VI BÀN GIAO VÒNG 2B

## 1. Giải trình con số `169 Unique Index` và Kết quả Đếm chính xác Bảng Người dùng (`.\SQLEXPRESS01 -> HospitalAI_TestDB`)

### 1.1. Câu truy vấn gốc đã chạy trong Vòng 2B.3 (sinh con số `169`)
```sql
SELECT COUNT(*) AS UniqueIndexCount
FROM sys.indexes
WHERE is_unique = 1 AND is_primary_key = 0;
```
- **Kết quả trả về:** `169`
- **Lưu ý đính chính quan trọng:** Câu truy vấn trên đếm trực tiếp trên `sys.indexes` nhưng **chưa lọc `t.is_ms_shipped = 0` / `OBJECTPROPERTY(i.object_id, 'IsUserTable') = 1`**, nên đã tính gộp **164** unique index thuộc các bảng/đối tượng nội bộ hệ thống SQL Server (`sys.*`, `o.is_ms_shipped = 1`) cùng với **5** unique index thuộc bảng nghiệp vụ của `HospitalAI_TestDB`.

### 1.2. Truy vấn tách hệ thống vs bảng người dùng (Đếm chống trùng qua nhiều dòng JOIN)

1. **Tách số lượng bảng hệ thống vs bảng người dùng:**
```sql
SELECT
    SUM(CASE WHEN o.is_ms_shipped = 1 THEN 1 ELSE 0 END) AS SystemTables_UniqueIdx,
    SUM(CASE WHEN o.is_ms_shipped = 0 THEN 1 ELSE 0 END) AS UserTables_UniqueIdx
FROM sys.indexes i
INNER JOIN sys.objects o ON i.object_id = o.object_id
WHERE i.is_unique = 1 AND i.is_primary_key = 0;
```
- **Kết quả:** `SystemTables_UniqueIdx = 164` | `UserTables_UniqueIdx = 5` (tổng = `169`).

2. **Cách đếm an toàn khi JOIN qua `sys.index_columns` (tránh nhân bản 1 chỉ mục đa cột thành nhiều dòng):**
- Dùng cặp khóa định danh duy nhất `(i.object_id, i.index_id)` với `COUNT(DISTINCT CONCAT(...))`:
```sql
SELECT COUNT(DISTINCT CONCAT(CAST(i.object_id AS VARCHAR(20)), ':', CAST(i.index_id AS VARCHAR(20)))) AS Distinct_UserTable_UniqueIdx
FROM sys.indexes i
INNER JOIN sys.tables t ON i.object_id = t.object_id
LEFT JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
WHERE t.is_ms_shipped = 0
  AND i.is_unique = 1
  AND i.is_primary_key = 0;
```
- **Kết quả:** **`5`** (không bị đếm lặp dù 1 chỉ mục có nhiều cột trong `sys.index_columns`).
*(Ghi chú: Nếu chỉ đếm và không cần lọc cột, truy vấn trên bảng 1-1 `sys.indexes INNER JOIN sys.tables t ON i.object_id = t.object_id WHERE t.is_ms_shipped = 0 AND i.is_unique = 1 AND i.is_primary_key = 0` cũng cho kết quả chính xác `5`.)*

3. **Danh sách chi tiết 5 Unique Index của bảng người dùng trên `HospitalAI_TestDB` (`25` bảng):**
```sql
SELECT t.name AS TableName, i.name AS IndexName, i.type_desc, i.has_filter,
       STRING_AGG(c.name, ', ') WITHIN GROUP (ORDER BY ic.key_ordinal) AS KeyCols
FROM sys.indexes i
INNER JOIN sys.tables t ON i.object_id = t.object_id
INNER JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
INNER JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
WHERE t.is_ms_shipped = 0
  AND i.is_unique = 1
  AND i.is_primary_key = 0
  AND ic.is_included_column = 0
GROUP BY t.name, i.name, i.type_desc, i.has_filter
ORDER BY t.name, i.name;
```

| `TableName` | `IndexName` | `type_desc` | `has_filter` | `KeyCols` |
|---|---|---|---:|---|
| `BenhNhan` | `IX_BenhNhan_MaBenhNhan` | `NONCLUSTERED` | `0` | `MaBenhNhan` |
| `BenhNhan` | `IX_BenhNhan_SoCCCD` | `NONCLUSTERED` | `0` | `SoCCCD` |
| `HoaDon` | `IX_HoaDon_MaGiaoDich` | `NONCLUSTERED` | `1` | `MaGiaoDich` |
| `TaiKhoan` | `IX_TaiKhoan_TenDangNhap` | `NONCLUSTERED` | `0` | `TenDangNhap` |
| `VaiTro` | `IX_VaiTro_TenVaiTro` | `NONCLUSTERED` | `0` | `TenVaiTro` |

---

## 2. Trạng thái Git & Phân loại Tệp Bàn giao

- **Branch hiện tại:** `audit/post-second-audit-hardening`
- **Commit SHA baseline:** `590edb20fd20a48fcd332f48b90b168b51b7d556`
- **`git status --short` (trước đóng gói zip):**
  - **Tệp tracked đã sửa (`M`):** `tests/HospitalAI.Tests/RealSqlServerValidationTests.cs`
  - **2 tệp kiểm thử mới untracked (`??`):**
    - `tests/HospitalAI.Tests/IsolatedSqlTestConnectionGuard.cs`
    - `tests/HospitalAI.Tests/SqlTestIsolationGuardTests.cs`
  - **Thư mục tài liệu/bằng chứng mới untracked (`??`):** `docs/thesis-audit/` (gồm `docs/thesis-audit/round-2b/` và `evidence/`)
- **`git diff --stat`:**
  ```text
   tests/HospitalAI.Tests/RealSqlServerValidationTests.cs | 217 +++++++++++----------
   1 file changed, 110 insertions(+), 107 deletions(-)
  ```

---

## 3. Phạm vi Xác minh An toàn Dữ liệu `HospitalAI_DB` (`.\SQLEXPRESS`)

- Truy vấn BEFORE/AFTER trên `.\SQLEXPRESS -> HospitalAI_DB` chỉ đọc `sys.tables` (23 bảng), `sys.columns` (số cột từng bảng) và `sys.partitions.rows` (`ApproxRows`).
- **Không diễn giải sai phạm vi xác minh:** Việc metadata lược đồ và số lượng dòng ước lượng trước/sau khớp nhau chỉ chứng minh không có bảng/cột nào bị thêm/xóa và số dòng ước lượng không thay đổi; bản thân phép so sánh `ApproxRows` **không** kiểm tra hàm băm nội dung từng ô dữ liệu (ví dụ `UPDATE` tại chỗ giữ nguyên số dòng). Cơ sở bảo đảm `HospitalAI_DB` không bị tác động nằm ở **cơ chế chặn trước & sau kết nối (`FIX-02`)** trong `IsolatedSqlTestConnectionGuard` (`SqlTestIsolationGuardTests` `16/16` và fail-closed probe khi thiếu env), đồng thời không truy vấn hoặc sao chép dữ liệu bệnh nhân thật sang `HospitalAI_TestDB`.

---

## 4. Kiểm tra Bảo mật Gói Bàn giao

- Toàn bộ các tệp trong `HospitalAI_Round2B_Review.zip` đã được quét kiểm tra: không chứa private key (`docs/hospital-key.pem`), không chứa `.env`, không chứa `AIzaSy...`, không chứa connection string mật khẩu SQL Server thật (chỉ dùng `Integrated Security=True`), và không chứa dữ liệu bệnh nhân thật từ `HospitalAI_DB`.
- Chuỗi `const string multiProcJwtSecret = "TEST_MULTI_PROCESS_JWT_SECRET_KEY_2026_32B";` trong `RealSqlServerValidationTests.cs` là hằng số giả lập kiểm thử có sẵn từ commit `590edb2` dành riêng cho tiến trình con cục bộ `:5110/:5111`.
