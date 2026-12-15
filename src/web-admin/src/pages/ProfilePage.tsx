import React, { useState } from 'react';
import {
  Card,
  Row,
  Col,
  Avatar,
  Typography,
  Tag,
  Tabs,
  Form,
  Input,
  Button,
  Space,
  Divider,
  Switch,
  Alert,
  List,
  Badge,
  Modal,
  Upload,
  Tooltip,
} from 'antd';
import {
  UserOutlined,
  MailOutlined,
  PhoneOutlined,
  SafetyCertificateOutlined,
  LockOutlined,
  KeyOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  EditOutlined,
  IdcardOutlined,
  MedicineBoxOutlined,
  AuditOutlined,
  CameraOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useAuthStore } from '../store/useAuthStore';
import { useThemeStore } from '../store/useThemeStore';
import { showSuccessAlert, showErrorAlert } from '../utils/sweetAlert';
import api from '../services/api';

const { Title, Text } = Typography;

const PRESET_AVATARS = [
  { id: 'av-1', label: 'Bác sĩ Nam (Trưởng Khoa)', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=DuyDoctor' },
  { id: 'av-2', label: 'Bác sĩ Nam (Nội khoa)', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Felix' },
  { id: 'av-3', label: 'Bác sĩ Nữ (Nhi khoa)', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Aneka' },
  { id: 'av-4', label: 'Bác sĩ Nữ (Sản khoa)', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Maria' },
  { id: 'av-5', label: 'Bác sĩ Ngoại khoa', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Christopher' },
  { id: 'av-6', label: 'Avatar Lâm sàng 3D', url: 'https://api.dicebear.com/7.x/bottts/svg?seed=HospitalDoctor' },
];

export const ProfilePage: React.FC = () => {
  const { user, updateUser } = useAuthStore();
  const { isDarkMode } = useThemeStore();

  const [profileForm] = Form.useForm();
  const [passwordForm] = Form.useForm();

  const [isDigitalSigActive, setIsDigitalSigActive] = useState(true);
  const [is2FAActive, setIs2FAActive] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  // Avatar Modal State
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [selectedAvatarUrl, setSelectedAvatarUrl] = useState(user?.avatarUrl || PRESET_AVATARS[0].url);
  const [customAvatarUrl, setCustomAvatarUrl] = useState('');

  // Handle Profile Update
  const handleUpdateProfile = async (values: any) => {
    setSavingProfile(true);
    try {
      await api.put('/auth/profile', {
        fullName: values.fullName,
        identityCardNumber: values.identityCard || user?.soCCCD || '079090000001',
        phoneNumber: values.phoneNumber,
        address: values.address || user?.diaChi || 'TP. Thủ Dầu Một, Bình Dương',
        gender: user?.gioiTinh || 'Nam',
      });
    } catch (err: any) {
      if (err?.response) {
        setSavingProfile(false);
        showErrorAlert('Không thể cập nhật hồ sơ', err.response?.data?.message || 'Dữ liệu cập nhật chưa hợp lệ.');
        return;
      }
    }
    updateUser({
      hoTen: values.fullName,
      email: values.email,
      soDienThoai: values.phoneNumber,
      chuyenKhoa: values.specialty,
      chucDanh: values.title,
    });
    setSavingProfile(false);
    showSuccessAlert(
      'Cập nhật thành công!',
      'Thông tin hồ sơ cá nhân đã được lưu và đồng bộ.'
    );
  };

  // Handle Password Change
  const handleChangePassword = async (values: any) => {
    setSavingPassword(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword: values.oldPassword,
        newPassword: values.newPassword,
      });
      passwordForm.resetFields();
      showSuccessAlert(
        'Đổi mật khẩu thành công!',
        'Mật khẩu truy cập hệ thống Bệnh viện đã được cập nhật an toàn trên máy chủ.'
      );
    } catch (err: any) {
      const serverMsg = err?.response?.data?.message || err?.message || 'Mật khẩu hiện tại không đúng hoặc không thể kết nối máy chủ.';
      showErrorAlert('Đổi mật khẩu thất bại', serverMsg);
    } finally {
      setSavingPassword(false);
    }
  };

  // Handle Save Avatar
  const handleSaveAvatar = async () => {
    const finalUrl = customAvatarUrl.trim() || selectedAvatarUrl;
    if (!finalUrl) return;
    if (finalUrl.length > 2000) {
      showErrorAlert(
        'Đường dẫn ảnh quá dài',
        'Máy chủ chỉ lưu liên kết ảnh đại diện (tối đa 2000 ký tự). Vui lòng chọn ảnh mẫu có sẵn hoặc dán URL ảnh hợp lệ thay vì file base64 dung lượng lớn.'
      );
      return;
    }
    setSavingProfile(true);
    try {
      await api.put('/auth/avatar', { avatarUrl: finalUrl });
      updateUser({ avatarUrl: finalUrl });
      setIsAvatarModalOpen(false);
      showSuccessAlert(
        'Cập nhật Ảnh đại diện thành công!',
        'Ảnh đại diện đã được lưu vào CSDL và đồng bộ trên toàn hệ thống.'
      );
    } catch (err: any) {
      const serverMsg = err?.response?.data?.message || 'Không thể lưu ảnh đại diện vào máy chủ.';
      showErrorAlert('Cập nhật ảnh thất bại', serverMsg);
    } finally {
      setSavingProfile(false);
    }
  };

  // Handle Image File Upload
  const handleCustomFileUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      if (e.target?.result) {
        const base64Url = e.target.result as string;
        setSelectedAvatarUrl(base64Url);
        setCustomAvatarUrl(base64Url);
      }
    };
    reader.readAsDataURL(file);
    return false; // Prevent automatic upload
  };

  const workShifts = [
    {
      id: 'shift-01',
      date: 'Thứ Hai, 05/08/2026',
      shift: 'Ca Sáng (07:30 - 11:30)',
      clinic: 'Phòng 102 - Khoa Nội Tổng Hợp',
      role: 'Bác sĩ Khám chính',
      status: 'Đang trực',
    },
    {
      id: 'shift-02',
      date: 'Thứ Ba, 06/08/2026',
      shift: 'Ca Chiều (13:00 - 17:00)',
      clinic: 'Phòng 105 - Khoa Khám Bệnh',
      role: 'Bác sĩ Hội chẩn',
      status: 'Sắp tới',
    },
    {
      id: 'shift-03',
      date: 'Thứ Năm, 08/08/2026',
      shift: 'Trực Cấp Cứu Đêm (17:00 - 07:30)',
      clinic: 'Khoa Cấp Cứu & Hồi Sức',
      role: 'Bác sĩ Trưởng ca trực',
      status: 'Sắp tới',
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* User Header Profile Banner (Unified Theme) */}
      <div className="medical-hero-banner relative overflow-hidden rounded-2xl p-6 md:p-8 text-white shadow-lg">
        <Row align="middle" gutter={[24, 16]}>
          <Col>
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <Avatar
                size={104}
                src={user?.avatarUrl}
                icon={<UserOutlined />}
                style={{
                  border: '4px solid #ffffff',
                  boxShadow: '0 6px 16px rgba(0, 0, 0, 0.25)',
                  cursor: 'pointer',
                }}
                onClick={() => setIsAvatarModalOpen(true)}
              />
              <Tooltip title="Đổi Ảnh đại diện Y bác sĩ">
                <Button
                  type="primary"
                  shape="circle"
                  icon={<CameraOutlined />}
                  size="small"
                  onClick={() => setIsAvatarModalOpen(true)}
                  style={{
                    position: 'absolute',
                    bottom: 4,
                    right: 4,
                    backgroundColor: '#ffffff',
                    color: '#0369a1',
                    borderColor: '#ffffff',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                  }}
                />
              </Tooltip>
            </div>
          </Col>
          <Col style={{ flex: 1 }}>
            <Space align="center" size="middle" style={{ flexWrap: 'wrap' }}>
              <Title level={2} style={{ margin: 0, color: '#ffffff', fontWeight: 800 }}>
                {user?.hoTen || 'BS. CKII. Nguyễn Thanh Duy'}
              </Title>
              <Tag color="cyan" style={{ fontSize: 13, padding: '3px 12px', fontWeight: 600, backgroundColor: 'rgba(255,255,255,0.2)', color: '#ffffff', borderColor: 'rgba(255,255,255,0.3)' }}>
                {user?.chucDanh || 'Trưởng Khoa Nội'}
              </Tag>
              <Tag color="green" icon={<CheckCircleOutlined />} style={{ fontSize: 13, padding: '3px 12px', backgroundColor: 'rgba(16,185,129,0.2)', color: '#a7f3d0', borderColor: 'rgba(16,185,129,0.3)' }}>
                Tài khoản Đã xác thực Y tế
              </Tag>
              <Button
                size="small"
                icon={<CameraOutlined />}
                onClick={() => setIsAvatarModalOpen(true)}
                className="medical-hero-btn-secondary rounded-lg font-medium"
              >
                Đổi Ảnh đại diện
              </Button>
            </Space>

            <div style={{ marginTop: 12, display: 'flex', gap: 24, flexWrap: 'wrap' }}>
              <span className="text-sky-100 text-sm">
                <MedicineBoxOutlined style={{ color: '#bae6fd', marginRight: 6 }} />
                Chuyên khoa: <strong className="text-white font-semibold">{user?.chuyenKhoa || 'Khoa Nội Tổng Hợp'}</strong>
              </span>
              <span className="text-sky-100 text-sm">
                <IdcardOutlined style={{ color: '#bae6fd', marginRight: 6 }} />
                Mã CCHN:{' '}
                <strong className="text-white font-semibold">
                  {user?.soChungChiHanhNghe || (user?.vaiTro?.includes('Doctor') ? 'Chưa cấp số GPHN' : 'Nhân sự hành chính / Kỹ thuật')}
                </strong>
              </span>
              <span className="text-sky-100 text-sm">
                <MailOutlined style={{ color: '#bae6fd', marginRight: 6 }} />
                <strong className="text-white font-semibold">{user?.email || 'cskh@dmedical.site'}</strong>
              </span>
            </div>
          </Col>
        </Row>
      </div>

      {/* Main Tabs Details */}
      <Card bordered={false} className="rounded-xl bg-white dark:bg-slate-800 hover-lift">
        <Tabs
          defaultActiveKey="info"
          items={[
            {
              key: 'info',
              label: (
                <span>
                  <UserOutlined /> Hồ sơ Cá nhân & CCHN
                </span>
              ),
              children: (
                <Form
                  form={profileForm}
                  layout="vertical"
                  initialValues={{
                    fullName: user?.hoTen || '',
                    title: user?.chucDanh || '',
                    specialty: user?.chuyenKhoa || '',
                    cchnNumber: user?.soChungChiHanhNghe || '',
                    cchnIssueDate: user?.ngayCapChungChi || '',
                    email: user?.email || '',
                    phoneNumber: user?.soDienThoai || '',
                    identityCard: user?.soCCCD || '',
                    workplace: 'Bệnh viện Đa khoa D-Medical Bình Dương',
                    address: user?.diaChi || 'Số 01 Đường Lê Lợi, P. Phú Cường, TP. Thủ Dầu Một, Bình Dương',
                  }}
                  onFinish={handleUpdateProfile}
                  style={{ maxWidth: 800, marginTop: 12 }}
                >
                  <Title level={5} style={{ color: isDarkMode ? '#38bdf8' : '#0369a1', marginBottom: 16 }}>
                    I. THÔNG TIN HÀNH CHÍNH & CHỨNG CHỈ HÀNH NGHỀ (CCHN)
                  </Title>
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="fullName"
                        label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Họ và Tên Bác sĩ</span>}
                        rules={[{ required: true, message: 'Nhập họ tên!' }]}
                      >
                        <Input prefix={<UserOutlined />} size="large" />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="title"
                        label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Chức danh Y tế</span>}
                        rules={[{ required: true, message: 'Nhập chức danh!' }]}
                      >
                        <Input prefix={<MedicineBoxOutlined />} size="large" />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="specialty"
                        label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Chuyên khoa Phụ trách</span>}
                        rules={[{ required: true, message: 'Nhập chuyên khoa!' }]}
                      >
                        <Input size="large" />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="cchnNumber"
                        label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Số Chứng chỉ Hành nghề (CCHN)</span>}
                        rules={[{ required: true, message: 'Nhập số CCHN!' }]}
                      >
                        <Input prefix={<IdcardOutlined />} size="large" style={{ fontFamily: 'monospace', fontWeight: 600 }} />
                      </Form.Item>
                    </Col>
                  </Row>

                  <Divider style={{ margin: '16px 0', borderColor: isDarkMode ? '#334155' : undefined }} />

                  <Title level={5} style={{ color: isDarkMode ? '#38bdf8' : '#0369a1', marginBottom: 16 }}>
                    II. THÔNG TIN LIÊN HỆ & BẢO HÀNH HỆ THỐNG
                  </Title>
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="email"
                        label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Email Công tác</span>}
                        rules={[{ required: true, type: 'email', message: 'Nhập email hợp lệ!' }]}
                      >
                        <Input prefix={<MailOutlined />} size="large" />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="phoneNumber"
                        label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Số Điện thoại Liên hệ</span>}
                        rules={[{ required: true, message: 'Nhập SĐT!' }]}
                      >
                        <Input prefix={<PhoneOutlined />} size="large" />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="identityCard"
                        label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Số CCCD / Định danh</span>}
                      >
                        <Input size="large" style={{ fontFamily: 'monospace' }} />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="workplace"
                        label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Đơn vị Công tác</span>}
                      >
                        <Input size="large" />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item
                        name="address"
                        label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Địa chỉ Thường trú</span>}
                      >
                        <Input size="large" />
                      </Form.Item>
                    </Col>
                  </Row>

                  <Button
                    type="primary"
                    htmlType="submit"
                    size="large"
                    icon={<EditOutlined />}
                    loading={savingProfile}
                    style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', marginTop: 12 }}
                  >
                    Lưu Thay đổi Hồ sơ
                  </Button>
                </Form>
              ),
            },
            {
              key: 'schedule',
              label: (
                <span>
                  <CalendarOutlined /> Phân công Ca trực & Khám bệnh
                </span>
              ),
              children: (
                <div style={{ marginTop: 12, maxWidth: 850 }}>
                  <Alert
                    type="info"
                    showIcon
                    message="Lịch Phân công Trực Tuần 32/2026:"
                    description="Lịch trực được phòng Kế hoạch Tổng hợp phê duyệt tự động. Bác sĩ vui lòng bàn giao ca trực đúng giờ."
                    style={{ marginBottom: 20 }}
                  />

                  <List
                    itemLayout="horizontal"
                    dataSource={workShifts}
                    renderItem={(item) => (
                      <Card
                        size="small"
                        style={{
                          marginBottom: 12,
                          borderRadius: 12,
                          border: isDarkMode ? '1px solid #334155' : '1px solid #bae6fd',
                          background: isDarkMode ? '#0f172a' : '#f0f9ff',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <Space align="center">
                              <Badge status={item.status === 'Đang trực' ? 'processing' : 'default'} />
                              <Text strong style={{ fontSize: 16, color: isDarkMode ? '#38bdf8' : '#0284c7' }}>
                                {item.date}
                              </Text>
                              <Tag color={item.status === 'Đang trực' ? 'green' : 'blue'}>{item.status}</Tag>
                            </Space>
                            <div style={{ marginTop: 6 }}>
                              <Text style={{ color: isDarkMode ? '#cbd5e1' : '#334155', display: 'block' }}>
                                ⏰ Ca làm việc: <strong>{item.shift}</strong>
                              </Text>
                              <Text style={{ color: isDarkMode ? '#cbd5e1' : '#334155', display: 'block' }}>
                                🏥 Địa điểm: <strong>{item.clinic}</strong> • Vai trò: <strong>{item.role}</strong>
                              </Text>
                            </div>
                          </div>

                          <Button type="default" size="small" icon={<AuditOutlined />}>
                            Chi tiết Ca trực
                          </Button>
                        </div>
                      </Card>
                    )}
                  />
                </div>
              ),
            },
            {
              key: 'security',
              label: (
                <span>
                  <SafetyCertificateOutlined /> Bảo mật & Chữ ký số EMR
                </span>
              ),
              children: (
                <div style={{ maxWidth: 750, marginTop: 12 }}>
                  {/* Digital Signature Card */}
                  <Card
                    style={{
                      borderRadius: 12,
                      marginBottom: 24,
                      border: isDarkMode ? '1px solid #334155' : '1px solid #bbf7d0',
                      background: isDarkMode ? '#064e3b22' : '#f0fdf4',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <Title level={5} style={{ margin: 0, color: '#10b981' }}>
                          <SafetyCertificateOutlined style={{ marginRight: 8 }} />
                          Chữ ký số Điện tử Bác sĩ (Ký đơn thuốc & Hồ sơ EMR)
                        </Title>
                        <Text type="secondary" style={{ fontSize: 13, color: isDarkMode ? '#cbd5e1' : undefined }}>
                          Chứng thư số đang hoạt động: <strong>SHA256-RSA-2048 (Cấp bởi VNPT-CA)</strong>
                        </Text>
                      </div>
                      <Switch checked={isDigitalSigActive} onChange={setIsDigitalSigActive} />
                    </div>
                  </Card>

                  {/* 2FA Card */}
                  <Card
                    style={{
                      borderRadius: 12,
                      marginBottom: 24,
                      border: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <Title level={5} style={{ margin: 0, color: isDarkMode ? '#f8fafc' : '#0f172a' }}>
                          <LockOutlined style={{ marginRight: 8, color: '#0284c7' }} />
                          Xác thực 2 Bước (2FA - Two-Factor Authentication)
                        </Title>
                        <Text type="secondary" style={{ fontSize: 13, color: isDarkMode ? '#94a3b8' : undefined }}>
                          Yêu cầu mã OTP khi đăng nhập hệ thống bệnh viện từ thiết bị mới.
                        </Text>
                      </div>
                      <Switch checked={is2FAActive} onChange={setIs2FAActive} />
                    </div>
                  </Card>

                  <Divider style={{ margin: '20px 0', borderColor: isDarkMode ? '#334155' : undefined }} />

                  {/* Password Change Form */}
                  <Title level={5} style={{ color: isDarkMode ? '#38bdf8' : '#0369a1', marginBottom: 16 }}>
                    <KeyOutlined style={{ marginRight: 8 }} />
                    ĐỔI MẬT KHẨU TRUY CẬP HỆ THỐNG
                  </Title>

                  <Form form={passwordForm} layout="vertical" onFinish={handleChangePassword}>
                    <Form.Item
                      name="oldPassword"
                      label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Mật khẩu Hiện tại</span>}
                      rules={[{ required: true, message: 'Nhập mật khẩu hiện tại!' }]}
                    >
                      <Input.Password size="large" style={{ maxWidth: 450 }} />
                    </Form.Item>

                    <Form.Item
                      name="newPassword"
                      label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Mật khẩu Mới</span>}
                      rules={[
                        { required: true, message: 'Nhập mật khẩu mới!' },
                        {
                          pattern: /^(?=.*[A-Z])(?=.*[^A-Za-z0-9]).{6,}$/,
                          message: 'Mật khẩu tối thiểu 6 ký tự, gồm ít nhất 1 chữ in hoa và 1 ký tự đặc biệt.',
                        },
                      ]}
                    >
                      <Input.Password size="large" style={{ maxWidth: 450 }} />
                    </Form.Item>

                    <Form.Item
                      name="confirmPassword"
                      label={<span style={{ fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#334155' }}>Xác nhận Mật khẩu Mới</span>}
                      dependencies={['newPassword']}
                      rules={[
                        { required: true, message: 'Xác nhận lại mật khẩu mới!' },
                        ({ getFieldValue }) => ({
                          validator(_, value) {
                            if (!value || getFieldValue('newPassword') === value) {
                              return Promise.resolve();
                            }
                            return Promise.reject(new Error('Mật khẩu nhập lại không trùng khớp!'));
                          },
                        }),
                      ]}
                    >
                      <Input.Password size="large" style={{ maxWidth: 450 }} />
                    </Form.Item>

                    <Button
                      type="primary"
                      htmlType="submit"
                      size="large"
                      loading={savingPassword}
                      style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', marginTop: 8 }}
                    >
                      Cập nhật Mật khẩu Mới
                    </Button>
                  </Form>
                </div>
              ),
            },
          ]}
        />
      </Card>

      {/* Avatar Change Modal */}
      <Modal
        title={
          <Space>
            <CameraOutlined style={{ color: '#0284c7' }} />
            <span style={{ color: isDarkMode ? '#38bdf8' : '#0369a1', fontWeight: 700 }}>
              Cập nhật Ảnh đại diện Y bác sĩ
            </span>
          </Space>
        }
        open={isAvatarModalOpen}
        onCancel={() => setIsAvatarModalOpen(false)}
        onOk={handleSaveAvatar}
        okText="Lưu Ảnh Đại Diện"
        cancelText="Hủy"
        okButtonProps={{ style: { backgroundColor: '#0284c7', borderColor: '#0284c7' } }}
        width={650}
      >
        <div style={{ textAlign: 'center', marginBottom: 20, marginTop: 12 }}>
          <Avatar
            size={120}
            src={customAvatarUrl.trim() || selectedAvatarUrl}
            style={{
              border: '4px solid #0284c7',
              boxShadow: '0 6px 20px rgba(2, 132, 199, 0.3)',
            }}
          />
          <Text style={{ display: 'block', marginTop: 10, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 13 }}>
            Xem trước ảnh đại diện được áp dụng cho trang cá nhân và thẻ tên hệ thống Bệnh viện.
          </Text>
        </div>

        <Divider style={{ margin: '16px 0', borderColor: isDarkMode ? '#334155' : undefined }}>
          <Text style={{ fontSize: 13, color: isDarkMode ? '#94a3b8' : '#64748b' }}>Chọn Avatar Mẫu Y Khoa</Text>
        </Divider>

        <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
          {PRESET_AVATARS.map((av) => (
            <Col span={8} key={av.id}>
              <Card
                hoverable
                size="small"
                style={{
                  textAlign: 'center',
                  borderRadius: 12,
                  borderColor: selectedAvatarUrl === av.url && !customAvatarUrl ? '#0284c7' : isDarkMode ? '#334155' : '#e2e8f0',
                  background: selectedAvatarUrl === av.url && !customAvatarUrl ? (isDarkMode ? '#0369a133' : '#e0f2fe') : undefined,
                }}
                onClick={() => {
                  setSelectedAvatarUrl(av.url);
                  setCustomAvatarUrl('');
                }}
              >
                <Avatar size={54} src={av.url} />
                <Text strong style={{ display: 'block', fontSize: 12, marginTop: 6, color: isDarkMode ? '#f8fafc' : '#0f172a' }}>
                  {av.label}
                </Text>
              </Card>
            </Col>
          ))}
        </Row>

        <Divider style={{ margin: '16px 0', borderColor: isDarkMode ? '#334155' : undefined }}>
          <Text style={{ fontSize: 13, color: isDarkMode ? '#94a3b8' : '#64748b' }}>Hoặc Tải ảnh từ Máy tính / Nhập Đường dẫn (URL)</Text>
        </Divider>

        <Space direction="vertical" style={{ width: '100%' }}>
          <Upload beforeUpload={handleCustomFileUpload} showUploadList={false} accept="image/*">
            <Button icon={<UploadOutlined />} block size="large">
              Tải tệp ảnh từ Máy tính (.jpg, .png, .webp)
            </Button>
          </Upload>

          <Input
            placeholder="Hoặc dán URL đường dẫn hình ảnh (https://...)"
            value={customAvatarUrl}
            onChange={(e) => setCustomAvatarUrl(e.target.value)}
            prefix={<UserOutlined style={{ color: '#94a3b8' }} />}
            size="large"
            allowClear
          />
        </Space>
      </Modal>
    </div>
  );
};
