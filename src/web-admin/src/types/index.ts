// Comprehensive Domain & API Type Definitions for Hospital AI Web Admin

export type UserRole =
  | 'Admin'
  | 'Doctor'
  | 'Receptionist'
  | 'Triage'
  | 'Pharmacy'
  | 'Nurse'
  | 'Cashier'
  | 'Patient'
  | 'Quản trị viên'
  | 'Bác sĩ'
  | 'Nhân viên tiếp nhận'
  | 'Nhân viên sàng lọc bệnh'
  | 'Nhà thuốc'
  | 'Y tế'
  | 'Thu ngân'
  | 'Bệnh nhân';

export interface UserAccount {
  id: string;
  tenDangNhap: string;
  hoTen: string;
  email?: string;
  soDienThoai: string;
  vaiTro: UserRole[];
  chuyenKhoa?: string;
  chucDanh?: string;
  trangThaiKichHoat: boolean;
  avatarUrl?: string;

  // Doctor practice credentials (Thông tư 32/2023/TT-BYT & Luật KCB 2023)
  soChungChiHanhNghe?: string; // Số CCHN / Giấy phép hành nghề (vd: 004568/BD-GPHN)
  ngayCapChungChi?: string;
  noiCapChungChi?: string;
  phamViHanhNghe?: string; // Phạm vi hoạt động chuyên môn theo TT 32/2023
  maDinhDanhNhanVienYTe?: string; // Mã định danh nhân viên y tế toàn quốc
  hocHamHocVi?: string; // BS.CKII, BS.CKI, ThS.BS, TS.BS, BS

  // Patient specific profile fields
  maBenhNhan?: string;
  soCCCD?: string;
  ngaySinh?: string;
  namSinh?: string | number;
  gioiTinh?: 'Nam' | 'Nữ' | 'Khác';
  diaChi?: string;
  maTheBHYT?: string;
  tienSuBenh?: string;
  diUngThuoc?: string;
  isProfileComplete?: boolean;
}

export interface Patient {
  id: string;
  maBenhNhan: string;
  hoTen: string;
  gioiTinh: 'Nam' | 'Nữ' | 'Khác';
  ngaySinh: string;
  tuoi?: number;
  soCCCD: string;
  maTheBHYT?: string;
  soDienThoai: string;
  email?: string;
  diaChi: string;
  ngheNghiep?: string;
  tienSuBenh?: string;
  diUngThuoc?: string;
  nhomMau?: string;
  tenNguoiThan?: string;
  soDienThoaiNguoiThan?: string;
  quanHeNguoiThan?: string;
  diaChiNguoiThan?: string;
  isConsentData?: boolean; // NĐ 13/2023/NĐ-CP
  ngayTao?: string;
  ngayCapNhat?: string;
}

export interface Appointment {
  id: string;
  maLichHen: string;
  benhNhanId: string;
  tenBenhNhan: string;
  soDienThoai: string;
  khoaId: string;
  tenKhoa: string;
  bacSiId?: string;
  tenBacSi?: string;
  ngayKham: string;
  khungGio: string;
  lyDoKham: string;
  trangThai: 'Chờ xác nhận' | 'Đã xác nhận' | 'Đã đến' | 'Đã khám' | 'Đã hủy';
  ngayTao: string;
}

export interface QueueTicket {
  id: string;
  stt: number;
  maBenhNhan: string;
  tenBenhNhan: string;
  soCCCD: string;
  phongKham: string;
  bacSiKham: string;
  trangThai: 'Đang chờ' | 'Đang khám' | 'Chờ cận lâm sàng' | 'Hoàn thành';
  thoiGianCap: string;
  uuTien: boolean;
}

export interface VitalSigns {
  mach: number; // l/p
  nhietDo: number; // °C
  huyetAp: string; // mmHg e.g. 120/80
  nhipTho: number; // l/p
  canNang: number; // kg
  chieuCao: number; // cm
  bmi: number;
}

export interface EPrescriptionItem {
  id: string;
  thuocId: string;
  tenThuoc: string;
  donViTinh: string;
  soLuong: number;
  lieuDung: string; // e.g. Sáng 1v, Tối 1v sau ăn
  ghiChu?: string;
}

