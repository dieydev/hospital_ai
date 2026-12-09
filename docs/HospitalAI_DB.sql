-- ============================================================================
-- SCRIPT MIGRATION BỔ SUNG CHO DATABASE ĐÃ TỒN TẠI (CHẠY TRỰC TIẾP TRÊN SSMS NẾU CÓ DỮ LIỆU CŨ)
-- Giúp giải quyết triệt để lỗi 'Invalid column name' trên database hiện tại:
-- ============================================================================
/*
USE HospitalAI_DB;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.HoSoNhanVien') AND name = 'PracticeLicenseNumber')
BEGIN
    ALTER TABLE dbo.HoSoNhanVien ADD
        PracticeLicenseNumber NVARCHAR(50) NULL,
        PracticeLicenseDate NVARCHAR(20) NULL,
        PracticeLicenseIssuer NVARCHAR(150) NULL,
        ScopeOfPractice NVARCHAR(255) NULL,
        NationalPractitionerId NVARCHAR(50) NULL,
        DegreeLevel NVARCHAR(50) NULL,
        PracticeStatus NVARCHAR(30) NULL DEFAULT 'Active';
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.LuotKhamBenh') AND name = 'ICD10ChapterCode')
BEGIN
    ALTER TABLE dbo.LuotKhamBenh ADD
        ICD10ChapterCode NVARCHAR(50) NULL,
        ICD10ChapterName NVARCHAR(255) NULL,
        SecondaryDiagnosesJson NVARCHAR(MAX) NULL,
        DiseaseStage NVARCHAR(50) NULL,
        DiagnosisType NVARCHAR(50) NULL,
        IsEpidemicAlert BIT NOT NULL DEFAULT 0,
        NationalPrescriptionCode NVARCHAR(50) NULL,
        FacilityCode NVARCHAR(50) NULL,
        FacilityName NVARCHAR(255) NULL,
        NationalSyncStatus NVARCHAR(50) NULL,
        NationalTransactionId NVARCHAR(100) NULL,
        NationalSyncTimestamp DATETIME2 NULL,
        NationalSyncMessage NVARCHAR(500) NULL,
        NationalLookupQR NVARCHAR(500) NULL,
        DoctorScopeOfPractice NVARCHAR(500) NULL,
        DoctorDegreeLevel NVARCHAR(50) NULL,
        DoctorIssuer NVARCHAR(255) NULL,
        IsPracticeScopeCompliant BIT NOT NULL DEFAULT 1;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ChiTietDonThuoc') AND name = 'NationalDrugCode')
BEGIN
    ALTER TABLE dbo.ChiTietDonThuoc ADD
        NationalDrugCode NVARCHAR(50) NULL,
        BrandName NVARCHAR(150) NULL,
        ActiveIngredient NVARCHAR(150) NULL,
        Concentration NVARCHAR(100) NULL,
        DosageForm NVARCHAR(100) NULL,
        AdministrationRoute NVARCHAR(100) NULL,
        DurationDays INT NOT NULL DEFAULT 5,
        MorningDose NVARCHAR(50) NULL,
        NoonDose NVARCHAR(50) NULL,
        AfternoonDose NVARCHAR(50) NULL,
        EveningDose NVARCHAR(50) NULL;
END;
GO
*/

-- ============================================================================
-- KHỞI TẠO TOÀN DIỆN DATABASE MỚI (NẾU MUỐN TẠO LẠI TỪ ĐẦU)
-- ============================================================================
IF DB_ID('HospitalAI_DB') IS NOT NULL
BEGIN
    ALTER DATABASE HospitalAI_DB SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE HospitalAI_DB;
END
GO

CREATE DATABASE HospitalAI_DB;
GO
USE HospitalAI_DB;
GO

-- ============================================================================
-- PHẦN 1: KHỞI TẠO CẤU TRÚC CÁC BẢNG (SCHEMA)
-- ============================================================================

CREATE TABLE dbo.TaiKhoan (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    TenDangNhap VARCHAR(50) NOT NULL,
    MatKhauMaHoa VARCHAR(255) NOT NULL,
    Email VARCHAR(100) NULL,
    SoDienThoai VARCHAR(20) NOT NULL,
    TrangThaiKichHoat BIT NOT NULL DEFAULT 1,
    BaoMatHaiLop BIT NOT NULL DEFAULT 0,
    TokenVersion INT NOT NULL DEFAULT 1,
    NgayTao DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT PK_TaiKhoan PRIMARY KEY (Id),
    CONSTRAINT UQ_TaiKhoan_TenDangNhap UNIQUE (TenDangNhap)
);

CREATE TABLE dbo.VaiTro (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    TenVaiTro VARCHAR(50) NOT NULL, 
    MoTa NVARCHAR(255) NULL,
    CONSTRAINT PK_VaiTro PRIMARY KEY (Id),
    CONSTRAINT UQ_VaiTro_TenVaiTro UNIQUE (TenVaiTro)
);

CREATE TABLE dbo.QuyenTaiKhoan (
    TaiKhoanId UNIQUEIDENTIFIER NOT NULL,
    VaiTroId UNIQUEIDENTIFIER NOT NULL,
    CONSTRAINT PK_QuyenTaiKhoan PRIMARY KEY (TaiKhoanId, VaiTroId),
    CONSTRAINT FK_QuyenTaiKhoan_TaiKhoan FOREIGN KEY (TaiKhoanId) REFERENCES dbo.TaiKhoan(Id) ON DELETE CASCADE,
    CONSTRAINT FK_QuyenTaiKhoan_VaiTro FOREIGN KEY (VaiTroId) REFERENCES dbo.VaiTro(Id) ON DELETE CASCADE
);

CREATE TABLE dbo.KhoaPhong (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    TenKhoaPhong NVARCHAR(100) NOT NULL, 
    ViTri NVARCHAR(150) NOT NULL,        
    LoaiPhong VARCHAR(20) NOT NULL,      
    CONSTRAINT PK_KhoaPhong PRIMARY KEY (Id)
);

