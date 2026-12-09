import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Spin } from 'antd';
import { MainLayout } from '../layouts/MainLayout';
import { LoginPage } from '../pages/LoginPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { useAuthStore } from '../store/useAuthStore';
import { resolveRoleFlags } from '../utils/rbac';

const DashboardPage = lazy(() => import('../pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ReceptionPage = lazy(() => import('../pages/ReceptionPage').then((m) => ({ default: m.ReceptionPage })));
const PatientsPage = lazy(() => import('../pages/PatientsPage').then((m) => ({ default: m.PatientsPage })));
const ExaminationsPage = lazy(() => import('../pages/ExaminationsPage').then((m) => ({ default: m.ExaminationsPage })));
const MedicalRecordsPage = lazy(() => import('../pages/MedicalRecordsPage').then((m) => ({ default: m.MedicalRecordsPage })));
const BillingPage = lazy(() => import('../pages/BillingPage').then((m) => ({ default: m.BillingPage })));
const AIAssistantPage = lazy(() => import('../pages/AIAssistantPage').then((m) => ({ default: m.AIAssistantPage })));
const CatalogsPage = lazy(() => import('../pages/CatalogsPage').then((m) => ({ default: m.CatalogsPage })));
const PharmacyPage = lazy(() => import('../pages/PharmacyPage').then((m) => ({ default: m.PharmacyPage })));
const AccountsPage = lazy(() => import('../pages/AccountsPage').then((m) => ({ default: m.AccountsPage })));
const AuditLogPage = lazy(() => import('../pages/AuditLogPage').then((m) => ({ default: m.AuditLogPage })));
const ReportsPage = lazy(() => import('../pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const ProfilePage = lazy(() => import('../pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const AppointmentsPage = lazy(() => import('../pages/AppointmentsPage').then((m) => ({ default: m.AppointmentsPage })));
const PatientHomePage = lazy(() => import('../pages/PatientHomePage').then((m) => ({ default: m.PatientHomePage })));
const PatientBookingPage = lazy(() => import('../pages/PatientBookingPage').then((m) => ({ default: m.PatientBookingPage })));
const AboutPage = lazy(() => import('../pages/AboutPage').then((m) => ({ default: m.AboutPage })));
const NewsPage = lazy(() => import('../pages/NewsPage').then((m) => ({ default: m.NewsPage })));
const GuidePage = lazy(() => import('../pages/GuidePage').then((m) => ({ default: m.GuidePage })));
const DepartmentsPage = lazy(() => import('../pages/DepartmentsPage').then((m) => ({ default: m.DepartmentsPage })));
const DoctorsPage = lazy(() => import('../pages/DoctorsPage').then((m) => ({ default: m.DoctorsPage })));
const PackagesPage = lazy(() => import('../pages/PackagesPage').then((m) => ({ default: m.PackagesPage })));
const KioskPage = lazy(() => import('../pages/KioskPage').then((m) => ({ default: m.KioskPage })));

const RouteLoadingFallback: React.FC = () => (
  <div style={{ minHeight: '50vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <Spin size="large" tip="Đang tải phân hệ..." />
  </div>
);

export const AppRoutes: React.FC = () => {
  const user = useAuthStore((state) => state.user);
  const {
    isAdmin,
    isDoctor,
    isReceptionist,
    isTriage,
    isPharmacy,
    isNurse,
    isCashier,
    isStaffOrAdmin,
  } = resolveRoleFlags(user?.vaiTro);

  return (
    <ErrorBoundary>
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          {/* Root path "/" — Cán bộ y tế vào Dashboard, Người bệnh & Khách vào Trang chủ Cổng Y Tế */}
          <Route
            path="/"
            element={
              isStaffOrAdmin ? (
                <Navigate to="/dashboard" replace />
              ) : (
                <PatientHomePage />
              )
            }
          />
          <Route path="/home" element={<PatientHomePage />} />
          <Route path="/trang-chu" element={<PatientHomePage />} />

          {/* Public Patient Booking & Information Portal Routes */}
          <Route path="/booking" element={<PatientBookingPage />} />
          <Route path="/dat-lich" element={<PatientBookingPage />} />
          <Route path="/gioi-thieu" element={<AboutPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/chuyen-khoa" element={<DepartmentsPage />} />
          <Route path="/departments" element={<DepartmentsPage />} />
          <Route path="/bac-si" element={<DoctorsPage />} />
          <Route path="/doctors" element={<DoctorsPage />} />
          <Route path="/goi-kham" element={<PackagesPage />} />
          <Route path="/packages" element={<PackagesPage />} />
          <Route path="/tin-tuc" element={<NewsPage />} />
          <Route path="/news" element={<NewsPage />} />
          <Route path="/huong-dan" element={<GuidePage />} />
          <Route path="/guide" element={<GuidePage />} />
          <Route path="/kiosk" element={<KioskPage />} />
          <Route path="/kiosk-cap-stt" element={<KioskPage />} />

          {/* 404 Trang không tìm thấy */}
          <Route path="/404" element={<NotFoundPage />} />

          {/* Protected Routes dành cho Quản trị viên & 7 Vai trò nhân sự */}
          <Route
            path="/*"
            element={
              !user ? (
                <NotFoundPage />
              ) : !isStaffOrAdmin ? (
                <NotFoundPage />
              ) : (
                <MainLayout>
                  <Suspense fallback={<RouteLoadingFallback />}>
                    <Routes>
                      <Route path="/" element={<Navigate to="/dashboard" replace />} />
                      <Route path="/dashboard" element={<DashboardPage />} />

                      {/* Tiếp nhận & Cấp số: Admin, Nhân viên tiếp nhận, Nhân viên sàng lọc bệnh, Y tế */}
                      <Route
                        path="/reception"
                        element={isAdmin || isReceptionist || isTriage || isNurse ? <ReceptionPage /> : <Navigate to="/dashboard" replace />}
                      />
                      <Route
                        path="/appointments"
                        element={isAdmin || isDoctor || isReceptionist || isTriage || isNurse || isCashier ? <AppointmentsPage /> : <Navigate to="/dashboard" replace />}
                      />
                      <Route
                        path="/booking"
                        element={isAdmin || isReceptionist || isTriage ? <PatientBookingPage /> : <Navigate to="/dashboard" replace />}
                      />
                      <Route
                        path="/patients"
                        element={isAdmin || isDoctor || isReceptionist || isTriage || isPharmacy || isNurse || isCashier ? <PatientsPage /> : <Navigate to="/dashboard" replace />}
                      />

                      {/* Lâm sàng & Chẩn đoán: Admin, Bác sĩ, Y tế */}
                      <Route
                        path="/examinations"
                        element={isAdmin || isDoctor || isNurse ? <ExaminationsPage /> : <Navigate to="/dashboard" replace />}
                      />
                      <Route
                        path="/cls-pacs"
                        element={isAdmin || isDoctor || isNurse ? <ExaminationsPage /> : <Navigate to="/dashboard" replace />}
                      />
                      <Route
                        path="/emr"
                        element={isAdmin || isDoctor || isNurse ? <MedicalRecordsPage /> : <Navigate to="/dashboard" replace />}
                      />
                      <Route
                        path="/ai-assistant"
                        element={
                          isAdmin || isDoctor || isNurse || isTriage || isPharmacy ? (
                            <AIAssistantPage />
                          ) : (
                            <Navigate to="/dashboard" replace />
                          )
                        }
                      />

                      {/* Dược & Nhà thuốc BV: Admin, Nhà thuốc, Bác sĩ, Y tế */}
                      <Route
                        path="/pharmacy"
                        element={isAdmin || isPharmacy || isDoctor || isNurse ? <PharmacyPage /> : <Navigate to="/dashboard" replace />}
                      />

                      {/* Tài chính & Viện phí: Admin, Thu ngân, Nhân viên tiếp nhận */}
                      <Route
                        path="/billing"
                        element={isAdmin || isCashier || isReceptionist ? <BillingPage /> : <Navigate to="/dashboard" replace />}
                      />
                      <Route
                        path="/insurance"
                        element={isAdmin || isCashier || isReceptionist ? <BillingPage /> : <Navigate to="/dashboard" replace />}
                      />

                      {/* Quản trị & Cấu hình: CHỈ DÀNH CHO ADMIN */}
                      <Route
                        path="/accounts"
                        element={isAdmin ? <AccountsPage /> : <Navigate to="/dashboard" replace />}
                      />
                      <Route
                        path="/catalogs"
                        element={isAdmin ? <CatalogsPage /> : <Navigate to="/dashboard" replace />}
                      />
                      <Route
                        path="/audit-logs"
                        element={isAdmin ? <AuditLogPage /> : <Navigate to="/dashboard" replace />}
                      />

                      {/* Thống kê & Báo cáo BI: Admin, Bác sĩ, Thu ngân */}
                      <Route
                        path="/reports"
                        element={isAdmin || isDoctor || isCashier ? <ReportsPage /> : <Navigate to="/dashboard" replace />}
                      />
                      <Route path="/profile" element={<ProfilePage />} />
                      <Route path="*" element={<NotFoundPage />} />
                    </Routes>
                  </Suspense>
                </MainLayout>
              )
            }
          />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
};
