import { useMemo } from 'react';
import { useAuthStore } from '../store/useAuthStore';
import { resolveRoleFlags } from '../utils/rbac';

export interface HospitalPermissions {
  userRole: string;
  roleNameVN: string;
  isAdmin: boolean;
  isDoctor: boolean;
  isPharmacy: boolean;
  isCashier: boolean;
  isReceptionist: boolean;
  isTriage: boolean;
  isNurse: boolean;
  isPatient: boolean;

  // Quyền hạn nghiệp vụ khớp với Backend [Authorize(Roles = ...)]
  canViewPharmacy: boolean; // Pharmacy, Doctor, Admin, Nurse
  canDispenseMedicine: boolean; // CHỈ Pharmacy (Cấp phát thuốc & trừ kho)
  canManagePharmacyInventory: boolean; // CHỈ Pharmacy (Nhập kho, sửa lô thuốc)

  canPrescribe: boolean; // CHỈ Doctor (Tạo/sửa/kê đơn SOAP)
  canSignEMR: boolean; // CHỈ Doctor (Ký số EMR)
  canViewEmr: boolean; // Admin, Doctor, Nurse

  canViewBilling: boolean; // Admin, Cashier, Receptionist
  canProcessBilling: boolean; // Cashier (mọi hóa đơn), Receptionist (chỉ Registration); Admin chỉ xem
  canSettleBillType: (billingType?: string) => boolean;

  canRegisterPatient: boolean; // Admin, Receptionist, Triage, Nurse (truy cập Reception)
  canReceptionCheckIn: boolean; // Admin, Receptionist (lập phiếu tiếp nhận mới/tái khám)
  canCheckInAppointmentQr: boolean; // Receptionist, Triage (Backend CheckInWithQr)
  canManageAppointmentSlots: boolean; // Admin, Receptionist, Triage
  canConfirmAppointments: boolean; // Admin, Receptionist, Triage, Nurse, Doctor, Cashier
  canPerformTriage: boolean; // Triage, Nurse, Doctor, Admin (Receptionist khóa lâm sàng)
  canCallNextQueue: boolean; // Doctor, Nurse, Admin (CallNext API theo lưu đồ)

  canCreateOrEditPatient: boolean; // Admin, Receptionist, Triage, Nurse, Doctor
  canDeletePatient: boolean; // CHỈ Admin
  canAccessBookingPortal: boolean; // Admin, Receptionist, Triage
  canManageAccounts: boolean; // CHỈ Admin

  // Hàm trợ giúp hiển thị Tooltip khóa chức năng
  getLockTooltip: (
    permissionKey: keyof Omit<HospitalPermissions, 'userRole' | 'roleNameVN' | 'getLockTooltip' | 'canSettleBillType'>
  ) => string;
}

const LOCK_TOOLTIPS: Record<string, string> = {
  canDispenseMedicine:
    'Khóa theo RBAC: Chỉ Dược sĩ Nhà thuốc (Pharmacy) mới có quyền Cấp phát thuốc & Nhập/Xuất kho.',
  canManagePharmacyInventory:
    'Khóa theo RBAC: Chỉ Dược sĩ Nhà thuốc (Pharmacy) mới có quyền Cấp phát thuốc & Nhập/Xuất kho.',
  canPrescribe:
    'Khóa theo RBAC: Chỉ Bác sĩ lâm sàng (Doctor) có chứng chỉ hành nghề mới được khám, kê đơn & ký số EMR.',
  canSignEMR:
    'Khóa theo RBAC: Chỉ Bác sĩ lâm sàng (Doctor) có chứng chỉ hành nghề mới được khám, kê đơn & ký số EMR.',
  canViewEmr:
    'Khóa theo RBAC: Chỉ Quản trị viên, Bác sĩ hoặc Nhân viên Y tế mới được mở Hồ sơ bệnh án EMR.',
  canProcessBilling:
    'Khóa theo RBAC: Chỉ Thu ngân (Cashier) hoặc Lễ tân (chỉ phí Khám ban đầu) mới có quyền thu & đối soát viện phí. Admin ở chế độ chỉ xem.',
  canRegisterPatient:
    'Khóa theo RBAC: Chỉ Nhân viên tiếp nhận (Receptionist) hoặc Quản trị viên mới được cấp phiếu tiếp nhận mới.',
  canReceptionCheckIn:
    'Khóa theo RBAC: Chỉ Nhân viên tiếp nhận (Receptionist) hoặc Quản trị viên mới được cấp phiếu tiếp nhận mới.',
  canCheckInAppointmentQr:
    'Khóa theo RBAC: Chỉ Lễ tân (Receptionist) hoặc Sàng lọc (Triage) mới được xác nhận Check-in QR.',
  canManageAppointmentSlots:
    'Khóa theo RBAC: Chỉ Quản trị viên, Lễ tân hoặc Sàng lọc mới được Khóa/Mở hoặc cấu hình khung giờ.',
  canConfirmAppointments:
    'Khóa theo RBAC: Vai trò hiện tại chỉ có quyền xem lịch hẹn.',
  canPerformTriage:
    'Khóa theo RBAC: Chỉ Nhân viên sàng lọc (Triage), Nhân viên Y tế hoặc Bác sĩ mới thực hiện đo sinh hiệu & phân khoa.',
  canCallNextQueue:
    'Khóa theo RBAC: Chỉ Bác sĩ, Nhân viên Y tế hoặc Quản trị viên mới được gọi số kế tiếp.',
  canCreateOrEditPatient:
    'Khóa theo RBAC: Thu ngân và Nhà thuốc chỉ có quyền tra cứu thông tin bệnh nhân (không thêm/sửa hồ sơ).',
  canDeletePatient:
    'Khóa theo RBAC: Chỉ Quản trị viên (Admin) mới có quyền xóa hồ sơ bệnh nhân.',
  canAccessBookingPortal:
    'Khóa theo RBAC: Chỉ Quản trị viên, Lễ tân hoặc Sàng lọc mới được đặt khám thay bệnh nhân.',
  canManageAccounts:
    'Khóa theo RBAC: Chỉ Quản trị viên (Admin) mới có quyền truy cập.',
};

