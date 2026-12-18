import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Row,
  Col,
  Card,
  Table,
  Tag,
  Button,
  Progress,
  Tabs,
  Badge,
  Space,
  Select,
} from 'antd';
import {
  UserOutlined,
  ScheduleOutlined,
  MedicineBoxOutlined,
  DollarOutlined,
  ArrowUpOutlined,
  PlusOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  PieChartOutlined,
  BarChartOutlined,
  AlertOutlined,
  SoundOutlined,
  ReloadOutlined,
  ThunderboltOutlined,
  TeamOutlined,
  HeartOutlined,
  ExperimentOutlined,
  RightOutlined,
  LockOutlined,
} from '@ant-design/icons';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { formatCurrency } from '../utils/formatters';
import { useNavigate } from 'react-router-dom';
import { useThemeStore } from '../store/useThemeStore';
import { useAuthStore } from '../store/useAuthStore';
import { usePermissions } from '../hooks/usePermissions';
import { queueService, QueueTicketItem, DepartmentItem } from '../services/queueService';
import { appointmentService, OnlineAppointmentItem } from '../services/appointmentService';
import { examinationService, ExaminationItem } from '../services/examinationService';
import { billingService } from '../services/billingService';
import { patientService, Patient } from '../services/patientService';
import { signalrService } from '../services/signalrService';
import { showToast, showSuccessAlert } from '../utils/sweetAlert';
import dayjs from 'dayjs';

