import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Card,
  Table,
  Button,
  Space,
  Input,
  Tag,
  Typography,
  Row,
  Col,
  Modal,
  Statistic,
  Image,
  Select,
  Alert,
  Tooltip,
  Spin,
  Tabs,
  message,
} from 'antd';
import {
  DollarOutlined,
  SearchOutlined,
  QrcodeOutlined,
  CheckCircleOutlined,
  PrinterOutlined,
  SafetyCertificateOutlined,
  SyncOutlined,
  WarningOutlined,
  CopyOutlined,
  DownloadOutlined,
  AuditOutlined,
  LockOutlined,
} from '@ant-design/icons';
import { Invoice } from '../types';
import '../styles/prescriptionPrint.css';
import { formatCurrency, getStatusTagColor } from '../utils/formatters';
import { useThemeStore } from '../store/useThemeStore';
import { usePermissions } from '../hooks/usePermissions';
import { RbacButton } from '../components/RbacButton';
import { showSuccessAlert, showToast } from '../utils/sweetAlert';
import { signalrService } from '../services/signalrService';
import {
  billingService,
  BillingStatusSummary,
  PaymentQrPublicConfig,
  SepayWebhookLogItem,
} from '../services/billingService';

const { Title, Text } = Typography;
const { Option } = Select;