CREATE TABLE dbo.HoSoNhanVien (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    TaiKhoanId UNIQUEIDENTIFIER NOT NULL,
    KhoaPhongId UNIQUEIDENTIFIER NOT NULL,
    HoTen NVARCHAR(100) NOT NULL,
    ChucDanh NVARCHAR(50) NOT NULL,      
    TrangThaiSanSang BIT NOT NULL DEFAULT 1,
    -- Chứng chỉ & Giấy phép hành nghề theo Thông tư 32/2023/TT-BYT & Luật KCB 2023 (Tương thích C# EF Core Domain)
    PracticeLicenseNumber NVARCHAR(50) NULL,
    PracticeLicenseDate NVARCHAR(20) NULL,
    PracticeLicenseIssuer NVARCHAR(150) NULL,
    ScopeOfPractice NVARCHAR(255) NULL,
    NationalPractitionerId NVARCHAR(50) NULL,
    DegreeLevel NVARCHAR(50) NULL,
    PracticeStatus NVARCHAR(30) NOT NULL DEFAULT 'Active',
    -- Cột tiếng Việt tương thích truy vấn SQL nội bộ
    SoChungChiHanhNghe NVARCHAR(50) NULL,
    NgayCapChungChi DATE NULL,
    NoiCapChungChi NVARCHAR(150) NULL,
    PhamViHanhNghe NVARCHAR(255) NULL,
    HocHamHocVi NVARCHAR(50) NULL,
    MaDinhDanhNhanVienYTe VARCHAR(30) NULL,
    TrangThaiHanhNghe VARCHAR(20) NOT NULL DEFAULT 'Active',
    CONSTRAINT PK_HoSoNhanVien PRIMARY KEY (Id),
    CONSTRAINT FK_HoSoNhanVien_TaiKhoan FOREIGN KEY (TaiKhoanId) REFERENCES dbo.TaiKhoan(Id),
    CONSTRAINT FK_HoSoNhanVien_KhoaPhong FOREIGN KEY (KhoaPhongId) REFERENCES dbo.KhoaPhong(Id)
);

CREATE TABLE dbo.BenhNhan (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    TaiKhoanId UNIQUEIDENTIFIER NULL,    
    MaBenhNhan VARCHAR(20) NOT NULL,     
    HoTen NVARCHAR(100) NOT NULL,
    GioiTinh VARCHAR(10) NOT NULL,       
    NgaySinh DATE NOT NULL,
    SoCCCD VARCHAR(20) NOT NULL,         
    MaTheBHYT VARCHAR(20) NULL,
    DiaChi NVARCHAR(255) NOT NULL,
    NgheNghiep NVARCHAR(100) NULL,
    
    TenNguoiThan NVARCHAR(100) NULL,
    QuanHeNguoiThan NVARCHAR(50) NULL,
    SoDienThoaiNguoiThan VARCHAR(20) NULL,
    DiaChiNguoiThan NVARCHAR(255) NULL,
    
    NgayTao DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT PK_BenhNhan PRIMARY KEY (Id),
    CONSTRAINT UQ_BenhNhan_MaBenhNhan UNIQUE (MaBenhNhan),
    CONSTRAINT UQ_BenhNhan_SoCCCD UNIQUE (SoCCCD),
    CONSTRAINT FK_BenhNhan_TaiKhoan FOREIGN KEY (TaiKhoanId) REFERENCES dbo.TaiKhoan(Id)
);

CREATE TABLE dbo.DiUngBenhNhan (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    BenhNhanId UNIQUEIDENTIFIER NOT NULL,
    LoaiDiUng VARCHAR(20) NOT NULL,      
    TenChatDiUng NVARCHAR(100) NOT NULL, 
    MucDoDiUng VARCHAR(20) NOT NULL,     
    CONSTRAINT PK_DiUngBenhNhan PRIMARY KEY (Id),
    CONSTRAINT FK_DiUngBenhNhan_BenhNhan FOREIGN KEY (BenhNhanId) REFERENCES dbo.BenhNhan(Id) ON DELETE CASCADE
);

CREATE TABLE dbo.TienSuBenhLy (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    BenhNhanId UNIQUEIDENTIFIER NOT NULL,
    TenBenhNen NVARCHAR(150) NOT NULL,   
    NgayPhatBenh DATE NULL,
    GhiChu NVARCHAR(255) NULL,
    CONSTRAINT PK_TienSuBenhLy PRIMARY KEY (Id),
    CONSTRAINT FK_TienSuBenhLy_BenhNhan FOREIGN KEY (BenhNhanId) REFERENCES dbo.BenhNhan(Id) ON DELETE CASCADE
);

CREATE TABLE dbo.LichLamViecBacSi (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    NhanVienId UNIQUEIDENTIFIER NOT NULL, 
    KhoaPhongId UNIQUEIDENTIFIER NOT NULL, 
    NgayLamViec DATE NOT NULL,
    KhungGioKham VARCHAR(50) NOT NULL,    
    SoCaToiDa INT NOT NULL DEFAULT 20,
    CONSTRAINT PK_LichLamViecBacSi PRIMARY KEY (Id),
    CONSTRAINT FK_LichLamViecBacSi_NhanVien FOREIGN KEY (NhanVienId) REFERENCES dbo.HoSoNhanVien(Id),
    CONSTRAINT FK_LichLamViecBacSi_KhoaPhong FOREIGN KEY (KhoaPhongId) REFERENCES dbo.KhoaPhong(Id)
);

CREATE TABLE dbo.LichHenKham (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    BenhNhanId UNIQUEIDENTIFIER NOT NULL,
    LichLamViecId UNIQUEIDENTIFIER NOT NULL,
    NgayDatHen DATETIME NOT NULL,
    GhiChuTrieuChung NVARCHAR(500) NULL,
    TrangThaiLichHen VARCHAR(20) NOT NULL DEFAULT 'Pending', 
    CONSTRAINT PK_LichHenKham PRIMARY KEY (Id),
    CONSTRAINT FK_LichHenKham_BenhNhan FOREIGN KEY (BenhNhanId) REFERENCES dbo.BenhNhan(Id),
    CONSTRAINT FK_LichHenKham_LichLamViec FOREIGN KEY (LichLamViecId) REFERENCES dbo.LichLamViecBacSi(Id)
);

CREATE TABLE dbo.PhieuHangCho (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    BenhNhanId UNIQUEIDENTIFIER NOT NULL,
    KhoaPhongId UNIQUEIDENTIFIER NOT NULL,  
    LichHenId UNIQUEIDENTIFIER NULL,       
    SoThuTu INT NOT NULL,                  
    TrangThaiHangCho VARCHAR(20) NOT NULL DEFAULT 'Waiting', 
    MucDoUuTien VARCHAR(20) NOT NULL DEFAULT 'Normal', 
    NgayTao DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT PK_PhieuHangCho PRIMARY KEY (Id),
    CONSTRAINT FK_PhieuHangCho_BenhNhan FOREIGN KEY (BenhNhanId) REFERENCES dbo.BenhNhan(Id),
    CONSTRAINT FK_PhieuHangCho_KhoaPhong FOREIGN KEY (KhoaPhongId) REFERENCES dbo.KhoaPhong(Id),
    CONSTRAINT FK_PhieuHangCho_LichHen FOREIGN KEY (LichHenId) REFERENCES dbo.LichHenKham(Id)
);

CREATE TABLE dbo.LuotKhamBenh (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    BenhNhanId UNIQUEIDENTIFIER NOT NULL,
    BacSiId UNIQUEIDENTIFIER NOT NULL,
    PhieuHangChoId UNIQUEIDENTIFIER NOT NULL,
    NgayKham DATETIME NOT NULL DEFAULT GETDATE(),
    TrangThaiLuotKham VARCHAR(20) NOT NULL DEFAULT 'Examining', 
    
    -- Các trường EMR mở rộng chuẩn Bộ Y tế
    LyDoVaoVien NVARCHAR(500) NULL,
    QuaTrinhBenhLy NVARCHAR(MAX) NULL,
    KhamToanThan NVARCHAR(MAX) NULL,
    ChanDoanVaoVien NVARCHAR(255) NULL,
    ChanDoanSoBo NVARCHAR(255) NULL,
    ChanDoanPhanBiet NVARCHAR(255) NULL,
    TinhTrangRaVien NVARCHAR(255) NULL,
    HuongDieuTri NVARCHAR(500) NULL,
    CheDoDinhDuong NVARCHAR(500) NULL,
    LichTaiKham NVARCHAR(255) NULL,
    ChuKySo NVARCHAR(255) NULL,

    -- Chuẩn hóa ICD-10 theo Thông tư 06/2026/TT-BYT & Cổng Đơn thuốc ERX TT 26/2025 (Tương thích C# EF Core Domain)
    ICD10ChapterCode NVARCHAR(50) NULL,
    ICD10ChapterName NVARCHAR(255) NULL,
    SecondaryDiagnosesJson NVARCHAR(MAX) NULL,
    DiseaseStage NVARCHAR(50) NULL,
    DiagnosisType NVARCHAR(50) NULL,
    IsEpidemicAlert BIT NOT NULL DEFAULT 0,
    NationalPrescriptionCode NVARCHAR(50) NULL,
    FacilityCode NVARCHAR(50) NULL,
    FacilityName NVARCHAR(255) NULL,
    NationalSyncStatus NVARCHAR(50) NULL,
    NationalTransactionId NVARCHAR(100) NULL,
    NationalSyncTimestamp DATETIME2 NULL,
    NationalSyncMessage NVARCHAR(500) NULL,
    NationalLookupQR NVARCHAR(500) NULL,
    DoctorScopeOfPractice NVARCHAR(500) NULL,
    DoctorDegreeLevel NVARCHAR(50) NULL,
    DoctorIssuer NVARCHAR(255) NULL,
    IsPracticeScopeCompliant BIT NOT NULL DEFAULT 1,

    CONSTRAINT PK_LuotKhamBenh PRIMARY KEY (Id),
    CONSTRAINT FK_LuotKhamBenh_BenhNhan FOREIGN KEY (BenhNhanId) REFERENCES dbo.BenhNhan(Id),
    CONSTRAINT FK_LuotKhamBenh_BacSi FOREIGN KEY (BacSiId) REFERENCES dbo.HoSoNhanVien(Id),
    CONSTRAINT FK_LuotKhamBenh_PhieuHangCho FOREIGN KEY (PhieuHangChoId) REFERENCES dbo.PhieuHangCho(Id)
);

CREATE TABLE dbo.ChiSoSinhHieu (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    LuotKhamId UNIQUEIDENTIFIER NOT NULL,
    Mach INT NULL,                 
    NhietDo DECIMAL(4,2) NULL,     
    HuyetApTamThu INT NULL,
    HuyetApTamTruong INT NULL,
    CanNang DECIMAL(5,2) NULL,     
    ChieuCao DECIMAL(5,2) NULL,     
    ThoiDiemDo DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT PK_ChiSoSinhHieu PRIMARY KEY (Id),
    CONSTRAINT FK_ChiSoSinhHieu_LuotKham FOREIGN KEY (LuotKhamId) REFERENCES dbo.LuotKhamBenh(Id) ON DELETE CASCADE
);

CREATE TABLE dbo.GhiChuSOAP (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    LuotKhamId UNIQUEIDENTIFIER NOT NULL,
    TrieuChungChuQuan NVARCHAR(MAX) NULL,  
    KhamKhachQuan NVARCHAR(MAX) NULL,      
    DanhGiaLamSang NVARCHAR(MAX) NULL,      
    KeHoachXuTri NVARCHAR(MAX) NULL,        
    CONSTRAINT PK_GhiChuSOAP PRIMARY KEY (Id),
    CONSTRAINT FK_GhiChuSOAP_LuotKham FOREIGN KEY (LuotKhamId) REFERENCES dbo.LuotKhamBenh(Id) ON DELETE CASCADE
);

CREATE TABLE dbo.ChanDoanBenh (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    LuotKhamId UNIQUEIDENTIFIER NOT NULL,
    MaICD10 VARCHAR(10) NOT NULL,        
    TenBenhICD10 NVARCHAR(255) NOT NULL, 
    LaBenhChinh BIT NOT NULL DEFAULT 1,  
    GhiChuChiTiet NVARCHAR(500) NULL,
    -- Chuẩn hóa ICD-10 theo Thông tư 06/2026/TT-BYT
    MaChuongICD10 VARCHAR(20) NULL,
    TenChuongICD10 NVARCHAR(150) NULL,
    GiaiDoanBenh NVARCHAR(50) NULL,
    DanhSachBenhKemTheo NVARCHAR(MAX) NULL, -- JSON mảng các mã ICD-10 bệnh kèm theo
    LoaiChanDoan VARCHAR(30) NOT NULL DEFAULT 'XacDinh',
    CanhBaoDichTe BIT NOT NULL DEFAULT 0,
    CONSTRAINT PK_ChanDoanBenh PRIMARY KEY (Id),
    CONSTRAINT FK_ChanDoanBenh_LuotKham FOREIGN KEY (LuotKhamId) REFERENCES dbo.LuotKhamBenh(Id) ON DELETE CASCADE
);

CREATE TABLE dbo.DonThuoc (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    LuotKhamId UNIQUEIDENTIFIER NOT NULL,
    BacSiId UNIQUEIDENTIFIER NOT NULL,
    ThoiGianKy DATETIME NOT NULL DEFAULT GETDATE(),
    ChuKySoBacSi VARCHAR(MAX) NULL,      
    LoiDanBacSi NVARCHAR(500) NULL,
    -- Chuẩn liên thông Đơn thuốc điện tử quốc gia theo Thông tư 26/2025/TT-BYT & QĐ 808/QĐ-BYT
    MaDonThuocQuocGia VARCHAR(50) NULL, -- Định dạng: {MaCSKCB}_{YYYYMMDD}_{STT} (ví dụ: 74001_20261121_000189)
    MaCoSoKhamChuaBenh VARCHAR(20) NOT NULL DEFAULT '74001',
    TenCoSoKhamChuaBenh NVARCHAR(150) NOT NULL DEFAULT N'Bệnh viện Đa khoa Thủ Dầu Một - Hospital AI',
    TrangThaiLienThong VARCHAR(30) NOT NULL DEFAULT 'ChuaGui', -- ChuaGui, ChoTiepNhan, DaLienThong, LoiLienThong
    ThoiGianLienThong DATETIME NULL,
    MaLienThongQuocGia VARCHAR(100) NULL, -- ERX Transaction ID
    ThongDiepPhanHoi NVARCHAR(500) NULL,
    QRCodeLienThong VARCHAR(500) NULL,
    HinhThucDieuTri VARCHAR(30) NOT NULL DEFAULT 'NgoaiTru',
    NgayTaiKham DATE NULL,
    CONSTRAINT PK_DonThuoc PRIMARY KEY (Id),
    CONSTRAINT FK_DonThuoc_LuotKham FOREIGN KEY (LuotKhamId) REFERENCES dbo.LuotKhamBenh(Id) ON DELETE CASCADE,
    CONSTRAINT FK_DonThuoc_BacSi FOREIGN KEY (BacSiId) REFERENCES dbo.HoSoNhanVien(Id)
);

CREATE TABLE dbo.ChiTietDonThuoc (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    DonThuocId UNIQUEIDENTIFIER NOT NULL,
    TenThuoc NVARCHAR(150) NOT NULL,
    SoLuong INT NOT NULL,
    LieuLuongDung NVARCHAR(100) NOT NULL,  
    HuongDanCachUong NVARCHAR(255) NOT NULL, 
    -- Trường dữ liệu Dược chuẩn liên thông quốc gia TT 26/2025 (Tương thích C# EF Core Domain)
    NationalDrugCode NVARCHAR(50) NULL,
    BrandName NVARCHAR(150) NULL,
    ActiveIngredient NVARCHAR(150) NULL,
    Concentration NVARCHAR(100) NULL,
    DosageForm NVARCHAR(100) NULL,
    AdministrationRoute NVARCHAR(100) NULL,
    DurationDays INT NOT NULL DEFAULT 5,
    MorningDose NVARCHAR(50) NULL,
    NoonDose NVARCHAR(50) NULL,
    AfternoonDose NVARCHAR(50) NULL,
    EveningDose NVARCHAR(50) NULL,
    -- Cột tiếng Việt dùng chung Cổng Dược QĐ 7603/TT 26/2025
    MaThuocQuocGia VARCHAR(50) NULL,
    TenBietDuoc NVARCHAR(150) NULL,
    TenHoatChat NVARCHAR(150) NULL,
    HamLuong NVARCHAR(50) NULL,
    DangBaoChe NVARCHAR(50) NULL,
    DuongDung NVARCHAR(50) NULL,
    DonViTinh NVARCHAR(30) NOT NULL DEFAULT N'Viên',
    SoNgayDung INT NOT NULL DEFAULT 7,
    LieuSang NVARCHAR(20) NULL,
    LieuTrua NVARCHAR(20) NULL,
    LieuChieu NVARCHAR(20) NULL,
    LieuToi NVARCHAR(20) NULL,
    CONSTRAINT PK_ChiTietDonThuoc PRIMARY KEY (Id),
    CONSTRAINT FK_ChiTietDonThuoc_DonThuoc FOREIGN KEY (DonThuocId) REFERENCES dbo.DonThuoc(Id) ON DELETE CASCADE
);

CREATE TABLE dbo.DinhKemBenhAn (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    LuotKhamId UNIQUEIDENTIFIER NOT NULL,
    DinhDangFile VARCHAR(10) NOT NULL,   
    DuongDanFile VARCHAR(500) NOT NULL,  
    MoTaFile NVARCHAR(255) NULL,         
    ThoiGianTaiLen DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT PK_DinhKemBenhAn PRIMARY KEY (Id),
    CONSTRAINT FK_DinhKemBenhAn_LuotKham FOREIGN KEY (LuotKhamId) REFERENCES dbo.LuotKhamBenh(Id) ON DELETE CASCADE
);

CREATE TABLE dbo.ChiDinhCanLamSang (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    LuotKhamId UNIQUEIDENTIFIER NOT NULL,
    BacSiChiDinhId UNIQUEIDENTIFIER NOT NULL,
    MaDichVu VARCHAR(20) NOT NULL,        
    TenDichVu NVARCHAR(150) NOT NULL,    
    TrangThaiChiDinh VARCHAR(20) NOT NULL DEFAULT 'Ordered', 
    ThoiGianChiDinh DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT PK_ChiDinhCanLamSang PRIMARY KEY (Id),
    CONSTRAINT FK_ChiDinhCanLamSang_LuotKham FOREIGN KEY (LuotKhamId) REFERENCES dbo.LuotKhamBenh(Id) ON DELETE CASCADE,
    CONSTRAINT FK_ChiDinhCanLamSang_BacSi FOREIGN KEY (BacSiChiDinhId) REFERENCES dbo.HoSoNhanVien(Id)
);

CREATE TABLE dbo.KetQuaCanLamSang (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    ChiDinhId UNIQUEIDENTIFIER NOT NULL,
    KyThuatVienId UNIQUEIDENTIFIER NOT NULL, 
    TenChiSo NVARCHAR(100) NULL,      
    GiaTriDo VARCHAR(50) NULL,            
    KhoangThamChieu VARCHAR(50) NULL,    
    CoBatThuong BIT NOT NULL DEFAULT 0,  
    KetLuanHinhAnh NVARCHAR(MAX) NULL,   
    ThoiGianKyDuyet DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT PK_KetQuaCanLamSang PRIMARY KEY (Id),
    CONSTRAINT FK_KetQuaCanLamSang_ChiDinh FOREIGN KEY (ChiDinhId) REFERENCES dbo.ChiDinhCanLamSang(Id) ON DELETE CASCADE,
    CONSTRAINT FK_KetQuaCanLamSang_KyThuatVien FOREIGN KEY (KyThuatVienId) REFERENCES dbo.HoSoNhanVien(Id)
);

CREATE TABLE dbo.TaiLieuPhacDo (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    TieuDe NVARCHAR(255) NOT NULL,       
    NoiDungTho NVARCHAR(MAX) NOT NULL,   
    ChuyenKhoa VARCHAR(50) NOT NULL,     
    NgayCapNhat DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT PK_TaiLieuPhacDo PRIMARY KEY (Id)
);

CREATE TABLE dbo.NhatKyGoiYAI (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    LuotKhamId UNIQUEIDENTIFIER NOT NULL,
    LoaiTroLyAI VARCHAR(30) NOT NULL,    
    DuLieuDauVao NVARCHAR(MAX) NOT NULL,  
    KetQuaGoiYAI NVARCHAR(MAX) NOT NULL,  
    PhanHoiBacSi VARCHAR(20) NOT NULL DEFAULT 'Accepted', 
    ThoiGianTao DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT PK_NhatKyGoiYAI PRIMARY KEY (Id),
    CONSTRAINT FK_NhatKyGoiYAI_LuotKham FOREIGN KEY (LuotKhamId) REFERENCES dbo.LuotKhamBenh(Id) ON DELETE CASCADE
);
GO
CREATE TABLE dbo.ChiTietChiDinhDV (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    ExaminationId UNIQUEIDENTIFIER NOT NULL,
    ServiceName NVARCHAR(150) NOT NULL,
    ServiceCategory NVARCHAR(100) NOT NULL DEFAULT N'Xét nghiệm',
    Price DECIMAL(18,2) NOT NULL DEFAULT 0,
    Result NVARCHAR(MAX) NULL,
    Status NVARCHAR(50) NOT NULL DEFAULT N'Đã có kết quả',
    CONSTRAINT PK_ChiTietChiDinhDV PRIMARY KEY (Id),
    -- Ràng buộc khóa ngoại về bảng LuotKhamBenh (dựa theo code C# của bạn)
    CONSTRAINT FK_ChiTietChiDinhDV_LuotKham FOREIGN KEY (ExaminationId) REFERENCES dbo.LuotKhamBenh(Id) ON DELETE CASCADE
);

CREATE TABLE dbo.HoaDon (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    BenhNhanId UNIQUEIDENTIFIER NOT NULL,
    LuotKhamId UNIQUEIDENTIFIER NULL,
    LichHenId UNIQUEIDENTIFIER NULL,
    LoaiHoaDon VARCHAR(50) NOT NULL, -- Registration, ServiceOrder, Prescription
    TongTien DECIMAL(18,2) NOT NULL DEFAULT 0,
    TrangThai VARCHAR(20) NOT NULL DEFAULT 'Unpaid', -- Unpaid, Paid, Cancelled
    NgayTao DATETIME NOT NULL DEFAULT GETDATE(),
    NgayThanhToan DATETIME NULL,
    MaThanhToan NVARCHAR(20) NULL, -- Mã thanh toán SePay / VietQR (HAI + 8 hex)
    PhuongThucThanhToan NVARCHAR(50) NULL, -- VNPay, Tiền mặt, Chuyển khoản VietQR (SePay)
    MaGiaoDich NVARCHAR(100) NULL, -- vnp_TxnRef, SEPAY-<id> hoặc mã chuẩn chi đối soát
    GhiChuDoiSoat NVARCHAR(500) NULL, -- Ghi chú chênh lệch tiền hoặc giao dịch đến muộn
    NguoiThuTienId UNIQUEIDENTIFIER NULL,
    CONSTRAINT PK_HoaDon PRIMARY KEY (Id),
    CONSTRAINT FK_HoaDon_BenhNhan FOREIGN KEY (BenhNhanId) REFERENCES dbo.BenhNhan(Id),
    CONSTRAINT FK_HoaDon_LuotKham FOREIGN KEY (LuotKhamId) REFERENCES dbo.LuotKhamBenh(Id),
    CONSTRAINT FK_HoaDon_LichHen FOREIGN KEY (LichHenId) REFERENCES dbo.LichHenKham(Id),
    CONSTRAINT FK_HoaDon_NguoiThuTien FOREIGN KEY (NguoiThuTienId) REFERENCES dbo.HoSoNhanVien(Id)
);

CREATE TABLE dbo.NhatKyGiaoDichSePay (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    SepayTransactionId BIGINT NOT NULL,
    ReferenceCode NVARCHAR(100) NULL,
    Gateway NVARCHAR(50) NULL,
    TransactionDate NVARCHAR(40) NULL,
    AccountNumber NVARCHAR(50) NULL,
    SubAccount NVARCHAR(50) NULL,
    TransferType NVARCHAR(20) NULL,
    TransferAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
    ExpectedAmount DECIMAL(18,2) NULL,
    DiscrepancyAmount DECIMAL(18,2) NULL,
    PaymentCode NVARCHAR(30) NULL,
    BillingId UNIQUEIDENTIFIER NULL,
    ProcessingStatus NVARCHAR(50) NOT NULL,
    Note NVARCHAR(500) NULL,
    WebhookTimestamp BIGINT NOT NULL DEFAULT 0,
    ReceivedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT PK_NhatKyGiaoDichSePay PRIMARY KEY (Id),
    CONSTRAINT FK_NhatKyGiaoDichSePay_HoaDon FOREIGN KEY (BillingId) REFERENCES dbo.HoaDon(Id)
);

CREATE UNIQUE NONCLUSTERED INDEX IX_HoaDon_MaGiaoDich
ON dbo.HoaDon(MaGiaoDich) WHERE MaGiaoDich IS NOT NULL;

CREATE UNIQUE NONCLUSTERED INDEX IX_HoaDon_MaThanhToan
ON dbo.HoaDon(MaThanhToan) WHERE MaThanhToan IS NOT NULL;

CREATE UNIQUE NONCLUSTERED INDEX IX_HoaDon_LichHenId_Registration
ON dbo.HoaDon(LichHenId, LoaiHoaDon)
WHERE LichHenId IS NOT NULL AND LoaiHoaDon = 'Registration' AND TrangThai <> 'Cancelled';

CREATE UNIQUE NONCLUSTERED INDEX IX_NhatKyGiaoDichSePay_SepayTransactionId
ON dbo.NhatKyGiaoDichSePay(SepayTransactionId);

CREATE TABLE dbo.ChiTietHoaDon (
    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
    HoaDonId UNIQUEIDENTIFIER NOT NULL,
    TenDichVu NVARCHAR(255) NOT NULL,
    DonGia DECIMAL(18,2) NOT NULL DEFAULT 0,
    SoLuong INT NOT NULL DEFAULT 1,
    ThanhTien DECIMAL(18,2) NOT NULL DEFAULT 0,
    ThamChieuId UNIQUEIDENTIFIER NULL, -- Tham chiếu đến ID ChiDinh, DonThuoc...
    CONSTRAINT PK_ChiTietHoaDon PRIMARY KEY (Id),
    CONSTRAINT FK_ChiTietHoaDon_HoaDon FOREIGN KEY (HoaDonId) REFERENCES dbo.HoaDon(Id) ON DELETE CASCADE
);

-- ============================================================================
-- PHẦN 2: CHÈN DỮ LIỆU MẪU (CHẠY TRONG 1 BATCH ĐỂ GIỮ LIÊN KẾT BIẾN)
-- ============================================================================
PRINT N'BẮT ĐẦU CHÈN DỮ LIỆU MẪU...';

-- Khai báo biến ID dùng chung
DECLARE @RoleIdAdmin UNIQUEIDENTIFIER = NEWID();
DECLARE @RoleIdDoctor UNIQUEIDENTIFIER = NEWID();
DECLARE @RoleIdNurse UNIQUEIDENTIFIER = NEWID();

-- 1. THÊM VAI TRÒ
INSERT INTO dbo.VaiTro (Id, TenVaiTro, MoTa) VALUES 
(@RoleIdAdmin, 'Admin', N'Quản trị viên Hệ thống'),
(@RoleIdDoctor, 'Doctor', N'Bác sĩ Khám chữa bệnh'),
(@RoleIdNurse, 'Nurse', N'Nhân viên Y tế, Lễ tân tiếp nhận');

-- 2. THÊM ĐẦY ĐỦ 12 KHOA PHÒNG CHUYÊN KHOA
DECLARE @DeptNoiTongHopId UNIQUEIDENTIFIER = NEWID();
DECLARE @DeptNhiId UNIQUEIDENTIFIER = NEWID();
DECLARE @DeptMatId UNIQUEIDENTIFIER = NEWID();
DECLARE @DeptTMHId UNIQUEIDENTIFIER = NEWID();
DECLARE @DeptTimMachId UNIQUEIDENTIFIER = NEWID();
DECLARE @DeptTieuHoaId UNIQUEIDENTIFIER = NEWID();
DECLARE @DeptNgoaiId UNIQUEIDENTIFIER = NEWID();
DECLARE @DeptRHMId UNIQUEIDENTIFIER = NEWID();
DECLARE @DeptDaLieuId UNIQUEIDENTIFIER = NEWID();
DECLARE @DeptSanId UNIQUEIDENTIFIER = NEWID();
DECLARE @DeptCapCuuId UNIQUEIDENTIFIER = NEWID();
DECLARE @DeptXQId UNIQUEIDENTIFIER = NEWID();

INSERT INTO dbo.KhoaPhong (Id, TenKhoaPhong, ViTri, LoaiPhong) VALUES 
(@DeptNoiTongHopId, N'Khoa Nội Tổng Hợp', N'Phòng 102 - Tầng 1', 'Clinical'),
(@DeptNhiId, N'Khoa Nhi', N'Phòng 105 - Tầng 1', 'Clinical'),
(@DeptMatId, N'Khoa Mắt', N'Phòng 201 - Tầng 2', 'Clinical'),
(@DeptTMHId, N'Khoa Tai Mũi Họng', N'Phòng 205 - Tầng 2', 'Clinical'),
(@DeptTimMachId, N'Khoa Tim Mạch', N'Phòng 301 - Tầng 3', 'Clinical'),
(@DeptTieuHoaId, N'Khoa Tiêu Hóa', N'Phòng 305 - Tầng 3', 'Clinical'),
(@DeptNgoaiId, N'Khoa Ngoại Tổng Quát', N'Phòng 401 - Tầng 4', 'Clinical'),
(@DeptRHMId, N'Khoa Răng Hàm Mặt', N'Phòng 203 - Tầng 2', 'Clinical'),
(@DeptDaLieuId, N'Khoa Da Liễu', N'Phòng 208 - Tầng 2', 'Clinical'),
(@DeptSanId, N'Khoa Sản Phụ Khoa', N'Phòng 308 - Tầng 3', 'Clinical'),
(@DeptCapCuuId, N'Khoa Cấp Cứu & Hồi Sức', N'Tầng Trệt - Khu A', 'Emergency'),
(@DeptXQId, N'Phòng Chẩn Đoán Hình Ảnh (X-Quang)', N'Tầng 1 - Khu B', 'Lab');

-- 3. THÊM TÀI KHOẢN VÀ BÁC SĨ CHUYÊN KHOA
DECLARE @DefaultPwd VARCHAR(255) = 'nN8J3R3gKj7b1r+7y5sP8s5z2z4j2v7e1w9r6t3y4u5i6o7p8a9s0d1f2g3h4j5k6l7z8x9c0v1b2n3m';

-- Lễ tân Trần Thị Hương
DECLARE @AccLt_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) 
VALUES (@AccLt_Id, 'receptionist', @DefaultPwd, 'letan@hospital.vn', '0912345678');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccLt_Id, @RoleIdNurse);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) 
VALUES (NEWID(), @AccLt_Id, @DeptNoiTongHopId, N'Trần Thị Hương', N'Nhân viên Y tế / Lễ tân');

-- Bác sĩ Nguyễn Thanh Duy (Khoa Nội)
DECLARE @AccBsDuy_Id UNIQUEIDENTIFIER = NEWID();
DECLARE @StaffBsDuy_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) 
VALUES (@AccBsDuy_Id, 'dr.duy', @DefaultPwd, 'thanhduy.md@hospital.vn', '0336022526');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsDuy_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) 
VALUES (@StaffBsDuy_Id, @AccBsDuy_Id, @DeptNoiTongHopId, N'BS. CKII. Nguyễn Thanh Duy', N'Trưởng Khoa Nội • 15 năm KN');