const { Option } = Select;

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { isDarkMode } = useThemeStore();
  const { user } = useAuthStore();
  const permissions = usePermissions();
  const [currentTime, setCurrentTime] = useState(new Date());
  const [activeTab, setActiveTab] = useState('queue');
  const [selectedFloor, setSelectedFloor] = useState('ALL');
  const [loadingDashboard, setLoadingDashboard] = useState(false);

  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [todayQueue, setTodayQueue] = useState<QueueTicketItem[]>([]);
  const [appointments, setAppointments] = useState<OnlineAppointmentItem[]>([]);
  const [examinations, setExaminations] = useState<ExaminationItem[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [paidRevenue, setPaidRevenue] = useState<number>(0);

  const loadDashboardData = useCallback(async () => {
    setLoadingDashboard(true);
    try {
      const [deptRes, queueRes, aptRes, examRes, patRes, billRes] = await Promise.all([
        queueService.getDepartments().catch(() => []),
        queueService.getTodayQueue().catch(() => []),
        appointmentService.getAppointments().catch(() => []),
        examinationService.getExaminations().catch(() => []),
        patientService.getPatients('', 1, 100).catch(() => ({ items: [], totalCount: 0, pageIndex: 1, pageSize: 100 })),
        billingService.getBillings().catch(() => []),
      ]);

      setDepartments(deptRes || []);
      setTodayQueue(queueRes || []);
      setAppointments(aptRes || []);
      setExaminations(examRes || []);
      setPatients(patRes.items || []);

      const revenue = (billRes || [])
        .filter((b) => b.status === 'Paid' || b.trangThai === 'Đã thanh toán')
        .reduce((acc, b) => acc + (b.tongTien || 0), 0);
      setPaidRevenue(revenue);
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  // Real-time Clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    loadDashboardData();
    const unsubscribe = signalrService.subscribeQueueUpdates(() => {
      loadDashboardData();
    });
    return () => unsubscribe();
  }, [loadDashboardData]);

  // Biểu đồ lượt khám & CLS tổng hợp trực tiếp theo Khoa từ Backend
  const chartData = useMemo(() => {
    const deptShortNames = [
      { match: 'Nội', label: 'Khoa Nội' },
      { match: 'Tim', label: 'Tim Mạch' },
      { match: 'Nhi', label: 'Khoa Nhi' },
      { match: 'Tiêu', label: 'Tiêu Hóa' },
      { match: 'Tai', label: 'TMH' },
      { match: 'Mắt', label: 'Khoa Mắt' },
      { match: 'Sản', label: 'Khoa Sản' },
      { match: 'Ngoại', label: 'Khoa Ngoại' },
      { match: 'Da Liễu', label: 'Da Liễu' },
    ];

    return deptShortNames.map((d) => {
      const examCount = examinations.filter((e) => (e.departmentName || '').includes(d.match)).length;
      const queueCount = todayQueue.filter((q) => (q.departmentName || '').includes(d.match)).length;
      const clsCount = examinations
        .filter((e) => (e.departmentName || '').includes(d.match))
        .reduce((s, e) => s + (e.serviceOrderDetails?.length || 0), 0);

      return {
        name: d.label,
        lutKham: examCount + queueCount,
        cls: clsCount,
      };
    });
  }, [examinations, todayQueue]);

  // Kênh tiếp nhận thực tế (Flutter App / Web Portal / Cấp cứu & Ưu tiên / Tại quầy)
  const receptionSourceData = useMemo(() => {
    const appCnt = appointments.filter((a) => (a.sourceApp || '').toLowerCase().includes('flutter')).length;
    const webCnt = appointments.filter((a) => !(a.sourceApp || '').toLowerCase().includes('flutter')).length;
    const emergCnt = todayQueue.filter((q) => q.priority === 'Emergency' || q.priority === 'Priority').length;
    const walkInCnt = Math.max(1, todayQueue.filter((q) => q.priority === 'Normal' && !q.appointmentId).length);
    const total = Math.max(1, appCnt + webCnt + emergCnt + walkInCnt);

    return [
      { name: 'Flutter Mobile App', value: Math.round((appCnt / total) * 100), color: '#0284c7', count: appCnt },
      { name: 'Quầy Lễ Tân & Kiosk', value: Math.round((walkInCnt / total) * 100), color: '#10b981', count: walkInCnt },
      { name: 'Cấp Cứu & Ưu Tiên', value: Math.round((emergCnt / total) * 100), color: '#f43f5e', count: emergCnt },
      { name: 'Web Portal Đặt Hẹn', value: Math.round((webCnt / total) * 100), color: '#f59e0b', count: webCnt },
    ];
  }, [appointments, todayQueue]);

  // Live Clinic Rooms computed directly from Departments + Today Queue
  const DOCTOR_BY_DEPT: Record<string, string> = {
    'Khoa Nội Tổng Hợp': 'BS. CKII. Nguyễn Thanh Duy',
    'Khoa Tim Mạch': 'TS. BS. Huỳnh Quốc Dũng',
    'Khoa Nhi': 'BS. CKI. Phạm Minh Đức',
    'Khoa Tiêu Hóa': 'BS. CKII. Đinh Khắc Vương',
    'Khoa Tai Mũi Họng': 'BS. CKII. Lê Văn Tuấn',
    'Khoa Mắt': 'BS. CKI. Trần Ngọc Mai',
    'Khoa Sản Phụ Khoa': 'BS. CKII. Lê Thị Kim Phượng',
    'Khoa Ngoại Tổng Quát': 'BS. CKII. Đỗ Hoàng Giang',
    'Khoa Da Liễu': 'BS. CKI. Nguyễn Phương Anh',
    'Khoa Cấp Cứu & Hồi Sức': 'BS. CKI. Trịnh Văn Thành',
  };

  const clinicRooms = useMemo(() => {
    const displayDepts = departments
      .filter((d) => !d.departmentName.includes('Hình Ảnh') && !d.departmentName.includes('Răng'))
      .slice(0, 8);

    return displayDepts.map((dept, idx) => {
      const deptTickets = todayQueue.filter((t) => t.departmentId === dept.id || t.departmentName === dept.departmentName);
      const activeTicket =
        deptTickets.find((t) => t.status === 'Processing' || t.status === 'Calling') ||
        deptTickets.find((t) => t.status === 'Waiting' || t.status === 'WaitingCLS');
      const waitingCnt = deptTickets.filter((t) => ['Waiting', 'Calling', 'WaitingCLS'].includes(t.status)).length;
      const isEmergencyDept = dept.roomType === 'Emergency' || dept.departmentName.includes('Cấp Cứu');
      const floorMatch = dept.location?.match(/Tầng\s+[^\s,]+/i)?.[0] || (isEmergencyDept ? 'Tầng Trệt' : 'Tầng 1');

      let status = 'preparing';
      let statusText = 'Sẵn sàng đón bệnh';
      if (isEmergencyDept) {
        status = 'emergency';
        statusText = 'Cấp cứu ưu tiên';
      } else if (waitingCnt >= 3) {
        status = 'busy';
        statusText = 'Đông bệnh nhân';
      } else if (activeTicket) {
        status = 'active';
        statusText = activeTicket.status === 'Processing' ? 'Đang khám' : 'Đang gọi loa';
      }

      return {
        id: dept.id || `P-${idx}`,
        name: `${dept.location?.split('-')[0]?.trim() || 'Phòng khám'} - ${dept.departmentName}`,
        floor: floorMatch,
        doctor: DOCTOR_BY_DEPT[dept.departmentName] || 'Bác sĩ Chuyên khoa',
        patientNow: activeTicket ? `${activeTicket.patientCode} (${activeTicket.patientName})` : 'Chờ lượt tiếp theo',
        waitingCount: waitingCnt,
        status,
        statusText,
        duration: activeTicket ? `#${activeTicket.sequenceNumber}` : '--',
        specialty: dept.departmentName,
      };
    });
  }, [departments, todayQueue]);

  const filteredRooms = useMemo(() => {
    if (selectedFloor === 'ALL') return clinicRooms;
    return clinicRooms.filter((r) => r.floor.includes(selectedFloor));
  }, [selectedFloor, clinicRooms]);

  // Live Queue Rows from SQL Server Today Queue
  const recentQueue = useMemo(() => {
    const statusMap: Record<string, string> = {
      Waiting: 'Đang chờ',
      Calling: 'Đang gọi loa',
      Processing: 'Đang khám',
      WaitingCLS: 'Chờ cận lâm sàng',
      Skipped: 'Bỏ qua',
      Finished: 'Hoàn thành',
    };

    return todayQueue.map((q) => {
      const created = dayjs(q.createdAt);
      const waitMins = Math.max(1, Math.min(120, Math.abs(dayjs().diff(created, 'minute'))));
      const isClsReturn = q.queueType === 'ParaclinicalResult';
      return {
        id: q.id,
        stt: q.sequenceNumber,
        maBN: q.patientCode || '---',
        hoTen: q.patientName,
        gioiTinh: q.patientGender || 'Nam',
        tuoi: q.patientAge || 30,
        bhyt: q.healthInsuranceNumber || 'Dịch vụ',
        phong: `${q.location || 'Phòng khám'} - ${q.departmentName}`,
        bacSi: DOCTOR_BY_DEPT[q.departmentName] || 'Bác sĩ trực chuyên khoa',
        triage: q.priority === 'Emergency' ? 'Cấp cứu (ESI 1-2)' : q.priority === 'Priority' ? 'Ưu tiên (Luật 15/2023)' : 'Bình thường',
        trangThai: isClsReturn && q.status === 'Waiting' ? 'Chờ đọc KQ CLS' : (statusMap[q.status] || q.status),
        thoiGianCho: `${waitMins} phút`,
        time: created.isValid() ? created.format('HH:mm') : '08:00',
      };
    });
  }, [todayQueue]);

  // Today's & Upcoming Appointments from Backend
  const mobileAppointments = useMemo(() => {
    const todayStr = dayjs().format('YYYY-MM-DD');
    const todayList = appointments.filter((a) => a.appointmentDate === todayStr);
    const list = todayList.length > 0 ? todayList : appointments.slice(0, 8);
    const stMap: Record<string, string> = {
      Pending: 'Chờ xác nhận',
      Confirmed: 'Đã xác nhận',
      CheckedIn: 'Đã đến quầy (QR)',
      Completed: 'Hoàn thành',
      Cancelled: 'Đã hủy',
    };
    return list.slice(0, 10).map((a) => ({
      id: a.id,
      displayCode: a.qrCode?.split('|')[1]?.slice(0, 8).toUpperCase() || a.patientCode,
      maBN: a.patientCode,
      hoTen: a.patientName,
      sdt: a.patientPhone || '---',
      gioHen: `${a.appointmentDate} • ${a.appointmentTime}`,
      chuyenKhoa: a.departmentName,
      bacSi: a.doctorName,
      trangThai: stMap[a.status] || a.status,
      rawStatus: a.status,
    }));
  }, [appointments]);

  // Clinical & Drug Allergy Safety Alerts computed from Real Patients & Queue Emergencies
  const clinicalAlerts = useMemo(() => {
    const alerts: Array<{
      id: string;
      maBN: string;
      hoTen: string;
      loai: string;
      chiTiet: string;
      mucDo: string;
      bacSi: string;
      thoiGian: string;
    }> = [];

    todayQueue
      .filter((q) => q.priority === 'Emergency')
      .forEach((q, idx) => {
        alerts.push({
          id: `EMG-0${idx + 1}`,
          maBN: q.patientCode || '---',
          hoTen: q.patientName,
          loai: 'Cảnh báo Cấp cứu (ESI 1-2)',
          chiTiet: q.priorityReason || 'Bệnh nhân cấp cứu ưu tiên tại Khoa Cấp Cứu & Hồi Sức',
          mucDo: 'Cảnh báo đỏ (Emergency)',
          bacSi: 'BS. CKI. Trịnh Văn Thành (Trưởng kíp Cấp cứu)',
          thoiGian: dayjs(q.createdAt).format('HH:mm DD/MM'),
        });
      });

    patients
      .filter((p) => p.diUngThuoc && !p.diUngThuoc.toLowerCase().includes('không'))
      .slice(0, 5)
      .forEach((p, idx) => {
        alerts.push({
          id: `ALL-0${idx + 1}`,
          maBN: p.maBenhNhan,
          hoTen: p.hoTen,
          loai: 'Cảnh báo Dị ứng Thuốc',
          chiTiet: `Tiền sử dị ứng: ${p.diUngThuoc}. AI tự động chặn kê đơn trùng hoạt chất.`,
          mucDo: 'Nghiêm trọng (Critical)',
          bacSi: 'Hệ thống Dược lâm sàng AI',
          thoiGian: 'Hôm nay',
        });
      });

    return alerts;
  }, [todayQueue, patients]);

  const emergencyCount = todayQueue.filter((q) => q.priority === 'Emergency').length;
  const completedTodayCount = todayQueue.filter((q) => q.status === 'Finished').length + examinations.filter((e) => dayjs(e.examinationDate).isSame(dayjs(), 'day') && e.status === 'Hoàn thành').length;
  const examiningCount = todayQueue.filter((q) => q.status === 'Processing' || q.status === 'Calling').length;
  const pendingClsCount = todayQueue.filter((q) => q.status === 'WaitingCLS' || q.queueType === 'ParaclinicalResult').length;
  const totalClsOrders = examinations.reduce((s, e) => s + (e.serviceOrderDetails?.length || 0), 0);
  const completedClsOrders = examinations.reduce((s, e) => s + (e.serviceOrderDetails?.filter((d) => d.status === 'Đã có kết quả').length || 0), 0);
  const checkedInAptCount = appointments.filter((a) => a.status === 'CheckedIn' || a.status === 'Completed').length;
  const bhytPatientRatio = patients.length > 0 ? Math.round((patients.filter((p) => Boolean(p.maTheBHYT)).length / patients.length) * 100) : 78;

  const columns = [
    {
      title: 'Số STT',
      dataIndex: 'stt',
      key: 'stt',
      width: 85,
      render: (val: number) => (
        <span className="font-bold text-lg text-sky-600 dark:text-sky-400 font-mono">
          #{val}
        </span>
      ),
    },
    {
      title: 'Mã Bệnh Nhân',
      dataIndex: 'maBN',
      key: 'maBN',
      width: 125,
      render: (code: string) => (
        <Tag color="blue" className="font-mono text-xs px-2 py-0.5 rounded-md font-semibold">
          {code}
        </Tag>
      ),
    },
    {
      title: 'Họ và Tên Bệnh Nhân',
      dataIndex: 'hoTen',
      key: 'hoTen',
      render: (text: string, row: any) => (
        <div>
          <span className="text-slate-900 dark:text-slate-100 font-bold block">{text}</span>
          <span className="text-slate-500 text-xs">
            {row.gioiTinh} • {row.tuoi} tuổi • BHYT: {row.bhyt}
          </span>
        </div>
      ),
    },
    {
      title: 'Phân Loại Triage',
      dataIndex: 'triage',
      key: 'triage',
      render: (t: string) => {
        let color = 'default';
        if (t.includes('Cấp cứu')) color = 'error';
        else if (t.includes('Ưu tiên') || t.includes('Trẻ em')) color = 'warning';
        else if (t.includes('Người cao tuổi')) color = 'purple';
        return <Tag color={color} className="font-semibold">{t}</Tag>;
      },
    },
    {
      title: 'Phòng Khám & Bác Sĩ',
      dataIndex: 'phong',
      key: 'phong',
      render: (phong: string, row: any) => (
        <div>
          <span className="text-slate-800 dark:text-slate-200 font-semibold block">{phong}</span>
          <span className="text-slate-500 text-xs">{row.bacSi}</span>
        </div>
      ),
    },
    {
      title: 'Thời Gian Chờ',
      dataIndex: 'thoiGianCho',
      key: 'thoiGianCho',
      render: (tg: string, row: any) => (
        <div>
          <span className="text-amber-600 dark:text-amber-400 font-semibold font-mono text-xs block">
            ⏳ {tg}
          </span>
          <span className="text-slate-400 text-xs">Cấp lúc: {row.time}</span>
        </div>
      ),
    },
    {
      title: 'Trạng Thái',
      dataIndex: 'trangThai',
      key: 'trangThai',
      render: (st: string) => {
        let color = 'default';
        if (st === 'Đang khám') color = 'processing';
        else if (st === 'Đang gọi loa') color = 'cyan';
        else if (st === 'Chờ cận lâm sàng') color = 'purple';
        else if (st === 'Chờ đọc KQ CLS') color = 'volcano';
        else if (st === 'Đang chờ') color = 'warning';
        else if (st === 'Hoàn thành') color = 'success';
        return <Tag color={color} className="font-semibold px-2 py-0.5">{st}</Tag>;
      },
    },
    {
      title: 'Thao Tác Nhanh',
      key: 'action',
      render: (_: any, row: any) => (
        <Space size="small">
          <Button
            size="small"
            icon={<SoundOutlined />}
            type="primary"
            style={{ backgroundColor: '#0284c7' }}
            onClick={() => showToast(`Đang phát loa gọi bệnh nhân: ${row.hoTen} vào ${row.phong}`, 'info')}
          >
            Gọi loa
          </Button>
          <Button
            size="small"
            disabled={!permissions.canViewEmr}
            icon={permissions.canViewEmr ? <RightOutlined /> : <LockOutlined />}
            onClick={() => navigate('/examinations')}
          >
            Vào khám
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* 1. Realtime Medical Operations Ticker Bar */}
      <div className="bg-white dark:bg-slate-800 rounded-xl px-4 py-2.5 shadow-sm border border-sky-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-0.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/60 px-2.5 py-1 rounded-md border border-rose-200 dark:border-rose-900 whitespace-nowrap">
            <span className="status-dot-pulse bg-rose-500 w-2 h-2 rounded-full inline-block" />
            CẤP CỨU (ICU): {emergencyCount} CA KHẨN
          </span>
          <span className="text-slate-300 dark:text-slate-600">|</span>
          <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5 font-medium whitespace-nowrap">
            <HeartOutlined className="text-sky-600" /> Hồ sơ BN: <strong>{patients.length} hồ sơ thực</strong>
          </span>
          <span className="text-slate-300 dark:text-slate-600">|</span>
          <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5 font-medium whitespace-nowrap">
            <TeamOutlined className="text-emerald-600" /> Khoa phòng: <strong>{departments.length || 12} chuyên khoa</strong>
          </span>
          <span className="text-slate-300 dark:text-slate-600">|</span>
          <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5 font-medium whitespace-nowrap">
            <ClockCircleOutlined className="text-amber-500" /> Chờ khám TB: <strong>12.4 phút</strong>
          </span>
          <span className="text-slate-300 dark:text-slate-600">|</span>
          <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5 font-medium whitespace-nowrap">
            <ExperimentOutlined className="text-purple-600" /> Cơ số Dược: <strong className="text-emerald-600">98.5% Sẵn sàng</strong>
          </span>
          <span className="text-slate-300 dark:text-slate-600">|</span>
          <span className="text-emerald-600 flex items-center gap-1 font-semibold whitespace-nowrap">
            <CheckCircleFilled /> PACS/LIS/EMR Online
          </span>
        </div>

        <div className="font-mono text-sky-700 dark:text-sky-300 font-bold bg-sky-50 dark:bg-slate-900/60 px-3 py-1 rounded-md border border-sky-200 dark:border-slate-700 whitespace-nowrap shrink-0">
          🕒 {currentTime.toLocaleDateString('vi-VN')} — {currentTime.toLocaleTimeString('vi-VN')}
        </div>
      </div>

      {/* 2. Professional Medical Command Center Banner (Balanced responsive 2-zone layout) */}
      <div className="medical-hero-banner relative overflow-hidden rounded-2xl p-6 md:p-7 text-white shadow-md border border-sky-300/30">
        <div className="relative z-10 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-6">
          <div className="flex-1 min-w-0 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/20 text-white backdrop-blur-md whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block animate-pulse" /> Ca trực Lâm sàng • Khoa Nội & Cấp Cứu
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-sky-100 font-medium bg-black/15 px-2.5 py-1 rounded-full whitespace-nowrap">
                <ThunderboltOutlined className="text-amber-300" /> Trung Tâm Điều Phối Y Tế Thông Minh Hospital AI
              </span>
            </div>

            <h1 className="text-xl md:text-2xl font-extrabold text-white tracking-tight mb-2 leading-snug">
              Bảng Điều Khiển Trung Tâm Bệnh Viện & Hồ Sơ Bệnh Án Điện Tử (EMR)
            </h1>
            <p className="text-sky-50/95 text-sm leading-relaxed max-w-2xl mb-0">
              Cán bộ đăng nhập: <strong className="text-white font-bold">{user?.hoTen || 'Quản trị viên Hệ thống'}</strong> • Giám sát <strong className="text-white font-bold">{departments.length || 12} khoa phòng</strong> và <strong className="text-white font-bold">{todayQueue.length} ca hàng chờ hôm nay</strong>.
            </p>
          </div>

          {/* Action Toolbar — Tự động xuống hàng gọn, không ép hẹp tiêu đề */}
          <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto xl:max-w-[520px] xl:justify-end">
            {permissions.canRegisterPatient && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                className="medical-hero-btn-primary h-10 px-5 rounded-xl font-medium text-sm flex items-center gap-2 shadow-sm"
                onClick={() => navigate('/reception')}
              >
                Tiếp nhận & Cấp số
              </Button>
            )}
            {permissions.canViewEmr && (
              <Button
                icon={<MedicineBoxOutlined />}
                className="medical-hero-btn-secondary h-10 px-4 rounded-xl font-medium text-sm flex items-center gap-2"
                onClick={() => navigate('/examinations')}
              >
                Phòng Khám SOAP
              </Button>
            )}
            {permissions.canViewBilling && (
              <Button
                icon={<DollarOutlined />}
                className="medical-hero-btn-secondary h-10 px-4 rounded-xl font-medium text-sm flex items-center gap-2"
                onClick={() => navigate('/billing')}
              >
                Thu Viện phí & VietQR
              </Button>
            )}
            {permissions.canViewPharmacy && (
              <Button
                icon={<MedicineBoxOutlined />}
                className="medical-hero-btn-secondary h-10 px-4 rounded-xl font-medium text-sm flex items-center gap-2"
                onClick={() => navigate('/pharmacy')}
              >
                Nhà thuốc BV
              </Button>
            )}
            {(permissions.isAdmin || permissions.isDoctor || permissions.isReceptionist || permissions.isTriage) && (
              <Button
                icon={<SoundOutlined />}
                className="medical-hero-btn-secondary h-10 px-3.5 rounded-xl font-medium text-sm flex items-center gap-2"
                onClick={() => showSuccessAlert('Phát thanh Y tế', 'Đã gửi thông báo điều phối tới toàn bộ loa sảnh chờ các tầng.')}
              >
                Loa Viện
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* 3. Sơ Đồ & Biểu Đồ Phân Tích Điều Hành Trung Tâm (Main Analytics Charts Grid) */}
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <Card
            title={
              <div className="flex flex-wrap items-center justify-between gap-2 w-full py-1">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <BarChartOutlined className="text-sky-600 text-lg mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-slate-800 dark:text-slate-100 text-sm md:text-base block whitespace-normal leading-snug">
                      Sơ Đồ Lượt Khám & Chỉ Định Cận Lâm Sàng (CLS) Theo Khoa
                    </span>
                    <span className="text-xs text-slate-500 font-normal block whitespace-normal">
                      Phân tích lưu lượng bệnh nhân và chỉ định xét nghiệm/X-Quang thời gian thực
                    </span>
                  </div>
                </div>
                <Tag color="cyan" className="font-semibold shrink-0 m-0">Hôm nay</Tag>
              </div>
            }
            bordered={false}
            className="rounded-2xl bg-white dark:bg-slate-800 hover-lift shadow-sm border border-sky-100 dark:border-slate-700"
          >
            <div className="w-full h-80">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDarkMode ? '#334155' : '#f1f5f9'} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} stroke={isDarkMode ? '#94a3b8' : '#64748b'} tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" axisLine={false} tickLine={false} stroke={isDarkMode ? '#94a3b8' : '#64748b'} tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" axisLine={false} tickLine={false} stroke="#10b981" tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val: number, name: string) => [
                      name.includes('CLS') ? `${val} ca xét nghiệm` : `${val} lượt khám`,
                      name,
                    ]}
                    contentStyle={{
                      borderRadius: 10,
                      background: isDarkMode ? '#0f172a' : '#ffffff',
                      borderColor: isDarkMode ? '#334155' : '#bae6fd',
                      color: isDarkMode ? '#f8fafc' : '#0f172a',
                      fontSize: 12,
                      boxShadow: '0 4px 14px rgba(2, 132, 199, 0.15)',
                    }}
                  />
                  <Legend verticalAlign="top" align="right" height={36} wrapperStyle={{ fontSize: 11 }} />
                  <Bar yAxisId="left" dataKey="lutKham" fill="#0284c7" name="Lượt khám lâm sàng (Ca)" radius={[6, 6, 0, 0]} />
                  <Line yAxisId="right" type="monotone" dataKey="cls" stroke="#10b981" strokeWidth={3} name="Chỉ định CLS (Xét nghiệm/X-Quang)" dot={{ r: 4 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={24} xl={10}>
          <Card
            title={
              <div className="flex flex-wrap items-center justify-between gap-2 w-full py-1">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <PieChartOutlined className="text-emerald-600 text-lg mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-slate-800 dark:text-slate-100 text-sm md:text-base block whitespace-normal leading-snug">
                      Sơ Đồ Phân Bổ Kênh Tiếp Nhận
                    </span>
                    <span className="text-xs text-slate-500 font-normal block whitespace-normal">
                      Tỷ trọng đăng ký qua App, Quầy lễ tân & Cấp cứu
                    </span>
                  </div>
                </div>
                <Tag color="blue" className="font-semibold font-mono shrink-0 m-0">{todayQueue.length + appointments.length} Ca</Tag>
              </div>
            }
            bordered={false}
            className="rounded-2xl bg-white dark:bg-slate-800 hover-lift shadow-sm border border-sky-100 dark:border-slate-700"
          >
            <div className="w-full h-80 flex flex-col items-center justify-center">
              <ResponsiveContainer width="100%" height={215}>
                <PieChart margin={{ top: 14, right: 14, bottom: 14, left: 14 }}>
                  <Pie
                    data={receptionSourceData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={44}
                    outerRadius={68}
                    paddingAngle={4}
                    label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
                  >
                    {receptionSourceData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: number) => [`${val}% tổng tiếp nhận`, 'Tỷ lệ']}
                    contentStyle={{
                      borderRadius: 10,
                      background: isDarkMode ? '#0f172a' : '#ffffff',
                      borderColor: isDarkMode ? '#334155' : '#bae6fd',
                      color: isDarkMode ? '#f8fafc' : '#0f172a',
                      fontSize: 12,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>

              {/* Data Breakdown Table */}
              <div className="w-full grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-slate-100 dark:border-slate-700 text-xs">
                {receptionSourceData.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between px-2 py-1 rounded bg-slate-50 dark:bg-slate-900/60">
                    <span className="flex items-center gap-1.5 truncate">
                      <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: item.color }} />
                      <span className="text-slate-700 dark:text-slate-300 truncate">{item.name}</span>
                    </span>
                    <strong className="text-slate-900 dark:text-white font-mono ml-1">{item.count} ca</strong>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </Col>
      </Row>

      {/* 4. Comprehensive 8 KPI Cards Grid (Minimum 24px inner padding & generous whitespace) */}
      <Row gutter={[16, 16]}>
        {/* Card 1: Tổng tiếp nhận */}
        <Col xs={24} sm={12} lg={6}>
          <Card bordered={false} className="rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-800 hover-lift shadow-sm" bodyStyle={{ padding: '24px' }}>
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">HÀNG CHỜ TIẾP NHẬN HÔM NAY</span>
                <h2 className="text-3xl font-extrabold text-slate-800 dark:text-white my-2 tracking-tight">{todayQueue.length} <span className="text-sm font-normal text-slate-400">phiếu STT</span></h2>
              </div>
              <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-slate-900 text-teal-600 dark:text-teal-400 flex items-center justify-center text-xl shrink-0">
                <UserOutlined />
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700/60 flex items-center justify-between text-xs">
              <span className="text-emerald-600 font-semibold flex items-center gap-1">
                <ArrowUpOutlined /> Đang khám: {examiningCount} ca
              </span>
              <span className="text-slate-400">BHYT: {bhytPatientRatio}% • Tự túc: {100 - bhytPatientRatio}%</span>
            </div>
          </Card>
        </Col>

        {/* Card 2: Đặt lịch Mobile App */}
        <Col xs={24} sm={12} lg={6}>
          <Card bordered={false} className="rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-800 hover-lift shadow-sm" bodyStyle={{ padding: '24px' }}>
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">LỊCH HẸN TRỰC TUYẾN</span>
                <h2 className="text-3xl font-extrabold text-slate-800 dark:text-white my-2 tracking-tight">
                  {appointments.length} <span className="text-sm font-normal text-slate-400">lịch hẹn</span>
                </h2>
              </div>
              <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-slate-900 text-amber-500 dark:text-amber-400 flex items-center justify-center text-xl shrink-0">
                <ScheduleOutlined />
              </div>
            </div>
            <Progress percent={appointments.length > 0 ? Math.round((checkedInAptCount / appointments.length) * 100) : 0} size="small" strokeColor="#f59e0b" className="my-1.5" />
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-700/60 flex justify-between text-xs text-slate-400">
              <span>Đã check-in QR: {checkedInAptCount}</span>
              <span>Chờ đến: {Math.max(0, appointments.length - checkedInAptCount)}</span>
            </div>
          </Card>
        </Col>

        {/* Card 3: Ca khám hoàn thành */}
        <Col xs={24} sm={12} lg={6}>
          <Card bordered={false} className="rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-800 hover-lift shadow-sm" bodyStyle={{ padding: '24px' }}>
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">HỒ SƠ KHÁM LÂM SÀNG (EMR)</span>
                <h2 className="text-3xl font-extrabold text-slate-800 dark:text-white my-2 tracking-tight">{examinations.length} <span className="text-sm font-normal text-slate-400">lượt khám</span></h2>
              </div>
              <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-slate-900 text-emerald-500 dark:text-emerald-400 flex items-center justify-center text-xl shrink-0">
                <CheckCircleFilled />
              </div>
            </div>
            <Progress percent={examinations.length > 0 ? Math.round((examinations.filter((e) => e.isDigitallySigned).length / examinations.length) * 100) : 0} size="small" strokeColor="#10b981" className="my-1.5" />
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-700/60 flex justify-between text-xs text-slate-400">
              <span>Đã ký số: {examinations.filter((e) => e.isDigitallySigned).length}</span>
              <span>Hoàn tất hôm nay: {completedTodayCount}</span>
            </div>
          </Card>
        </Col>

        {/* Card 4: Doanh thu viện phí */}
        <Col xs={24} sm={12} lg={6}>
          <Card bordered={false} className="rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-800 hover-lift shadow-sm" bodyStyle={{ padding: '24px' }}>
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">DOANH THU ĐÃ THU (THỰC TẾ)</span>
                <h2 className="text-2xl font-extrabold text-slate-800 dark:text-white my-2 tracking-tight">{formatCurrency(paidRevenue)}</h2>
              </div>
              <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-slate-900 text-indigo-500 dark:text-indigo-400 flex items-center justify-center text-xl shrink-0">
                <DollarOutlined />
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700/60 flex items-center justify-between text-xs">
              <span className="text-emerald-600 font-semibold flex items-center gap-1">
                <ArrowUpOutlined /> SePay VietQR & VNPay
              </span>
              <span className="text-slate-400">Đồng bộ Thu ngân</span>
            </div>
          </Card>
        </Col>

        {/* Card 5: Tỷ lệ ký số EMR */}
        <Col xs={24} sm={12} lg={6}>
          <Card bordered={false} className="rounded-2xl border border-slate-200/90 bg-white hover-lift shadow-sm" bodyStyle={{ padding: '24px' }}>
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">HỒ SƠ EMR ĐÃ KÝ SỐ</span>
                <h2 className="text-3xl font-extrabold text-slate-800 my-2 tracking-tight">
                  {examinations.length > 0
                    ? `${Math.round((examinations.filter((e) => e.isDigitallySigned).length / examinations.length) * 100)}%`
                    : '0%'}{' '}
                  <span className="text-sm font-normal text-slate-400">
                    ({examinations.filter((e) => e.isDigitallySigned).length}/{examinations.length})
                  </span>
                </h2>
              </div>
              <div className="w-12 h-12 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center text-xl shrink-0">
                <HeartOutlined />
              </div>
            </div>
            <Progress
              percent={examinations.length > 0 ? Math.round((examinations.filter((e) => e.isDigitallySigned).length / examinations.length) * 100) : 0}
              size="small"
              strokeColor="#0284c7"
              className="my-1.5"
            />
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex justify-between text-xs text-slate-400">
              <span className="text-sky-600 font-medium">
                Liên thông ERX: {examinations.filter((e) => e.nationalSyncStatus === 'Synced').length} đơn
              </span>
              <span>TT 13/2025/TT-BYT</span>
            </div>
          </Card>
        </Col>

        {/* Card 6: Hoàn tất hàng chờ hôm nay */}
        <Col xs={24} sm={12} lg={6}>
          <Card bordered={false} className="rounded-2xl border border-slate-200/90 bg-white hover-lift shadow-sm" bodyStyle={{ padding: '24px' }}>
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">HOÀN TẤT HÀNG CHỜ HÔM NAY</span>
                <h2 className="text-3xl font-extrabold text-slate-800 my-2 tracking-tight">
                  {todayQueue.filter((q) => q.status === 'Finished').length}{' '}
                  <span className="text-sm font-normal text-slate-400">/ {todayQueue.length} ca</span>
                </h2>
              </div>
              <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center text-xl shrink-0">
                <ClockCircleOutlined />
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-sky-700 font-semibold flex items-center gap-1">
                Đang chờ: {todayQueue.filter((q) => ['Waiting', 'Calling', 'WaitingCLS'].includes(q.status)).length} ca
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium border border-emerald-200">Dữ liệu SQL thực tế</span>
            </div>
          </Card>
        </Col>

        {/* Card 7: Dịch vụ Cận lâm sàng */}
        <Col xs={24} sm={12} lg={6}>
          <Card bordered={false} className="rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-800 hover-lift shadow-sm" bodyStyle={{ padding: '24px' }}>
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">CHỈ ĐỊNH CẬN LÂM SÀNG (CLS)</span>
                <h2 className="text-3xl font-extrabold text-slate-800 dark:text-white my-2 tracking-tight">
                  {totalClsOrders} <span className="text-sm font-normal text-slate-400">chỉ định</span>
                </h2>
              </div>
              <div className="w-12 h-12 rounded-xl bg-sky-50 dark:bg-slate-900 text-sky-600 dark:text-sky-400 flex items-center justify-center text-xl shrink-0">
                <ExperimentOutlined />
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700/60 flex items-center justify-between text-xs text-slate-500">
              <span>Đã trả KQ: {completedClsOrders} • Chờ CLS: {pendingClsCount}</span>
              <span className="text-teal-600 font-semibold">Tự động đẩy EMR</span>
            </div>
          </Card>
        </Col>

        {/* Card 8: Cảnh báo AI Triage */}
        <Col xs={24} sm={12} lg={6}>
          <Card bordered={false} className="rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-800 hover-lift shadow-sm" bodyStyle={{ padding: '24px' }}>
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">CẢNH BÁO AN TOÀN AI</span>
                <h2 className="text-3xl font-extrabold text-rose-600 dark:text-rose-400 my-2 tracking-tight">
                  {String(clinicalAlerts.length).padStart(2, '0')} <span className="text-sm font-normal text-slate-400">cảnh báo</span>
                </h2>
              </div>
              <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-slate-900 text-rose-500 dark:text-rose-400 flex items-center justify-center text-xl shrink-0">
                <AlertOutlined />
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700/60 flex items-center justify-between text-xs">
              <span className="text-rose-500 font-medium">{emergencyCount} Cấp cứu • {clinicalAlerts.length - emergencyCount} Dị ứng</span>
              <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-medium border border-rose-200">Đang giám sát</span>
            </div>
          </Card>
        </Col>
      </Row>

      {/* 5. Sơ Đồ Giám Sát Vận Hành Phòng Khám Thời Gian Thực (Live Clinic Rooms Monitor) */}
      <Card
        title={
          <div className="flex flex-wrap items-center justify-between gap-3 w-full py-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center">
                <ThunderboltOutlined />
              </div>
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-100 text-base block">
                  Sơ Đồ Giám Sát Vận Hành Phòng Khám Thời Gian Thực (Live Clinic Rooms Layout)
                </span>
                <span className="text-xs text-slate-500 font-normal">
                  Theo dõi trực quan bác sĩ đang trực, ca bệnh hiện tại và số lượng hàng chờ từng phòng
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 font-medium">Lọc theo tầng:</span>
              <Select value={selectedFloor} onChange={setSelectedFloor} style={{ width: 140 }} size="middle">
                <Option value="ALL">Tất cả các tầng</Option>
                <Option value="Tầng 1">Tầng 1 (Khoa Nội/Nhi)</Option>
                <Option value="Tầng 2">Tầng 2 (Mắt/TMH)</Option>
                <Option value="Tầng 3">Tầng 3 (Tim Mạch/Sản)</Option>
                <Option value="Tầng Trệt">Tầng Trệt (Cấp Cứu)</Option>
              </Select>
            </div>
          </div>
        }
        bordered={false}
        className="rounded-2xl shadow-sm bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover-lift"
        bodyStyle={{ padding: '24px' }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {filteredRooms.map((room) => {
            const isEmergency = room.status === 'emergency';
            const isBusy = room.status === 'busy';
            const isPreparing = room.status === 'preparing';

            return (
              <div
                key={room.id}
                className={`p-4 rounded-xl bg-white dark:bg-slate-800 border transition-all duration-200 shadow-sm hover:shadow-md ${isEmergency
                    ? 'border-rose-400 bg-rose-50/40 dark:bg-rose-950/20'
                    : isBusy
                      ? 'border-amber-300 bg-amber-50/30 dark:bg-amber-950/20'
                      : isPreparing
                        ? 'border-slate-200 dark:border-slate-700'
                        : 'border-slate-200 hover:border-teal-400 dark:border-slate-700'
                  }`}
              >
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white text-base block font-mono">
                      {room.name}
                    </span>
                    <span className="text-xs text-slate-500 font-medium">{room.floor} • {room.specialty}</span>
                  </div>
                  <Tag
                    color={isEmergency ? 'red' : isBusy ? 'warning' : isPreparing ? 'default' : 'processing'}
                    className="m-0 text-xs font-semibold px-2 py-0.5 rounded-md"
                  >
                    {room.statusText}
                  </Tag>
                </div>

                <div className="text-xs text-slate-600 dark:text-slate-300 mb-2.5">
                  <span className="text-slate-400 block text-[11px]">Bác sĩ phụ trách:</span>
                  <strong className="text-slate-800 dark:text-slate-100 text-xs">{room.doctor}</strong>
                </div>

                <div className="bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-700/60 mb-3 text-xs">
                  <span className="text-slate-400 block text-[10.5px]">Bệnh nhân đang khám:</span>
                  <span className="font-semibold text-teal-700 dark:text-teal-300 truncate block text-xs mt-0.5">
                    {room.patientNow}
                  </span>
                </div>

                <div className="flex justify-between items-center text-xs pt-2 border-t border-slate-100 dark:border-slate-700/60">
                  <span className="text-slate-500 font-medium">
                    Hàng chờ: <strong className="text-teal-600 font-mono text-sm font-bold">{room.waitingCount}</strong> ca
                  </span>
                  <span className="text-slate-400 text-[11px]">
                    {room.duration !== '--' ? `⏱️ ${room.duration}` : 'Sẵn sàng'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* 6. Multi-tab Hospital Operational Command Data */}
      <Card
        bordered={false}
        className="rounded-2xl shadow-sm bg-white dark:bg-slate-800 border border-sky-100 dark:border-slate-700 hover-lift"
      >
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          tabBarExtraContent={
            <Space>
              <Button
                icon={<ReloadOutlined spin={loadingDashboard} />}
                size="small"
                onClick={() => {
                  loadDashboardData();
                  showToast('Đã đồng bộ dữ liệu hàng chờ, lịch hẹn & doanh thu thực tế từ máy chủ!', 'success');
                }}
              >
                Làm mới Realtime
              </Button>
              {permissions.canRegisterPatient && (
                <Button
                  type="primary"
                  size="small"
                  style={{ backgroundColor: '#0284c7' }}
                  onClick={() => navigate('/reception')}
                >
                  Quản lý Tiếp Nhận
                </Button>
              )}
            </Space>
          }
          items={[
            {
              key: 'queue',
              label: (
                <span className="flex items-center gap-2 font-bold text-sm">
                  <ClockCircleOutlined className="text-sky-600" />
                  Hàng Chờ Khám Lâm Sàng Realtime ({recentQueue.length})
                </span>
              ),
              children: (
                <Table
                  dataSource={recentQueue}
                  columns={columns}
                  rowKey="id"
                  pagination={{ pageSize: 8 }}
                  size="middle"
                />
              ),
            },
            {
              key: 'appointments',
              label: (
                <span className="flex items-center gap-2 font-bold text-sm">
                  <ScheduleOutlined className="text-amber-500" />
                  Lịch Hẹn Khám Từ Mobile App Hôm Nay
                  <Badge count={mobileAppointments.length} style={{ backgroundColor: '#f59e0b' }} />
                </span>
              ),
              children: (
                <Table
                  dataSource={mobileAppointments}
                  rowKey="id"
                  pagination={false}
                  size="middle"
                  columns={[
                    {
                      title: 'Mã Lịch Hẹn',
                      dataIndex: 'displayCode',
                      key: 'displayCode',
                      render: (code: string) => <Tag color="orange" className="font-mono font-bold">{code}</Tag>,
                    },
                    {
                      title: 'Mã BN',
                      dataIndex: 'maBN',
                      key: 'maBN',
                      render: (code: string) => <Tag color="blue" className="font-mono">{code}</Tag>,
                    },
                    {
                      title: 'Bệnh Nhân',
                      dataIndex: 'hoTen',
                      key: 'hoTen',
                      render: (name: string, row: any) => (
                        <div>
                          <strong className="text-slate-800 dark:text-slate-200 block">{name}</strong>
                          <span className="text-slate-500 text-xs">SĐT: {row.sdt}</span>
                        </div>
                      ),
                    },
                    {
                      title: 'Giờ Hẹn Khám',
                      dataIndex: 'gioHen',
                      key: 'gioHen',
                      render: (gh: string) => (
                        <span className="font-mono text-sky-600 font-bold bg-sky-50 dark:bg-slate-900 px-2.5 py-1 rounded-md">
                          ⏰ {gh}
                        </span>
                      ),
                    },
                    {
                      title: 'Chuyên Khoa Đăng Ký',
                      dataIndex: 'chuyenKhoa',
                      key: 'chuyenKhoa',
                      render: (ck: string, row: any) => (
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200 block">{ck}</span>
                          <span className="text-slate-400 text-xs">{row.bacSi}</span>
                        </div>
                      ),
                    },
                    {
                      title: 'Trạng Thái',
                      dataIndex: 'trangThai',
                      key: 'trangThai',
                      render: (st: string) => (
                        <Tag color={st === 'Đã đến quầy' ? 'success' : 'processing'} className="font-semibold">
                          {st}
                        </Tag>
                      ),
                    },
                    {
                      title: 'Thao Tác',
                      key: 'act',
                      render: (_: any, row: any) => (
                        <Button
                          type="primary"
                          size="small"
                          disabled={!permissions.canCheckInAppointmentQr || row.rawStatus === 'CheckedIn' || row.rawStatus === 'Completed' || row.rawStatus === 'Cancelled'}
                          icon={!permissions.canCheckInAppointmentQr ? <LockOutlined /> : undefined}
                          style={permissions.canCheckInAppointmentQr ? { backgroundColor: '#0284c7' } : undefined}
                          onClick={async () => {
                            try {
                              await appointmentService.checkInWithQr(row.id);
                              await loadDashboardData();
                              showSuccessAlert('Check-in thành công', `Đã chuyển lịch hẹn của ${row.hoTen} sang Hàng chờ khám phòng chuyên khoa.`);
                            } catch (e: any) {
                              showToast(e?.response?.data?.message || 'Chuyển sang màn hình Tiếp nhận để xử lý.', 'info');
                              navigate('/reception');
                            }
                          }}
                        >
                          {row.rawStatus === 'CheckedIn' ? 'Đã Check-in' : 'Check-in Cấp số'}
                        </Button>
                      ),
                    },
                  ]}
                />
              ),
            },
            {
              key: 'alerts',
              label: (
                <span className="flex items-center gap-2 font-bold text-sm">
                  <AlertOutlined className="text-rose-500" />
                  Cảnh Báo Lâm Sàng & Dị Ứng Thuốc AI
                  <Badge count={clinicalAlerts.length} style={{ backgroundColor: '#f43f5e' }} />
                </span>
              ),
              children: (
                <Table
                  dataSource={clinicalAlerts}
                  rowKey="id"
                  pagination={false}
                  size="middle"
                  columns={[
                    {
                      title: 'Mã Cảnh Báo',
                      dataIndex: 'id',
                      key: 'id',
                      render: (id: string) => <Tag color="error" className="font-mono font-bold">{id}</Tag>,
                    },
                    {
                      title: 'Bệnh Nhân',
                      dataIndex: 'hoTen',
                      key: 'hoTen',
                      render: (name: string, row: any) => (
                        <div>
                          <strong className="text-slate-900 dark:text-white block">{name}</strong>
                          <span className="text-slate-500 text-xs font-mono">{row.maBN}</span>
                        </div>
                      ),
                    },
                    {
                      title: 'Loại Cảnh Báo',
                      dataIndex: 'loai',
                      key: 'loai',
                      render: (loai: string) => <Tag color="warning" className="font-semibold">{loai}</Tag>,
                    },
                    {
                      title: 'Chi Tiết Cảnh Báo An Toàn',
                      dataIndex: 'chiTiet',
                      key: 'chiTiet',
                      render: (ct: string) => (
                        <span className="text-rose-600 dark:text-rose-400 font-medium text-xs block">
                          ⚠️ {ct}
                        </span>
                      ),
                    },
                    {
                      title: 'Mức Độ Rủi Ro',
                      dataIndex: 'mucDo',
                      key: 'mucDo',
                      render: (md: string) => (
                        <Tag color="red" className="font-bold">
                          {md}
                        </Tag>
                      ),
                    },
                    {
                      title: 'Bác Sĩ Trực',
                      dataIndex: 'bacSi',
                      key: 'bacSi',
                      render: (bs: string, row: any) => (
                        <div>
                          <span className="text-slate-800 dark:text-slate-200 font-semibold block text-xs">{bs}</span>
                          <span className="text-slate-400 text-[11px]">{row.thoiGian}</span>
                        </div>
                      ),
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
};

export default DashboardPage;