export const BillingPage: React.FC = () => {
  const location = useLocation();
  const permissions = usePermissions();
  const [activeTab, setActiveTab] = useState<'invoices' | 'bhyt79a' | 'sepay'>(
    location.pathname === '/insurance' ? 'bhyt79a' : 'invoices'
  );
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const { isDarkMode } = useThemeStore();

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [sepayLogs, setSepayLogs] = useState<SepayWebhookLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [qrConfig, setQrConfig] = useState<PaymentQrPublicConfig | null>(null);
  const [liveBillingStatus, setLiveBillingStatus] = useState<BillingStatusSummary | null>(null);
  const [manualTxnRef, setManualTxnRef] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);

  useEffect(() => {
    setActiveTab(location.pathname === '/insurance' ? 'bhyt79a' : 'invoices');
  }, [location.pathname]);

  const fetchBillings = useCallback(async () => {
    setLoading(true);
    try {
      const data = await billingService.getBillings(statusFilter, typeFilter);
      setInvoices(data);
    } catch (error: any) {
      console.error('Failed to fetch billings:', error);
      message.error(error?.response?.data?.message || 'Lỗi khi tải danh sách hóa đơn từ máy chủ');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter]);

  const fetchSepayLogs = useCallback(async () => {
    try {
      const logs = await billingService.getSepayLogs();
      setSepayLogs(logs);
    } catch {
      // Giữ danh sách log hiện tại nếu tải thất bại
    }
  }, []);

  useEffect(() => {
    fetchBillings();
    fetchSepayLogs();
    const unsubscribe = signalrService.subscribeQueueUpdates((event: any) => {
      if (event?.type === 'BillingUpdated' || event?.billingId) {
        fetchBillings();
        fetchSepayLogs();
      }
    });
    return () => unsubscribe();
  }, [fetchBillings, fetchSepayLogs]);

  useEffect(() => {
    if (activeTab === 'sepay') {
      fetchSepayLogs();
    }
  }, [activeTab, fetchSepayLogs]);

  useEffect(() => {
    billingService
      .getPublicQrConfig()
      .then((cfg) => setQrConfig(cfg))
      .catch(() => {
        // Bỏ qua nếu chưa tải được cấu hình public QR
      });
  }, []);

  // Tự động kiểm tra trạng thái thanh toán SePay / VNPay mỗi 3 giây khi mở Modal QR
  useEffect(() => {
    if (!isQrModalOpen || !selectedInvoice) return;

    let isMounted = true;
    const pollStatus = async () => {
      try {
        const latest = await billingService.getBillingStatus(selectedInvoice.id);
        if (!isMounted) return;

        setLiveBillingStatus(latest);

        if (latest.status === 'Paid') {
          clearInterval(timer);
          setIsQrModalOpen(false);
          setManualTxnRef('');
          await fetchBillings();
          showSuccessAlert(
            'Thanh toán Tự động Thành công!',
            `Hóa đơn ${latest.paymentCode} đã được gạch nợ qua ${latest.paymentMethod || 'SePay VietQR'}${latest.transactionRef ? ` (Mã GD: ${latest.transactionRef})` : ''}.`
          );
        } else if (latest.status === 'Cancelled') {
          clearInterval(timer);
          setIsQrModalOpen(false);
          setManualTxnRef('');
          await fetchBillings();
          showToast(`Hóa đơn ${latest.paymentCode} đã chuyển sang trạng thái Đã hủy.`, 'warning');
        }
      } catch {
        // Không làm gián đoạn giao diện nếu mất nhịp mạng tạm thời
      }
    };

    pollStatus();
    const timer = setInterval(pollStatus, 3000);

    return () => {
      isMounted = false;
      clearInterval(timer);
    };
  }, [isQrModalOpen, selectedInvoice, fetchBillings]);

  const filteredInvoices = useMemo(() => {
    const kw = searchKeyword.toLowerCase();
    return invoices.filter((inv) => {
      const code = (inv.maThanhToan || inv.maHoaDon || '').toLowerCase();
      const matchKw =
        !kw ||
        code.includes(kw) ||
        (inv.tenBenhNhan || '').toLowerCase().includes(kw) ||
        (inv.maBenhNhan || '').toLowerCase().includes(kw) ||
        (inv.transactionRef || '').toLowerCase().includes(kw);

      const matchStatus = statusFilter === 'ALL' || inv.trangThai === statusFilter || inv.status === statusFilter;
      const matchType = typeFilter === 'ALL' || inv.loaiHoaDon === typeFilter;
      return matchKw && matchStatus && matchType;
    });
  }, [invoices, searchKeyword, statusFilter, typeFilter]);

  const handleOpenQrModal = (inv: Invoice) => {
    setSelectedInvoice(inv);
    setLiveBillingStatus(null);
    setManualTxnRef('');
    setIsQrModalOpen(true);
  };

  const handleCloseQrModal = () => {
    setIsQrModalOpen(false);
    setLiveBillingStatus(null);
    setManualTxnRef('');
  };

  const handleOpenPrintModal = (inv: Invoice) => {
    setSelectedInvoice(inv);
    setIsPrintModalOpen(true);
  };

  const handleConfirmPayment = useCallback(async (id: string, isTransfer: boolean = false) => {
    const inv = invoices.find((i) => i.id === id);
    const displayCode = inv?.maThanhToan || inv?.maHoaDon || '';
    setSubmittingPayment(true);
    try {
      if (isTransfer) {
        const cleanRef = manualTxnRef.trim();
        if (cleanRef.length < 6) {
          message.warning('Vui lòng nhập mã giao dịch / mã chuẩn chi ngân hàng tối thiểu 6 ký tự.');
          return;
        }
        await billingService.payTransfer(id, cleanRef);
      } else {
        await billingService.payCash(id);
      }

      const newMethod = isTransfer ? 'Chuyển khoản VietQR (Thu ngân đối soát)' : 'Tiền mặt';
      await fetchBillings();
      showSuccessAlert(
        'Thanh toán Thành công!',
        `Đã xác nhận thu viện phí cho hóa đơn ${displayCode} qua ${newMethod}.`
      );
      handleCloseQrModal();
    } catch (error: any) {
      const serverMsg =
        error?.response?.data?.message ||
        error?.response?.data?.Message ||
        error?.message ||
        'Có lỗi xảy ra khi xác nhận thanh toán.';
      message.error(serverMsg);
    } finally {
      setSubmittingPayment(false);
    }
  }, [invoices, manualTxnRef, fetchBillings]);

  const handleSyncSepayNow = useCallback(async (inv: Invoice) => {
    setSubmittingPayment(true);
    try {
      const res = await billingService.syncSepayTransactions(inv.id);
      await Promise.all([fetchBillings(), fetchSepayLogs()]);
      if (res?.status === 'Paid' || Number(res?.matchedProcessedCount ?? 0) > 0) {
        showSuccessAlert(
          'Đối soát SePay Thành công!',
          res?.message || `Hóa đơn ${inv.maThanhToan || inv.maHoaDon} đã nhận tiền thật qua VietQR SePay.`
        );
        handleCloseQrModal();
      } else {
        message.info(res?.message || 'Chưa phát hiện giao dịch chuyển khoản khớp hóa đơn này trên SePay.');
      }
    } catch (error: any) {
      const serverMsg =
        error?.response?.data?.message ||
        error?.response?.data?.Message ||
        error?.message ||
        'Không thể đồng bộ giao dịch trực tiếp từ SePay.';
      message.warning(serverMsg);
    } finally {
      setSubmittingPayment(false);
    }
  }, [fetchBillings, fetchSepayLogs]);

  const renderLoaiHoaDonTag = (loai: string) => {
    switch (loai) {
      case 'Registration':
        return <Tag color="cyan">Khám ban đầu</Tag>;
      case 'ServiceOrder':
        return <Tag color="purple">Cận lâm sàng CLS</Tag>;
      case 'Prescription':
        return <Tag color="green">Toa thuốc</Tag>;
      default:
        return <Tag color="blue">{loai}</Tag>;
    }
  };

  const totalRevenue = invoices
    .filter((i) => i.trangThai === 'Đã thanh toán' || i.status === 'Paid')
    .reduce((sum, i) => sum + (i.tongTien || 0), 0);

  const pendingCount = invoices.filter((i) => i.trangThai === 'Chưa thanh toán' || i.status === 'Unpaid').length;

  const bhyt79aRecords = useMemo(() => {
    return invoices
      .filter((i) => Boolean(i.maTheBHYT && i.maTheBHYT.trim().length > 0) && i.status !== 'Cancelled')
      .map((i) => {
        const card = (i.maTheBHYT || '').trim().toUpperCase();
        const benefitRate = card.startsWith('TE') || card.startsWith('HT') ? 100 : 80;
        const bhytCover = Math.round((i.tongTien || 0) * (benefitRate / 100));
        const patientCopay = Math.max(0, (i.tongTien || 0) - bhytCover);
        return {
          ...i,
          benefitRate,
          bhytCover,
          patientCopay,
        };
      });
  }, [invoices]);

  const bhytEstimated = bhyt79aRecords.reduce((sum, r) => sum + r.bhytCover, 0);

  const handleExportBhyt79a = () => {
    const header = ['MaHoSo', 'MaBenhNhan', 'HoTen', 'SoTheBHYT', 'NgayLap', 'LoaiChiPhi', 'MucHuong(%)', 'TongChiPhi', 'QuyBHYTChiTra', 'NguoiBenhDongChiTra', 'TrangThai'];
    const rows = bhyt79aRecords.map((r) => [
      r.maThanhToan || r.maHoaDon,
      r.maBenhNhan,
      `"${r.tenBenhNhan}"`,
      r.maTheBHYT || '',
      r.ngayLap,
      r.loaiHoaDon,
      r.benefitRate,
      r.tongTien,
      r.bhytCover,
      r.patientCopay,
      `"${r.trangThai}"`,
    ].join(','));
    const csv = 'data:text/csv;charset=utf-8,\uFEFF' + encodeURIComponent([header.join(','), ...rows].join('\n'));
    const a = document.createElement('a');
    a.href = csv;
    a.download = `GiamDinh_BHYT_79a_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    showSuccessAlert('Xuất Bảng kê BHYT 79a-HD thành công!', `Đã xuất ${bhyt79aRecords.length} hồ sơ BHYT hợp lệ.`);
  };

  const columns = useMemo(() => [
    {
      title: 'Mã Thanh Toán',
      dataIndex: 'maHoaDon',
      key: 'maHoaDon',
      render: (_: string, record: Invoice) => (
        <Space direction="vertical" size={2}>
          <Text strong style={{ color: isDarkMode ? '#38bdf8' : '#0284c7', fontFamily: 'monospace' }}>
            {record.maThanhToan || record.maHoaDon}
          </Text>
          {record.transactionRef && (
            <Text type="secondary" style={{ fontSize: 11, fontFamily: 'monospace' }}>
              Ref: {record.transactionRef}
            </Text>
          )}
        </Space>
      ),
    },
    {
      title: 'Bệnh nhân',
      dataIndex: 'tenBenhNhan',
      key: 'tenBenhNhan',
      render: (t: string) => <Text strong style={{ color: isDarkMode ? '#f8fafc' : '#0f172a' }}>{t}</Text>,
    },
    { title: 'Mã BN', dataIndex: 'maBenhNhan', key: 'maBenhNhan', render: (c: string) => <Tag color="blue">{c}</Tag> },
    {
      title: 'Tiền Viện Phí',
      dataIndex: 'tongTien',
      key: 'tongTien',
      render: (val: number) => <Text strong style={{ color: '#f43f5e', fontSize: 16 }}>{formatCurrency(val)}</Text>,
    },
    { title: 'Loại HĐ', dataIndex: 'loaiHoaDon', key: 'loaiHoaDon', render: (val: string) => renderLoaiHoaDonTag(val) },
    { title: 'Phương thức', dataIndex: 'phuongThucThanhToan', key: 'phuongThucThanhToan', render: (val: string) => val || '---' },
    {
      title: 'Trạng thái',
      dataIndex: 'trangThai',
      key: 'trangThai',
      render: (st: string, record: Invoice) => (
        <Space direction="vertical" size={4}>
          <Tag color={st === 'Đã hủy' || record.status === 'Cancelled' ? 'red' : getStatusTagColor(st)}>{st}</Tag>
          {record.ghiChuDoiSoat && (
            <Tooltip title={record.ghiChuDoiSoat}>
              <Tag color="warning" icon={<WarningOutlined />} style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                Cần đối soát SePay
              </Tag>
            </Tooltip>
          )}
        </Space>
      ),
    },
    {
      title: 'Thao tác Thu phí',
      key: 'action',
      render: (_: unknown, record: Invoice) => {
        const isUnpaid = record.status ? record.status === 'Unpaid' : record.trangThai === 'Chưa thanh toán';
        const canSettleThisBill = permissions.canSettleBillType(record.loaiHoaDon);
        const lockReason = !permissions.canProcessBilling
          ? permissions.getLockTooltip('canProcessBilling')
          : 'Khóa theo RBAC: Nhân viên Tiếp nhận chỉ thu phí Khám ban đầu (Registration). Hóa đơn Cận lâm sàng & Toa thuốc thuộc thẩm quyền Quầy Thu ngân.';

        return (
          <Space wrap size={[6, 6]}>
            {isUnpaid ? (
              <>
                <RbacButton
                  allowed={canSettleThisBill}
                  lockTooltip={lockReason}
                  allowedTooltip="Xác nhận đã thu tiền mặt tại quầy"
                  icon={<CheckCircleOutlined />}
                  type="primary"
                  size="small"
                  loading={submittingPayment}
                  allowedStyle={{ background: '#10b981', borderColor: '#10b981' }}
                  onClick={() => handleConfirmPayment(record.id, false)}
                >
                  Thu tiền mặt
                </RbacButton>
                <RbacButton
                  allowed={canSettleThisBill}
                  lockTooltip={lockReason}
                  allowedTooltip="Mở mã VietQR SePay & đối soát giao dịch"
                  icon={<QrcodeOutlined />}
                  size="small"
                  onClick={() => handleOpenQrModal(record)}
                >
                  QR SePay / Đối soát
                </RbacButton>
              </>
            ) : (
              <Button icon={<PrinterOutlined />} size="small" type="dashed" onClick={() => handleOpenPrintModal(record)}>
                In Hóa Đơn
              </Button>
            )}
          </Space>
        );
      },
    },
  ], [isDarkMode, permissions, submittingPayment, handleConfirmPayment]);

  const activeQrUrl = liveBillingStatus?.vietQrUrl || selectedInvoice?.vietQrUrl;
  const activePaymentCode = liveBillingStatus?.paymentCode || selectedInvoice?.maThanhToan || selectedInvoice?.maHoaDon || '';
  const activeDiscrepancyNote = liveBillingStatus?.discrepancyNote || selectedInvoice?.ghiChuDoiSoat;
  const isSandboxMode = liveBillingStatus?.isSandbox ?? selectedInvoice?.isSandbox ?? qrConfig?.isSandbox ?? false;

  return (
    <div className="flex flex-col gap-5 min-w-0">
      {/* Modern Medical Header Banner */}
      <div className="medical-hero-banner relative overflow-hidden rounded-2xl p-5 md:p-7 text-white shadow-lg flex flex-col lg:flex-row justify-between items-start lg:items-center gap-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-semibold bg-white/20 text-white border border-white/30 backdrop-blur-md">
              <span className="status-dot-active bg-emerald-400" /> Viện Phí & Thanh Toán • BHYT & SePay VietQR
            </span>
            {isSandboxMode && (
              <Tag color="gold" style={{ fontWeight: 800, margin: 0 }}>
                SANDBOX TEST MODE
              </Tag>
            )}
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight margin-0">
            Quản lý Viện phí & Hóa đơn Khám chữa bệnh
          </h1>
          <p className="text-sky-100 text-xs md:text-sm mt-1">
            Thu tiền mặt, tạo VietQR SePay đối soát tự động qua Webhook và đối soát thủ công dự phòng
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full lg:w-auto">
          <Input
            placeholder="Tìm mã thanh toán (HAI...), tên BN, mã GD..."
            prefix={<SearchOutlined className="text-sky-300" />}
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            className="w-full sm:w-64 rounded-xl bg-white/95 text-slate-800 border-0"
          />
          <Select value={statusFilter} onChange={setStatusFilter} className="w-full sm:w-40" dropdownStyle={{ borderRadius: '10px' }}>
            <Option value="ALL">Tất cả Trạng thái</Option>
            <Option value="Unpaid">Chưa thanh toán</Option>
            <Option value="Paid">Đã thanh toán</Option>
            <Option value="Cancelled">Đã hủy</Option>
          </Select>
          <Select value={typeFilter} onChange={setTypeFilter} className="w-full sm:w-40" dropdownStyle={{ borderRadius: '10px' }}>
            <Option value="ALL">Tất cả Loại HĐ</Option>
            <Option value="Registration">Khám ban đầu</Option>
            <Option value="ServiceOrder">Cận lâm sàng</Option>
            <Option value="Prescription">Toa thuốc</Option>
          </Select>
        </div>
      </div>

      {/* Role RBAC Lock Banner */}
      {!permissions.isCashier && (
        <Alert
          type="info"
          showIcon
          icon={<LockOutlined />}
          message={
            <span>
              <strong>Phân quyền Thu viện phí ({permissions.roleNameVN}):</strong>{' '}
              {permissions.isReceptionist
                ? 'Nhân viên Tiếp nhận chỉ được phép thu phí Khám ban đầu (Registration). Hóa đơn Cận lâm sàng (CLS) và Toa thuốc đã được khóa an toàn, chỉ Quầy Thu ngân (Cashier) mới có quyền gạch nợ.'
                : 'Quản trị viên (Admin) ở chế độ Chỉ xem, giám sát BHYT 79a và kiểm tra Nhật ký Webhook SePay. Thao tác thu tiền mặt & đối soát gạch nợ đã khóa theo phân quyền RBAC dành riêng cho Thu ngân.'}
            </span>
          }
          style={{ borderRadius: 12, border: '1px solid #bae6fd' }}
        />
      )}

      {isSandboxMode && (
        <Alert
          type="warning"
          showIcon
          message="Đang chạy ở chế độ SEPAY SANDBOX (Test Mode)"
          description={`Tài khoản nhận giả lập: ${qrConfig?.bankCode || 'MB'} - ${qrConfig?.accountNumber || '0000000001'} (${qrConfig?.accountName || 'HOSPITAL AI DEMO'}). Tuyệt đối không chuyển tiền thật vào tài khoản giả lập này; chỉ dùng SePay CLI / mô phỏng giao dịch Sandbox.`}
          style={{ borderRadius: 12 }}
        />
      )}

      {qrConfig && !isSandboxMode && !qrConfig.isConfigured && (
        <Alert
          type="error"
          showIcon
          message="Cảnh báo cấu hình SePay Live chưa đầy đủ"
          description="Hệ thống đang ở chế độ Live nhưng thiếu thông tin ngân hàng hoặc số tài khoản nhận tiền. Vui lòng kiểm tra lại .env và docker-compose.yml."
          style={{ borderRadius: 12 }}
        />
      )}

      <Row gutter={[16, 16]}>
        <Col xs={24} md={8}>
          <Card bordered={false} className="rounded-xl bg-white dark:bg-slate-800 hover-lift">
            <Statistic
              title={<span className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">TỔNG DOANH THU ĐÃ THU</span>}
              value={totalRevenue}
              formatter={(val) => formatCurrency(Number(val))}
              valueStyle={{ color: '#0284c7', fontWeight: 800 }}
              prefix={<DollarOutlined />}
            />
          </Card>
        </Col>

        <Col xs={24} md={8}>
          <Card bordered={false} className="rounded-xl bg-white dark:bg-slate-800 hover-lift">
            <Statistic
              title={<span className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">QUỸ BHYT CHI TRẢ (QĐ 1351/QĐ-BHXH)</span>}
              value={bhytEstimated}
              formatter={(val) => formatCurrency(Number(val))}
              valueStyle={{ color: '#10b981', fontWeight: 800 }}
              prefix={<SafetyCertificateOutlined />}
            />
          </Card>
        </Col>

        <Col xs={24} md={8}>
          <Card bordered={false} className="rounded-xl bg-white dark:bg-slate-800 hover-lift">
            <Statistic
              title={<span className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">HÓA ĐƠN CHỜ THU PHÍ</span>}
              value={pendingCount}
              valueStyle={{ color: '#f59e0b', fontWeight: 800 }}
              suffix="hóa đơn"
            />
          </Card>
        </Col>
      </Row>

      <Card
        bordered={false}
        className="rounded-xl bg-white dark:bg-slate-800 hover-lift"
      >
        <Tabs
          activeKey={activeTab}
          onChange={(k) => setActiveTab(k as any)}
          items={[
            {
              key: 'invoices',
              label: (
                <span className="font-semibold">
                  <DollarOutlined /> Hóa đơn Viện phí ({filteredInvoices.length})
                </span>
              ),
              children: (
                <Table
                  dataSource={filteredInvoices}
                  columns={columns}
                  rowKey="id"
                  loading={loading}
                  scroll={{ x: 'max-content' }}
                  pagination={{ pageSize: 10, showTotal: (t) => `Tổng ${t} hóa đơn` }}
                />
              ),
            },
            {
              key: 'bhyt79a',
              label: (
                <span className="font-semibold">
                  <SafetyCertificateOutlined /> Giám định BHYT Mẫu 79a-HD ({bhyt79aRecords.length})
                </span>
              ),
              children: (
                <div>
                  <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
                    <div>
                      <Text strong className="text-base text-sky-700 dark:text-sky-300 block">
                        Bảng kê Thanh toán Chi phí KCB Ngoại trú BHYT (Mẫu C79a-HD)
                      </Text>
                      <Text type="secondary" style={{ fontSize: 12.5 }}>
                        Tổng hợp trực tiếp từ dữ liệu hóa đơn & mã thẻ BHYT người bệnh trong CSDL SQL Server.
                      </Text>
                    </div>
                    <Button
                      type="primary"
                      icon={<DownloadOutlined />}
                      style={{ backgroundColor: '#0284c7' }}
                      onClick={handleExportBhyt79a}
                    >
                      Xuất Bảng kê 79a-HD (CSV)
                    </Button>
                  </div>
                  <Table
                    dataSource={bhyt79aRecords}
                    rowKey="id"
                    loading={loading}
                    scroll={{ x: 'max-content' }}
                    pagination={{ pageSize: 10 }}
                    columns={[
                      { title: 'Mã Hồ sơ', dataIndex: 'maThanhToan', key: 'maThanhToan', render: (v: string, r: any) => <Tag color="blue" className="font-mono">{v || r.maHoaDon}</Tag> },
                      {
                        title: 'Người bệnh',
                        key: 'patient',
                        render: (_: any, r: any) => (
                          <div>
                            <Text strong>{r.tenBenhNhan}</Text>
                            <div className="text-xs text-slate-500">{r.maBenhNhan} • {r.gioiTinh || 'Nam'}</div>
                          </div>
                        ),
                      },
                      { title: 'Mã thẻ BHYT', dataIndex: 'maTheBHYT', key: 'maTheBHYT', render: (c: string) => <Tag color="green" className="font-mono font-semibold">{c}</Tag> },
                      { title: 'Mức hưởng', dataIndex: 'benefitRate', key: 'benefitRate', render: (rate: number) => <Tag color={rate === 100 ? 'purple' : 'cyan'}>{rate}%</Tag> },
                      { title: 'Tổng chi phí', dataIndex: 'tongTien', key: 'tongTien', render: (v: number) => formatCurrency(v) },
                      { title: 'Quỹ BHYT chi trả', dataIndex: 'bhytCover', key: 'bhytCover', render: (v: number) => <Text strong style={{ color: '#10b981' }}>{formatCurrency(v)}</Text> },
                      { title: 'BN đồng chi trả', dataIndex: 'patientCopay', key: 'patientCopay', render: (v: number) => <Text strong style={{ color: '#f43f5e' }}>{formatCurrency(v)}</Text> },
                      { title: 'Trạng thái', dataIndex: 'trangThai', key: 'trangThai', render: (st: string) => <Tag color={getStatusTagColor(st)}>{st}</Tag> },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: 'sepay',
              label: (
                <span className="font-semibold">
                  <AuditOutlined /> Nhật ký Đối soát SePay VietQR ({sepayLogs.length})
                </span>
              ),
              children: (
                <Table
                  dataSource={sepayLogs}
                  rowKey="id"
                  loading={loading}
                  scroll={{ x: 'max-content' }}
                  pagination={{ pageSize: 10 }}
                  columns={[
                    { title: 'SePay Txn ID', dataIndex: 'sepayTransactionId', key: 'sepayTransactionId', render: (v: number) => <Tag color="blue" className="font-mono">#{v}</Tag> },
                    { title: 'Mã Thanh toán', dataIndex: 'paymentCode', key: 'paymentCode', render: (v: string) => <Text strong className="font-mono text-sky-600">{v}</Text> },
                    {
                      title: 'Bệnh nhân',
                      key: 'patient',
                      render: (_: any, r: SepayWebhookLogItem) => (
                        <div>
                          <Text strong>{r.patientName}</Text>
                          <div className="text-xs text-slate-500 font-mono">{r.patientCode}</div>
                        </div>
                      ),
                    },
                    { title: 'Ngân hàng / Ref', key: 'bank', render: (_: any, r: SepayWebhookLogItem) => <span>{r.gateway || 'MBBank'} • <code className="text-xs">{r.referenceCode}</code></span> },
                    { title: 'Số tiền nhận', dataIndex: 'transferAmount', key: 'transferAmount', render: (v: number) => <Text strong style={{ color: '#0284c7' }}>{formatCurrency(v)}</Text> },
                    { title: 'Phải thu', dataIndex: 'expectedAmount', key: 'expectedAmount', render: (v?: number) => formatCurrency(v || 0) },
                    {
                      title: 'Trạng thái đối soát',
                      dataIndex: 'processingStatus',
                      key: 'processingStatus',
                      render: (s: string) => {
                        const statusMap: Record<string, { color: string; label: string }> = {
                          Processed: { color: 'success', label: 'Khớp thành công' },
                          Matched: { color: 'success', label: 'Khớp thành công' },
                          Discrepancy_Underpaid: { color: 'warning', label: 'Chuyển thiếu tiền' },
                          Discrepancy_Overpaid: { color: 'warning', label: 'Chuyển thừa tiền' },
                          AmountMismatch: { color: 'warning', label: 'Lệch số tiền' },
                          Late_AfterPaid: { color: 'orange', label: 'Trễ (HĐ đã thanh toán)' },
                          Late_AfterCancelled: { color: 'red', label: 'Trễ (HĐ đã hủy)' },
                          Ignored_WrongAccount: { color: 'red', label: 'Sai tài khoản nhận' },
                          Ignored_InvalidCode: { color: 'default', label: 'Thiếu/Sai mã HAI' },
                          Ignored_NotFound: { color: 'default', label: 'Không tìm thấy HĐ' },
                          Ignored_OutTransfer: { color: 'default', label: 'Giao dịch tiền ra' },
                          Ignored_Duplicate: { color: 'default', label: 'Webhook trùng lặp' },
                          Ignored_DuplicateRef: { color: 'red', label: 'Trùng mã tham chiếu' },
                        };
                        const mapped = statusMap[s] || { color: 'default', label: s };
                        return <Tag color={mapped.color}>{mapped.label}</Tag>;
                      },
                    },
                    { title: 'Ghi chú đối soát', dataIndex: 'note', key: 'note', ellipsis: true },
                  ]}
                />
              ),
            },
          ]}
        />
      </Card>

      {/* Modal QR Chuyển khoản SePay VietQR + Auto-Poll + Đối soát thủ công */}
      <Modal
        title={
          <Space>
            <span style={{ color: isDarkMode ? '#38bdf8' : '#0369a1', fontWeight: 800 }}>
              Thu Viện Phí VietQR (SePay)
            </span>
            {isSandboxMode && <Tag color="orange" style={{ fontWeight: 800 }}>SANDBOX</Tag>}
          </Space>
        }
        open={isQrModalOpen}
        onCancel={handleCloseQrModal}
        footer={null}
        width={520}
        style={{ textAlign: 'center' }}
      >
        {selectedInvoice && (
          <div>
            {isSandboxMode && (
              <Alert
                type="info"
                showIcon
                message="MÔI TRƯỜNG KIỂM THỬ SANDBOX — KHÔNG CHUYỂN TIỀN THẬT"
                style={{ marginBottom: 12, textAlign: 'left', borderRadius: 10 }}
              />
            )}

            <div style={{ backgroundColor: '#f0f9ff', padding: 12, borderRadius: 12, border: '1px solid #bae6fd', marginBottom: 14 }}>
              <Title level={4} style={{ margin: 0, color: '#0369a1' }}>
                {selectedInvoice.tenBenhNhan}
              </Title>
              <Text type="secondary" style={{ fontSize: 13 }}>
                Mã BN: <strong>{selectedInvoice.maBenhNhan}</strong> • Mã TT:{' '}
                <strong style={{ fontFamily: 'monospace', color: '#0284c7' }}>{activePaymentCode}</strong>
              </Text>
            </div>

            {activeDiscrepancyNote && (
              <Alert
                type="warning"
                showIcon
                icon={<WarningOutlined />}
                message="Phát hiện chênh lệch / ngoại lệ Webhook SePay — Cần Thu ngân kiểm tra"
                description={activeDiscrepancyNote}
                style={{ textAlign: 'left', marginBottom: 14, borderRadius: 10 }}
              />
            )}

            <div style={{ margin: '0 auto 14px', width: 240, padding: 12, border: '2px solid #0284c7', borderRadius: 16, background: '#fff', boxShadow: '0 8px 24px rgba(2, 132, 199, 0.15)' }}>
              {activeQrUrl ? (
                <Image
                  src={activeQrUrl}
                  alt="VietQR SePay Payment"
                  width={216}
                  preview={false}
                />
              ) : (
                <div style={{ padding: 24 }}>
                  <Spin />
                  <div style={{ marginTop: 8, fontSize: 12, color: '#64748b' }}>
                    Chưa có URL QR từ cấu hình Backend
                  </div>
                </div>
              )}
            </div>

            <Title level={2} style={{ color: '#f43f5e', margin: '0 0 8px', fontWeight: 900 }}>
              {formatCurrency(selectedInvoice.tongTien)}
            </Title>

            <div style={{ marginBottom: 12 }}>
              <Tag color="processing" icon={<SyncOutlined spin />} style={{ padding: '4px 12px', fontSize: 12 }}>
                Đang lắng nghe Webhook SePay tự động (3 giây/lần)...
              </Tag>
            </div>

            <div style={{ textAlign: 'left', backgroundColor: isDarkMode ? '#1e293b' : '#f8fafc', padding: 12, borderRadius: 8, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div>Ngân hàng thụ hưởng: <strong style={{ color: '#0284c7' }}>{qrConfig?.bankCode || 'MB'} ({qrConfig?.bankBin || '970422'})</strong></div>
              <div>
                {qrConfig?.qrUseSubAccount && qrConfig?.subAccount ? 'Số tài khoản VA (SePay): ' : 'Số tài khoản: '}
                <strong style={{ color: '#0369a1', fontFamily: 'monospace', fontSize: 14 }}>{qrConfig?.accountNumber || '---'}</strong>
                {qrConfig?.qrUseSubAccount && qrConfig?.subAccount && (
                  <Tag color="cyan" style={{ marginLeft: 8, fontSize: 10 }}>VA</Tag>
                )}
              </div>
              <div>Tên tài khoản: <strong>{qrConfig?.accountName || '---'}</strong></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>
                  Nội dung CK bắt buộc:{' '}
                  <strong style={{ color: '#f43f5e', fontFamily: 'monospace' }}>{activePaymentCode}</strong>
                </span>
                <Button
                  size="small"
                  type="text"
                  icon={<CopyOutlined />}
                  onClick={() => {
                    navigator.clipboard.writeText(activePaymentCode);
                    showToast(`Đã sao chép mã ${activePaymentCode}`, 'success');
                  }}
                />
              </div>
            </div>

            {qrConfig?.sepayApiSyncEnabled && permissions.canSettleBillType(selectedInvoice.loaiHoaDon) && (
              <div style={{ marginTop: 14, padding: 12, borderRadius: 10, backgroundColor: isDarkMode ? '#0f172a' : '#f0f9ff', border: '1px solid #bae6fd', textAlign: 'left' }}>
                <Text strong style={{ fontSize: 12.5, color: '#0369a1', display: 'block', marginBottom: 6 }}>
                  Đồng bộ giao dịch SePay thật về máy chủ nội bộ (Local):
                </Text>
                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 10 }}>
                  Sau khi khách chuyển khoản thật vào VietQR bên trên, bấm nút dưới để kéo trực tiếp sao kê mới nhất từ SePay mà không cần chờ Webhook hoặc dùng ngrok.
                </Text>
                <Button
                  type="primary"
                  block
                  size="large"
                  icon={<SyncOutlined />}
                  loading={submittingPayment}
                  style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', fontWeight: 700, borderRadius: 8 }}
                  onClick={() => handleSyncSepayNow(selectedInvoice)}
                >
                  Kiểm tra giao dịch SePay ngay
                </Button>
              </div>
            )}

            <div style={{ marginTop: 14, padding: 12, borderRadius: 10, border: '1px dashed #cbd5e1', textAlign: 'left' }}>
              <Text strong style={{ fontSize: 12.5, display: 'block', marginBottom: 6 }}>
                Đối soát thủ công dự phòng (nếu Webhook chậm hoặc xử lý chênh lệch tiền):
              </Text>
              <Input
                placeholder="Nhập mã giao dịch / mã chuẩn chi ngân hàng (≥ 6 ký tự)..."
                value={manualTxnRef}
                disabled={!permissions.canSettleBillType(selectedInvoice.loaiHoaDon)}
                onChange={(e) => setManualTxnRef(e.target.value)}
                style={{ marginBottom: 10 }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                <Button onClick={handleCloseQrModal}>Đóng</Button>
                <RbacButton
                  allowed={permissions.canSettleBillType(selectedInvoice.loaiHoaDon)}
                  lockTooltip={permissions.getLockTooltip('canProcessBilling')}
                  allowedTooltip="Xác nhận đối soát giao dịch chuyển khoản"
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  loading={submittingPayment}
                  extraDisabled={manualTxnRef.trim().length < 6}
                  allowedStyle={{ background: '#10b981', borderColor: '#10b981' }}
                  onClick={() => handleConfirmPayment(selectedInvoice.id, true)}
                >
                  Xác nhận Đối soát Thủ công
                </RbacButton>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal In Hóa Đơn Xem trước */}
      <Modal
        title={<span style={{ color: isDarkMode ? '#38bdf8' : '#0369a1' }}>Xem trước Hóa đơn Thu tiền Viện phí</span>}
        open={isPrintModalOpen}
        onCancel={() => setIsPrintModalOpen(false)}
        width={680}
        footer={[
          <Button key="close" onClick={() => setIsPrintModalOpen(false)}>Đóng</Button>,
          <Button
            key="print"
            type="primary"
            icon={<PrinterOutlined />}
            style={{ backgroundColor: '#0284c7', borderColor: '#0284c7' }}
            onClick={() => {
              window.print();
              showToast('Đã gửi lệnh tới máy in hóa đơn y tế!', 'success');
            }}
          >
            In Hóa Đơn (A5/A4)
          </Button>,
        ]}
      >
        {selectedInvoice && (
          <div
            id="printable-invoice"
            style={{
              padding: '20px 24px',
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              background: '#ffffff',
              color: '#0f172a',
              fontFamily: "'Be Vietnam Pro', 'Times New Roman', serif",
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #0284c7', paddingBottom: 10, marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#0369a1', textTransform: 'uppercase' }}>
                  BỆNH VIỆN ĐA KHOA D-MEDICAL BÌNH DƯƠNG
                </div>
                <div style={{ fontSize: 11.5, color: '#475569' }}>
                  Địa chỉ: Số 01 Đường Lê Lợi, P. Phú Cường, TP. Thủ Dầu Một, Bình Dương • Hotline: (0274) 3822 999
                </div>
              </div>
              <div style={{ textAlign: 'right', fontSize: 11.5, color: '#475569' }}>
                <div>Số phiếu: <strong style={{ fontFamily: 'monospace', color: '#0369a1' }}>{selectedInvoice.maThanhToan || selectedInvoice.maHoaDon}</strong></div>
                <div>Loại: <strong>{selectedInvoice.loaiHoaDon === 'Prescription' ? 'Tiền thuốc' : selectedInvoice.loaiHoaDon === 'ServiceOrder' ? 'Cận lâm sàng' : 'Khám ban đầu'}</strong></div>
              </div>
            </div>

            <div style={{ textAlign: 'center', marginBottom: 14 }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: '#0369a1', textTransform: 'uppercase' }}>
                BIÊN LAI THU TIỀN VIỆN PHÍ &amp; DỊCH VỤ Y TẾ
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>
                Ngày lập: {selectedInvoice.ngayLap}
                {selectedInvoice.ngayThanhToan ? ` • Ngày thanh toán: ${selectedInvoice.ngayThanhToan}` : ''}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 14px', padding: '10px 12px', background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 6, marginBottom: 14, fontSize: 12.5 }}>
              <div>Người bệnh: <strong style={{ textTransform: 'uppercase' }}>{selectedInvoice.tenBenhNhan}</strong></div>
              <div>Mã BN: <strong style={{ fontFamily: 'monospace', color: '#0284c7' }}>{selectedInvoice.maBenhNhan}</strong></div>
              <div>Giới tính / Ngày sinh: <strong>{selectedInvoice.gioiTinh || '—'} • {selectedInvoice.ngaySinh || '—'}</strong></div>
              <div>Thẻ BHYT: <strong style={{ fontFamily: 'monospace' }}>{selectedInvoice.maTheBHYT || 'Không có (Viện phí)'}</strong></div>
              {selectedInvoice.soDienThoai && <div>Điện thoại: <strong style={{ fontFamily: 'monospace' }}>{selectedInvoice.soDienThoai}</strong></div>}
              {selectedInvoice.maLuotKham && <div>Mã lượt khám: <strong style={{ fontFamily: 'monospace' }}>{selectedInvoice.maLuotKham}</strong></div>}
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, marginBottom: 14 }}>
              <thead>
                <tr style={{ background: '#f1f5f9', borderBottom: '1.5px solid #0284c7' }}>
                  <th style={{ padding: '6px 8px', textAlign: 'center', width: '7%' }}>STT</th>
                  <th style={{ padding: '6px 8px', textAlign: 'left' }}>Nội dung thu / Dịch vụ kỹ thuật</th>
                  <th style={{ padding: '6px 8px', textAlign: 'center', width: '10%' }}>SL</th>
                  <th style={{ padding: '6px 8px', textAlign: 'right', width: '20%' }}>Đơn giá</th>
                  <th style={{ padding: '6px 8px', textAlign: 'right', width: '22%' }}>Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {selectedInvoice.items && selectedInvoice.items.map((item, index) => (
                  <tr key={index} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '6px 8px', textAlign: 'center' }}>{index + 1}</td>
                    <td style={{ padding: '6px 8px' }}>{item.tenDichVu}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'center' }}>{item.soLuong}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right' }}>{formatCurrency(item.donGia)}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 600 }}>{formatCurrency(item.thanhTien)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
              <div>
                <div style={{ fontSize: 12.5 }}>
                  Trạng thái: <strong style={{ color: selectedInvoice.status === 'Paid' ? '#059669' : '#d97706' }}>{selectedInvoice.trangThai}</strong>
                  {selectedInvoice.phuongThucThanhToan ? ` (${selectedInvoice.phuongThucThanhToan})` : ''}
                </div>
                {selectedInvoice.transactionRef && (
                  <div style={{ fontSize: 11.5, color: '#64748b', fontFamily: 'monospace' }}>
                    Mã giao dịch: {selectedInvoice.transactionRef}
                  </div>
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 11.5, color: '#64748b' }}>TỔNG TIỀN THANH TOÁN</div>
                <strong style={{ fontSize: 18, color: '#dc2626' }}>{formatCurrency(selectedInvoice.tongTien)}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22, paddingTop: 10, fontSize: 12, textAlign: 'center' }}>
              <div style={{ width: '42%' }}>
                <strong>NGƯỜI NỘP TIỀN</strong>
                <div style={{ color: '#64748b', marginTop: 28 }}>{selectedInvoice.tenBenhNhan}</div>
              </div>
              <div style={{ width: '42%' }}>
                <strong>THU NGÂN VIỆN PHÍ</strong>
                <div style={{ color: '#0369a1', fontWeight: 700, marginTop: 28 }}>
                  {selectedInvoice.nguoiThuTien || 'Quầy Thu Ngân D-Medical Bình Dương'}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