-- Bác sĩ Thu Hà (Khoa Nội)
DECLARE @AccBsHa_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsHa_Id, 'dr.ha', @DefaultPwd, 'thuha.md@hospital.vn', '0912345001');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsHa_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsHa_Id, @DeptNoiTongHopId, N'ThS. BS. Trần Thị Thu Hà', N'Bác sĩ Nội khoa • 8 năm KN');

-- Bác sĩ Phạm Minh Đức (Khoa Nhi)
DECLARE @AccBsDuc_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsDuc_Id, 'dr.duc', @DefaultPwd, 'minhduc.md@hospital.vn', '0912345999');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsDuc_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsDuc_Id, @DeptNhiId, N'BS. CKI. Phạm Minh Đức', N'Trưởng Khoa Nhi • Chuyên khoa Sơ sinh');

-- Bác sĩ Đặng Hồng Hạnh (Khoa Nhi)
DECLARE @AccBsHanh_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsHanh_Id, 'dr.hanh', @DefaultPwd, 'honghanh.md@hospital.vn', '0988776002');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsHanh_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsHanh_Id, @DeptNhiId, N'BS. Đặng Hồng Hạnh', N'Bác sĩ Nhi khoa • Tiêm chủng');

-- Bác sĩ Trần Ngọc Mai (Khoa Mắt)
DECLARE @AccBsMai_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsMai_Id, 'dr.mai', @DefaultPwd, 'ngocmai.md@hospital.vn', '0988776655');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsMai_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsMai_Id, @DeptMatId, N'BS. CKI. Trần Ngọc Mai', N'Trưởng Khoa Mắt • Phẫu thuật Phaco');