export interface ServiceOrderItem {
  id: string;
  dichVuId: string;
  tenDichVu: string;
  loaiDichVu: 'Xét nghiệm' | 'Chẩn đoán hình ảnh' | 'Thủ thuật';
  donGia: number;
  ketQua?: string;
  trangThai: 'Chờ thực hiện' | 'Đã có kết quả';
}

export interface Examination {
  id: string;
  maLuotKham: string;
  benhNhanId: string;
  tenBenhNhan: string;
  maBenhNhan: string;
  bacSiId: string;
  tenBacSi: string;
  khoa: string;
  ngayKham: string;
  
  // SOAP Model
  subjective: string; // Triệu chứng chủ quan
  vitalSigns: VitalSigns; // Objective
  assessment: string; // Đánh giá chẩn đoán
  icd10Code: string; // Mã ICD-10
  icd10Name: string; // Tên bệnh theo ICD-10
  plan: string; // Kế hoạch điều trị

  donThuoc: EPrescriptionItem[];
  dichVuChiDinh: ServiceOrderItem[];

  trangThai: 'Đang khám' | 'Chờ cận lâm sàng' | 'Hoàn thành';
  ghiChuBsi?: string;
}

export interface MedicalRecordTimelineItem {
  id: string;
  ngayKham: string;
  maLuotKham: string;
  bacSiKham: string;
  khoaKham: string;
  chanDoanChinh: string;
  maICD10: string;
  trieuChung: string;
  donThuocCount: number;
  dichVuCount: number;
  tongChiPhi: number;
}

export interface InvoiceItem {
  tenDichVu: string;
  donGia: number;
  soLuong: number;
  thanhTien: number;
}

export interface Invoice {
  id: string;
  maHoaDon: string;
  maThanhToan?: string;
  maBenhNhan: string;
  tenBenhNhan: string;
  maTheBHYT?: string;
  gioiTinh?: string;
  ngaySinh?: string;
  soDienThoai?: string;
  diaChi?: string;
  maLuotKham: string;
  appointmentId?: string;
  ngayLap: string;
  ngayThanhToan?: string;
  nguoiThuTien?: string;
  tongTien: number;
  loaiHoaDon: string;
  phuongThucThanhToan: string;
  status?: string;
  trangThai: string;
  transactionRef?: string;
  ghiChuDoiSoat?: string;
  vietQrUrl?: string;
  environment?: string;
  isSandbox?: boolean;
  items: InvoiceItem[];
}

export interface ICD10Item {
  code: string;
  name: string;
  category: string;
}

export interface MedicineCatalogItem {
  id: string;
  maThuoc: string;
  tenThuoc: string;
  hoatChat: string;
  donViTinh: string;
  donGia: number;
  nhaSanXuat: string;
  trangThai: 'Đang kinh doanh' | 'Tạm ngừng';
}

export interface MedicalServiceCatalogItem {
  id: string;
  maDichVu: string;
  tenDichVu: string;
  loaiDichVu: 'Xét nghiệm' | 'Chẩn đoán hình ảnh' | 'Thủ thuật' | 'Khám bệnh';
  donGia: number;
  donGiaBHYT: number;
  khoaThucHien: string;
}

export interface DepartmentCatalogItem {
  id: string;
  maKhoa: string;
  tenKhoa: string;
  truongKhoa: string;
  soPhongKham: number;
  trangThai: 'Hoạt động' | 'Tạm dừng';
}

export interface AuditLog {
  id: string;
  thoiGian: string;
  nguoiThucHien: string;
  vaiTro: string;
  hanhDong: string;
  module: string;
  chiTiet: string;
  ipAddress: string;
  isAiAction?: boolean;
}

export interface AiInteractionLog {
  id: string;
  thoiGian: string;
  bacSi: string;
  loaiYeuCau: 'Tra cứu EMR' | 'Tóm tắt bệnh án' | 'Gợi ý ICD-10';
  prompt: string;
  responseSummary: string;
  confidenceScore: number;
}