const getLockTooltip = (
  permissionKey: keyof Omit<HospitalPermissions, 'userRole' | 'roleNameVN' | 'getLockTooltip' | 'canSettleBillType'>
): string => {
  return LOCK_TOOLTIPS[permissionKey] || 'Khóa theo RBAC: Tài khoản của bạn không có quyền thực hiện thao tác này.';
};

export const usePermissions = (): HospitalPermissions => {
  const user = useAuthStore((state) => state.user);

  return useMemo(() => {
    const flags = resolveRoleFlags(user?.vaiTro);
    const { isAdmin, isDoctor, isPharmacy, isCashier, isReceptionist, isTriage, isNurse, isPatient } = flags;

    let userRole = 'Patient';
    let roleNameVN = 'Bệnh nhân';

    if (isAdmin) {
      userRole = 'Admin';
      roleNameVN = 'Quản trị viên (Admin)';
    } else if (isDoctor) {
      userRole = 'Doctor';
      roleNameVN = 'Bác sĩ lâm sàng';
    } else if (isPharmacy) {
      userRole = 'Pharmacy';
      roleNameVN = 'Nhà thuốc';
    } else if (isCashier) {
      userRole = 'Cashier';
      roleNameVN = 'Thu ngân';
    } else if (isReceptionist) {
      userRole = 'Receptionist';
      roleNameVN = 'Nhân viên tiếp nhận';
    } else if (isTriage) {
      userRole = 'Triage';
      roleNameVN = 'Nhân viên sàng lọc y tế';
    } else if (isNurse) {
      userRole = 'Nurse';
      roleNameVN = 'Nhân viên Y tế';
    }

    const canSettleBillType = (billingType?: string): boolean => {
      if (isCashier) return true;
      if (isReceptionist) return billingType === 'Registration';
      return false;
    };

    return {
      userRole,
      roleNameVN,
      isAdmin,
      isDoctor,
      isPharmacy,
      isCashier,
      isReceptionist,
      isTriage,
      isNurse,
      isPatient,
      canViewPharmacy: isPharmacy || isDoctor || isAdmin || isNurse,
      canDispenseMedicine: isPharmacy,
      canManagePharmacyInventory: isPharmacy,
      canPrescribe: isDoctor,
      canSignEMR: isDoctor,
      canViewEmr: isAdmin || isDoctor || isNurse,
      canViewBilling: isAdmin || isCashier || isReceptionist,
      canProcessBilling: isCashier || isReceptionist,
      canSettleBillType,
      canRegisterPatient: isAdmin || isReceptionist || isTriage || isNurse,
      canReceptionCheckIn: isAdmin || isReceptionist,
      canCheckInAppointmentQr: isReceptionist || isTriage,
      canManageAppointmentSlots: isAdmin || isReceptionist || isTriage,
      canConfirmAppointments: isAdmin || isReceptionist || isTriage || isNurse || isDoctor,
      canPerformTriage: isTriage || isNurse || isDoctor || isAdmin,
      canCallNextQueue: isDoctor || isNurse || isAdmin,
      canCreateOrEditPatient: isAdmin || isReceptionist || isTriage || isNurse || isDoctor,
      canDeletePatient: isAdmin,
      canAccessBookingPortal: isAdmin || isReceptionist || isTriage,
      canManageAccounts: isAdmin,
      getLockTooltip,
    };
  }, [user]);
};