-- Bác sĩ Vũ Hoàng Long (Khoa Mắt)
DECLARE @AccBsLong_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsLong_Id, 'dr.long', @DefaultPwd, 'hoanglong.md@hospital.vn', '0988776003');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsLong_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsLong_Id, @DeptMatId, N'BS. Vũ Hoàng Long', N'Nhãn khoa & Khúc xạ thị giác');

-- Bác sĩ Lê Văn Tuấn (Khoa TMH)
DECLARE @AccBsTuan_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsTuan_Id, 'dr.tuan', @DefaultPwd, 'vantuan.md@hospital.vn', '0903112233');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsTuan_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsTuan_Id, @DeptTMHId, N'BS. CKII. Lê Văn Tuấn', N'Trưởng Khoa TMH • Nội soi vi phẫu');

-- Bác sĩ Huỳnh Quốc Dũng (Khoa Tim Mạch)
DECLARE @AccBsDung_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsDung_Id, 'dr.dung', @DefaultPwd, 'quocdung.md@hospital.vn', '0909445566');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsDung_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsDung_Id, @DeptTimMachId, N'TS. BS. Huỳnh Quốc Dũng', N'Trưởng Khoa Tim Mạch • Can thiệp tim');

-- Bác sĩ Đinh Khắc Vương (Khoa Tiêu Hóa)
DECLARE @AccBsVuong_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsVuong_Id, 'dr.vuong', @DefaultPwd, 'khacvuong.md@hospital.vn', '0918776655');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsVuong_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsVuong_Id, @DeptTieuHoaId, N'BS. CKII. Đinh Khắc Vương', N'Trưởng Khoa Tiêu Hóa • Nội soi can thiệp');

