import React, { useState, useEffect } from 'react';
import { Layout, Menu, Avatar, Dropdown, Typography, Badge, Button, Input, Popover, List, Tag, Tooltip, Progress } from 'antd';
import {
  DashboardOutlined,
  UserOutlined,
  SolutionOutlined,
  MedicineBoxOutlined,
  FileTextOutlined,
  DollarOutlined,
  RobotOutlined,
  AppstoreOutlined,
  AuditOutlined,
  BarChartOutlined,
  BellOutlined,
  LogoutOutlined,
  SearchOutlined,
  MenuUnfoldOutlined,
  MenuFoldOutlined,
  ScheduleOutlined,
  CalendarOutlined,
  SunOutlined,
  MoonOutlined,
  InfoCircleOutlined,
  ApiOutlined,
  DisconnectOutlined,
  ApartmentOutlined,
  ExperimentOutlined,
  SafetyCertificateOutlined,
  GlobalOutlined,
  CrownOutlined,
  ScanOutlined,
} from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';
import { useThemeStore } from '../store/useThemeStore';
import { isStrictMode, setStrictMode } from '../utils/modeHelper';
import { showToast } from '../utils/sweetAlert';
import { resolveRoleFlags } from '../utils/rbac';
import api from '../services/api';
import { queueService } from '../services/queueService';
import { appointmentService } from '../services/appointmentService';
import { examinationService } from '../services/examinationService';
import { AIChatDrawer } from '../components/AIChatDrawer';

const { Header, Sider, Content } = Layout;
const { Text, Title } = Typography;

interface MainLayoutProps {
  children: React.ReactNode;
}

