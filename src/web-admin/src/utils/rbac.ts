export const ROLE_ALIASES = {
  Admin: ['Admin', 'Quản trị viên', 'Administrator'],
  Doctor: ['Doctor', 'Bác sĩ', 'Bác sĩ chuyên khoa'],
  Pharmacy: ['Pharmacy', 'Nhà thuốc', 'Dược sĩ', 'Dược'],
  Cashier: ['Cashier', 'Thu ngân', 'Kế toán viện phí'],
  Receptionist: ['Receptionist', 'Nhân viên tiếp nhận', 'Lễ tân'],
  Triage: ['Triage', 'Nhân viên sàng lọc bệnh', 'Nhân viên sàng lọc y tế', 'Sàng lọc y tế'],
  Nurse: ['Nurse', 'Y tế', 'Nhân viên y tế'],
  Patient: ['Patient', 'Bệnh nhân'],
} as const;

export const STAFF_ROLES_LOWER: readonly string[] = [
  ...ROLE_ALIASES.Admin,
  ...ROLE_ALIASES.Doctor,
  ...ROLE_ALIASES.Pharmacy,
  ...ROLE_ALIASES.Cashier,
  ...ROLE_ALIASES.Receptionist,
  ...ROLE_ALIASES.Triage,
  ...ROLE_ALIASES.Nurse,
].map((r) => r.toLowerCase());

export interface RoleFlags {
  isAdmin: boolean;
  isDoctor: boolean;
  isPharmacy: boolean;
  isCashier: boolean;
  isReceptionist: boolean;
  isTriage: boolean;
  isNurse: boolean;
  isPatient: boolean;
  isStaffOrAdmin: boolean;
}

export const hasAnyRole = (userRoles: string[] | undefined | null, candidates: readonly string[]): boolean => {
  if (!userRoles || !Array.isArray(userRoles) || userRoles.length === 0) return false;
  const normalizedCandidates = candidates.map((r) => r.toLowerCase());
  return userRoles.some((r) => normalizedCandidates.includes(String(r).toLowerCase()));
};

export const resolveRoleFlags = (userRoles: string[] | undefined | null): RoleFlags => {
  const isAdmin = hasAnyRole(userRoles, ROLE_ALIASES.Admin);
  const isDoctor = hasAnyRole(userRoles, ROLE_ALIASES.Doctor);
  const isPharmacy = hasAnyRole(userRoles, ROLE_ALIASES.Pharmacy);
  const isCashier = hasAnyRole(userRoles, ROLE_ALIASES.Cashier);
  const isReceptionist = hasAnyRole(userRoles, ROLE_ALIASES.Receptionist);
  const isTriage = hasAnyRole(userRoles, ROLE_ALIASES.Triage);
  const isNurse = hasAnyRole(userRoles, ROLE_ALIASES.Nurse);

  const isStaffOrAdmin =
    isAdmin || isDoctor || isPharmacy || isCashier || isReceptionist || isTriage || isNurse;
  const isPatient = hasAnyRole(userRoles, ROLE_ALIASES.Patient) || !isStaffOrAdmin;

  return {
    isAdmin,
    isDoctor,
    isPharmacy,
    isCashier,
    isReceptionist,
    isTriage,
    isNurse,
    isPatient,
    isStaffOrAdmin,
  };
};