-- Bác sĩ Đỗ Hoàng Giang (Khoa Ngoại)
DECLARE @AccBsGiang_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsGiang_Id, 'dr.giang', @DefaultPwd, 'hoanggiang.md@hospital.vn', '0977889900');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsGiang_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsGiang_Id, @DeptNgoaiId, N'BS. CKII. Đỗ Hoàng Giang', N'Trưởng Khoa Ngoại • Phẫu thuật nội soi');

-- Bác sĩ Hoàng Trọng Nghĩa (Khoa RHM)
DECLARE @AccBsNghia_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsNghia_Id, 'dr.nghia', @DefaultPwd, 'trongnghia.md@hospital.vn', '0933221100');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsNghia_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsNghia_Id, @DeptRHMId, N'BS. CKI. Hoàng Trọng Nghĩa', N'Chuyên gia Chỉnh nha & Cấy Implant');

-- Bác sĩ Nguyễn Phương Anh (Khoa Da Liễu)
DECLARE @AccBsPA_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsPA_Id, 'dr.phuonganh', @DefaultPwd, 'phuonganh.md@hospital.vn', '0944556677');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsPA_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsPA_Id, @DeptDaLieuId, N'BS. CKI. Nguyễn Phương Anh', N'Da liễu & Laser Thẩm mỹ da');