export const MainLayout: React.FC<MainLayoutProps> = ({ children }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [isGatewayOnline, setIsGatewayOnline] = useState<boolean | null>(null);
  const [strictMode, setStrictModeState] = useState<boolean>(isStrictMode());
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);
  const [badgeCounts, setBadgeCounts] = useState({ queue: 20, appointments: 12, exams: 28, emrSigned: 20, cls: 22 });

  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuthStore();
  const { isDarkMode, toggleTheme } = useThemeStore();

  useEffect(() => {
    const syncBadges = async () => {
      try {
        const [qRes, aRes, eRes] = await Promise.all([
          queueService.getTodayQueue().catch(() => []),
          appointmentService.getAppointments().catch(() => []),
          examinationService.getExaminations().catch(() => []),
        ]);
        const todayQueueCnt = Array.isArray(qRes) ? qRes.length : 0;
        const pendingAptCnt = Array.isArray(aRes)
          ? aRes.filter((a) => a.status === 'Pending' || a.status === 'Confirmed').length
          : 0;
        const examCnt = Array.isArray(eRes) ? eRes.length : 0;
        const signedCnt = Array.isArray(eRes) ? eRes.filter((e) => e.isDigitallySigned).length : 0;
        const clsCnt = Array.isArray(eRes)
          ? eRes.reduce((s, e) => s + (e.serviceOrderDetails?.length || 0), 0)
          : 0;

        setBadgeCounts({
          queue: todayQueueCnt,
          appointments: pendingAptCnt,
          exams: examCnt,
          emrSigned: signedCnt,
          cls: clsCnt,
        });
      } catch {
        // Ignore silent badge refresh error
      }
    };
    syncBadges();
    const t = setInterval(syncBadges, 20000);
    return () => clearInterval(t);
  }, [location.pathname]);

  useEffect(() => {
    const checkGatewayHealth = async () => {
      try {
        const res = await api.get('/health', { timeout: 2500 });
        if (res.status === 200) {
          setIsGatewayOnline(true);
          return;
        }
      } catch (err: any) {
        // Nếu Gateway phản hồi bất kỳ mã HTTP nào (200, 401, 403, 404), nghĩa là Docker Gateway đang ONLINE
        if (err?.response && [200, 401, 403, 404].includes(err.response.status)) {
          setIsGatewayOnline(true);
          return;
        }
      }

      // Endpoint kiểm tra số điện thoại công khai (không cần token JWT)
      try {
        await api.get('/auth/check-phone?phoneNumber=0900000001', { timeout: 2500 });
        setIsGatewayOnline(true);
      } catch (err: any) {
        if (err?.response) {
          setIsGatewayOnline(true);
        } else {
          setIsGatewayOnline(false);
        }
      }
    };

    checkGatewayHealth();
    const interval = setInterval(checkGatewayHealth, 8000);
    return () => clearInterval(interval);
  }, []);

  const handleToggleStrictMode = () => {
    const next = !strictMode;
    setStrictMode(next);
    setStrictModeState(next);
    if (next) {
      showToast('Đã bật Chế độ Kết nối Thực (Strict API). Khi tắt Docker, Web sẽ ngắt tải và hiển thị lỗi kết nối!', 'warning');
    } else {
      showToast('Đã kích hoạt Chế độ Dự phòng Ngoại tuyến (Offline High-Availability).', 'info');
    }
  };

  const [notifications, setNotifications] = useState([
    {
      id: 1,
      title: 'Lịch hẹn đặt mới từ Mobile App',
      description: 'Bệnh nhân Nguyễn Văn An (BN2026000002) vừa xác nhận tái khám Khoa Nội lúc 08:00 hôm nay',
      time: '5 phút trước',
      type: 'appointment',
      read: false,
    },
    {
      id: 2,
      title: 'Đã có kết quả Xét nghiệm Acid Uric & HbA1c',
      description: 'Bệnh nhân BN2026000023 & BN2026000011 đã hoàn tất CLS và đồng bộ vào EMR',
      time: '12 phút trước',
      type: 'lab',
      read: false,
    },
    {
      id: 3,
      title: 'Bệnh nhân Cấp cứu Ưu tiên ESI 1-2',
      description: 'Tiếp nhận bệnh nhân ưu tiên khẩn tại Khoa Cấp Cứu & Hồi Sức (#108, #109)',
      time: '18 phút trước',
      type: 'emergency',
      read: false,
    },
  ]);

  const markAllAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const notificationContent = (
    <div style={{ width: 340 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <Text strong style={{ fontSize: 14 }}>Thông báo mới nhất ({notifications.filter((n) => !n.read).length})</Text>
        <Button type="link" size="small" onClick={markAllAsRead} style={{ padding: 0 }}>
          Đánh dấu đã đọc
        </Button>
      </div>
      <List
        dataSource={notifications}
        renderItem={(item) => (
          <List.Item
            style={{
              padding: '8px 4px',
              cursor: 'pointer',
              opacity: item.read ? 0.6 : 1,
              borderRadius: 8,
              marginBottom: 4,
            }}
            onClick={() => {
              if (item.type === 'appointment') navigate('/appointments');
              setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
            }}
          >
            <List.Item.Meta
              avatar={
                <Avatar
                  style={{
                    backgroundColor:
                      item.type === 'emergency'
                        ? '#f43f5e'
                        : item.type === 'appointment'
                        ? '#0284c7'
                        : '#10b981',
                  }}
                  icon={item.type === 'emergency' ? <InfoCircleOutlined /> : item.type === 'appointment' ? <CalendarOutlined /> : <MedicineBoxOutlined />}
                />
              }
              title={
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Text strong style={{ fontSize: 13 }}>{item.title}</Text>
                  <Text type="secondary" style={{ fontSize: 10 }}>{item.time}</Text>
                </div>
              }
              description={<Text style={{ fontSize: 12, display: 'block' }}>{item.description}</Text>}
            />
          </List.Item>
        )}
      />
    </div>
  );

  const {
    isAdmin,
    isDoctor,
    isReceptionist,
    isTriage,
    isPharmacy,
    isNurse,
    isCashier,
  } = resolveRoleFlags(user?.vaiTro);
  const isClinicalTeam = isAdmin || isDoctor || isNurse || isTriage || isPharmacy;

  // Phân quyền danh mục Menu theo đúng 7 Vai trò (RBAC):
  // 1. Admin: Toàn quyền truy cập mọi tính năng
  // 2. Bác sĩ: SOAP, EMR, CLS, Tra cứu thuốc, AI Y tế, Bệnh nhân, Lịch hẹn, Báo cáo
  // 3. Nhân viên tiếp nhận: Tiếp đón & Cấp số, Lịch hẹn, Portal Đặt khám, Bệnh nhân, Thu viện phí, Giám định BHYT
  // 4. Nhân viên sàng lọc bệnh: Tiếp đón, Phân luồng STT, Lịch hẹn, Bệnh nhân
  // 5. Nhà thuốc: Dược & Kho thuốc BV, Bệnh nhân
  // 6. Y tế: Tiếp đón, Lịch hẹn, Hỗ trợ khám SOAP, EMR, Thực hiện CLS, Bệnh nhân
  // 7. Thu ngân: Quản lý Viện phí (Tiền mặt / VietQR), Giám định BHYT 79a, Báo cáo tài chính, Bệnh nhân
  const rawMenuGroups = [
    {
      type: 'group' as const,
      label: collapsed ? null : 'TIẾP ĐÓN & ĐIỀU PHỐI',
      children: [
        {
          key: '/dashboard',
          icon: <DashboardOutlined style={{ fontSize: 17 }} />,
          label: 'Tổng quan (Dashboard)',
          allowed: true,
        },
        {
          key: '/reception',
          icon: <ScheduleOutlined style={{ fontSize: 17 }} />,
          label: (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Tiếp nhận & Cấp số</span>
              <span className="sidebar-badge">{badgeCounts.queue}</span>
            </div>
          ),
          allowed: isAdmin || isReceptionist || isTriage || isNurse,
        },
        {
          key: '/kiosk',
          icon: <ScanOutlined style={{ fontSize: 17, color: '#0284c7' }} />,
          label: (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, minWidth: 0, width: '100%' }}>
              <span style={{ fontWeight: 600, color: '#0369a1', overflow: 'hidden', textOverflow: 'ellipsis' }}>Kiosk Quét QR (Sảnh A)</span>
              <span className="sidebar-badge" style={{ backgroundColor: '#e0f2fe', color: '#0369a1', flexShrink: 0 }}>Kiosk</span>
            </div>
          ),
          allowed: isAdmin || isReceptionist || isTriage,
        },
        {
          key: '/appointments',
          icon: <CalendarOutlined style={{ fontSize: 17 }} />,
          label: (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Lịch hẹn & Khung giờ</span>
              <span className="sidebar-badge">{badgeCounts.appointments} chờ</span>
            </div>
          ),
          allowed: isAdmin || isDoctor || isReceptionist || isTriage || isNurse || isCashier,
        },
        {
          key: '/booking',
          icon: <GlobalOutlined style={{ fontSize: 17, color: '#0284c7' }} />,
          label: (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600, color: '#0284c7' }}>Web Đặt Khám (Portal)</span>
              <span className="sidebar-badge" style={{ backgroundColor: '#e0f2fe', color: '#0369a1' }}>24/7</span>
            </div>
          ),
          allowed: isAdmin || isReceptionist || isTriage,
        },
        {
          key: '/patients',
          icon: <UserOutlined style={{ fontSize: 17 }} />,
          label: 'Quản lý Bệnh nhân',
          allowed: isAdmin || isDoctor || isReceptionist || isTriage || isPharmacy || isNurse || isCashier,
        },
      ],
    },
    {
      type: 'group' as const,
      label: collapsed ? null : 'KHÁM BỆNH & LÂM SÀNG',
      children: [
        {
          key: '/examinations',
          icon: <MedicineBoxOutlined style={{ fontSize: 17 }} />,
          label: (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Khám bệnh (SOAP)</span>
              <span className="sidebar-badge">{badgeCounts.exams} ca</span>
            </div>
          ),
          allowed: isAdmin || isDoctor || isNurse,
        },
        {
          key: '/emr',
          icon: <FileTextOutlined style={{ fontSize: 17 }} />,
          label: (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Hồ sơ bệnh án (EMR)</span>
              <span className="sidebar-badge">{badgeCounts.emrSigned} ký</span>
            </div>
          ),
          allowed: isAdmin || isDoctor || isNurse,
        },
        {
          key: '/cls-pacs',
          icon: <ExperimentOutlined style={{ fontSize: 17 }} />,
          label: (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Cận lâm sàng (CLS)</span>
              <span className="sidebar-badge">{badgeCounts.cls}</span>
            </div>
          ),
          allowed: isAdmin || isDoctor || isNurse,
        },
        {
          key: '/pharmacy',
          icon: <MedicineBoxOutlined style={{ fontSize: 17 }} />,
          label: 'Dược & Nhà thuốc BV',
          allowed: isAdmin || isPharmacy || isDoctor || isNurse,
        },
      ],
    },
    {
      type: 'group' as const,
      label: collapsed ? null : 'TÀI CHÍNH & BHYT',
      children: [
        {
          key: '/billing',
          icon: <DollarOutlined style={{ fontSize: 17 }} />,
          label: (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Quản lý Viện phí</span>
              <span className="sidebar-badge">VietQR</span>
            </div>
          ),
          allowed: isAdmin || isCashier || isReceptionist,
        },
        {
          key: '/insurance',
          icon: <SafetyCertificateOutlined style={{ fontSize: 17 }} />,
          label: 'Giám định BHYT 79a',
          allowed: isAdmin || isCashier || isReceptionist,
        },
      ],
    },
    {
      type: 'group' as const,
      label: collapsed ? null : 'TRÍ TUỆ NHÂN TẠO Y TẾ',
      children: [
        {
          key: '/ai-assistant',
          icon: <RobotOutlined style={{ fontSize: 17 }} />,
          label: (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Trợ lý AI Y tế</span>
              <span className="sidebar-badge">AI 2.0</span>
            </div>
          ),
          allowed: isClinicalTeam,
        },
      ],
    },
    {
      type: 'group' as const,
      label: collapsed ? null : 'QUẢN TRỊ & BÁO CÁO',
      children: [
        {
          key: '/accounts',
          icon: <CrownOutlined style={{ fontSize: 17, color: '#7c3aed' }} />,
          label: (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600 }}>Quản lý Tài khoản</span>
              <span className="sidebar-badge" style={{ backgroundColor: '#f3e8ff', color: '#7c3aed' }}>
                Admin
              </span>
            </div>
          ),
          allowed: isAdmin,
        },
        {
          key: '/catalogs',
          icon: <AppstoreOutlined style={{ fontSize: 17 }} />,
          label: 'Danh mục Hệ thống',
          allowed: isAdmin,
        },
        {
          key: '/reports',
          icon: <BarChartOutlined style={{ fontSize: 17 }} />,
          label: 'Thống kê & Báo cáo BI',
          allowed: isAdmin || isDoctor || isCashier,
        },
        {
          key: '/audit-logs',
          icon: <AuditOutlined style={{ fontSize: 17 }} />,
          label: 'Nhật ký & Kiểm toán',
          allowed: isAdmin,
        },
      ],
    },
  ];

  // Chỉ hiển thị các nhóm và menu item mà vai trò hiện tại được phép
  const menuItems = rawMenuGroups
    .map((group) => ({
      ...group,
      children: group.children.filter((item) => item.allowed),
    }))
    .filter((group) => group.children.length > 0);

  const userMenuItems = [
    {
      key: 'profile',
      label: 'Hồ sơ cá nhân & Ca trực',
      icon: <SolutionOutlined />,
      onClick: () => navigate('/profile'),
    },
    {
      type: 'divider' as const,
    },
    {
      key: 'logout',
      label: 'Đăng xuất hệ thống',
      icon: <LogoutOutlined />,
      danger: true,
      onClick: () => {
        logout();
        navigate('/login');
      },
    },
  ];

  return (
    <Layout style={{ minHeight: '100vh', background: isDarkMode ? '#0f172a' : '#f8fafc' }}>
      <Sider
        trigger={null}
        collapsible
        collapsed={collapsed}
        width={280}
        className="medical-sidebar"
        style={{
          background: isDarkMode ? '#0f172a' : '#ffffff',
          borderRight: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0',
          boxShadow: isDarkMode ? '4px 0 20px rgba(0, 0, 0, 0.25)' : '2px 0 12px rgba(15, 23, 42, 0.03)',
          zIndex: 10,
        }}
      >
        {/* Brand Header */}
        <div
          style={{
            height: 70,
            flexShrink: 0,
            position: 'sticky',
            top: 0,
            zIndex: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            padding: collapsed ? '0' : '0 18px',
            background: isDarkMode ? '#1e293b' : '#ffffff',
            borderBottom: isDarkMode ? '1px solid #334155' : '1px solid #f1f5f9',
            boxShadow: isDarkMode ? '0 2px 8px rgba(0, 0, 0, 0.2)' : '0 1px 3px rgba(15, 23, 42, 0.03)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img
              src="/logo_icon.png"
              alt="D-Medical AI"
              style={{
                width: 36,
                height: 36,
                objectFit: 'contain',
                filter: 'drop-shadow(0 2px 6px rgba(2, 132, 199, 0.2))',
              }}
            />
            {!collapsed && (
              <div>
                <Title level={4} style={{ color: isDarkMode ? '#f8fafc' : '#0f172a', margin: 0, lineHeight: 1.2, fontWeight: 800, fontSize: 16 }}>
                  D-MEDICAL <span style={{ color: '#0284c7' }}>AI</span>
                </Title>
                <Text style={{ color: isDarkMode ? '#94a3b8' : '#64748b', fontSize: 10.5, letterSpacing: '0.4px', fontWeight: 600 }}>
                  BỆNH VIỆN ĐA KHOA
                </Text>
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Middle Area: Full Menu & Shift Widget */}
        <div
          style={{
            flex: '1 0 auto',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <Menu
            theme={isDarkMode ? 'dark' : 'light'}
            mode="inline"
            selectedKeys={[location.pathname]}
            items={menuItems}
            onClick={({ key }) => {
              navigate(key);
            }}
            style={{
              marginTop: 6,
              background: 'transparent',
              padding: '0 4px',
              fontSize: 13.5,
              fontWeight: 500,
              borderInlineEnd: 'none',
            }}
          />

          {/* Role-Aware Shift Widget (Sky Medical Theme, no hardcoded clinical info for non-clinical roles) */}
          {!collapsed && (
            <div
              style={{
                margin: '14px 10px 18px 10px',
                padding: '14px 14px',
                borderRadius: 14,
                background: isDarkMode ? '#1e293b' : '#f0f9ff',
                border: isDarkMode ? '1px solid #334155' : '1px solid #bae6fd',
                boxShadow: '0 4px 14px rgba(2, 132, 199, 0.08)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.3px', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <ApartmentOutlined /> Ca trực Hiện tại
                </span>
                <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: isDarkMode ? '#0c4a6e' : '#e0f2fe', color: '#0369a1', fontWeight: 700, border: '1px solid #bae6fd' }}>
                  07:00 - 15:30
                </span>
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: isDarkMode ? '#f8fafc' : '#0f172a', marginBottom: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.chuyenKhoa ||
                  (isAdmin
                    ? 'Ban Quản trị Bệnh viện'
                    : isCashier
                      ? 'Quầy Thu Ngân & Viện Phí'
                      : isReceptionist
                        ? 'Quầy Tiếp Nhận Bệnh Nhân'
                        : isTriage
                          ? 'Bàn Sàng Lọc Phân Luồng'
                          : isPharmacy
                            ? 'Kho Dược & Nhà Thuốc BV'
                            : isNurse
                              ? 'Điều dưỡng & Cận Lâm Sàng'
                              : 'Khoa Nội Tổng Hợp')}
              </div>
              <div style={{ fontSize: 11, color: isDarkMode ? '#94a3b8' : '#334155', marginBottom: isClinicalTeam ? 8 : 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.hoTen || 'Nhân sự Bệnh viện'}
              </div>
              {isClinicalTeam && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                    <span style={{ color: isDarkMode ? '#cbd5e1' : '#64748b', fontWeight: 500 }}>Công suất giường</span>
                    <strong style={{ color: '#0284c7' }}>428/480 (89%)</strong>
                  </div>
                  <Progress percent={89} strokeColor="#0284c7" size="small" showInfo={false} />
                </>
              )}
            </div>
          )}
        </div>

        {/* Pinned Bottom Telemetry & Status */}
        <div
          style={{
            flexShrink: 0,
            marginTop: 'auto',
            position: 'sticky',
            bottom: 0,
            zIndex: 20,
            padding: collapsed ? '12px 8px' : '12px 16px',
            borderTop: isDarkMode ? '1px solid #334155' : '1px solid #bae6fd',
            background: isDarkMode ? '#1e293b' : '#f8fafc',
            boxShadow: '0 -2px 10px rgba(0, 0, 0, 0.03)',
          }}
        >
          {collapsed ? (
            <div style={{ textAlign: 'center' }}>
              <Tooltip title={isGatewayOnline ? "Gateway 5000: Online" : "Gateway: Offline"} placement="right">
                <span
                  className="status-dot-pulse"
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    backgroundColor: isGatewayOnline ? '#10b981' : '#f43f5e',
                    display: 'inline-block',
                  }}
                />
              </Tooltip>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span
                    className="status-dot-pulse"
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: isGatewayOnline ? '#10b981' : '#f43f5e',
                      display: 'inline-block',
                    }}
                  />
                  <Text style={{ color: isDarkMode ? '#f8fafc' : '#0369a1', fontSize: 12, fontWeight: 700 }}>
                    Hệ thống Sẵn sàng
                  </Text>
                </div>
                <Tag
                  color={isGatewayOnline ? 'green' : 'error'}
                  style={{ margin: 0, fontSize: 10, padding: '0 6px', borderRadius: 6, fontWeight: 600 }}
                >
                  {isGatewayOnline ? 'Gateway: 5000' : 'Offline'}
                </Tag>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: isDarkMode ? '#94a3b8' : '#64748b' }}>
                <span>D-Medical AI Enterprise</span>
                <span>v2026.4</span>
              </div>
            </div>
          )}
        </div>
      </Sider>

      <Layout style={{ minWidth: 0, overflowX: 'hidden' }}>
        {/* Top Header */}
        <Header
          style={{
            padding: '0 16px',
            background: isDarkMode ? '#1e293b' : '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: isDarkMode ? '0 1px 4px rgba(0,0,0,0.3)' : '0 2px 10px rgba(2, 132, 199, 0.04)',
            zIndex: 9,
            minHeight: 60,
            height: 'auto',
            borderBottom: isDarkMode ? '1px solid #334155' : '1px solid #e0f2fe',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: '1 1 240px', minWidth: 0, maxWidth: 480 }}>
            <Button
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined style={{ fontSize: 18 }} /> : <MenuFoldOutlined style={{ fontSize: 18 }} />}
              onClick={() => setCollapsed(!collapsed)}
              style={{ color: isDarkMode ? '#cbd5e1' : '#475569', flexShrink: 0 }}
            />
            <Input
              placeholder="Tìm nhanh Bệnh nhân, Mã BN, CCCD, Mã EMR..."
              prefix={<SearchOutlined style={{ color: '#0284c7' }} />}
              style={{
                width: '100%',
                maxWidth: 440,
                minWidth: 140,
                borderRadius: 20,
                background: isDarkMode ? '#0f172a' : '#f8fafc',
                border: isDarkMode ? '1px solid #334155' : '1px solid #bae6fd',
                color: isDarkMode ? '#f8fafc' : '#0f172a',
                padding: '6px 14px',
                fontSize: 12.5,
              }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
            {/* Docker Gateway Live Health Tag — Chỉ Admin được bật/tắt Strict/Mock */}
            <Tooltip
              title={
                <div>
                  <div><b>Trạng thái Backend Microservices:</b></div>
                  <div>Cổng Gateway Port 5000: {isGatewayOnline ? '🟢 Hoạt động (Online)' : '🔴 Mất kết nối'}</div>
                  {isAdmin ? (
                    <div style={{ marginTop: 6, fontSize: 11, color: '#94a3b8' }}>Bấm để bật/tắt Chế độ Kiểm thử (Strict / Mock).</div>
                  ) : (
                    <div style={{ marginTop: 6, fontSize: 11, color: '#94a3b8' }}>Chỉ Quản trị viên (Admin) mới được chuyển chế độ API.</div>
                  )}
                </div>
              }
            >
              <Tag
                color={isGatewayOnline === true ? 'success' : isGatewayOnline === false ? 'error' : 'processing'}
                icon={isGatewayOnline ? <ApiOutlined /> : <DisconnectOutlined />}
                onClick={isAdmin ? handleToggleStrictMode : undefined}
                style={{
                  padding: '3px 8px',
                  borderRadius: 8,
                  cursor: isAdmin ? 'pointer' : 'default',
                  fontWeight: 600,
                  fontSize: 11.5,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                  margin: 0,
                  boxShadow: '0 2px 6px rgba(0,0,0,0.05)',
                }}
              >
                {isGatewayOnline === true
                  ? 'Gateway'
                  : isGatewayOnline === false
                  ? 'Gateway Off'
                  : 'Gateway...'}
                {isAdmin && (
                  <Tag color={strictMode ? 'orange' : 'default'} style={{ margin: '0 0 0 3px', fontSize: 9.5, padding: '0 3px', borderRadius: 4 }}>
                    {strictMode ? 'Strict' : 'Mock'}
                  </Tag>
                )}
              </Tag>
            </Tooltip>

            {/* Quick Link to Smart Kiosk — Chỉ Tiếp đón/Sàng lọc/Admin */}
            {(isAdmin || isReceptionist || isTriage) && (
              <Tooltip title="Mở Màn hình Kiosk Tự Phục Vụ (Quét QR cấp STT)">
                <Button
                  icon={<ScanOutlined style={{ color: '#0369a1', fontSize: 13 }} />}
                  style={{
                    backgroundColor: '#f0f9ff',
                    borderColor: '#bae6fd',
                    color: '#0369a1',
                    borderRadius: 8,
                    fontWeight: 600,
                    fontSize: 11.5,
                    height: 32,
                    padding: '0 10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                  onClick={() => window.open('/kiosk', '_blank')}
                >
                  Kiosk STT
                </Button>
              </Tooltip>
            )}

            {/* Quick Link to Web Booking Portal — Chỉ Tiếp đón/Sàng lọc/Admin */}
            {(isAdmin || isReceptionist || isTriage) && (
              <Tooltip title="Mở Cổng Đặt Khám Bệnh Trực Tuyến 24/7">
                <Button
                  type="primary"
                  icon={<GlobalOutlined style={{ fontSize: 13 }} />}
                  style={{
                    backgroundColor: '#0284c7',
                    borderColor: '#0284c7',
                    borderRadius: 8,
                    fontWeight: 600,
                    fontSize: 11.5,
                    height: 32,
                    padding: '0 10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                  onClick={() => window.open('/booking', '_blank')}
                >
                  Đặt Khám
                </Button>
              </Tooltip>
            )}

            {/* Theme Toggle Button */}
            <Button
              type="text"
              shape="circle"
              icon={isDarkMode ? <SunOutlined style={{ fontSize: 16, color: '#f59e0b' }} /> : <MoonOutlined style={{ fontSize: 16, color: '#0284c7' }} />}
              onClick={toggleTheme}
              style={{
                background: isDarkMode ? '#0f172a' : '#f8fafc',
                border: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0',
                width: 32,
                height: 32,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              title={isDarkMode ? 'Chuyển sang Chế độ Sáng' : 'Chuyển sang Chế độ Tối'}
            />

            <Popover content={notificationContent} title="Thông báo Y tế" trigger="click" placement="bottomRight">
              <Badge count={notifications.filter((n) => !n.read).length} offset={[-2, 4]} color="#0284c7">
                <Button
                  type="text"
                  shape="circle"
                  icon={<BellOutlined style={{ fontSize: 16, color: isDarkMode ? '#cbd5e1' : '#475569' }} />}
                  style={{
                    background: isDarkMode ? '#0f172a' : '#f8fafc',
                    border: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0',
                    width: 32,
                    height: 32,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                />
              </Badge>
            </Popover>

            {/* Doctor Profile Dropdown (Clean, seamless background without color deviation) */}
            <Dropdown menu={{ items: userMenuItems }} placement="bottomRight" arrow>
              <div
                style={{
                  cursor: 'pointer',
                  padding: '3px 6px',
                  borderRadius: 8,
                  background: 'transparent',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  maxWidth: 155,
                  transition: 'all 0.2s ease',
                }}
                className="hover:bg-slate-100 dark:hover:bg-slate-800/70"
              >
                <Avatar
                  size={34}
                  src={user?.avatarUrl}
                  icon={<UserOutlined />}
                  style={{
                    background: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)',
                    border: isDarkMode ? '2px solid #334155' : '2px solid #e2e8f0',
                    flexShrink: 0,
                  }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 1, textAlign: 'left', minWidth: 0, overflow: 'hidden' }}>
                  <Text strong style={{ fontSize: 12.5, color: isDarkMode ? '#f8fafc' : '#0f172a', lineHeight: 1.2, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }}>
                    {(!user?.hoTen || user.hoTen === 'Bệnh nhân' || user.hoTen.includes('nh\uFFFD') || user.hoTen.includes('?'))
                      ? (isAdmin
                          ? 'Quản trị viên (Admin)'
                          : isDoctor
                            ? 'Bác sĩ lâm sàng'
                            : isReceptionist
                              ? 'Nhân viên tiếp nhận'
                              : isTriage
                                ? 'Nhân viên sàng lọc y tế'
                                : isPharmacy
                                  ? 'Nhà thuốc'
                                  : isNurse
                                    ? 'Nhân viên Y tế'
                                    : isCashier
                                      ? 'Thu ngân'
                                      : 'Bệnh nhân')
                      : user.hoTen
                    }
                  </Text>
                  <Text style={{ fontSize: 10.5, color: isDarkMode ? '#94a3b8' : '#64748b', lineHeight: 1.15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }}>
                    {user?.chucDanh
                      ? user.chucDanh
                      : isAdmin
                        ? 'Quản trị viên (Admin)'
                        : isDoctor
                          ? 'Bác sĩ lâm sàng'
                          : isReceptionist
                            ? 'Nhân viên tiếp nhận'
                            : isTriage
                              ? 'Nhân viên sàng lọc y tế'
                              : isPharmacy
                                ? 'Nhà thuốc'
                                : isNurse
                                  ? 'Nhân viên Y tế'
                                  : isCashier
                                    ? 'Thu ngân'
                                    : 'Bệnh nhân'
                    }
                  </Text>
                </div>
              </div>
            </Dropdown>
          </div>
        </Header>

        {/* Main Content View Container */}
        <Content
          style={{
            margin: '20px 20px',
            minHeight: 280,
            minWidth: 0,
            maxWidth: '100%',
            overflowX: 'hidden',
          }}
        >
          <div key={location.pathname} className="page-transition" style={{ minWidth: 0, maxWidth: '100%' }}>
            {children}
          </div>
        </Content>

        {/* Floating Action Button (FAB) & Clinical AI Drawer — Chỉ hiển thị cho Đội ngũ Y tế (RBAC) */}
        {isClinicalTeam && (
          <>
            <div style={{ position: 'fixed', bottom: 28, right: 28, zIndex: 999 }}>
              <Tooltip title="Trợ lý AI Y tế Lâm sàng (Dành cho Đội ngũ Y tế)" placement="left">
                <div
                  onClick={() => setIsAiDrawerOpen(true)}
                  className="medical-ai-pulse"
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: '50%',
                    background: '#ffffff',
                    border: '2.5px solid #0284c7',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    transition: 'transform 0.2s ease',
                    boxShadow: '0 4px 14px rgba(2, 132, 199, 0.35)',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'translateY(-3px) scale(1.06)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'translateY(0) scale(1)';
                  }}
                >
                  <img
                    src="/ai_doctor.png"
                    alt="AI Chatbot Y tế"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      borderRadius: '50%',
                    }}
                  />
                  <span
                    className="status-dot-pulse"
                    style={{
                      position: 'absolute',
                      bottom: 2,
                      right: 2,
                      width: 13,
                      height: 13,
                      borderRadius: '50%',
                      backgroundColor: '#10b981',
                      border: '2px solid #ffffff',
                    }}
                  />
                </div>
              </Tooltip>
            </div>

            {/* Floating AI Chat Drawer */}
            <AIChatDrawer open={isAiDrawerOpen} onClose={() => setIsAiDrawerOpen(false)} />
          </>
        )}
      </Layout>
    </Layout>
  );
};
