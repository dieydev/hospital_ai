import React, { useState, useEffect } from 'react';
import {
  Card,
  Table,
  Button,
  Input,
  Select,
  Tag,
  Modal,
  Form,
  Space,
  Avatar,
  Typography,
  Row,
  Col,
  Statistic,
  Tooltip,
  Divider,
} from 'antd';
import {
  UserOutlined,
  UserAddOutlined,
  SearchOutlined,
  ReloadOutlined,
  LockOutlined,
  UnlockOutlined,
  KeyOutlined,
  MedicineBoxOutlined,
  CrownOutlined,
  ScheduleOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  CameraOutlined,
  UploadOutlined,
  HeartOutlined,
  ShopOutlined,
  SafetyCertificateOutlined,
  DollarOutlined,
} from '@ant-design/icons';
import { accountService, UserAccountItem, CreateAccountPayload } from '../services/accountService';
import { showSuccessAlert, showErrorAlert, showConfirmAlert } from '../utils/sweetAlert';
import { useThemeStore } from '../store/useThemeStore';
import { useAuthStore } from '../store/useAuthStore';
import dayjs from 'dayjs';

const { Title, Text } = Typography;
const { Option } = Select;

const DOCTOR_AVATARS = [
  { label: 'BS. Nam Chuyên khoa', url: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=200' },
  { label: 'BS. Nam Trưởng khoa', url: 'https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?w=200' },
  { label: 'BS. Nữ Nhi khoa', url: 'https://images.unsplash.com/photo-1582750433449-648ed127bb54?w=200' },
  { label: 'BS. Nữ Sản khoa', url: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=200' },
  { label: 'BS. Ngoại khoa', url: 'https://images.unsplash.com/photo-1537368910025-700350fe46c7?w=200' },
  { label: 'BS. Minh họa Vector', url: 'https://api.dicebear.com/7.x/bottts/svg?seed=MedicalDoc' },
];

const PATIENT_AVATARS = [
  { label: 'Bệnh nhân Nam', url: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200' },
  { label: 'Bệnh nhân Nam trẻ', url: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=200' },
  { label: 'Bệnh nhân Nữ', url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200' },
  { label: 'Bệnh nhân Nữ trẻ', url: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=200' },
  { label: 'Người cao tuổi', url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200' },
  { label: 'Avatar Hoạt họa', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=PatientVN' },
];

export const AccountsPage: React.FC = () => {
  const { isDarkMode } = useThemeStore();
  const currentAuthUser = useAuthStore((s) => s.user);
  const updateAuthUser = useAuthStore((s) => s.updateUser);
  const [loading, setLoading] = useState(false);
  const [accounts, setAccounts] = useState<UserAccountItem[]>([]);
  const [searchKeyword, setSearchKeyword] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Modal tạo tài khoản
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createForm] = Form.useForm();
  const [createLoading, setCreateLoading] = useState(false);

  // Modal đổi mật khẩu
  const [isResetPassModalOpen, setIsResetPassModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserAccountItem | null>(null);
  const [resetPassForm] = Form.useForm();

  // Modal cập nhật Ảnh đại diện
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [selectedUserForAvatar, setSelectedUserForAvatar] = useState<UserAccountItem | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string>('');
  const [avatarSaving, setAvatarSaving] = useState(false);

  const isOwnAccount = (record?: UserAccountItem | null) =>
    Boolean(
      record &&
        currentAuthUser &&
        (record.id === currentAuthUser.id || record.username === currentAuthUser.tenDangNhap)
    );

  const handleOpenAvatarModal = (record: UserAccountItem) => {
    if (!isOwnAccount(record)) {
      showErrorAlert(
        'Phân quyền Ảnh đại diện',
        `Mỗi người dùng tự cập nhật ảnh đại diện trong trang Hồ sơ Cá nhân (/profile). Quản trị viên không ghi đè ảnh của tài khoản "${record.fullName}".`
      );
      return;
    }
    setSelectedUserForAvatar(record);
    setAvatarPreview(record.avatarUrl || '');
    setIsAvatarModalOpen(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      showErrorAlert('Ảnh quá lớn', 'Vui lòng chọn ảnh dung lượng dưới 5MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      setAvatarPreview(base64);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveAvatar = async () => {
    if (!selectedUserForAvatar || !isOwnAccount(selectedUserForAvatar)) return;
    const targetUrl = avatarPreview.trim();
    if (!targetUrl) {
      showErrorAlert('Thiếu ảnh đại diện', 'Vui lòng chọn ảnh mẫu hoặc nhập đường dẫn ảnh.');
      return;
    }
    if (targetUrl.length > 2000) {
      showErrorAlert(
        'Đường dẫn ảnh quá dài',
        'Máy chủ giới hạn URL ảnh tối đa 2000 ký tự. Vui lòng chọn ảnh mẫu hoặc dán URL ảnh trực tuyến thay vì tải ảnh base64 dung lượng lớn.'
      );
      return;
    }
    setAvatarSaving(true);
    try {
      await accountService.updateAccount(selectedUserForAvatar.id, { avatarUrl: targetUrl });
      updateAuthUser({ avatarUrl: targetUrl });
      showSuccessAlert(
        'Cập nhật thành công!',
        `Đã đổi ảnh đại diện cho tài khoản "${selectedUserForAvatar.fullName}".`
      );
      setIsAvatarModalOpen(false);
      setSelectedUserForAvatar(null);
      loadData();
    } catch (err: any) {
      showErrorAlert('Thất bại', err?.response?.data?.message || err?.message || 'Không thể cập nhật ảnh đại diện.');
    } finally {
      setAvatarSaving(false);
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await accountService.getAccounts();
      setAccounts(data);
    } catch {
      showErrorAlert('Lỗi', 'Không thể tải danh sách tài khoản.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateAccount = async (values: any) => {
    setCreateLoading(true);
    try {
      const payload: CreateAccountPayload = {
        username: values.username,
        password: values.password || 'DMedical@2026',
        fullName: values.fullName,
        email: values.email || `${values.username}@hospitalai.vn`,
        phoneNumber: values.phoneNumber,
        role: values.role,
        department: values.department,
        title: values.title,
      };

      await accountService.createAccount(payload);
      showSuccessAlert(
        'Tạo tài khoản thành công!',
        `Tài khoản ${values.fullName} (${values.role}) đã được kích hoạt thành công.`
      );
      setIsCreateModalOpen(false);
      createForm.resetFields();
      loadData();
    } catch (err: any) {
      showErrorAlert('Lỗi tạo tài khoản', err?.message || 'Không thể tạo tài khoản.');
    } finally {
      setCreateLoading(false);
    }
  };

  const handleToggleStatus = (record: UserAccountItem) => {
    const actionText = record.isActive ? 'Khóa' : 'Mở khóa';
    showConfirmAlert(
      `Xác nhận ${actionText} tài khoản?`,
      `Bạn có chắc chắn muốn ${actionText.toLowerCase()} tài khoản "${record.fullName}" (${record.username})?`,
      async () => {
        const success = await accountService.toggleAccountStatus(record.id);
        if (success) {
          showSuccessAlert('Thành công', `Đã ${actionText.toLowerCase()} tài khoản thành công.`);
          loadData();
        } else {
          showErrorAlert('Thất bại', 'Không thể thay đổi trạng thái tài khoản.');
        }
      }
    );
  };

  const handleResetPassword = async (values: any) => {
    if (!selectedUser) return;
    try {
      await accountService.resetPassword(selectedUser.id, values.newPassword);
      showSuccessAlert(
        'Đổi mật khẩu thành công!',
        `Mật khẩu mới cho tài khoản "${selectedUser.username}" đã được cập nhật.`
      );
      setIsResetPassModalOpen(false);
      resetPassForm.resetFields();
      setSelectedUser(null);
    } catch (err: any) {
      showErrorAlert('Lỗi', err?.message || 'Không thể đặt lại mật khẩu.');
    }
  };

  // Lọc tài khoản theo keyword, role, status
  const filteredAccounts = accounts.filter((acc) => {
    const matchKeyword =
      acc.fullName.toLowerCase().includes(searchKeyword.toLowerCase()) ||
      acc.username.toLowerCase().includes(searchKeyword.toLowerCase()) ||
      acc.phoneNumber.includes(searchKeyword) ||
      (acc.email && acc.email.toLowerCase().includes(searchKeyword.toLowerCase()));

    const matchRole =
      roleFilter === 'all' ? true : acc.roles.some((r) => r.toLowerCase() === roleFilter.toLowerCase());

    const matchStatus =
      statusFilter === 'all'
        ? true
        : statusFilter === 'active'
        ? acc.isActive
        : !acc.isActive;

    return matchKeyword && matchRole && matchStatus;
  });

  // Thống kê nhanh
  const totalAccounts = accounts.length;
  const doctorCount = accounts.filter((a) => a.roles.some((r) => ['Doctor', 'Bác sĩ'].includes(r))).length;
  const receptionTriageCount = accounts.filter((a) =>
    a.roles.some((r) => ['Receptionist', 'Triage', 'Nhân viên tiếp nhận', 'Nhân viên sàng lọc bệnh'].includes(r))
  ).length;
  const supportStaffCount = accounts.filter((a) =>
    a.roles.some((r) => ['Pharmacy', 'Nurse', 'Cashier', 'Nhà thuốc', 'Y tế', 'Thu ngân'].includes(r))
  ).length;
  const activeCount = accounts.filter((a) => a.isActive).length;

  const getRoleTag = (roles: string[]) => {
    const has = (key: string) => roles.some((r) => r.toLowerCase() === key.toLowerCase());

    if (has('Admin') || has('Quản trị viên')) {
      return (
        <Tag color="purple" icon={<CrownOutlined />} style={{ borderRadius: 6, fontWeight: 600 }}>
          Quản trị viên (Admin)
        </Tag>
      );
    }
    if (has('Doctor') || has('Bác sĩ')) {
      return (
        <Tag color="blue" icon={<MedicineBoxOutlined />} style={{ borderRadius: 6, fontWeight: 600 }}>
          Bác sĩ lâm sàng
        </Tag>
      );
    }
    if (has('Receptionist') || has('Nhân viên tiếp nhận') || has('Lễ tân')) {
      return (
        <Tag color="cyan" icon={<ScheduleOutlined />} style={{ borderRadius: 6, fontWeight: 600 }}>
          Nhân viên tiếp nhận
        </Tag>
      );
    }
    if (has('Triage') || has('Nhân viên sàng lọc y tế') || has('Nhân viên sàng lọc bệnh')) {
      return (
        <Tag color="volcano" icon={<HeartOutlined />} style={{ borderRadius: 6, fontWeight: 600 }}>
          Nhân viên sàng lọc y tế
        </Tag>
      );
    }
    if (has('Pharmacy') || has('Nhà thuốc') || has('Dược')) {
      return (
        <Tag color="green" icon={<ShopOutlined />} style={{ borderRadius: 6, fontWeight: 600 }}>
          Nhà thuốc
        </Tag>
      );
    }
    if (has('Nurse') || has('Y tế')) {
      return (
        <Tag color="teal" icon={<SafetyCertificateOutlined />} style={{ borderRadius: 6, fontWeight: 600 }}>
          Nhân viên Y tế
        </Tag>
      );
    }
    if (has('Cashier') || has('Thu ngân')) {
      return (
        <Tag color="gold" icon={<DollarOutlined />} style={{ borderRadius: 6, fontWeight: 600 }}>
          Thu ngân
        </Tag>
      );
    }
    return (
      <Tag color="default" icon={<UserOutlined />} style={{ borderRadius: 6 }}>
        Bệnh nhân
      </Tag>
    );
  };

  const columns = [
    {
      title: 'Họ tên & Tài khoản',
      key: 'user',
      render: (_: any, record: UserAccountItem) => {
        const has = (key: string) => record.roles.some((r) => r.toLowerCase() === key.toLowerCase());
        const avatarBg =
          has('Doctor') || has('Bác sĩ')
            ? '#0284c7'
            : has('Admin') || has('Quản trị viên')
            ? '#7c3aed'
            : has('Receptionist') || has('Nhân viên tiếp nhận')
            ? '#06b6d4'
            : has('Triage') || has('Nhân viên sàng lọc bệnh')
            ? '#ea580c'
            : has('Pharmacy') || has('Nhà thuốc')
            ? '#16a34a'
            : has('Nurse') || has('Y tế')
            ? '#0d9488'
            : has('Cashier') || has('Thu ngân')
            ? '#ca8a04'
            : '#64748b';

        return (
          <Space size={12}>
            <Tooltip title={isOwnAccount(record) ? 'Nhấp để đổi ảnh đại diện của bạn' : 'Người dùng tự cập nhật ảnh tại /profile'}>
              <div
                style={{ position: 'relative', cursor: isOwnAccount(record) ? 'pointer' : 'default' }}
                onClick={() => isOwnAccount(record) && handleOpenAvatarModal(record)}
              >
                <Avatar
                  size={44}
                  src={record.avatarUrl}
                  icon={<UserOutlined />}
                  style={{
                    backgroundColor: avatarBg,
                    border: '2px solid #bae6fd',
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    bottom: -2,
                    right: -2,
                    background: '#0284c7',
                    color: '#fff',
                    borderRadius: '50%',
                    width: 18,
                    height: 18,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 10,
                    border: '1.5px solid #fff',
                  }}
                >
                  <CameraOutlined />
                </div>
              </div>
            </Tooltip>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14, color: isDarkMode ? '#f8fafc' : '#0f172a' }}>
                {record.fullName}
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>
                <span>@{record.username}</span>
                {record.title && <span style={{ marginLeft: 6, color: '#0284c7' }}>• {record.title}</span>}
              </div>
            </div>
          </Space>
        );
      },
    },
    {
      title: 'Vai trò',
      key: 'roles',
      width: 170,
      render: (_: any, record: UserAccountItem) => getRoleTag(record.roles),
    },
    {
      title: 'Khoa phòng / Chuyên khoa',
      dataIndex: 'department',
      key: 'department',
      width: 180,
      render: (dept: string) =>
        dept ? (
          <span style={{ fontWeight: 500, color: '#0369a1' }}>{dept}</span>
        ) : (
          <span style={{ color: '#94a3b8' }}>—</span>
        ),
    },
    {
      title: 'Liên hệ',
      key: 'contact',
      width: 220,
      render: (_: any, record: UserAccountItem) => (
        <div>
          <div style={{ fontSize: 13, fontWeight: 500 }}>{record.phoneNumber}</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>{record.email || '—'}</div>
        </div>
      ),
    },
    {
      title: 'Trạng thái',
      key: 'status',
      width: 140,
      render: (_: any, record: UserAccountItem) =>
        record.isActive ? (
          <Tag icon={<CheckCircleOutlined />} color="success" style={{ borderRadius: 6, fontWeight: 500 }}>
            Hoạt động
          </Tag>
        ) : (
          <Tag icon={<CloseCircleOutlined />} color="error" style={{ borderRadius: 6, fontWeight: 500 }}>
            Bị khóa
          </Tag>
        ),
    },
    {
      title: 'Ngày tạo',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 130,
      render: (val: string) => (
        <span style={{ fontSize: 12, color: '#64748b' }}>
          {val ? dayjs(val).format('DD/MM/YYYY') : '—'}
        </span>
      ),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 180,
      align: 'center' as const,
      render: (_: any, record: UserAccountItem) => (
        <Space size={6}>
          <Tooltip title={isOwnAccount(record) ? 'Đổi ảnh đại diện của bạn' : 'Chỉ tài khoản tự đổi ảnh trong /profile'}>
            <Button
              size="small"
              icon={<CameraOutlined />}
              disabled={!isOwnAccount(record)}
              onClick={() => handleOpenAvatarModal(record)}
            />
          </Tooltip>

          <Tooltip title={record.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}>
            <Button
              size="small"
              type={record.isActive ? 'default' : 'primary'}
              danger={record.isActive}
              icon={record.isActive ? <LockOutlined /> : <UnlockOutlined />}
              onClick={() => handleToggleStatus(record)}
            />
          </Tooltip>

          <Tooltip title="Đặt lại mật khẩu">
            <Button
              size="small"
              icon={<KeyOutlined />}
              onClick={() => {
                setSelectedUser(record);
                setIsResetPassModalOpen(true);
              }}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: '0 4px' }}>
      {/* Header & Tiêu đề trang */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <Title level={3} style={{ margin: 0, color: '#0369a1', fontWeight: 700 }}>
            <CrownOutlined style={{ marginRight: 8, color: '#0284c7' }} />
            Quản trị & Phân quyền Tài khoản
          </Title>
          <Text style={{ color: isDarkMode ? '#94a3b8' : '#64748b', fontSize: 13 }}>
            Phân quyền theo 7 vai trò chuẩn bệnh viện: Quản trị viên, Bác sĩ, Tiếp nhận, Sàng lọc bệnh, Nhà thuốc, Y tế, Thu ngân
          </Text>
        </div>

        <Space>
          <Button icon={<ReloadOutlined />} onClick={loadData} loading={loading}>
            Làm mới
          </Button>
          <Button
            type="primary"
            icon={<UserAddOutlined />}
            onClick={() => setIsCreateModalOpen(true)}
            style={{
              backgroundColor: '#0284c7',
              borderColor: '#0284c7',
              fontWeight: 600,
              boxShadow: '0 4px 14px rgba(2, 132, 199, 0.3)',
            }}
          >
            Thêm tài khoản mới
          </Button>
        </Space>
      </div>

      {/* KPI Cards Thống kê tài khoản */}
      <Row gutter={[12, 12]} style={{ marginBottom: 20 }}>
        <Col xs={24} sm={12} md={6} lg={4} xl={4}>
          <Card
            bordered={false}
            style={{
              borderRadius: 14,
              boxShadow: '0 10px 30px rgba(2, 132, 199, 0.08)',
              border: '1px solid #bae6fd',
              background: isDarkMode ? '#1e293b' : '#ffffff',
            }}
          >
            <Statistic
              title={<span style={{ fontSize: 12, color: '#64748b' }}>Tổng tài khoản</span>}
              value={totalAccounts}
              prefix={<UserOutlined style={{ color: '#0284c7', marginRight: 4 }} />}
              valueStyle={{ fontWeight: 700, color: '#0f172a', fontSize: 20 }}
            />
          </Card>
        </Col>

        <Col xs={24} sm={12} md={6} lg={5} xl={5}>
          <Card
            bordered={false}
            style={{
              borderRadius: 14,
              boxShadow: '0 10px 30px rgba(2, 132, 199, 0.08)',
              border: '1px solid #bae6fd',
              background: isDarkMode ? '#1e293b' : '#ffffff',
            }}
          >
            <Statistic
              title={<span style={{ fontSize: 12, color: '#64748b' }}>Bác sĩ & Lâm sàng</span>}
              value={doctorCount}
              prefix={<MedicineBoxOutlined style={{ color: '#0284c7', marginRight: 4 }} />}
              valueStyle={{ fontWeight: 700, color: '#0284c7', fontSize: 20 }}
            />
          </Card>
        </Col>

        <Col xs={24} sm={12} md={6} lg={5} xl={5}>
          <Card
            bordered={false}
            style={{
              borderRadius: 14,
              boxShadow: '0 10px 30px rgba(2, 132, 199, 0.08)',
              border: '1px solid #bae6fd',
              background: isDarkMode ? '#1e293b' : '#ffffff',
            }}
          >
            <Statistic
              title={<span style={{ fontSize: 12, color: '#64748b' }}>Tiếp nhận & Sàng lọc</span>}
              value={receptionTriageCount}
              prefix={<ScheduleOutlined style={{ color: '#06b6d4', marginRight: 4 }} />}
              valueStyle={{ fontWeight: 700, color: '#06b6d4', fontSize: 20 }}
            />
          </Card>
        </Col>

        <Col xs={24} sm={12} md={6} lg={5} xl={5}>
          <Card
            bordered={false}
            style={{
              borderRadius: 14,
              boxShadow: '0 10px 30px rgba(2, 132, 199, 0.08)',
              border: '1px solid #bae6fd',
              background: isDarkMode ? '#1e293b' : '#ffffff',
            }}
          >
            <Statistic
              title={<span style={{ fontSize: 12, color: '#64748b' }}>Dược, Y tế & Thu ngân</span>}
              value={supportStaffCount}
              prefix={<ShopOutlined style={{ color: '#16a34a', marginRight: 4 }} />}
              valueStyle={{ fontWeight: 700, color: '#16a34a', fontSize: 20 }}
            />
          </Card>
        </Col>

        <Col xs={24} sm={12} md={6} lg={5} xl={5}>
          <Card
            bordered={false}
            style={{
              borderRadius: 14,
              boxShadow: '0 10px 30px rgba(2, 132, 199, 0.08)',
              border: '1px solid #bae6fd',
              background: isDarkMode ? '#1e293b' : '#ffffff',
            }}
          >
            <Statistic
              title={<span style={{ fontSize: 12, color: '#64748b' }}>Đang hoạt động</span>}
              value={activeCount}
              suffix={`/ ${totalAccounts}`}
              prefix={<CheckCircleOutlined style={{ color: '#10b981', marginRight: 4 }} />}
              valueStyle={{ fontWeight: 700, color: '#10b981', fontSize: 20 }}
            />
          </Card>
        </Col>
      </Row>

      {/* Bộ lọc & Bảng tài khoản */}
      <Card
        bordered={false}
        style={{
          borderRadius: 16,
          boxShadow: '0 10px 30px rgba(2, 132, 199, 0.08)',
          border: '1px solid #bae6fd',
          background: isDarkMode ? '#1e293b' : '#ffffff',
        }}
      >
        {/* Thanh công cụ tìm kiếm & bộ lọc */}
        <Row gutter={[12, 12]} style={{ marginBottom: 18 }}>
          <Col xs={24} sm={10} md={10}>
            <Input
              placeholder="Tìm kiếm theo họ tên, tên đăng nhập, số điện thoại..."
              prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              allowClear
              style={{ borderRadius: 8 }}
            />
          </Col>

          <Col xs={12} sm={7} md={7}>
            <Select
              style={{ width: '100%' }}
              value={roleFilter}
              onChange={setRoleFilter}
              placeholder="Lọc vai trò"
            >
              <Option value="all">Tất cả vai trò</Option>
              <Option value="Admin">Quản trị viên (Admin)</Option>
              <Option value="Doctor">Bác sĩ lâm sàng</Option>
              <Option value="Receptionist">Nhân viên tiếp nhận</Option>
              <Option value="Triage">Nhân viên sàng lọc y tế</Option>
              <Option value="Nurse">Nhân viên Y tế</Option>
              <Option value="Pharmacy">Nhà thuốc</Option>
              <Option value="Cashier">Thu ngân</Option>
              <Option value="Patient">Bệnh nhân</Option>
            </Select>
          </Col>

          <Col xs={12} sm={7} md={7}>
            <Select
              style={{ width: '100%' }}
              value={statusFilter}
              onChange={setStatusFilter}
              placeholder="Trạng thái"
            >
              <Option value="all">Tất cả trạng thái</Option>
              <Option value="active">Đang hoạt động</Option>
              <Option value="locked">Bị khóa</Option>
            </Select>
          </Col>
        </Row>

        {/* Bảng dữ liệu */}
        <Table
          rowKey="id"
          columns={columns}
          dataSource={filteredAccounts}
          loading={loading}
          pagination={{ pageSize: 8, showTotal: (total) => `Tổng cộng ${total} tài khoản` }}
          scroll={{ x: 900 }}
        />
      </Card>

      {/* Modal Thêm tài khoản mới */}
      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#0369a1' }}>
            <UserAddOutlined style={{ color: '#0284c7' }} />
            <span>Thêm tài khoản nhân sự mới</span>
          </div>
        }
        open={isCreateModalOpen}
        onCancel={() => {
          setIsCreateModalOpen(false);
          createForm.resetFields();
        }}
        footer={null}
        destroyOnClose
        width={560}
      >
        <Form
          form={createForm}
          layout="vertical"
          onFinish={handleCreateAccount}
          initialValues={{ role: 'Doctor' }}
          style={{ marginTop: 16 }}
        >
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item
                name="username"
                label="Tên đăng nhập"
                rules={[{ required: true, message: 'Vui lòng nhập tên đăng nhập' }]}
              >
                <Input placeholder="vd: bs_hoanganh" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="password"
                label="Mật khẩu khởi tạo"
                rules={[
                  {
                    pattern: /^(?=.*[A-Z])(?=.*[^A-Za-z0-9]).{6,}$/,
                    message: 'Tối thiểu 6 ký tự, gồm 1 chữ in hoa và 1 ký tự đặc biệt',
                  },
                ]}
              >
                <Input.Password placeholder="Mặc định: DMedical@2026" />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            name="fullName"
            label="Họ và tên đầy đủ"
            rules={[{ required: true, message: 'Vui lòng nhập họ và tên' }]}
          >
            <Input placeholder="vd: BS. CKI. Nguyễn Hoàng Anh" />
          </Form.Item>

          <Row gutter={12}>
            <Col span={12}>
              <Form.Item
                name="phoneNumber"
                label="Số điện thoại"
                rules={[
                  { required: true, message: 'Vui lòng nhập số điện thoại' },
                  { pattern: /^[0-9+]{9,12}$/, message: 'Số điện thoại không hợp lệ' },
                ]}
              >
                <Input placeholder="09xxxxxxxx" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="email" label="Email cơ quan / liên hệ">
                <Input placeholder="hoanganh@hospitalai.vn" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={12}>
              <Form.Item
                name="role"
                label="Vai trò hệ thống"
                rules={[{ required: true, message: 'Vui lòng chọn vai trò' }]}
              >
                <Select placeholder="Chọn vai trò">
                  <Option value="Admin">Quản trị viên (Admin)</Option>
                  <Option value="Doctor">Bác sĩ lâm sàng</Option>
                  <Option value="Receptionist">Nhân viên tiếp nhận</Option>
                  <Option value="Triage">Nhân viên sàng lọc y tế</Option>
                  <Option value="Nurse">Nhân viên Y tế</Option>
                  <Option value="Pharmacy">Nhà thuốc</Option>
                  <Option value="Cashier">Thu ngân</Option>
                  <Option value="Patient">Bệnh nhân</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                noStyle
                shouldUpdate={(prev, curr) => prev.role !== curr.role}
              >
                {({ getFieldValue }) => {
                  const currentRole = getFieldValue('role');
                  if (currentRole === 'Doctor') {
                    return (
                      <Form.Item name="department" label="Khoa phòng công tác">
                        <Select placeholder="Chọn khoa phòng">
                          <Option value="Khoa Tim Mạch">Khoa Tim Mạch</Option>
                          <Option value="Khoa Nội Tổng Quát">Khoa Nội Tổng Quát</Option>
                          <Option value="Khoa Ngoại Tiêu Hóa">Khoa Ngoại Tiêu Hóa</Option>
                          <Option value="Khoa Nhi">Khoa Nhi</Option>
                          <Option value="Khoa Chẩn Đoán Hình Ảnh">Khoa Chẩn Đoán Hình Ảnh</Option>
                          <Option value="Khoa Mắt">Khoa Mắt</Option>
                          <Option value="Khoa Răng Hàm Mặt">Khoa Răng Hàm Mặt</Option>
                          <Option value="Khoa Tai Mũi Họng">Khoa Tai Mũi Họng</Option>
                        </Select>
                      </Form.Item>
                    );
                  }
                  let placeholderText = 'vd: Chức danh chuyên môn';
                  if (currentRole === 'Receptionist') placeholderText = 'vd: Nhân viên Quầy Tiếp nhận 01';
                  else if (currentRole === 'Triage') placeholderText = 'vd: Nhân viên Phân luồng & Sàng lọc sảnh A';
                  else if (currentRole === 'Pharmacy') placeholderText = 'vd: Dược sĩ Cấp phát Kho ngoại trú';
                  else if (currentRole === 'Nurse') placeholderText = 'vd: Cán bộ Y tế phòng khám';
                  else if (currentRole === 'Cashier') placeholderText = 'vd: Thu ngân Quầy Viện phí & BHYT';
                  else if (currentRole === 'Admin') placeholderText = 'vd: Quản trị viên Hệ thống Y tế';

                  return (
                    <Form.Item name="title" label="Chức danh / Chức vụ">
                      <Input placeholder={placeholderText} />
                    </Form.Item>
                  );
                }}
              </Form.Item>
            </Col>
          </Row>

          <Divider style={{ margin: '14px 0' }} />

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button onClick={() => setIsCreateModalOpen(false)}>Hủy bỏ</Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={createLoading}
              style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', fontWeight: 600 }}
            >
              Lưu & Kích hoạt
            </Button>
          </div>
        </Form>
      </Modal>

      {/* Modal Đặt lại mật khẩu */}
      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#0369a1' }}>
            <KeyOutlined style={{ color: '#0284c7' }} />
            <span>Đặt lại mật khẩu: {selectedUser?.fullName}</span>
          </div>
        }
        open={isResetPassModalOpen}
        onCancel={() => {
          setIsResetPassModalOpen(false);
          resetPassForm.resetFields();
          setSelectedUser(null);
        }}
        footer={null}
        destroyOnClose
        width={420}
      >
        <Form form={resetPassForm} layout="vertical" onFinish={handleResetPassword} style={{ marginTop: 16 }}>
          <Form.Item
            name="newPassword"
            label="Mật khẩu mới"
            rules={[
              { required: true, message: 'Vui lòng nhập mật khẩu mới' },
              {
                pattern: /^(?=.*[A-Z])(?=.*[^A-Za-z0-9]).{6,}$/,
                message: 'Tối thiểu 6 ký tự, gồm 1 chữ in hoa và 1 ký tự đặc biệt',
              },
            ]}
          >
            <Input.Password placeholder="Nhập mật khẩu mới..." />
          </Form.Item>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
            <Button onClick={() => setIsResetPassModalOpen(false)}>Hủy</Button>
            <Button type="primary" htmlType="submit" style={{ backgroundColor: '#0284c7', borderColor: '#0284c7' }}>
              Xác nhận đổi
            </Button>
          </div>
        </Form>
      </Modal>

      {/* Modal Cập nhật Ảnh đại diện cho Bác sĩ & Bệnh nhân */}
      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#0369a1' }}>
            <CameraOutlined style={{ color: '#0284c7' }} />
            <span>Cập nhật Ảnh đại diện: {selectedUserForAvatar?.fullName}</span>
          </div>
        }
        open={isAvatarModalOpen}
        onCancel={() => {
          setIsAvatarModalOpen(false);
          setSelectedUserForAvatar(null);
        }}
        footer={null}
        destroyOnClose
        width={520}
      >
        <div style={{ padding: '8px 0' }}>
          {/* Khu vực xem trước ảnh */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 20 }}>
            <Avatar
              size={96}
              src={avatarPreview}
              icon={<UserOutlined />}
              style={{
                border: '3px solid #0284c7',
                boxShadow: '0 8px 24px rgba(2, 132, 199, 0.25)',
                backgroundColor: '#0284c7',
                marginBottom: 10,
              }}
            />
            <Text strong style={{ fontSize: 15, color: isDarkMode ? '#f8fafc' : '#0f172a' }}>
              {selectedUserForAvatar?.fullName}
            </Text>
            <Tag
              color={
                selectedUserForAvatar?.roles.includes('Doctor')
                  ? 'blue'
                  : selectedUserForAvatar?.roles.includes('Admin')
                  ? 'purple'
                  : 'green'
              }
              style={{ marginTop: 4 }}
            >
              {selectedUserForAvatar?.roles.includes('Doctor')
                ? 'Bác sĩ lâm sàng'
                : selectedUserForAvatar?.roles.includes('Admin')
                ? 'Quản trị viên'
                : 'Bệnh nhân'}
            </Tag>
          </div>

          <Divider style={{ margin: '14px 0' }}>Tùy chọn tải ảnh</Divider>

          {/* 1. Tải ảnh từ thiết bị */}
          <div style={{ marginBottom: 16 }}>
            <Text strong style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
              1. Tải ảnh lên từ máy tính:
            </Text>
            <input
              type="file"
              id="avatar-file-upload-input"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <Button
              icon={<UploadOutlined />}
              onClick={() => document.getElementById('avatar-file-upload-input')?.click()}
              style={{ width: '100%', borderRadius: 8, height: 38 }}
            >
              Chọn tệp ảnh từ máy tính (PNG, JPG, WebP)
            </Button>
          </div>

          {/* 2. Nhập URL ảnh trực tiếp */}
          <div style={{ marginBottom: 16 }}>
            <Text strong style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
              2. Hoặc dán đường dẫn (URL) ảnh:
            </Text>
            <Input
              placeholder="https://example.com/avatar.jpg"
              value={avatarPreview}
              onChange={(e) => setAvatarPreview(e.target.value)}
              allowClear
              style={{ borderRadius: 8 }}
            />
          </div>

          {/* 3. Bộ sưu tập ảnh mẫu chuẩn Y tế & Bệnh nhân */}
          <div>
            <Text strong style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
              3. Hoặc chọn nhanh ảnh mẫu chất lượng cao:
            </Text>
            <Row gutter={[10, 10]}>
              {(selectedUserForAvatar?.roles.includes('Doctor') ? DOCTOR_AVATARS : PATIENT_AVATARS).map((item, idx) => (
                <Col span={4} key={idx} style={{ textAlign: 'center' }}>
                  <Tooltip title={item.label}>
                    <div
                      onClick={() => setAvatarPreview(item.url)}
                      style={{
                        cursor: 'pointer',
                        padding: 3,
                        borderRadius: 10,
                        border: avatarPreview === item.url ? '2.5px solid #0284c7' : '1px solid #e2e8f0',
                        backgroundColor: avatarPreview === item.url ? '#e0f2fe' : 'transparent',
                        transition: 'all 0.2s',
                      }}
                    >
                      <Avatar size={44} src={item.url} icon={<UserOutlined />} />
                    </div>
                  </Tooltip>
                </Col>
              ))}
            </Row>
          </div>

          <Divider style={{ margin: '18px 0 14px' }} />

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button onClick={() => setIsAvatarModalOpen(false)}>Hủy bỏ</Button>
            <Button
              type="primary"
              loading={avatarSaving}
              onClick={handleSaveAvatar}
              style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', fontWeight: 600 }}
            >
              Lưu ảnh đại diện
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
export default AccountsPage;