-- Bác sĩ Lê Thị Kim Phượng (Khoa Sản)
DECLARE @AccBsPhuong_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsPhuong_Id, 'dr.phuong', @DefaultPwd, 'kimphuong.md@hospital.vn', '0966778899');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsPhuong_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsPhuong_Id, @DeptSanId, N'BS. CKII. Lê Thị Kim Phượng', N'Trưởng Khoa Sản • Quản lý thai kỳ');

-- Bác sĩ Trịnh Văn Thành (Khoa Cấp Cứu)
DECLARE @AccBsThanh_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.TaiKhoan (Id, TenDangNhap, MatKhauMaHoa, Email, SoDienThoai) VALUES (@AccBsThanh_Id, 'dr.thanh', @DefaultPwd, 'vanthanh.md@hospital.vn', '0911223344');
INSERT INTO dbo.QuyenTaiKhoan (TaiKhoanId, VaiTroId) VALUES (@AccBsThanh_Id, @RoleIdDoctor);
INSERT INTO dbo.HoSoNhanVien (Id, TaiKhoanId, KhoaPhongId, HoTen, ChucDanh) VALUES (NEWID(), @AccBsThanh_Id, @DeptCapCuuId, N'BS. CKI. Trịnh Văn Thành', N'Trưởng kíp Cấp cứu 24/7');

-- 4. THÊM 21 BỆNH NHÂN (Bao gồm BN20260001 Nguyễn Văn An và 20 BN khác)
DECLARE @PatientAnId UNIQUEIDENTIFIER = NEWID();
DECLARE @PatientThuId UNIQUEIDENTIFIER = NEWID();

INSERT INTO dbo.BenhNhan (Id, MaBenhNhan, HoTen, GioiTinh, NgaySinh, SoCCCD, MaTheBHYT, DiaChi, TenNguoiThan, QuanHeNguoiThan, SoDienThoaiNguoiThan) VALUES 
(@PatientAnId, 'BN20260001', N'Nguyễn Văn An', 'Male', '1990-05-15', '038090001234', 'DN40101234567', N'TP. Thủ Dầu Một, Bình Dương', N'Nguyễn Thị Mai', N'Vợ', '0901112233'),
(@PatientThuId, 'BN20260002', N'Nguyễn Thị Thu', 'Female', '1985-10-20', '079185000002', 'DN4010123450002', N'12 Nguyễn Huệ, Quận 1, TP.HCM', NULL, NULL, NULL);

-- Thêm 19 BN còn lại (Id tự động sinh)
INSERT INTO dbo.BenhNhan (Id, MaBenhNhan, HoTen, GioiTinh, NgaySinh, SoCCCD, MaTheBHYT, DiaChi) VALUES 
(NEWID(), 'BN20260003', N'Lê Hoàng Minh', 'Male', '1992-03-15', '079092000003', 'DN4010123450003', N'34 Lê Lợi, Quận Hải Châu, Đà Nẵng'),
(NEWID(), 'BN20260004', N'Phạm Quang Dũng', 'Male', '1978-11-05', '079078000004', 'GD4010123450004', N'56 Trần Phú, Quận Ba Đình, Hà Nội'),
(NEWID(), 'BN20260005', N'Trần Mỹ Hạnh', 'Female', '2000-12-12', '079100000005', 'SV4010123450005', N'78 Nguyễn Văn Linh, Quận 7, TP.HCM'),
(NEWID(), 'BN20260006', N'Vũ Đình Tùng', 'Male', '1988-07-25', '079088000006', 'DN4010123450006', N'90 Hùng Vương, Ninh Kiều, Cần Thơ'),
(NEWID(), 'BN20260007', N'Hoàng Thanh Trúc', 'Female', '1995-09-09', '079195000007', 'DN4010123450007', N'123 3/2, Quận 10, TP.HCM'),
(NEWID(), 'BN20260008', N'Đỗ Hữu Phước', 'Male', '1965-02-28', '079065000008', 'HT4010123450008', N'45 Hai Bà Trưng, Quận Hoàn Kiếm, Hà Nội'),
(NEWID(), 'BN20260009', N'Bùi Thị Lan', 'Female', '1970-04-14', '079170000009', 'HT4010123450009', N'67 Phan Đăng Lưu, Phú Nhuận, TP.HCM'),
(NEWID(), 'BN20260010', N'Ngô Bá Kiến', 'Male', '1980-08-08', '079080000010', NULL, N'89 Võ Văn Ngân, TP. Thủ Đức, TP.HCM'),
(NEWID(), 'BN20260011', N'Lý Nhã Kỳ', 'Female', '1982-06-19', '079182000011', 'DN4010123450011', N'11 Đồng Khởi, Quận 1, TP.HCM'),
(NEWID(), 'BN20260012', N'Đặng Lê Nguyên', 'Male', '1999-01-31', '079099000012', 'SV4010123450012', N'22 Tôn Đức Thắng, Quận 1, TP.HCM'),
(NEWID(), 'BN20260013', N'Phan Thu Thảo', 'Female', '2010-05-24', '079110000013', 'TE4010123450013', N'33 Cách Mạng Tháng 8, Quận Tân Bình, TP.HCM'),
(NEWID(), 'BN20260014', N'Đinh Tấn Beo', 'Male', '1955-12-01', '079055000014', 'HT4010123450014', N'44 Lê Hồng Phong, Quận 5, TP.HCM'),
(NEWID(), 'BN20260015', N'Trương Mỹ Lan', 'Female', '1956-10-13', '079156000015', NULL, N'55 Nguyễn Thị Minh Khai, Quận 3, TP.HCM'),
(NEWID(), 'BN20260016', N'Võ Trung Trực', 'Male', '1991-03-03', '079091000016', 'DN4010123450016', N'66 Nguyễn Đình Chiểu, Quận 3, TP.HCM'),
(NEWID(), 'BN20260017', N'Hồ Bảo Ngọc', 'Female', '2005-08-15', '079105000017', 'SV4010123450017', N'77 Điện Biên Phủ, Bình Thạnh, TP.HCM'),
(NEWID(), 'BN20260018', N'Mai Trọng Nhân', 'Male', '1987-11-20', '079087000018', 'DN4010123450018', N'88 Phạm Văn Đồng, Gò Vấp, TP.HCM'),
(NEWID(), 'BN20260019', N'Dương Thúy Quỳnh', 'Female', '1998-02-14', '079198000019', 'DN4010123450019', N'99 Nguyễn Trãi, Quận 5, TP.HCM'),
(NEWID(), 'BN20260020', N'Tạ Quang Bửu', 'Male', '1945-07-22', '079045000020', 'HT4010123450020', N'111 Trần Não, Quận 2, TP.HCM'),
(NEWID(), 'BN20260021', N'Cao Thu Trang', 'Female', '1993-09-30', '079193000021', 'DN4010123450021', N'222 Cộng Hòa, Tân Bình, TP.HCM');

-- 5. MÔ PHỎNG LUỒNG KHÁM 1: BN NGUYỄN THỊ THU (Khám với Bác sĩ A - Kèm Cận Lâm Sàng)
INSERT INTO dbo.TienSuBenhLy (BenhNhanId, TenBenhNen, NgayPhatBenh, GhiChu)
VALUES (@PatientThuId, N'Tăng huyết áp vô căn', '2020-05-15', N'Đang dùng thuốc duy trì hàng ngày');
INSERT INTO dbo.DiUngBenhNhan (BenhNhanId, LoaiDiUng, TenChatDiUng, MucDoDiUng)
VALUES (@PatientThuId, 'Drug', N'Kháng sinh Penicillin', 'Severe');

DECLARE @PhieuHC1_Id UNIQUEIDENTIFIER = NEWID();
DECLARE @LuotKham1_Id UNIQUEIDENTIFIER = NEWID();

INSERT INTO dbo.PhieuHangCho (Id, BenhNhanId, KhoaPhongId, SoThuTu, TrangThaiHangCho)
VALUES (@PhieuHC1_Id, @PatientThuId, @DeptNoi1Id, 100, 'Processing');

INSERT INTO dbo.LuotKhamBenh (Id, BenhNhanId, BacSiId, PhieuHangChoId, TrangThaiLuotKham)
VALUES (@LuotKham1_Id, @PatientThuId, @StaffBsA_Id, @PhieuHC1_Id, 'Done');

INSERT INTO dbo.ChiSoSinhHieu (LuotKhamId, Mach, NhietDo, HuyetApTamThu, HuyetApTamTruong, CanNang, ChieuCao)
VALUES (@LuotKham1_Id, 85, 37.2, 145, 90, 65.5, 160);

INSERT INTO dbo.GhiChuSOAP (LuotKhamId, TrieuChungChuQuan, KhamKhachQuan, DanhGiaLamSang, KeHoachXuTri)
VALUES (@LuotKham1_Id, N'Đau đầu nhẹ, ho khan', N'Tim phổi trong, họng hơi đỏ.', N'Theo dõi THA / Viêm họng', N'Xét nghiệm máu và XQ.');

INSERT INTO dbo.ChanDoanBenh (LuotKhamId, MaICD10, TenBenhICD10, LaBenhChinh) VALUES 
(@LuotKham1_Id, 'I10', N'Tăng huyết áp vô căn', 1),
(@LuotKham1_Id, 'J02.9', N'Viêm họng cấp', 0);

DECLARE @ChiDinhXN_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.ChiDinhCanLamSang (Id, LuotKhamId, BacSiChiDinhId, MaDichVu, TenDichVu, TrangThaiChiDinh)
VALUES (@ChiDinhXN_Id, @LuotKham1_Id, @StaffBsA_Id, 'XN01', N'Xét nghiệm máu', 'Completed');

INSERT INTO dbo.KetQuaCanLamSang (ChiDinhId, KyThuatVienId, TenChiSo, GiaTriDo, KhoangThamChieu, CoBatThuong) VALUES 
(@ChiDinhXN_Id, @StaffLtB_Id, 'WBC (Bạch cầu)', '11.5', '4.0 - 10.0', 1);

DECLARE @DonThuoc1_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.DonThuoc (Id, LuotKhamId, BacSiId, LoiDanBacSi)
VALUES (@DonThuoc1_Id, @LuotKham1_Id, @StaffBsA_Id, N'Hạn chế ăn mặn, tập thể dục nhẹ nhàng.');

INSERT INTO dbo.ChiTietDonThuoc (DonThuocId, TenThuoc, SoLuong, LieuLuongDung, HuongDanCachUong) VALUES 
(@DonThuoc1_Id, N'Amlodipine 5mg', 7, N'1 viên/ngày', N'Sáng sau ăn'),
(@DonThuoc1_Id, N'Paracetamol 500mg', 10, N'2 viên/ngày', N'Uống khi đau đầu');

-- 6. MÔ PHỎNG LUỒNG KHÁM 2: BN NGUYỄN VĂN AN (Khám với Bác sĩ Duy)
DECLARE @PhieuHC2_Id UNIQUEIDENTIFIER = NEWID();
DECLARE @LuotKham2_Id UNIQUEIDENTIFIER = NEWID();

INSERT INTO dbo.PhieuHangCho (Id, BenhNhanId, KhoaPhongId, SoThuTu, TrangThaiHangCho)
VALUES (@PhieuHC2_Id, @PatientAnId, @DeptNoiTongHopId, 101, 'Finished');

INSERT INTO dbo.LuotKhamBenh (Id, BenhNhanId, BacSiId, PhieuHangChoId, TrangThaiLuotKham)
VALUES (@LuotKham2_Id, @PatientAnId, @StaffBsDuy_Id, @PhieuHC2_Id, 'Done');

INSERT INTO dbo.ChiSoSinhHieu (LuotKhamId, Mach, NhietDo, HuyetApTamThu, HuyetApTamTruong, CanNang, ChieuCao)
VALUES (@LuotKham2_Id, 78, 38.0, 125, 80, 68.5, 172.0);

INSERT INTO dbo.GhiChuSOAP (LuotKhamId, TrieuChungChuQuan, KhamKhachQuan, DanhGiaLamSang, KeHoachXuTri)
VALUES (@LuotKham2_Id, N'Đau họng 3 ngày, sốt 38.0°C, ho khan', N'Niêm mạc họng đỏ, tim phổi bình thường', N'Viêm họng cấp tính', N'Nghỉ ngơi, uống thuốc 7 ngày');

INSERT INTO dbo.ChanDoanBenh (LuotKhamId, MaICD10, TenBenhICD10, LaBenhChinh)
VALUES (@LuotKham2_Id, 'J02.9', N'Viêm họng cấp tính, không đặc hiệu', 1);

DECLARE @DonThuoc2_Id UNIQUEIDENTIFIER = NEWID();
INSERT INTO dbo.DonThuoc (Id, LuotKhamId, BacSiId, LoiDanBacSi)
VALUES (@DonThuoc2_Id, @LuotKham2_Id, @StaffBsDuy_Id, N'Uống thuốc đúng giờ sau khi ăn');

INSERT INTO dbo.ChiTietDonThuoc (DonThuocId, TenThuoc, SoLuong, LieuLuongDung, HuongDanCachUong) VALUES 
(@DonThuoc2_Id, N'Paracetamol 500mg', 20, N'Sáng 1v, Tối 1v', N'Uống khi sốt > 38.5°C'),
(@DonThuoc2_Id, N'Augmentin 1g', 14, N'Sáng 1v, Tối 1v', N'Uống sau ăn no 30 phút');

-- 7. THÊM TÀI LIỆU PHÁC ĐỒ Y TẾ CHO AI GEMINI
INSERT INTO dbo.TaiLieuPhacDo (TieuDe, NoiDungTho, ChuyenKhoa) VALUES 
(N'Hướng dẫn Chẩn đoán và Điều trị Viêm đường Hô hấp Trên', N'Bệnh nhân viêm họng cấp cần sử dụng kháng sinh Amoxicillin/Clavulanic acid khi có nhiễm khuẩn. Sử dụng Paracetamol hạ sốt.', 'Khoa Nội');

PRINT N'✅ ĐÃ KHỞI TẠO VÀ THÊM DỮ LIỆU THÀNH CÔNG!';
GO


-- ============================================================================
-- PHẦN 3: TẠO INDEX TỐI ƯU TRUY VẤN
-- ============================================================================
CREATE NONCLUSTERED INDEX IX_PhieuHangCho_KhoaPhong_NgayTao 
ON dbo.PhieuHangCho (KhoaPhongId, NgayTao, TrangThaiHangCho)
INCLUDE (SoThuTu, MucDoUuTien, BenhNhanId);

CREATE NONCLUSTERED INDEX IX_LichLamViecBacSi_NhanVien_Ngay 
ON dbo.LichLamViecBacSi (NhanVienId, NgayLamViec);

CREATE NONCLUSTERED INDEX IX_LuotKhamBenh_BenhNhan_NgayKham 
ON dbo.LuotKhamBenh (BenhNhanId, NgayKham DESC);

CREATE NONCLUSTERED INDEX IX_ChanDoanBenh_LuotKham 
ON dbo.ChanDoanBenh (LuotKhamId);
GO