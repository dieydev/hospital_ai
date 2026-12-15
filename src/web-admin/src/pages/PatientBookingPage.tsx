import React, { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Card,
  Row,
  Col,
  Typography,
  Input,
  Button,
  DatePicker,
  Steps,
  Avatar,
  Tag,
  Radio,
  Form,
  Modal,
  Divider,
  Alert,
  Space,
  Spin,
  Switch,
  Breadcrumb,
  Tooltip,
} from 'antd';
import {
  CalendarOutlined,
  ClockCircleOutlined,
  UserOutlined,
  CheckCircleOutlined,
  MedicineBoxOutlined,
  PhoneOutlined,
  IdcardOutlined,
  SearchOutlined,
  PrinterOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  SafetyCertificateOutlined,
  ReloadOutlined,
  LoginOutlined,
  SwapOutlined,
  CloseCircleOutlined,
  HistoryOutlined,
  EditOutlined,
  ThunderboltOutlined,
  CreditCardOutlined,
  QrcodeOutlined,
  SyncOutlined,
  DownloadOutlined,
  TeamOutlined,
  CheckCircleFilled,
  HomeOutlined,
  CopyOutlined,
  EnvironmentOutlined,
  LockOutlined,
  GlobalOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import api from '../services/api';
import { useAuthStore } from '../store/useAuthStore';
import {
  appointmentService,
  TimeSlotQuotaItem,
  OnlineAppointmentItem,
} from '../services/appointmentService';
import { showSuccessAlert, showErrorAlert, showToast } from '../utils/sweetAlert';
import { CompleteProfileModal } from '../components/CompleteProfileModal';
import { RequireLoginModal } from '../components/RequireLoginModal';
import { PatientPortalHeader } from '../components/PatientPortalHeader';
import { PatientPortalFooter } from '../components/PatientPortalFooter';
import { isPatientProfileComplete, isPatientUser } from '../utils/authHelper';
import { billingService, BillingStatusSummary, PaymentQrPublicConfig } from '../services/billingService';
import { DepartmentIcon } from '../components/DepartmentIcon';
import {
  DEPARTMENTS_CATALOG,
  DOCTORS_CATALOG,
  HEALTH_PACKAGES_CATALOG,
  DepartmentOption,
  DoctorOption,
  HealthPackageOption,
} from '../data/medicalCatalogs';
import './PatientBookingPage.css';

const { Title, Text, Paragraph } = Typography;

export const PatientBookingPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, syncCurrentUser } = useAuthStore();
  const [currentStep, setCurrentStep] = useState(0);

  // Tự động đồng bộ hồ sơ Bệnh nhân thật từ CSDL SQL Server khi vào trang
  useEffect(() => {
    syncCurrentUser();
  }, [syncCurrentUser]);

  // Modern Medical Portal Modes & Omnibar Search
  const [bookingMode, setBookingMode] = useState<'byDept' | 'byDoctor' | 'byPackage' | 'byFollowUp'>('byDept');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPackage, setSelectedPackage] = useState<HealthPackageOption | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'vnpay' | 'vietqr' | 'kiosk'>('vnpay');
  const [hasBhyt, setHasBhyt] = useState(true);

  // Đặt lịch trực tuyến luôn ở trạng thái PendingTriage: Bệnh nhân cung cấp triệu chứng/nguyện vọng,
  // Tiếp nhận xác nhận & Nhân viên Sàng lọc (Triage) phân khoa chính thức rồi Backend mới chốt phí và tạo hóa đơn.
  const isPreBilledVisit = false;

  // VNPay & SePay VietQR Online Payment States (100% đồng bộ trạng thái thật từ Backend)
  const [qrConfig, setQrConfig] = useState<PaymentQrPublicConfig | null>(null);
  const [liveBillingStatus, setLiveBillingStatus] = useState<BillingStatusSummary | null>(null);
  const [isVietQrPaid, setIsVietQrPaid] = useState(false);
  const [syncingSepay, setSyncingSepay] = useState(false);
  const [isBillingCancelled, setIsBillingCancelled] = useState(false);
  const [isVnPayPaid, setIsVnPayPaid] = useState(false);
  const [vnPayTransactionInfo, setVnPayTransactionInfo] = useState<{
    transactionNo: string;
    bankCode: string;
    cardHolder: string;
    amount: number;
    paymentTime: string;
  } | null>(null);

  useEffect(() => {
    billingService
      .getPublicQrConfig()
      .then((cfg) => setQrConfig(cfg))
      .catch(() => {
        // Không làm gián đoạn đặt lịch nếu chưa tải được cấu hình QR
      });
  }, []);

  // Doctor & Package Detail Modal States
  const [viewingDoctor, setViewingDoctor] = useState<DoctorOption | null>(null);
  const [doctorDetailModalOpen, setDoctorDetailModalOpen] = useState(false);
  const [viewingPackage, setViewingPackage] = useState<HealthPackageOption | null>(null);
  const [packageDetailModalOpen, setPackageDetailModalOpen] = useState(false);

  // Department filter for Doctor Mode ('ALL' or department name)
  const [doctorDeptFilter, setDoctorDeptFilter] = useState<string>('ALL');

  // Past appointments for FollowUp Mode
  const [patientPastAppointments, setPatientPastAppointments] = useState<OnlineAppointmentItem[]>([]);
  const [pastAptLoading, setPastAptLoading] = useState(false);
  const [showQuickRebookBanner, setShowQuickRebookBanner] = useState(true);

  // Form selections (Mặc định đặt ngày hôm nay nếu đang trong giờ hành chính < 16h, ngược lại sang ngày mai)
  const [selectedDept, setSelectedDept] = useState<DepartmentOption>(DEPARTMENTS_CATALOG[0]);
  const [selectedDoctor, setSelectedDoctor] = useState<DoctorOption | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(
    (dayjs().hour() >= 16 ? dayjs().add(1, 'day') : dayjs()).format('YYYY-MM-DD')
  );
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [slots, setSlots] = useState<TimeSlotQuotaItem[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  // Shift filter for Step 2 ('ALL' | 'MORNING' | 'AFTERNOON')
  const [slotShiftFilter, setSlotShiftFilter] = useState<'ALL' | 'MORNING' | 'AFTERNOON'>('ALL');

  // Booking target for Step 3 ('self' | 'relative')
  const [bookingForTarget, setBookingForTarget] = useState<'self' | 'relative'>('self');
  const [relativeRelationship, setRelativeRelationship] = useState<string>('Con cái');

  // Patient Info Form
  const [form] = Form.useForm();
  const [bookingLoading, setBookingLoading] = useState(false);
  const [createdAppointment, setCreatedAppointment] = useState<OnlineAppointmentItem | null>(null);

  // Helper kiểm tra slot đã qua giờ trong ngày hôm nay
  const isSlotPast = (slotTime: string, dateStr: string): boolean => {
    if (!dayjs(dateStr).isSame(dayjs(), 'day')) return false;
    const endPart = slotTime.split('-')[1]?.trim() || slotTime.split('-')[0]?.trim();
    const [hour, minute] = endPart.split(':').map(Number);
    const slotEndTime = dayjs().hour(hour).minute(minute).second(0);
    return dayjs().isAfter(slotEndTime);
  };

  // URL search params sync (from Chuyên khoa, Bác sĩ, Gói khám, Trang chủ)
  useEffect(() => {
    const mode = searchParams.get('mode');
    const deptId = searchParams.get('deptId');
    const doctorId = searchParams.get('doctorId');
    const packageId = searchParams.get('packageId');
    const searchParam = searchParams.get('search');

    if (searchParam) {
      setSearchQuery(searchParam);
    }

    if (mode === 'byDept' || mode === 'byDoctor' || mode === 'byPackage' || mode === 'byFollowUp') {
      setBookingMode(mode);
    }

    if (deptId) {
      const foundDept = DEPARTMENTS_CATALOG.find((d) => d.id === deptId);
      if (foundDept) {
        setSelectedDept(foundDept);
        setBookingMode('byDept');
        // Không ép buộc chọn bác sĩ, mặc định để bệnh viện sắp xếp
        setSelectedDoctor(null);
        setCurrentStep(1); // Sang bước chọn bác sĩ (hoặc tiếp tục để BV sắp xếp)
      }
    }

    if (doctorId) {
      const foundDoc = DOCTORS_CATALOG.find((d) => d.id === doctorId);
      if (foundDoc) {
        setSelectedDoctor(foundDoc);
        setBookingMode('byDoctor');
        const matchedDept = DEPARTMENTS_CATALOG.find((d) => d.name === foundDoc.department);
        if (matchedDept) setSelectedDept(matchedDept);
        setCurrentStep(1);
      }
    }

    if (packageId) {
      const foundPkg = HEALTH_PACKAGES_CATALOG.find((p) => p.id === packageId);
      if (foundPkg) {
        setSelectedPackage(foundPkg);
        setBookingMode('byPackage');
        const matchedDept = DEPARTMENTS_CATALOG.find((d) => d.id === foundPkg.departmentId) || DEPARTMENTS_CATALOG[0];
        setSelectedDept(matchedDept);
        setSelectedDoctor(null); // Gói khám bệnh viện tự phân công bác sĩ
        setCurrentStep(1); // Nhảy thẳng vào chọn ngày giờ
      }
    }

    const profileParam = searchParams.get('profile');
    if (profileParam === 'open') {
      if (user) {
        setCompleteProfileModalOpen(true);
        setCompleteProfileAllowClose(true);
      } else {
        setRequireLoginModalOpen(true);
      }
    }
  }, [searchParams, user]);

  // Auth Guard & Profile Completion Modal States
  const [requireLoginModalOpen, setRequireLoginModalOpen] = useState(false);
  const [requireLoginActionTitle, setRequireLoginActionTitle] = useState('đặt lịch khám');
  const [completeProfileModalOpen, setCompleteProfileModalOpen] = useState(false);
  const [completeProfileAllowClose, setCompleteProfileAllowClose] = useState(true);

  // Helper: Bắt buộc đăng nhập & kiểm tra hồ sơ trước khi thực hiện đặt khám
  const ensureAuthenticated = (actionName: string): boolean => {
    if (!user) {
      setRequireLoginActionTitle(actionName);
      setRequireLoginModalOpen(true);
      return false;
    }

    if (isPatientUser(user) && !isPatientProfileComplete(user)) {
      setCompleteProfileModalOpen(true);
      setCompleteProfileAllowClose(true);
      showToast('Vui lòng cập nhật đầy đủ thông tin bệnh nhân trước khi tiếp tục!', 'warning');
      return false;
    }
    return true;
  };

  // Auto pre-fill thông tin bệnh nhân nếu đã đăng nhập và đang chọn "Đặt cho bản thân"
  useEffect(() => {
    if (user && bookingForTarget === 'self') {
      form.setFieldsValue({
        fullName: user.hoTen || user.tenDangNhap || '',
        phoneNumber: user.soDienThoai || '',
        gender: user.gioiTinh || 'Nam',
        birthYear: user.namSinh || (user.ngaySinh ? dayjs(user.ngaySinh).year() : ''),
        identityNumber: user.soCCCD || user.maTheBHYT || '',
      });
    }
  }, [user, bookingForTarget, currentStep, form]);

  // Tải tự động toàn bộ lịch khám của tài khoản đang đăng nhập (không chờ nhập SĐT)
  const refreshAccountAppointments = async (targetUser = user) => {
    if (!targetUser) {
      setPatientPastAppointments([]);
      setLookupResults([]);
      return [];
    }
    setPastAptLoading(true);
    try {
      const myAppointments = await appointmentService.getMyAppointments(targetUser);
      setPatientPastAppointments(myAppointments);
      setLookupResults(
        lookupPhone.trim()
          ? appointmentService.filterAppointmentsByQuery(myAppointments, lookupPhone)
          : myAppointments
      );
      return myAppointments;
    } catch {
      return [];
    } finally {
      setPastAptLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      refreshAccountAppointments(user);
    } else {
      setPatientPastAppointments([]);
      setLookupResults([]);
    }
  }, [user]);

  // Tra cứu lịch hẹn modal
  const [lookupModalOpen, setLookupModalOpen] = useState(false);
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupResults, setLookupResults] = useState<OnlineAppointmentItem[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupTypeFilter, setLookupTypeFilter] = useState<'ALL' | 'New' | 'FollowUp'>('ALL');
  const [ticketDetailModalOpen, setTicketDetailModalOpen] = useState(false);
  const [viewingTicketAppointment, setViewingTicketAppointment] = useState<OnlineAppointmentItem | null>(null);

  // Reschedule Appointment States
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [reschedulingAppointment, setReschedulingAppointment] = useState<OnlineAppointmentItem | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState<string>(dayjs().add(1, 'day').format('YYYY-MM-DD'));
  const [rescheduleSlot, setRescheduleSlot] = useState<string>('');
  const [rescheduleSlots, setRescheduleSlots] = useState<TimeSlotQuotaItem[]>([]);
  const [rescheduleSlotsLoading, setRescheduleSlotsLoading] = useState(false);
  const [rescheduleReason, setRescheduleReason] = useState<string>('');
  const [rescheduleSubmitting, setRescheduleSubmitting] = useState(false);

  // Cancel Appointment States
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancellingAppointment, setCancellingAppointment] = useState<OnlineAppointmentItem | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('Bận việc đột xuất không thể đến khám');
  const [cancelCustomReason, setCancelCustomReason] = useState<string>('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  // Filter doctors by selected department & Omnibar query
  const filteredDoctors = DOCTORS_CATALOG.filter((d) => {
    const matchesDept = d.department === selectedDept.name;
    if (!searchQuery.trim()) return matchesDept;
    const q = searchQuery.toLowerCase().trim();
    return (
      matchesDept &&
      (d.name.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.experience.toLowerCase().includes(q))
    );
  });

  // Helper tính giá khám & BHYT
  const calculatePricing = () => {
    let basePrice = 2000;
    let bhytDiscount = 2000;

    if (selectedPackage) {
      basePrice = selectedPackage.discountPrice;
      bhytDiscount = selectedPackage.bhytSupport;
    } else if (selectedDoctor && selectedDoctor.consultationFee) {
      basePrice = selectedDoctor.consultationFee;
      bhytDiscount = selectedDoctor.consultationFee;
    } else if (selectedDept && selectedDept.price) {
      basePrice = selectedDept.price;
      bhytDiscount = selectedDept.bhytPrice;
    }

    const effectiveBhyt = hasBhyt ? bhytDiscount : 0;
    const finalTotal = Math.max(0, basePrice - effectiveBhyt);

    return { basePrice, effectiveBhyt, finalTotal };
  };

  // Chọn Gói khám sức khỏe
  const handleSelectPackage = (pkg: HealthPackageOption) => {
    if (!ensureAuthenticated('chọn gói khám sức khỏe')) return;
    setSelectedPackage(pkg);
    const matchedDept = DEPARTMENTS_CATALOG.find((d) => d.id === pkg.departmentId) || DEPARTMENTS_CATALOG[0];
    setSelectedDept(matchedDept);
    setSelectedDoctor(null); // Gói khám bệnh viện tự phân công bác sĩ
    setCurrentStep(1); // Bước tiếp theo là Chọn Ngày & Giờ
    showToast(`Đã chọn ${pkg.name}. Vui lòng chọn ngày & giờ khám!`, 'success');
  };

  // Chọn đích danh Bác sĩ từ tab Bác sĩ Chuyên gia
  const handleSelectDoctorDirect = (doc: DoctorOption) => {
    if (!ensureAuthenticated('chọn bác sĩ khám')) return;
    setSelectedDoctor(doc);
    const matchedDept = DEPARTMENTS_CATALOG.find((d) => d.name === doc.department) || DEPARTMENTS_CATALOG[0];
    setSelectedDept(matchedDept);
    setSelectedPackage(null);
    setCurrentStep(1); // Bước tiếp theo là Chọn Ngày & Giờ
    showToast(`Đã chọn ${doc.name}. Vui lòng chọn ngày & giờ khám!`, 'success');
  };

  // Xử lý Đặt lại / Tái khám nhanh (1 chạm) từ Banner gợi ý thông minh
  const handleQuickRebook = (past: OnlineAppointmentItem) => {
    if (!ensureAuthenticated('đặt lịch tái khám')) return;
    const matchedDept =
      DEPARTMENTS_CATALOG.find((d) => past.departmentName.includes(d.name)) ||
      DEPARTMENTS_CATALOG[0];
    setSelectedDept(matchedDept);
    const docs = DOCTORS_CATALOG.filter((d) => d.name === past.doctorName);
    setSelectedDoctor(docs.length > 0 ? docs[0] : null);
    setSelectedPackage(null);
    form.setFieldsValue({
      appointmentType: 'FollowUp',
      previousRecordCode: past.id,
      followUpNotes: `Tái khám theo đợt khám ngày ${dayjs(past.appointmentDate).format('DD/MM/YYYY')} (${past.departmentName})`,
    });
    setBookingMode('byFollowUp');
    setCurrentStep(1); // Chuyển thẳng sang Bước Chọn Ngày & Giờ khám mới
    showToast(
      `Đã nạp lại thông tin đợt khám ${past.id.toUpperCase()} (${past.departmentName}). Vui lòng chọn ngày & giờ khám mới!`,
      'success'
    );
  };

  // Fetch slots whenever selectedDate changes
  useEffect(() => {
    const fetchSlots = async () => {
      setSlotsLoading(true);
      try {
        const data = await appointmentService.getTimeSlots(selectedDate, selectedDept.name);
        setSlots(data);
        setSelectedSlot('');
      } catch {
        // Fallback
      } finally {
        setSlotsLoading(false);
      }
    };
    fetchSlots();
  }, [selectedDate, selectedDept]);

  // Handle department change
  const handleSelectDept = (dept: DepartmentOption) => {
    if (!ensureAuthenticated('chọn chuyên khoa khám')) return;
    setSelectedDept(dept);
    setSelectedPackage(null);
    setSelectedDoctor(null); // Mặc định không bắt buộc chọn bác sĩ, BV sẽ sắp xếp
    setCurrentStep(1); // Sang bước chọn bác sĩ của khoa (tùy chọn)
  };

  // Handle submit booking
  const handleCompleteBooking = async () => {
    if (!ensureAuthenticated('xác nhận đặt lịch khám')) return;
    try {
      const values = await form.validateFields();
      if (!selectedSlot) {
        showErrorAlert('Chưa chọn giờ khám', 'Vui lòng quay lại bước chọn khung giờ khám!');
        setCurrentStep(bookingMode === 'byDept' ? 2 : 1);
        return;
      }

      setBookingLoading(true);

      const patientCode = user?.maBenhNhan || `BN2026${Date.now().toString().slice(-4)}`;
      const appointmentTime = selectedSlot.split(' - ')[0].trim();
      const pricing = calculatePricing();

      // Kiểm tra tránh trùng khung giờ khám cùng ngày của bệnh nhân
      try {
        const allApts = await appointmentService.getAppointments();
        const normalizedPhone = values.phoneNumber.trim();
        const hasConflict = allApts.some(
          (a) =>
            a.appointmentDate === selectedDate &&
            a.appointmentTime === appointmentTime &&
            (a.patientPhone === normalizedPhone || (user?.soDienThoai && a.patientPhone === user.soDienThoai)) &&
            a.status !== 'Cancelled'
        );
        if (hasConflict) {
          showErrorAlert(
            'Trùng khung giờ khám!',
            `Bạn đã có một lịch hẹn khác vào khung giờ ${selectedSlot} ngày ${dayjs(selectedDate).format('DD/MM/YYYY')}. Vui lòng chọn khung giờ khác để tránh bị trùng lịch!`
          );
          setBookingLoading(false);
          return;
        }
      } catch {
        // non-blocking fallback
      }

      let reason = values.symptoms ? values.symptoms.trim() : '';
      if (bookingForTarget === 'relative') {
        reason = `[Người thân: ${relativeRelationship}] ` + reason;
      }
      if (selectedPackage) {
        reason = `[${selectedPackage.name}] ` + (reason || 'Khám gói sức khỏe & tầm soát chuyên sâu');
      } else if (values.appointmentType === 'FollowUp' || bookingMode === 'byFollowUp') {
        reason = `[Tái khám định kỳ] ` + (reason || (values.previousRecordCode ? `Mã HS: ${values.previousRecordCode}` : 'Theo hẹn Bác sĩ'));
      } else if (!reason) {
        reason = 'Đăng ký đặt lịch khám trực tuyến qua Web Portal';
      }
      if (!selectedDoctor) {
        reason += ' • [Bác sĩ: Bệnh viện tự động sắp xếp khi tiếp nhận]';
      }
      if (isPreBilledVisit) {
        reason += ` • [Thanh toán: ${paymentMethod === 'vnpay' ? 'VNPAY Online (Thẻ ATM/OTP)' : paymentMethod === 'vietqr' ? 'VietQR Online' : 'Kiosk tại viện'} | ${hasBhyt ? `BHYT giảm ${pricing.effectiveBhyt.toLocaleString('vi-VN')}đ` : 'Tự túc'} | Tạm tính: ${pricing.finalTotal.toLocaleString('vi-VN')}đ]`;
      } else {
        reason += ' • [Cách 1: Chờ Sàng lọc (Triage) phân chuyên khoa chính thức trước khi Thu ngân chốt hóa đơn]';
      }

      const newApt = await appointmentService.createAppointment({
        patientCode: patientCode,
        patientName: values.fullName.trim(),
        patientPhone: values.phoneNumber.trim(),
        patientGender: values.gender || 'Nam',
        patientAge: values.birthYear ? new Date().getFullYear() - Number(values.birthYear) : 30,
        departmentName: selectedPackage ? `${selectedDept.name} (${selectedPackage.name})` : selectedDept.name,
        doctorName: selectedDoctor ? selectedDoctor.name : 'Bệnh viện sắp xếp bác sĩ',
        appointmentDate: selectedDate,
        appointmentTime: appointmentTime,
        symptomsReason: reason,
        sourceApp: 'Web Booking Portal',
        appointmentType: selectedPackage ? 'Package' : (values.appointmentType || (bookingMode === 'byFollowUp' ? 'FollowUp' : 'New')),
        packageName: selectedPackage?.name,
        previousRecordCode: values.previousRecordCode,
        followUpNotes: values.followUpNotes,
      });

      setCreatedAppointment(newApt);
      setLiveBillingStatus(null);
      setIsBillingCancelled(newApt.paymentStatus === 'Cancelled');
      setPatientPastAppointments((prev) => [newApt, ...prev.filter((p) => p.id !== newApt.id)]);
      setLookupResults((prev) => [newApt, ...prev.filter((p) => p.id !== newApt.id)]);
      const alreadyPaid = newApt.paymentStatus === 'Paid';
      setIsVietQrPaid(alreadyPaid);
      setIsVnPayPaid(alreadyPaid);
      setVnPayTransactionInfo(null);
      setCurrentStep(completionStepIndex); // Màn hình thành công

      showSuccessAlert(
        'Đặt Lịch Khám Thành Công!',
        'Phiếu hẹn QR check-in đã được khởi tạo. Vui lòng đến Quầy Tiếp nhận / Kiosk để check-in, sau đó qua Nhân viên Sàng lọc (Triage) đo sinh hiệu & phân chuyên khoa trước khi thanh toán viện phí.'
      );
    } catch (err: any) {
      if (err.errorFields) {
        showToast('Vui lòng điền đầy đủ các thông tin bắt buộc!', 'warning');
      } else {
        showErrorAlert('Lỗi đặt khám', err.message || 'Không thể tạo lịch hẹn. Khung giờ có thể đã hết chỗ.');
      }
    } finally {
      setBookingLoading(false);
    }
  };

  // Handle lookup / filter appointments
  const handleLookup = async () => {
    if (!user) {
      ensureAuthenticated('xem lịch hẹn của tôi');
      return;
    }

    setLookupLoading(true);
    try {
      const myAppointments = await appointmentService.getMyAppointments(user);
      setPatientPastAppointments(myAppointments);
      setLookupResults(
        lookupPhone.trim()
          ? appointmentService.filterAppointmentsByQuery(myAppointments, lookupPhone)
          : myAppointments
      );
    } catch {
      showToast('Lỗi tải danh sách lịch hẹn.', 'error');
    } finally {
      setLookupLoading(false);
    }
  };

  const openPatientAppointments = async () => {
    if (!ensureAuthenticated('xem lịch hẹn của tôi')) return;
    setLookupPhone('');
    setLookupModalOpen(true);
    if (patientPastAppointments.length > 0) {
      setLookupResults(patientPastAppointments);
    }
    setLookupLoading(true);
    try {
      const myAppointments = await appointmentService.getMyAppointments(user);
      setPatientPastAppointments(myAppointments);
      setLookupResults(myAppointments);
    } catch {
      showToast('Lỗi tải danh sách lịch hẹn', 'error');
    } finally {
      setLookupLoading(false);
    }
  };

  // Tự động mở tra cứu lịch hẹn khi URL có ?lookup=open
  useEffect(() => {
    const lookupParam = searchParams.get('lookup');
    if (lookupParam === 'open') {
      if (user) {
        openPatientAppointments();
      } else {
        setRequireLoginModalOpen(true);
      }
    }
  }, [searchParams, user]);

  // Tự động xác thực kết quả VNPAY trực tiếp với Backend (không giả lập qua localStorage)
  useEffect(() => {
    const vnpResponseCode = searchParams.get('vnp_ResponseCode');
    const vnpTxnRef = searchParams.get('vnp_TxnRef');
    const vnpTransactionNo = searchParams.get('vnp_TransactionNo');
    const vnpBankCode = searchParams.get('vnp_BankCode') || 'NCB';
    const vnpAmount = searchParams.get('vnp_Amount');

    if (!vnpResponseCode) return;

    let cancelled = false;
    const verifyVnPayCallback = async () => {
      if (vnpResponseCode !== '00') {
        showErrorAlert(
          'Thanh Toán VNPAY Thất Bại',
          `Giao dịch trên Cổng VNPAY không thành công hoặc đã bị hủy (Mã phản hồi: ${vnpResponseCode}). Vui lòng thử lại hoặc dùng VietQR SePay.`
        );
        return;
      }

      try {
        const queryParams: Record<string, string> = {};
        searchParams.forEach((value, key) => {
          queryParams[key] = value;
        });

        const returnRes = await api.get('/payment/vnpay-return', { params: queryParams });

        let verifiedStatus: BillingStatusSummary | null = null;
        if (vnpTxnRef) {
          try {
            verifiedStatus = await billingService.getBillingStatus(vnpTxnRef);
          } catch {
            // Không bỏ qua giả thành công nếu chưa có token; giữ Pending để người dùng kiểm tra lại
          }
        }

        if (cancelled) return;
        const myApts = await appointmentService.getAppointments();
        if (cancelled) return;
        const matchedApt = myApts.find(
          (a) =>
            (vnpTxnRef && a.billingId?.toLowerCase() === vnpTxnRef.toLowerCase()) ||
            (vnpTxnRef && a.id.toLowerCase() === vnpTxnRef.toLowerCase())
        );

        if (matchedApt) {
          setCreatedAppointment(matchedApt);
        }

        if (verifiedStatus) {
          setLiveBillingStatus(verifiedStatus);
        }

        // Tuyệt đối không đánh dấu Paid khi Backend/IPN chưa xác nhận trạng thái Paid thật
        const backendConfirmedPaid =
          verifiedStatus?.status === 'Paid' ||
          matchedApt?.paymentStatus === 'Paid' ||
          (returnRes.data?.success === true && returnRes.data?.pendingIpn === false);

        if (backendConfirmedPaid) {
          setIsVnPayPaid(true);
          setIsVietQrPaid(true);
          setVnPayTransactionInfo({
            transactionNo: vnpTransactionNo || verifiedStatus?.transactionRef || 'VNPAY-VERIFIED',
            bankCode: vnpBankCode,
            cardHolder: 'CHỦ THẺ VNPAY',
            amount: vnpAmount ? Number(vnpAmount) / 100 : (verifiedStatus?.totalAmount ?? 0),
            paymentTime: new Date().toISOString(),
          });
          setCurrentStep(bookingMode === 'byDept' ? 4 : 3);
          showSuccessAlert(
            'Thanh Toán VNPAY Thành Công!',
            `Giao dịch mã ${vnpTransactionNo || vnpTxnRef} qua ngân hàng ${vnpBankCode} đã được Backend xác thực hợp lệ.`
          );
        } else {
          setIsVnPayPaid(false);
          setCurrentStep(bookingMode === 'byDept' ? 4 : 3);
          showToast(
            'Đã nhận phản hồi từ VNPay. Đang chờ xác nhận IPN chính thức từ máy chủ VNPay...',
            'info'
          );
        }
      } catch (err: any) {
        if (!cancelled) {
          showErrorAlert(
            'Xác thực VNPAY không hợp lệ',
            err?.response?.data?.message || err?.response?.data?.Message || 'Chữ ký phản hồi VNPAY không hợp lệ hoặc hóa đơn chưa được chốt.'
          );
        }
      }
    };

    verifyVnPayCallback();
    return () => {
      cancelled = true;
    };
  }, [searchParams, bookingMode]);

  // Mở modal đổi lịch khám (Reschedule)
  const handleOpenReschedule = async (apt: OnlineAppointmentItem) => {
    if (!ensureAuthenticated('đổi lịch hẹn khám')) return;
    setReschedulingAppointment(apt);
    const initialDate = dayjs(apt.appointmentDate).isBefore(dayjs().startOf('day'))
      ? dayjs().add(1, 'day').format('YYYY-MM-DD')
      : apt.appointmentDate;
    setRescheduleDate(initialDate);
    setRescheduleSlot('');
    setRescheduleReason('');
    setRescheduleModalOpen(true);

    setRescheduleSlotsLoading(true);
    try {
      const data = await appointmentService.getTimeSlots(initialDate, apt.departmentName);
      setRescheduleSlots(data);
    } catch {
      // fallback
    } finally {
      setRescheduleSlotsLoading(false);
    }
  };

  const handleChangeRescheduleDate = async (dateStr: string) => {
    setRescheduleDate(dateStr);
    setRescheduleSlot('');
    setRescheduleSlotsLoading(true);
    try {
      const data = await appointmentService.getTimeSlots(
        dateStr,
        reschedulingAppointment?.departmentName
      );
      setRescheduleSlots(data);
    } catch {
      // fallback
    } finally {
      setRescheduleSlotsLoading(false);
    }
  };

  const handleConfirmReschedule = async () => {
    if (!reschedulingAppointment) return;
    if (!rescheduleSlot) {
      showToast('Vui lòng chọn khung giờ khám mới!', 'warning');
      return;
    }

    setRescheduleSubmitting(true);
    try {
      const updated = await appointmentService.rescheduleAppointment(
        reschedulingAppointment.id,
        rescheduleDate,
        rescheduleSlot,
        rescheduleReason.trim()
      );

      showSuccessAlert(
        'Đổi Lịch Khám Thành Công!',
        `Lịch hẹn mới: ${updated.appointmentTime} ngày ${dayjs(updated.appointmentDate).format('DD/MM/YYYY')}. Mã QR đã được tự động cập nhật.`
      );

      setRescheduleModalOpen(false);

      setLookupResults((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setPatientPastAppointments((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );

      if (createdAppointment && createdAppointment.id === updated.id) {
        setCreatedAppointment(updated);
      }

      if (selectedDate === rescheduleDate) {
        const refreshedSlots = await appointmentService.getTimeSlots(selectedDate, selectedDept.name);
        setSlots(refreshedSlots);
      }
    } catch (err: any) {
      showErrorAlert('Không thể đổi lịch', err.message || 'Lỗi khi cập nhật lịch khám');
    } finally {
      setRescheduleSubmitting(false);
    }
  };

  // Mở modal hủy lịch (Cancel)
  const handleOpenCancel = (apt: OnlineAppointmentItem) => {
    if (!ensureAuthenticated('hủy lịch hẹn khám')) return;
    setCancellingAppointment(apt);
    setCancelReason('Bận việc đột xuất không thể đến khám');
    setCancelCustomReason('');
    setCancelModalOpen(true);
  };

  const handleConfirmCancel = async () => {
    if (!cancellingAppointment) return;
    const finalReason = cancelReason === 'Khác'
      ? (cancelCustomReason.trim() || 'Lý do khác')
      : cancelReason;

    setCancelSubmitting(true);
    try {
      const updated = await appointmentService.cancelAppointment(
        cancellingAppointment.id,
        finalReason
      );

      showSuccessAlert(
        'Đã Hủy Lịch Khám Thành Công',
        `Lịch hẹn mã ${updated.id.toUpperCase()} đã được hủy. Khung giờ này đã được hoàn trả lại cho hệ thống.`
      );

      setCancelModalOpen(false);

      setLookupResults((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setPatientPastAppointments((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );

      if (createdAppointment && createdAppointment.id === updated.id) {
        setCreatedAppointment(updated);
      }

      const refreshedSlots = await appointmentService.getTimeSlots(selectedDate, selectedDept.name);
      setSlots(refreshedSlots);
    } catch (err: any) {
      showErrorAlert('Lỗi hủy lịch', err.message || 'Không thể hủy lịch khám');
    } finally {
      setCancelSubmitting(false);
    }
  };

  // Chuyển đổi đối tượng đặt khám: Bản thân vs Người thân
  const handleSwitchBookingTarget = (target: 'self' | 'relative') => {
    setBookingForTarget(target);
    if (target === 'self') {
      if (user) {
        form.setFieldsValue({
          fullName: user.hoTen || user.tenDangNhap,
          phoneNumber: user.soDienThoai || '',
          gender: user.gioiTinh || 'Nam',
          birthYear: user.namSinh || (user.ngaySinh ? dayjs(user.ngaySinh).year() : ''),
          identityNumber: user.soCCCD || user.maTheBHYT || '',
        });
      }
    } else {
      form.setFieldsValue({
        fullName: '',
        phoneNumber: user?.soDienThoai || '',
        gender: 'Nam',
        birthYear: '',
        identityNumber: '',
      });
    }
  };

  // Tải hình ảnh QR Tiếp Nhận về máy
  const handleDownloadQrImage = () => {
    try {
      const svgEl = document.querySelector('#qr-ticket-card svg') as SVGSVGElement | null;
      if (!svgEl) {
        showToast('Không tìm thấy mã QR để tải xuống', 'error');
        return;
      }
      const svgData = new XMLSerializer().serializeToString(svgEl);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const img = new Image();
      canvas.width = 400;
      canvas.height = 400;
      img.onload = () => {
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 20, 20, 360, 360);
        const pngFile = canvas.toDataURL('image/png');
        const downloadLink = document.createElement('a');
        downloadLink.download = `Phieu_Kham_D-Medical_${createdAppointment?.id || 'QR'}.png`;
        downloadLink.href = pngFile;
        downloadLink.click();
        showToast('Đã tải hình ảnh QR tiếp nhận về máy thành công!', 'success');
      };
      img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
    } catch {
      showToast('Không thể xuất ảnh QR. Vui lòng sử dụng tính năng In Phiếu Khám!', 'error');
    }
  };

  // Reset booking form
  const handleResetBooking = () => {
    setCurrentStep(0);
    setSelectedDoctor(null);
    setSelectedSlot('');
    setCreatedAppointment(null);
    setLiveBillingStatus(null);
    setIsBillingCancelled(false);
    setIsVietQrPaid(false);
    setIsVnPayPaid(false);
    setVnPayTransactionInfo(null);
    setBookingForTarget('self');
    setSlotShiftFilter('ALL');
    if (user) {
      form.setFieldsValue({
        fullName: user.hoTen || user.tenDangNhap,
        phoneNumber: user.soDienThoai || '',
        symptoms: '',
        birthYear: user.namSinh || (user.ngaySinh ? dayjs(user.ngaySinh).year() : ''),
        gender: user.gioiTinh || 'Nam',
        identityNumber: user.soCCCD || '',
      });
    } else {
      form.resetFields();
    }
  };

  // Dynamic Steps definition based on bookingMode
  // If byDept: 4 steps (0: Khoa, 1: Bác sĩ, 2: Ngày & Giờ, 3: Thông tin, 4: Thành công)
  // If byDoctor/byPackage/byFollowUp: 3 steps (0: Dịch vụ, 1: Ngày & Giờ, 2: Thông tin, 3: Thành công)
  const isDeptMode = bookingMode === 'byDept';
  const totalStepsCount = isDeptMode ? 4 : 3;
  const completionStepIndex = totalStepsCount;

  // Tự động kiểm tra trạng thái thanh toán SePay / VNPay IPN / Thu ngân mỗi 3 giây khi đã có BillingId
  useEffect(() => {
    if (currentStep !== completionStepIndex || !createdAppointment?.billingId) return;
    if (isVietQrPaid || isVnPayPaid || isBillingCancelled) return;

    let active = true;
    const pollBookingBilling = async () => {
      try {
        const latest = await billingService.getBillingStatus(createdAppointment.billingId!);
        if (!active) return;

        setLiveBillingStatus(latest);

        if (latest.status === 'Paid') {
          clearInterval(timer);
          setIsVietQrPaid(true);
          setIsVnPayPaid(true);
          setCreatedAppointment((prev) =>
            prev ? { ...prev, paymentStatus: 'Paid', status: prev.status === 'Pending' ? 'Confirmed' : prev.status } : prev
          );
          showSuccessAlert(
            'Thanh Toán Tự Động Thành Công!',
            `Hóa đơn ${latest.paymentCode} đã được xác nhận qua ${latest.paymentMethod || 'SePay'}${latest.transactionRef ? ` (${latest.transactionRef})` : ''}.`
          );
          if (user) {
            refreshAccountAppointments(user);
          }
        } else if (latest.status === 'Cancelled') {
          clearInterval(timer);
          setIsBillingCancelled(true);
          showToast(`Hóa đơn ${latest.paymentCode} đã chuyển sang trạng thái Đã hủy.`, 'warning');
        }
      } catch {
        // Không làm gián đoạn giao diện nếu mất nhịp mạng thoáng qua
      }
    };

    pollBookingBilling();
    const timer = setInterval(pollBookingBilling, 3000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [currentStep, completionStepIndex, createdAppointment?.billingId, isVietQrPaid, isVnPayPaid, isBillingCancelled, user]);

  const getStepItems = () => {
    if (isDeptMode) {
      return [
        { title: 'Chuyên khoa', icon: <MedicineBoxOutlined /> },
        { title: 'Bác sĩ (Tùy chọn)', icon: <UserOutlined /> },
        { title: 'Ngày & Giờ', icon: <ClockCircleOutlined /> },
        { title: 'Thông tin & Xác nhận', icon: <CheckCircleOutlined /> },
      ];
    }
    if (bookingMode === 'byDoctor') {
      return [
        { title: 'Chọn Bác sĩ', icon: <UserOutlined /> },
        { title: 'Ngày & Giờ', icon: <ClockCircleOutlined /> },
        { title: 'Thông tin & Xác nhận', icon: <CheckCircleOutlined /> },
      ];
    }
    if (bookingMode === 'byPackage') {
      return [
        { title: 'Chọn Gói khám', icon: <ThunderboltOutlined /> },
        { title: 'Ngày & Giờ', icon: <ClockCircleOutlined /> },
        { title: 'Thông tin & Xác nhận', icon: <CheckCircleOutlined /> },
      ];
    }
    return [
      { title: 'Cổng Tái khám', icon: <HistoryOutlined /> },
      { title: 'Ngày & Giờ', icon: <ClockCircleOutlined /> },
      { title: 'Thông tin & Xác nhận', icon: <CheckCircleOutlined /> },
    ];
  };

  const getStepTitle = () => {
    if (isDeptMode) {
      if (currentStep === 0) return 'Chọn Chuyên Khoa';
      if (currentStep === 1) return 'Chọn Bác Sĩ (Không bắt buộc)';
      if (currentStep === 2) return 'Ngày & Giờ Hẹn';
      return 'Thông Tin & Xác Nhận';
    }
    if (currentStep === 0) {
      return bookingMode === 'byDoctor'
        ? 'Chọn Bác Sĩ'
        : bookingMode === 'byPackage'
        ? 'Chọn Gói Khám'
        : 'Cổng Tái Khám';
    }
    if (currentStep === 1) return 'Ngày & Giờ Hẹn';
    return 'Thông Tin & Xác Nhận';
  };

  return (
    <div className="booking-page-container">
      {/* 1. Header */}
      <PatientPortalHeader
        onSelectBookingTab={(tab) => {
          setBookingMode(tab);
          setCurrentStep(0);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenLookup={() => {
          if (user) openPatientAppointments();
          else setRequireLoginModalOpen(true);
        }}
        onOpenProfile={() => {
          setCompleteProfileModalOpen(true);
          setCompleteProfileAllowClose(true);
        }}
      />

      {/* 2. Breadcrumb & Page Banner */}
      <div style={{ maxWidth: 1480, width: '95%', margin: '20px auto 0', padding: '0 20px' }}>
        <Breadcrumb
          items={[
            { title: <Link to="/"><HomeOutlined /> Trang chủ</Link> },
            { title: <span style={{ color: '#0284c7', fontWeight: 600 }}>Đặt lịch khám</span> },
          ]}
          style={{ marginBottom: 16 }}
        />

        <div className="booking-page-header-banner">
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 20 }}>
            <div>
              <Title level={1} className="booking-banner-h1">
                Đặt lịch khám bệnh
              </Title>
              <Paragraph className="booking-banner-p">
                Chủ động chọn chuyên khoa, bác sĩ và khung giờ theo nhu cầu. Xác nhận lịch hẹn tức thì, tiếp nhận nhanh qua mã QR tại buồng khám.
              </Paragraph>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', paddingTop: 6 }}>
              <Button
                icon={user ? <CalendarOutlined /> : <SearchOutlined />}
                style={{ borderColor: '#bae6fd', color: '#0369a1', fontWeight: 700, borderRadius: 8, height: 42, padding: '0 18px', backgroundColor: '#ffffff' }}
                onClick={() => {
                  if (user) openPatientAppointments();
                  else setLookupModalOpen(true);
                }}
              >
                {user
                  ? `Lịch khám của tôi${patientPastAppointments.length > 0 ? ` (${patientPastAppointments.length})` : ''}`
                  : 'Tra cứu lịch hẹn'}
              </Button>
              <Button
                icon={<SafetyCertificateOutlined />}
                style={{ borderColor: '#bae6fd', color: '#0284c7', fontWeight: 700, borderRadius: 8, height: 42, padding: '0 18px', backgroundColor: '#f0f9ff' }}
                onClick={() => navigate('/guide')}
              >
                Hướng dẫn đặt khám
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Main Booking Wizard Container */}
      <main id="main-booking-flow" className="booking-main-card" style={{ marginTop: 20 }}>
        <Card bordered={false} className="booking-card-inner">
          {/* Progress Steps Header */}
          {currentStep < completionStepIndex && (
            <div style={{ marginBottom: 28 }}>
              {/* Mobile Step Mini Indicator */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
                className="sm:hidden"
              >
                <span style={{ fontSize: 13, fontWeight: 800, color: '#0369a1' }}>
                  Bước {currentStep + 1}/{totalStepsCount}: {getStepTitle()}
                </span>
                <Tag color="cyan" style={{ margin: 0, fontWeight: 700, borderRadius: 12 }}>
                  Tiến trình {Math.round(((currentStep + 1) / totalStepsCount) * 100)}%
                </Tag>
              </div>

              <Steps
                current={currentStep}
                responsive
                size="small"
                onChange={(step) => {
                  if (step > currentStep && !ensureAuthenticated('chuyển bước đặt khám')) return;
                  if (step < currentStep) setCurrentStep(step);
                }}
                items={getStepItems()}
              />
            </div>
          )}

          {/* Booking Modes Switcher Tabs (Only visible on Step 0) */}
          {currentStep === 0 && (
            <>
              {/* LỊCH KHÁM CỦA TÔI: Hiển thị tức thì lịch khám của tài khoản đang đăng nhập ngay tại trang đặt lịch */}
              {user && (
                <div
                  style={{
                    marginBottom: 20,
                    padding: '16px 20px',
                    borderRadius: 12,
                    background: '#ffffff',
                    border: '1px solid #bae6fd',
                    boxShadow: '0 10px 30px rgba(2, 132, 199, 0.1)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 10,
                      marginBottom: patientPastAppointments.length > 0 ? 14 : 6,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 8,
                          backgroundColor: '#f0f9ff',
                          border: '1px solid #bae6fd',
                          color: '#0284c7',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 16,
                        }}
                      >
                        <CalendarOutlined />
                      </span>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: '#0369a1' }}>
                          Lịch khám của tôi ({patientPastAppointments.length})
                        </div>
                        <div style={{ fontSize: 12.5, color: '#64748b' }}>
                          Tài khoản: <strong style={{ color: '#0f172a' }}>{user.hoTen || user.tenDangNhap}</strong>
                          {user.soDienThoai ? ` • ${user.soDienThoai}` : ''}
                          {user.maBenhNhan ? ` • ${user.maBenhNhan}` : ''}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Button
                        size="small"
                        icon={<ReloadOutlined />}
                        loading={pastAptLoading}
                        onClick={() => refreshAccountAppointments(user)}
                        style={{ borderColor: '#bae6fd', color: '#0369a1', fontWeight: 600, borderRadius: 8 }}
                      >
                        Làm mới
                      </Button>
                      <Button
                        size="small"
                        type="primary"
                        icon={<QrcodeOutlined />}
                        onClick={openPatientAppointments}
                        style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', fontWeight: 700, borderRadius: 8 }}
                      >
                        Xem tất cả & QR
                      </Button>
                    </div>
                  </div>

                  {pastAptLoading && patientPastAppointments.length === 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', color: '#64748b', fontSize: 13 }}>
                      <Spin size="small" />
                      <span>Đang tải lịch khám của tài khoản...</span>
                    </div>
                  ) : patientPastAppointments.length === 0 ? (
                    <div style={{ fontSize: 13, color: '#64748b', padding: '4px 0' }}>
                      Tài khoản này chưa có lịch khám nào. Hãy chọn chuyên khoa, bác sĩ hoặc gói khám bên dưới để đặt lịch ngay.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 12 }}>
                      {patientPastAppointments.slice(0, 3).map((apt) => {
                        const isCancelled = apt.status === 'Cancelled';
                        const isCompleted = apt.status === 'Completed' || apt.status === 'CheckedIn';
                        const isFollowUp =
                          apt.appointmentType === 'FollowUp' ||
                          apt.symptomsReason?.toLowerCase().includes('tái khám');

                        return (
                          <div
                            key={apt.id}
                            style={{
                              padding: '12px 14px',
                              borderRadius: 10,
                              backgroundColor: isCancelled ? '#f8fafc' : '#f0f9ff',
                              border: isCancelled ? '1px dashed #cbd5e1' : '1px solid #bae6fd',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              gap: 8,
                            }}
                          >
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                                <Tag color={isFollowUp ? 'blue' : 'cyan'} style={{ margin: 0, fontWeight: 700, fontSize: 11 }}>
                                  {isFollowUp ? 'Tái khám' : 'Khám mới'}
                                </Tag>
                                <Tag color={isCancelled ? 'error' : isCompleted ? 'cyan' : 'green'} style={{ margin: 0, fontWeight: 600, fontSize: 11 }}>
                                  {isCancelled ? 'Đã hủy' : isCompleted ? 'Đã tiếp nhận' : apt.status === 'Confirmed' ? 'Đã xác nhận' : 'Chờ khám'}
                                </Tag>
                              </div>
                              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>
                                {apt.departmentName}
                              </div>
                              <div style={{ fontSize: 12.5, color: '#334155', marginTop: 2 }}>
                                {apt.doctorName}
                              </div>
                              <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                                <ClockCircleOutlined style={{ color: '#0284c7', marginRight: 4 }} />
                                <strong style={{ color: '#0369a1' }}>{apt.appointmentTime}</strong> •{' '}
                                {dayjs(apt.appointmentDate).format('DD/MM/YYYY')}
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', borderTop: '1px solid #e0f2fe', paddingTop: 8 }}>
                              {!isCancelled && (
                                <Button
                                  size="small"
                                  icon={<QrcodeOutlined />}
                                  style={{ borderColor: '#bae6fd', color: '#0369a1', fontWeight: 600 }}
                                  onClick={() => {
                                    setViewingTicketAppointment(apt);
                                    setTicketDetailModalOpen(true);
                                  }}
                                >
                                  Mã QR
                                </Button>
                              )}
                              {!isCancelled && !isCompleted && (
                                <>
                                  <Button
                                    size="small"
                                    icon={<SwapOutlined />}
                                    style={{ borderColor: '#bae6fd', color: '#0284c7', fontWeight: 600 }}
                                    onClick={() => handleOpenReschedule(apt)}
                                  >
                                    Đổi giờ
                                  </Button>
                                  <Button
                                    size="small"
                                    danger
                                    onClick={() => handleOpenCancel(apt)}
                                  >
                                    Hủy
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* SMART RE-BOOK BANNER: Gợi ý Đặt lại / Tái khám nhanh 1 chạm cho người bệnh cũ */}
              {user && patientPastAppointments.length > 0 && showQuickRebookBanner && (
                <div
                  className="quick-rebook-banner"
                  style={{
                    marginBottom: 20,
                    padding: '16px 20px',
                    borderRadius: 12,
                    background: '#f0f9ff',
                    border: '1.5px solid #bae6fd',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 14,
                    position: 'relative',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: '1 1 320px' }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 10,
                        backgroundColor: '#0284c7',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 20,
                        flexShrink: 0,
                      }}
                    >
                      <HistoryOutlined />
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                        <Tag
                          color="processing"
                          style={{
                            borderRadius: 4,
                            fontWeight: 700,
                            borderColor: '#bae6fd',
                            margin: 0,
                            fontSize: 11,
                          }}
                        >
                          GỢI Ý TÁI KHÁM 1 CHẠM
                        </Tag>
                        <span style={{ fontSize: 13, color: '#64748b' }}>
                          Đợt khám trước: <strong>{dayjs(patientPastAppointments[0].appointmentDate).format('DD/MM/YYYY')}</strong>
                        </span>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                        {patientPastAppointments[0].departmentName} — {patientPastAppointments[0].doctorName}
                      </div>
                      <div style={{ fontSize: 13, color: '#334155', marginTop: 2 }}>
                        Hệ thống tự động liên kết mã hồ sơ <span style={{ fontWeight: 700, color: '#0284c7' }}>#{patientPastAppointments[0].id.toUpperCase()}</span>. Bấm để giữ bác sĩ và chọn giờ khám mới.
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <Button
                      type="primary"
                      icon={<ThunderboltOutlined />}
                      style={{
                        backgroundColor: '#0284c7',
                        borderColor: '#0284c7',
                        borderRadius: 8,
                        fontWeight: 700,
                        height: 40,
                        padding: '0 18px',
                      }}
                      onClick={() => handleQuickRebook(patientPastAppointments[0])}
                    >
                      Đặt lại ca này
                    </Button>

                    {patientPastAppointments.length > 1 && (
                      <Button
                        style={{
                          borderColor: '#bae6fd',
                          color: '#0369a1',
                          borderRadius: 10,
                          fontWeight: 600,
                          height: 40,
                        }}
                        onClick={() => {
                          setBookingMode('byFollowUp');
                          setCurrentStep(0);
                        }}
                      >
                        Xem tất cả ({patientPastAppointments.length}) đợt khám cũ
                      </Button>
                    )}

                    <Button
                      type="text"
                      icon={<CloseCircleOutlined style={{ fontSize: 18, color: '#94a3b8' }} />}
                      title="Đóng thông báo này"
                      onClick={() => setShowQuickRebookBanner(false)}
                      style={{ padding: 4 }}
                    />
                  </div>
                </div>
              )}

              <div className="booking-modes-bar" style={{ marginBottom: 24 }}>
              <button
                type="button"
                className={`mode-tab-btn ${bookingMode === 'byDept' ? 'active' : ''}`}
                onClick={() => {
                  setBookingMode('byDept');
                  setSelectedPackage(null);
                  setCurrentStep(0);
                }}
              >
                <MedicineBoxOutlined />
                <span>Theo chuyên khoa</span>
              </button>
              <button
                type="button"
                className={`mode-tab-btn ${bookingMode === 'byDoctor' ? 'active' : ''}`}
                onClick={() => {
                  setBookingMode('byDoctor');
                  setSelectedPackage(null);
                  setCurrentStep(0);
                }}
              >
                <UserOutlined />
                <span>Theo bác sĩ</span>
              </button>
              <button
                type="button"
                className={`mode-tab-btn ${bookingMode === 'byPackage' ? 'active' : ''}`}
                onClick={() => {
                  setBookingMode('byPackage');
                  setCurrentStep(0);
                }}
              >
                <ThunderboltOutlined />
                <span>Gói khám tổng quát</span>
              </button>
              <button
                type="button"
                className={`mode-tab-btn ${bookingMode === 'byFollowUp' ? 'active' : ''}`}
                onClick={() => {
                  setBookingMode('byFollowUp');
                  setSelectedPackage(null);
                  form.setFieldsValue({ appointmentType: 'FollowUp' });
                  setCurrentStep(0);
                }}
              >
                <HistoryOutlined />
                <span>Tái khám định kỳ</span>
              </button>
            </div>
            </>
          )}

          {/* ================= STEP 0: NỘI DUNG THEO TỪNG CHẾ ĐỘ ================= */}
          {currentStep === 0 && (
            <div>
              {/* CHẾ ĐỘ 1: THEO CHUYÊN KHOA */}
              {bookingMode === 'byDept' && (
                <div>
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginBottom: 16, borderRadius: 12, borderColor: '#bae6fd', backgroundColor: '#f0f9ff' }}
                    message="Quy trình Khám mới: Sàng lọc phân khoa trước — Chốt tiền thanh toán sau (Cách 1)"
                    description={
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                        <span>
                          Khoa bạn chọn bên dưới chỉ mang tính <strong>dự kiến ban đầu</strong>. Khi đến viện Check-in QR, Nhân viên Sàng lọc sẽ đánh giá triệu chứng để phân đúng chuyên khoa và Quầy Thu ngân mới xuất hóa đơn chính xác (tiền mặt / VietQR SePay).
                        </span>
                        <Button
                          type="primary"
                          size="small"
                          style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', fontWeight: 700, borderRadius: 8 }}
                          onClick={() => {
                            if (!ensureAuthenticated('đặt lịch khám chờ sàng lọc')) return;
                            setSelectedDept(DEPARTMENTS_CATALOG[0]);
                            setSelectedPackage(null);
                            setSelectedDoctor(null);
                            setCurrentStep(2);
                          }}
                        >
                          Chưa rõ khoa? Đặt lịch chờ Sàng lọc ➔
                        </Button>
                      </div>
                    }
                  />
                  <div style={{ marginBottom: 18 }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
                      Chọn chuyên khoa dự kiến (hoặc bỏ qua để Sàng lọc tại viện)
                    </div>
                    <div style={{ fontSize: 13, color: '#64748b' }}>
                      Mức phí niêm yết dưới đây chỉ là tham khảo; giá chính thức sẽ chốt theo chuyên khoa sau khi qua Bàn Sàng lọc (Triage)
                    </div>
                  </div>

                  <Row gutter={[16, 16]}>
                    {DEPARTMENTS_CATALOG.filter((d) => {
                      if (!searchQuery.trim()) return true;
                      const q = searchQuery.toLowerCase().trim();
                      return d.name.toLowerCase().includes(q) || d.description.toLowerCase().includes(q);
                    }).map((dept) => {
                      const isSelected = selectedDept.id === dept.id;
                      return (
                        <Col xs={24} sm={12} md={8} key={dept.id}>
                          <div
                            onClick={() => handleSelectDept(dept)}
                            style={{
                              padding: '20px 18px',
                              borderRadius: 12,
                              border: isSelected ? '2px solid #0284c7' : '1px solid #e2e8f0',
                              backgroundColor: isSelected ? '#f0f9ff' : '#ffffff',
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              height: '100%',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                              <div
                                style={{
                                  width: 44,
                                  height: 44,
                                  borderRadius: 12,
                                  background: `linear-gradient(135deg, ${dept.iconBg} 0%, ${dept.iconBg}dd 100%)`,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  color: '#ffffff',
                                  boxShadow: `0 4px 10px ${dept.iconBg}40`,
                                  flexShrink: 0,
                                }}
                              >
                                <DepartmentIcon deptId={dept.id} deptName={dept.name} size={22} color="#ffffff" />
                              </div>
                              <div style={{ flex: 1 }}>
                                <div style={{ fontWeight: 700, fontSize: 16, color: '#0f172a' }}>
                                  {dept.name}
                                </div>
                                <div style={{ fontSize: 13, color: '#0284c7', fontWeight: 600, marginTop: 2 }}>
                                  <EnvironmentOutlined style={{ marginRight: 4 }} />{dept.location}
                                </div>
                              </div>
                            </div>

                            <p style={{ fontSize: 14, color: '#334155', margin: '0 0 14px', lineHeight: 1.5, flex: 1 }}>
                              {dept.description}
                            </p>

                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '10px 12px',
                                backgroundColor: isSelected ? '#e0f2fe' : '#f8fafc',
                                borderRadius: 8,
                                fontSize: 13,
                              }}
                            >
                              <span style={{ color: '#64748b' }}>Phí khám ban đầu</span>
                              <strong style={{ color: '#0284c7', fontSize: 15 }}>{dept.price.toLocaleString('vi-VN')} đ</strong>
                            </div>

                            <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
                              <span style={{ color: '#15803d', fontWeight: 600 }}>Hỗ trợ BHYT</span>
                              <span style={{ color: '#0284c7', fontWeight: 600 }}>BV sắp xếp hoặc tự chọn BS</span>
                            </div>

                            <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                              <Button
                                size="small"
                                type="primary"
                                style={{ flex: 1, backgroundColor: '#0284c7', borderRadius: 8, fontWeight: 700, fontSize: 12 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!ensureAuthenticated('đặt khám theo chuyên khoa')) return;
                                  setSelectedDept(dept);
                                  setSelectedPackage(null);
                                  setSelectedDoctor(null);
                                  setCurrentStep(2); // Đi thẳng vào chọn ngày giờ, BV sẽ sắp xếp bác sĩ
                                }}
                              >
                                Đặt khám (BV sắp xếp BS) ➔
                              </Button>
                              <Button
                                size="small"
                                style={{ borderColor: '#bae6fd', color: '#0369a1', borderRadius: 8, fontWeight: 600, fontSize: 12 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectDept(dept);
                                }}
                              >
                                Chọn Bác sĩ
                              </Button>
                            </div>
                          </div>
                        </Col>
                      );
                    })}
                  </Row>
                </div>
              )}

              {/* CHẾ ĐỘ 2: THEO BÁC SĨ */}
              {bookingMode === 'byDoctor' && (
                <div>
                  <div style={{ marginBottom: 20, textAlign: 'center' }}>
                    <Title level={3} style={{ color: '#0369a1', fontWeight: 800, margin: 0 }}>
                      Đặt Khám Trực Tiếp Cùng Bác Sĩ Chuyên Gia & Trưởng Khoa
                    </Title>
                    <Text style={{ color: '#64748b', fontSize: 13.5 }}>
                      Lựa chọn các Bác sĩ CKII, Thạc sĩ, Tiến sĩ có thâm niên từ các bệnh viện tuyến đầu
                    </Text>

                    <div
                      style={{
                        maxWidth: 680,
                        margin: '14px auto 0',
                        padding: '10px 16px',
                        borderRadius: 12,
                        backgroundColor: '#f0f9ff',
                        border: '1px solid #bae6fd',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#0369a1' }}>
                        <TeamOutlined style={{ fontSize: 16 }} />
                        <span>Không bắt buộc chọn bác sĩ: Nếu chưa rõ bác sĩ, bạn có thể để Bệnh viện tự động sắp xếp khi đến viện.</span>
                      </div>
                      <Button
                        size="small"
                        type="link"
                        style={{ color: '#0284c7', fontWeight: 700, padding: 0, whiteSpace: 'nowrap' }}
                        onClick={() => {
                          setBookingMode('byDept');
                          setSelectedDoctor(null);
                        }}
                      >
                        Để BV sắp xếp ➔
                      </Button>
                    </div>
                  </div>

                  <div className="doctor-filter-tabs-wrap">
                    <button
                      type="button"
                      className={`doctor-filter-chip ${doctorDeptFilter === 'ALL' ? 'active' : ''}`}
                      onClick={() => setDoctorDeptFilter('ALL')}
                    >
                      Tất Cả Chuyên Khoa ({DOCTORS_CATALOG.length})
                    </button>
                    {DEPARTMENTS_CATALOG.map((dept) => {
                      const count = DOCTORS_CATALOG.filter((d) => d.department === dept.name).length;
                      if (count === 0) return null;
                      return (
                        <button
                          key={dept.id}
                          type="button"
                          className={`doctor-filter-chip ${doctorDeptFilter === dept.name ? 'active' : ''}`}
                          onClick={() => setDoctorDeptFilter(dept.name)}
                        >
                          {dept.name} ({count})
                        </button>
                      );
                    })}
                  </div>

                  <Row gutter={[16, 16]}>
                    {DOCTORS_CATALOG.filter((doc) => {
                      const matchesDept = doctorDeptFilter === 'ALL' || doc.department === doctorDeptFilter;
                      if (!searchQuery.trim()) return matchesDept;
                      const q = searchQuery.toLowerCase().trim();
                      return (
                        matchesDept &&
                        (doc.name.toLowerCase().includes(q) ||
                          doc.department.toLowerCase().includes(q) ||
                          doc.title.toLowerCase().includes(q) ||
                          doc.experience.toLowerCase().includes(q))
                      );
                    }).map((doc) => {
                      const isSelected = selectedDoctor?.id === doc.id;
                      return (
                        <Col xs={24} sm={12} md={8} key={doc.id}>
                          <div
                            onClick={() => handleSelectDoctorDirect(doc)}
                            style={{
                              padding: '20px 16px',
                              borderRadius: 16,
                              border: isSelected ? '2px solid #0284c7' : '1px solid #bae6fd',
                              backgroundColor: isSelected ? '#f0f9ff' : '#ffffff',
                              cursor: 'pointer',
                              transition: 'all 0.22s ease',
                              boxShadow: isSelected ? '0 8px 24px rgba(2, 132, 199, 0.16)' : 'none',
                              display: 'flex',
                              flexDirection: 'column',
                              height: '100%',
                              textAlign: 'center',
                            }}
                          >
                            <div style={{ position: 'relative', display: 'inline-block', margin: '0 auto 12px' }}>
                              <Avatar
                                src={doc.avatar}
                                icon={<UserOutlined style={{ fontSize: 36, color: '#0284c7' }} />}
                                onError={() => false}
                                size={76}
                                style={{
                                  border: '3px solid #0284c7',
                                  backgroundColor: '#e0f2fe',
                                }}
                              />
                              {doc.isSpecialist && (
                                <Tag
                                  color="gold"
                                  style={{
                                    position: 'absolute',
                                    bottom: -6,
                                    left: '50%',
                                    transform: 'translateX(-50%)',
                                    margin: 0,
                                    fontSize: 9.5,
                                    fontWeight: 800,
                                    borderRadius: 10,
                                    padding: '1px 8px',
                                  }}
                                >
                                  CHUYÊN GIA
                                </Tag>
                              )}
                            </div>

                            <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a' }}>{doc.name}</div>
                            <div style={{ fontSize: 12, color: '#0284c7', fontWeight: 700, marginTop: 4 }}>
                              {doc.department}
                            </div>
                            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4, minHeight: 34 }}>
                              {doc.title}
                            </div>
                            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>{doc.experience}</div>

                            <div style={{ margin: '8px 0', fontSize: 13, color: '#0369a1', fontWeight: 600 }}>
                              Đánh giá: {doc.rating}/5.0
                            </div>

                            <div style={{ fontSize: 12.5, color: '#334155', marginBottom: 14 }}>
                              Phí tư vấn: <strong style={{ color: '#0284c7' }}>{doc.consultationFee.toLocaleString('vi-VN')} đ</strong>
                            </div>

                            <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                              <Button
                                size="middle"
                                style={{
                                  flex: 1,
                                  borderRadius: 8,
                                  fontWeight: 600,
                                  borderColor: '#bae6fd',
                                  color: '#0369a1',
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViewingDoctor(doc);
                                  setDoctorDetailModalOpen(true);
                                }}
                              >
                                Tiểu sử
                              </Button>
                              <Button
                                type="primary"
                                size="middle"
                                style={{
                                  flex: 1.2,
                                  backgroundColor: '#0284c7',
                                  borderColor: '#0284c7',
                                  fontWeight: 700,
                                  borderRadius: 8,
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectDoctorDirect(doc);
                                }}
                              >
                                Chọn Khám
                              </Button>
                            </div>
                          </div>
                        </Col>
                      );
                    })}
                  </Row>
                </div>
              )}

              {/* CHẾ ĐỘ 3: GÓI KHÁM SỨC KHỎE */}
              {bookingMode === 'byPackage' && (
                <div>
                  <div style={{ marginBottom: 20, textAlign: 'center' }}>
                    <Title level={3} style={{ color: '#0369a1', fontWeight: 800, margin: 0 }}>
                      Gói Khám Sức Khỏe Tổng Quát & Tầm Soát Chuyên Sâu
                    </Title>
                    <Text style={{ color: '#64748b', fontSize: 13.5 }}>
                      Quy trình khám khép kín, đầy đủ cận lâm sàng (X-Quang, Siêu âm, Xét nghiệm), tiết kiệm đến 30% chi phí
                    </Text>
                  </div>

                  <Row gutter={[16, 16]}>
                    {HEALTH_PACKAGES_CATALOG.filter((pkg) => {
                      if (!searchQuery.trim()) return true;
                      const q = searchQuery.toLowerCase().trim();
                      return pkg.name.toLowerCase().includes(q) || pkg.category.toLowerCase().includes(q);
                    }).map((pkg) => {
                      const isSelected = selectedPackage?.id === pkg.id;
                      return (
                        <Col xs={24} md={12} key={pkg.id}>
                          <div
                            className="package-card"
                            style={{
                              borderColor: isSelected ? '#0284c7' : '#bae6fd',
                              backgroundColor: isSelected ? '#f0f9ff' : '#ffffff',
                              borderWidth: isSelected ? 2 : 1,
                            }}
                          >
                            <span className="package-ribbon" style={{ backgroundColor: pkg.badgeColor }}>
                              {pkg.badge}
                            </span>

                            <div style={{ paddingRight: 40, marginBottom: 8 }}>
                              <div style={{ fontWeight: 800, fontSize: 16.5, color: '#0f172a', lineHeight: 1.3 }}>
                                {pkg.name}
                              </div>
                              <div style={{ fontSize: 12, color: '#0284c7', fontWeight: 700, marginTop: 4 }}>
                                Phụ trách: {pkg.departmentName}
                              </div>
                            </div>

                            <div style={{ fontSize: 12.5, color: '#64748b', fontStyle: 'italic' }}>
                              Phù hợp: {pkg.recommendedFor}
                            </div>

                            <div className="package-price-tag">
                              <span className="package-price-current">
                                {pkg.discountPrice.toLocaleString('vi-VN')} đ
                              </span>
                              <span className="package-price-original">
                                {pkg.originalPrice.toLocaleString('vi-VN')} đ
                              </span>
                              <Tag color="error" style={{ margin: 0, fontWeight: 800, fontSize: 10 }}>
                                Tiết kiệm {Math.round((1 - pkg.discountPrice / pkg.originalPrice) * 100)}%
                              </Tag>
                            </div>

                            <Divider style={{ margin: '8px 0 12px' }} />

                            <div style={{ fontWeight: 700, fontSize: 12.5, color: '#0369a1', marginBottom: 6 }}>
                              Danh mục khám & cận lâm sàng bao gồm:
                            </div>
                            <ul className="package-items-list">
                              {pkg.items.map((item, idx) => (
                                <li key={idx}>
                                  <CheckCircleOutlined style={{ color: '#10b981', fontSize: 13 }} />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>

                            <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                              <Button
                                size="large"
                                style={{
                                  flex: 1,
                                  borderRadius: 10,
                                  fontWeight: 600,
                                  borderColor: '#bae6fd',
                                  color: '#0369a1',
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViewingPackage(pkg);
                                  setPackageDetailModalOpen(true);
                                }}
                              >
                                Chi tiết
                              </Button>
                              <Button
                                type="primary"
                                size="large"
                                style={{
                                  flex: 1.2,
                                  backgroundColor: '#0284c7',
                                  borderColor: '#0284c7',
                                  borderRadius: 10,
                                  fontWeight: 700,
                                }}
                                onClick={() => handleSelectPackage(pkg)}
                              >
                                {isSelected ? 'Đã chọn gói' : 'Đăng Ký Gói Này'}
                              </Button>
                            </div>
                          </div>
                        </Col>
                      );
                    })}
                  </Row>
                </div>
              )}

              {/* CHẾ ĐỘ 4: TÁI KHÁM ĐỊNH KỲ */}
              {bookingMode === 'byFollowUp' && (
                <div style={{ maxWidth: 840, margin: '0 auto' }}>
                  <div className="followup-hero-box">
                    <HistoryOutlined style={{ fontSize: 44, color: '#0284c7', marginBottom: 12 }} />
                    <Title level={3} style={{ color: '#0369a1', margin: '0 0 8px', fontWeight: 800 }}>
                      Cổng Đặt Lịch Tái Khám Định Kỳ
                    </Title>
                    <Paragraph style={{ color: '#475569', fontSize: 13.5, maxWidth: 580, margin: '0 auto 20px', lineHeight: 1.6 }}>
                      Dành cho người bệnh có chỉ định tái khám của Bác sĩ sau đợt điều trị. Hệ thống tự động liên kết với hồ sơ bệnh án điện tử (EMR) cũ, giúp Bác sĩ nắm rõ diễn tiến bệnh lý và kết quả xét nghiệm trước đó.
                    </Paragraph>

                    <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <Button
                        type="primary"
                        size="large"
                        style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', borderRadius: 10, fontWeight: 700 }}
                        onClick={() => {
                          const noiDept = DEPARTMENTS_CATALOG[0];
                          setSelectedDept(noiDept);
                          const docs = DOCTORS_CATALOG.filter((d) => d.department === noiDept.name);
                          setSelectedDoctor(docs[0] || null);
                          form.setFieldsValue({ appointmentType: 'FollowUp' });
                          setCurrentStep(1);
                        }}
                      >
                        Tiếp Tục Chọn Ngày Giờ Tái Khám
                      </Button>
                      <Button
                        size="large"
                        icon={user ? <CalendarOutlined /> : <SearchOutlined />}
                        style={{ borderColor: '#bae6fd', color: '#0369a1', borderRadius: 10, fontWeight: 600 }}
                        onClick={openPatientAppointments}
                      >
                        Lịch Khám Của Tôi
                      </Button>
                    </div>
                  </div>

                  {user && (
                    <div style={{ marginTop: 20 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                        <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                          <CheckCircleOutlined style={{ color: '#0284c7' }} />
                          <span>Các Đợt Khám Trước Của Bạn ({patientPastAppointments.length}):</span>
                        </div>
                        {pastAptLoading && <Spin size="small" />}
                      </div>

                      {patientPastAppointments.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                          {patientPastAppointments.slice(0, 3).map((past) => (
                            <div key={past.id} className="followup-past-card">
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <strong style={{ fontSize: 14.5, color: '#0f172a' }}>{past.departmentName}</strong>
                                  <Tag color="geekblue" style={{ fontFamily: 'monospace', margin: 0 }}>
                                    {past.id.toUpperCase()}
                                  </Tag>
                                  <Tag color="cyan" style={{ margin: 0, fontSize: 11 }}>
                                    {dayjs(past.appointmentDate).format('DD/MM/YYYY')}
                                  </Tag>
                                </div>
                                <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 4 }}>
                                  Bác sĩ: <strong>{past.doctorName}</strong> • Giờ khám: {past.appointmentTime}
                                </div>
                              </div>

                              <Button
                                type="primary"
                                style={{
                                  backgroundColor: '#0284c7',
                                  borderColor: '#0284c7',
                                  fontWeight: 700,
                                  borderRadius: 8,
                                }}
                                onClick={() => {
                                  const matchedDept = DEPARTMENTS_CATALOG.find((d) => past.departmentName.includes(d.name)) || DEPARTMENTS_CATALOG[0];
                                  setSelectedDept(matchedDept);
                                  const docs = DOCTORS_CATALOG.filter((d) => d.name === past.doctorName);
                                  setSelectedDoctor(docs.length > 0 ? docs[0] : null);
                                  form.setFieldsValue({
                                    appointmentType: 'FollowUp',
                                    previousRecordCode: past.id,
                                    followUpNotes: `Tái khám theo đợt khám ngày ${dayjs(past.appointmentDate).format('DD/MM/YYYY')}`,
                                  });
                                  setCurrentStep(1);
                                  showToast(`Đã chọn tái khám cho đợt ${past.id.toUpperCase()}. Vui lòng chọn ngày giờ!`, 'success');
                                }}
                              >
                                Tái Khám Đợt Này
                              </Button>
                            </div>
                          ))}
                        </div>
                      ) : !pastAptLoading ? (
                        <div
                          style={{
                            padding: 20,
                            borderRadius: 12,
                            backgroundColor: '#f8fafc',
                            border: '1px dashed #cbd5e1',
                            textAlign: 'center',
                            color: '#64748b',
                            fontSize: 13,
                          }}
                        >
                          Bạn chưa có lịch sử khám trước trên hệ thống. Bấm nút phía trên để đăng ký tái khám mới!
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ================= STEP 1 CHO CHUYÊN KHOA: CHỌN BÁC SĨ (TÙY CHỌN) ================= */}
          {isDeptMode && currentStep === 1 && (
            <div>
              <div style={{ marginBottom: 24, textAlign: 'center' }}>
                <Title level={3} style={{ color: '#0369a1', fontWeight: 800, margin: 0 }}>
                  Chọn bác sĩ khám (Không bắt buộc)
                </Title>
                <Text style={{ color: '#64748b', fontSize: 14 }}>
                  Chuyên khoa: <strong style={{ color: '#0284c7' }}>{selectedDept.name}</strong> • Bạn có thể chọn đích danh bác sĩ hoặc để Bệnh viện tự động sắp xếp khi đến khám.
                </Text>
              </div>

              {/* THẺ LỰA CHỌN KHUYÊN DÙNG: BỆNH VIỆN TỰ ĐỘNG SẮP XẾP BÁC SĨ */}
              <div
                onClick={() => {
                  setSelectedDoctor(null);
                }}
                style={{
                  maxWidth: 820,
                  margin: '0 auto 24px',
                  padding: '20px 24px',
                  borderRadius: 16,
                  border: !selectedDoctor ? '2.5px solid #0284c7' : '1.5px solid #bae6fd',
                  backgroundColor: !selectedDoctor ? '#f0f9ff' : '#ffffff',
                  boxShadow: !selectedDoctor ? '0 10px 30px rgba(2, 132, 199, 0.12)' : '0 4px 14px rgba(0,0,0,0.03)',
                  cursor: 'pointer',
                  transition: 'all 0.25s ease',
                  position: 'relative',
                }}
              >
                {!selectedDoctor && (
                  <div
                    style={{
                      position: 'absolute',
                      top: -12,
                      right: 20,
                      backgroundColor: '#0284c7',
                      color: '#ffffff',
                      fontSize: 12,
                      fontWeight: 800,
                      padding: '3px 12px',
                      borderRadius: 20,
                      boxShadow: '0 2px 8px rgba(2, 132, 199, 0.3)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <CheckCircleFilled /> ĐANG CHỌN (MẶC ĐỊNH)
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                  <div
                    style={{
                      width: 58,
                      height: 58,
                      borderRadius: 16,
                      background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#ffffff',
                      fontSize: 28,
                      flexShrink: 0,
                      boxShadow: '0 4px 12px rgba(2, 132, 199, 0.25)',
                    }}
                  >
                    <TeamOutlined />
                  </div>

                  <div style={{ flex: 1, minWidth: 260 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
                        Bệnh viện tự động sắp xếp bác sĩ
                      </span>
                      <Tag color="cyan" style={{ margin: 0, fontWeight: 700, borderRadius: 6 }}>
                        Khuyên dùng
                      </Tag>
                      <Tag color="green" style={{ margin: 0, fontWeight: 700, borderRadius: 6 }}>
                        Tiếp nhận nhanh nhất
                      </Tag>
                    </div>

                    <div style={{ fontSize: 13.5, color: '#334155', marginTop: 6, lineHeight: 1.5 }}>
                      Bạn không cần chọn bác sĩ trước. Khi đến bệnh viện và quét mã QR tại quầy tiếp đón/Kiosk, hệ thống sẽ tự động phân công bác sĩ chuyên khoa còn trống lịch sớm nhất để bạn vào khám ngay mà không cần chờ đợi.
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end', marginLeft: 'auto' }}>
                    <Button
                      type={!selectedDoctor ? 'primary' : 'default'}
                      style={{
                        backgroundColor: !selectedDoctor ? '#0284c7' : undefined,
                        borderColor: '#0284c7',
                        color: !selectedDoctor ? '#ffffff' : '#0284c7',
                        fontWeight: 700,
                        borderRadius: 10,
                        height: 38,
                        padding: '0 18px',
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedDoctor(null);
                        setCurrentStep(2);
                      }}
                    >
                      {!selectedDoctor ? 'Tiếp tục chọn Ngày & Giờ ➔' : 'Chọn BV sắp xếp & Tiếp tục ➔'}
                    </Button>
                    {!selectedDoctor && (
                      <span style={{ fontSize: 12, color: '#0284c7', fontWeight: 600 }}>
                        (Hoặc bấm nút tiếp tục phía dưới)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* TIÊU ĐỀ PHÂN CÁCH DANH SÁCH BÁC SĨ */}
              <div style={{ maxWidth: 820, margin: '28px auto 18px', textAlign: 'center' }}>
                <Divider style={{ borderColor: '#bae6fd' }}>
                  <span style={{ color: '#0369a1', fontWeight: 700, fontSize: 14 }}>
                    HOẶC CHỌN ĐÍCH DANH BÁC SĨ MONG MUỐN ({filteredDoctors.length} Bác sĩ)
                  </span>
                </Divider>
                <div style={{ fontSize: 13, color: '#64748b', marginTop: -6 }}>
                  Nếu bạn muốn khám với bác sĩ chuyên gia cụ thể, hãy chọn bác sĩ dưới đây (không bắt buộc)
                </div>
              </div>

              {filteredDoctors.length === 0 ? (
                <div
                  style={{
                    maxWidth: 620,
                    margin: '0 auto 20px',
                    textAlign: 'center',
                    padding: '28px 20px',
                    borderRadius: 14,
                    backgroundColor: '#f8fafc',
                    border: '1px dashed #cbd5e1',
                  }}
                >
                  <MedicineBoxOutlined style={{ fontSize: 40, color: '#94a3b8' }} />
                  <p style={{ marginTop: 12, color: '#64748b', fontSize: 14 }}>
                    Khoa hiện đang phân công bác sĩ theo kíp trực bệnh viện. Bạn có thể tiếp tục với phương thức <strong>Bệnh viện sắp xếp bác sĩ</strong>.
                  </p>
                  <Button
                    type="primary"
                    style={{ backgroundColor: '#0284c7', borderRadius: 10, fontWeight: 700 }}
                    onClick={() => {
                      setSelectedDoctor(null);
                      setCurrentStep(2);
                    }}
                  >
                    Tiếp tục (BV sắp xếp bác sĩ) ➔
                  </Button>
                </div>
              ) : (
                <Row gutter={[16, 16]}>
                  {filteredDoctors.map((doc) => {
                    const isSelected = selectedDoctor?.id === doc.id;
                    return (
                      <Col xs={24} sm={12} md={8} key={doc.id}>
                        <div
                          onClick={() => {
                            if (!ensureAuthenticated('chọn bác sĩ khám')) return;
                            setSelectedDoctor(doc);
                            setCurrentStep(2);
                          }}
                          style={{
                            padding: '20px',
                            borderRadius: 16,
                            border: isSelected ? '2px solid #0284c7' : '1px solid #bae6fd',
                            backgroundColor: isSelected ? '#f0f9ff' : '#ffffff',
                            cursor: 'pointer',
                            textAlign: 'center',
                            transition: 'all 0.2s ease',
                            boxShadow: isSelected ? '0 8px 24px rgba(2, 132, 199, 0.16)' : 'none',
                            position: 'relative',
                          }}
                        >
                          {isSelected && (
                            <Tag
                              color="blue"
                              style={{
                                position: 'absolute',
                                top: 12,
                                right: 12,
                                margin: 0,
                                fontWeight: 700,
                              }}
                            >
                              Đã chọn
                            </Tag>
                          )}
                          <Avatar
                            src={doc.avatar}
                            icon={<UserOutlined style={{ fontSize: 36, color: '#0284c7' }} />}
                            onError={() => false}
                            size={72}
                            style={{
                              border: '3px solid #0284c7',
                              marginBottom: 12,
                              backgroundColor: '#e0f2fe',
                            }}
                          />
                          <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a' }}>{doc.name}</div>
                          <div style={{ fontSize: 12, color: '#0284c7', fontWeight: 600, marginTop: 4 }}>
                            {doc.title}
                          </div>
                          <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{doc.experience}</div>
                          <div style={{ marginTop: 10, fontSize: 13, color: '#0369a1', fontWeight: 600 }}>
                            Đánh giá: {doc.rating}/5.0
                          </div>
                          <Button
                            type={isSelected ? 'primary' : 'default'}
                            style={{
                              marginTop: 16,
                              borderRadius: 10,
                              fontWeight: 700,
                              backgroundColor: isSelected ? '#0284c7' : undefined,
                              borderColor: '#0284c7',
                              color: isSelected ? '#ffffff' : '#0284c7',
                            }}
                            block
                          >
                            {isSelected ? 'Đã chọn bác sĩ này' : 'Chọn Bác sĩ này'}
                          </Button>
                        </div>
                      </Col>
                    );
                  })}
                </Row>
              )}

              {/* THANH ĐIỀU HƯỚNG DƯỚI BƯỚC 1 */}
              <div
                style={{
                  marginTop: 28,
                  padding: '16px 20px',
                  borderRadius: 14,
                  backgroundColor: '#ffffff',
                  border: '1px solid #bae6fd',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <Button icon={<ArrowLeftOutlined />} onClick={() => setCurrentStep(0)}>
                  Quay lại chọn Khoa
                </Button>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  {selectedDoctor && (
                    <Button
                      type="dashed"
                      onClick={() => {
                        setSelectedDoctor(null);
                        showToast('Đã bỏ chọn bác sĩ. Bệnh viện sẽ tự động sắp xếp bác sĩ khi đến khám!', 'info');
                      }}
                    >
                      Bỏ chọn bác sĩ (Để BV sắp xếp)
                    </Button>
                  )}

                  <Button
                    type="primary"
                    icon={<ArrowRightOutlined />}
                    style={{ backgroundColor: '#0284c7', height: 40, borderRadius: 10, fontWeight: 700 }}
                    onClick={() => setCurrentStep(2)}
                  >
                    {selectedDoctor
                      ? `Tiếp tục với ${selectedDoctor.name} ➔`
                      : 'Tiếp tục (Bệnh viện sắp xếp bác sĩ) ➔'}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ================= BƯỚC CHỌN NGÀY & KHUNG GIỜ ================= */}
          {/* Step index = 2 (nếu là byDept) hoặc index = 1 (nếu là các mode khác) */}
          {((isDeptMode && currentStep === 2) || (!isDeptMode && currentStep === 1)) && (
            <div>
              <div style={{ marginBottom: 20, textAlign: 'center' }}>
                <Title level={3} style={{ color: '#0369a1', fontWeight: 800, margin: 0 }}>
                  Chọn ngày và khung giờ khám
                </Title>
                <Text style={{ color: '#64748b', fontSize: 14 }}>
                  Khung giờ hiển thị theo số lượng chỗ còn trống trong ngày
                </Text>
              </div>

              {/* Summary Bar: Hiển thị Bác sĩ & Chuyên khoa hiện tại kèm nút đổi nếu muốn */}
              <div
                style={{
                  maxWidth: 620,
                  margin: '0 auto 20px',
                  padding: '12px 18px',
                  borderRadius: 14,
                  backgroundColor: '#ffffff',
                  border: '1.5px solid #bae6fd',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                  boxShadow: '0 4px 14px rgba(2, 132, 199, 0.05)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Avatar
                    size={42}
                    src={selectedDoctor?.avatar}
                    icon={!selectedDoctor ? <TeamOutlined style={{ fontSize: 20, color: '#0284c7' }} /> : <UserOutlined />}
                    style={{ backgroundColor: selectedDoctor ? '#0284c7' : '#e0f2fe', border: '1.5px solid #bae6fd' }}
                  />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14.5, color: '#0f172a' }}>
                      {selectedDoctor ? selectedDoctor.name : 'Bệnh viện sắp xếp bác sĩ'}
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                      <span>{selectedDept.name}</span>
                      {selectedDoctor ? (
                        <Tag color="blue" style={{ margin: 0, fontSize: 10.5, borderRadius: 6, fontWeight: 700 }}>
                          Bác sĩ chỉ định
                        </Tag>
                      ) : (
                        <Tag color="cyan" style={{ margin: 0, fontSize: 10.5, borderRadius: 6, fontWeight: 700 }}>
                          BV tự phân công tại viện
                        </Tag>
                      )}
                      {bookingMode === 'byFollowUp' && (
                        <Tag color="purple" style={{ margin: 0, fontSize: 10.5, borderRadius: 6, fontWeight: 700 }}>
                          Tái khám theo hẹn
                        </Tag>
                      )}
                    </div>
                  </div>
                </div>

                <Button
                  size="small"
                  type="link"
                  icon={<SwapOutlined />}
                  style={{ color: '#0284c7', fontWeight: 700, fontSize: 13 }}
                  onClick={() => setCurrentStep(isDeptMode ? 1 : 0)}
                >
                  {selectedDoctor ? 'Đổi bác sĩ / Để BV sắp xếp' : 'Chọn bác sĩ cụ thể'}
                </Button>
              </div>

              {/* Date Selection Box with 7-Day Quick Strip */}
              <div className="booking-date-section-wrapper" style={{ maxWidth: 680, margin: '0 auto 28px' }}>
                <div className="quick-date-strip" style={{ marginBottom: 12 }}>
                  {Array.from({ length: 7 }).map((_, i) => {
                    const d = dayjs().add(i, 'day');
                    const dateStr = d.format('YYYY-MM-DD');
                    const isSelected = selectedDate === dateStr;
                    const isToday = i === 0;
                    const isTomorrow = i === 1;
                    const dayLabel = isToday ? 'Hôm nay' : isTomorrow ? 'Ngày mai' : `Thứ ${d.day() === 0 ? 'CN' : d.day() + 1}`;
                    
                    return (
                      <button
                        key={dateStr}
                        type="button"
                        className={`quick-date-pill ${isSelected ? 'active' : ''}`}
                        onClick={() => setSelectedDate(dateStr)}
                      >
                        <span className="quick-date-day">{dayLabel}</span>
                        <span className="quick-date-num">{d.format('DD/MM')}</span>
                      </button>
                    );
                  })}
                </div>

                <div
                  className="booking-date-container"
                  style={{
                    padding: '14px 18px',
                    borderRadius: 14,
                    backgroundColor: '#ffffff',
                    border: '1.5px solid #bae6fd',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    boxShadow: '0 4px 14px rgba(2, 132, 199, 0.05)',
                    flexWrap: 'wrap',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        backgroundColor: '#e0f2fe',
                        color: '#0284c7',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 20,
                      }}
                    >
                      <CalendarOutlined />
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Ngày khám đã chọn:</div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: '#0369a1' }}>
                        {dayjs(selectedDate).format('DD/MM/YYYY')} (Thứ {dayjs(selectedDate).day() === 0 ? 'Chủ Nhật' : dayjs(selectedDate).day() + 1})
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Chọn ngày khác:</span>
                    <DatePicker
                      value={dayjs(selectedDate)}
                      onChange={(date) => {
                        if (date) setSelectedDate(date.format('YYYY-MM-DD'));
                      }}
                      disabledDate={(current) => current && current < dayjs().startOf('day')}
                      allowClear={false}
                      format="DD/MM/YYYY"
                      style={{ borderRadius: 8, borderColor: '#bae6fd' }}
                    />
                  </div>
                </div>
              </div>

              {/* Time Slots Grid */}
              <div style={{ marginBottom: 24 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
                  <div className="slot-shift-tabs-wrap">
                    <button
                      type="button"
                      className={`slot-shift-tab-btn ${slotShiftFilter === 'ALL' ? 'active' : ''}`}
                      onClick={() => setSlotShiftFilter('ALL')}
                    >
                      Tất cả ({slots.length})
                    </button>
                    <button
                      type="button"
                      className={`slot-shift-tab-btn ${slotShiftFilter === 'MORNING' ? 'active' : ''}`}
                      onClick={() => setSlotShiftFilter('MORNING')}
                    >
                      Ca sáng (07:00 - 11:30)
                    </button>
                    <button
                      type="button"
                      className={`slot-shift-tab-btn ${slotShiftFilter === 'AFTERNOON' ? 'active' : ''}`}
                      onClick={() => setSlotShiftFilter('AFTERNOON')}
                    >
                      Ca chiều (13:00 - 16:30)
                    </button>
                  </div>
                  <span style={{ fontSize: 12, color: '#0284c7', fontWeight: 600 }}>
                    Lưu ý: Khung giờ màu xám là đã kín chỗ hoặc đã qua giờ
                  </span>
                </div>

                {slotsLoading ? (
                  <div style={{ textAlign: 'center', padding: '40px 0' }}>
                    <Spin size="large" />
                    <p style={{ marginTop: 12, color: '#64748b' }}>Đang kiểm tra tình trạng khung giờ...</p>
                  </div>
                ) : (
                  <Row gutter={[12, 12]}>
                    {slots.filter((slot) => {
                      if (slotShiftFilter === 'ALL') return true;
                      const hour = parseInt(slot.timeSlot.split(':')[0], 10);
                      if (slotShiftFilter === 'MORNING') return hour < 12;
                      if (slotShiftFilter === 'AFTERNOON') return hour >= 12;
                      return true;
                    }).map((slot) => {
                      const isSelected = selectedSlot === slot.timeSlot;
                      const isExpired = isSlotPast(slot.timeSlot, selectedDate);
                      const isFull = slot.bookedCount >= slot.maxCapacity;
                      const isBlocked = slot.isLocked || isFull || isExpired;
                      const remaining = Math.max(0, slot.maxCapacity - slot.bookedCount);

                      return (
                        <Col xs={12} sm={8} md={6} lg={4} key={slot.id}>
                          <div
                            onClick={() => {
                              if (!ensureAuthenticated('chọn khung giờ khám')) return;
                              if (isExpired) {
                                showToast(`Khung giờ ${slot.timeSlot} đã qua trong ngày! Vui lòng chọn khung giờ sắp tới hoặc ngày khác.`, 'warning');
                                return;
                              }
                              if (slot.isLocked) {
                                showToast(`Khung giờ ${slot.timeSlot} đang bị tạm khóa bởi Bệnh viện!`, 'warning');
                                return;
                              }
                              if (isFull) {
                                showToast(`Khung giờ ${slot.timeSlot} đã đủ số lượng (${slot.bookedCount}/${slot.maxCapacity})!`, 'warning');
                                return;
                              }
                              setSelectedSlot(slot.timeSlot);
                            }}
                            style={{
                              padding: '12px 8px',
                              borderRadius: 12,
                              textAlign: 'center',
                              cursor: isBlocked ? 'not-allowed' : 'pointer',
                              backgroundColor: isBlocked
                                ? '#f1f5f9'
                                : isSelected
                                ? '#0284c7'
                                : '#ffffff',
                              color: isBlocked
                                ? '#94a3b8'
                                : isSelected
                                ? '#ffffff'
                                : '#0f172a',
                              border: isBlocked
                                ? '1px dashed #cbd5e1'
                                : isSelected
                                ? '2px solid #0284c7'
                                : '1px solid #bae6fd',
                              boxShadow: isSelected ? '0 4px 12px rgba(2, 132, 199, 0.25)' : 'none',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <div
                              style={{
                                fontWeight: 800,
                                fontSize: 13,
                                textDecoration: isBlocked ? 'line-through' : 'none',
                              }}
                            >
                              {slot.timeSlot}
                            </div>
                            <div style={{ marginTop: 4 }}>
                              {isExpired ? (
                                <Tag color="default" style={{ margin: 0, fontSize: 9.5, fontWeight: 700 }}>
                                  ĐÃ QUA GIỜ
                                </Tag>
                              ) : slot.isLocked ? (
                                <Tag color="error" style={{ margin: 0, fontSize: 10, fontWeight: 700 }}>
                                  ĐÃ KHÓA
                                </Tag>
                              ) : isFull ? (
                                <Tag color="warning" style={{ margin: 0, fontSize: 10, fontWeight: 700 }}>
                                  HẾT CHỖ
                                </Tag>
                              ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'center' }}>
                                  <span
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 600,
                                      color: isSelected ? 'rgba(255,255,255,0.9)' : '#0284c7',
                                    }}
                                  >
                                    Còn {remaining} chỗ
                                  </span>
                                  {remaining <= 2 && (
                                    <Tag color="orange" style={{ margin: 0, fontSize: 9, fontWeight: 800, padding: '0 4px', borderRadius: 8 }}>
                                      SẮP ĐẦY
                                    </Tag>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </Col>
                      );
                    })}
                  </Row>
                )}
              </div>

              {selectedSlot && (
                <Alert
                  type="info"
                  showIcon
                  message={
                    <span>
                      Đã chọn giờ hẹn: <strong>{selectedSlot}</strong> ngày <strong>{dayjs(selectedDate).format('DD/MM/YYYY')}</strong> tại{' '}
                      <strong>{selectedDept.name}</strong> •{' '}
                      <strong>{selectedDoctor ? `BS. ${selectedDoctor.name}` : 'Bệnh viện sắp xếp bác sĩ (Tự động)'}</strong>.
                    </span>
                  }
                  style={{ marginBottom: 24, borderRadius: 12 }}
                />
              )}

              {/* Navigation Bar at Step Date & Slot */}
              <div style={{ marginTop: 28, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <Button
                  icon={<ArrowLeftOutlined />}
                  onClick={() => {
                    if (isDeptMode) {
                      setCurrentStep(1); // Về bước chọn Bác sĩ của khoa
                    } else {
                      setCurrentStep(0); // Về trang chọn Gói / Bác sĩ / Tái khám
                    }
                  }}
                >
                  {isDeptMode
                    ? 'Quay lại chọn Bác sĩ / Để BV sắp xếp'
                    : bookingMode === 'byPackage'
                    ? 'Quay lại chọn Gói khám'
                    : bookingMode === 'byDoctor'
                    ? 'Quay lại danh mục Bác sĩ'
                    : 'Quay lại Cổng tái khám'}
                </Button>
                <Button
                  type="primary"
                  icon={<ArrowRightOutlined />}
                  style={{ backgroundColor: '#0284c7' }}
                  disabled={!selectedSlot}
                  onClick={() => {
                    if (!ensureAuthenticated('điền thông tin bệnh nhân')) return;
                    setCurrentStep(isDeptMode ? 3 : 2);
                  }}
                >
                  Điền thông tin bệnh nhân
                </Button>
              </div>
            </div>
          )}

          {/* ================= BƯỚC THÔNG TIN BỆNH NHÂN & XÁC NHẬN ================= */}
          {/* Step index = 3 (nếu là byDept) hoặc index = 2 (nếu là các mode khác) */}
          {((isDeptMode && currentStep === 3) || (!isDeptMode && currentStep === 2)) && (
            <div>
              <div style={{ marginBottom: 24, textAlign: 'center' }}>
                <Title level={3} style={{ color: '#0369a1', fontWeight: 800, margin: 0 }}>
                  Thông tin người bệnh
                </Title>
                <Text style={{ color: '#64748b', fontSize: 14 }}>
                  Thông tin dùng để xuất phiếu khám và đối soát BHYT
                </Text>
              </div>

              <Row gutter={[24, 24]}>
                {/* Form Input */}
                <Col xs={24} md={14}>
                  {user ? (
                    <div
                      style={{
                        marginBottom: 20,
                        padding: '16px',
                        borderRadius: 14,
                        border: '1.5px solid #bae6fd',
                        backgroundColor: '#f0f9ff',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <SafetyCertificateOutlined style={{ color: '#0284c7', fontSize: 18 }} />
                          <span style={{ fontWeight: 800, color: '#0369a1', fontSize: 14 }}>
                            HỒ SƠ BỆNH NHÂN ĐÃ XÁC THỰC
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <Tag color="cyan" style={{ margin: 0, fontWeight: 700 }}>
                            {user.maBenhNhan ? `Mã: ${user.maBenhNhan}` : 'Bệnh nhân'}
                          </Tag>
                          <Button
                            size="small"
                            icon={<EditOutlined />}
                            style={{ borderColor: '#bae6fd', color: '#0369a1', fontSize: 12, fontWeight: 600 }}
                            onClick={() => {
                              setCompleteProfileModalOpen(true);
                              setCompleteProfileAllowClose(true);
                            }}
                          >
                            Sửa hồ sơ
                          </Button>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px 16px', fontSize: 13, color: '#334155' }}>
                        <div><strong>Họ tên:</strong> {user.hoTen || user.tenDangNhap}</div>
                        <div><strong>Số điện thoại:</strong> {user.soDienThoai}</div>
                        <div><strong>Số CCCD:</strong> {user.soCCCD || 'Chưa cập nhật'}</div>
                        <div><strong>Ngày/Năm sinh:</strong> {user.ngaySinh ? dayjs(user.ngaySinh).format('DD/MM/YYYY') : (user.namSinh || 'Chưa cập nhật')}</div>
                        {user.diaChi && <div style={{ gridColumn: '1 / -1' }}><strong>Địa chỉ:</strong> {user.diaChi}</div>}
                      </div>
                    </div>
                  ) : (
                    <Alert
                      type="warning"
                      showIcon
                      style={{
                        marginBottom: 20,
                        borderRadius: 12,
                        border: '1px solid #fed7aa',
                        backgroundColor: '#fffbeb',
                      }}
                      message={
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                          <span style={{ fontWeight: 700, color: '#9a3412' }}>
                            Yêu cầu đăng nhập tài khoản
                          </span>
                          <Button
                            size="small"
                            type="primary"
                            icon={<LoginOutlined />}
                            style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', fontWeight: 600 }}
                            onClick={() => navigate('/login?redirect=/booking')}
                          >
                            Đăng nhập
                          </Button>
                        </div>
                      }
                      description="Đăng nhập tài khoản để lưu hồ sơ khám và nhận mã QR."
                    />
                  )}

                  {/* Chuyển đổi đối tượng đặt khám: Bản thân vs Người thân */}
                  <div className="booking-target-switch-wrap">
                    <button
                      type="button"
                      className={`booking-target-pill ${bookingForTarget === 'self' ? 'active' : ''}`}
                      onClick={() => handleSwitchBookingTarget('self')}
                    >
                      <UserOutlined />
                      <span>Khám cho bản thân</span>
                    </button>
                    <button
                      type="button"
                      className={`booking-target-pill ${bookingForTarget === 'relative' ? 'active' : ''}`}
                      onClick={() => handleSwitchBookingTarget('relative')}
                    >
                      <TeamOutlined />
                      <span>Khám cho người thân</span>
                    </button>
                  </div>

                  {bookingForTarget === 'relative' && (
                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: 10,
                        backgroundColor: '#f0f9ff',
                        border: '1px solid #bae6fd',
                        marginBottom: 16,
                      }}
                    >
                      <div style={{ color: '#0369a1', fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                        Mối quan hệ với người đi khám:
                      </div>
                      <Radio.Group
                        value={relativeRelationship}
                        onChange={(e) => setRelativeRelationship(e.target.value)}
                        style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}
                      >
                        <Radio value="Bố/Mẹ">Bố/Mẹ</Radio>
                        <Radio value="Vợ/Chồng">Vợ/Chồng</Radio>
                        <Radio value="Con cái">Con cái</Radio>
                        <Radio value="Ông/Bà">Ông/Bà</Radio>
                        <Radio value="Người thân khác">Khác</Radio>
                      </Radio.Group>
                    </div>
                  )}

                  <Form form={form} layout="vertical">
                    <Form.Item
                      name="fullName"
                      label="Họ và tên người đi khám"
                      rules={[{ required: true, message: 'Vui lòng nhập họ và tên' }]}
                    >
                      <Input
                        prefix={<UserOutlined style={{ color: '#0284c7' }} />}
                        placeholder={bookingForTarget === 'relative' ? 'Nhập họ tên người thân cần khám' : 'Ví dụ: Nguyễn Văn An'}
                        size="large"
                        style={{ borderRadius: 10 }}
                      />
                    </Form.Item>

                    <Row gutter={16}>
                      <Col xs={24} sm={14}>
                        <Form.Item
                          name="phoneNumber"
                          label="Số điện thoại nhận phiếu & SMS"
                          rules={[
                            { required: true, message: 'Vui lòng nhập số điện thoại' },
                            { pattern: /^[0-9]{10}$/, message: 'Số điện thoại gồm 10 chữ số' },
                          ]}
                        >
                          <Input
                            prefix={<PhoneOutlined style={{ color: '#10b981' }} />}
                            placeholder="0912345678"
                            size="large"
                            style={{ borderRadius: 10, fontFamily: 'monospace' }}
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={10}>
                        <Form.Item name="gender" label="Giới tính" initialValue="Nam">
                          <Radio.Group size="large" style={{ width: '100%' }}>
                            <Radio value="Nam">Nam</Radio>
                            <Radio value="Nữ">Nữ</Radio>
                          </Radio.Group>
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      <Col xs={24} sm={12}>
                        <Form.Item
                          name="birthYear"
                          label="Năm sinh"
                          rules={[
                            { required: true, message: 'Vui lòng nhập năm sinh' },
                            { pattern: /^(19[2-9]\d|20[0-2]\d)$/, message: 'Năm sinh hợp lệ từ 1920 đến nay' },
                          ]}
                        >
                          <Input placeholder="Ví dụ: 1995" size="large" style={{ borderRadius: 10 }} />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12}>
                        <Form.Item
                          name="identityNumber"
                          label="Số CCCD (12 số) hoặc CMND (9 số)"
                          rules={[
                            { pattern: /^\d{9}(\d{3})?$/, message: 'Số CCCD gồm 12 chữ số (hoặc CMND cũ 9 chữ số)' },
                          ]}
                        >
                          <Input
                            prefix={<IdcardOutlined style={{ color: '#0284c7' }} />}
                            placeholder="07909200xxxx (12 số)"
                            size="large"
                            style={{ borderRadius: 10, fontFamily: 'monospace' }}
                          />
                        </Form.Item>
                      </Col>
                    </Row>

                    {/* Cảnh báo độ tuổi Khoa Nhi */}
                    <Form.Item
                      noStyle
                      shouldUpdate={(prevValues, currentValues) => prevValues.birthYear !== currentValues.birthYear}
                    >
                      {({ getFieldValue }) => {
                        const by = Number(getFieldValue('birthYear'));
                        const currentYear = new Date().getFullYear();
                        const isPediatric = selectedDept?.name?.toLowerCase().includes('nhi');
                        if (isPediatric && by && currentYear - by > 16) {
                          return (
                            <Alert
                              type="warning"
                              showIcon
                              message="Lưu ý độ tuổi khám Khoa Nhi"
                              description="Khoa Nhi chuyên tiếp nhận bệnh nhi từ 0 đến dưới 16 tuổi. Nếu người khám từ 16 tuổi trở lên, hệ thống khuyến nghị bạn nên chọn Khoa Nội Tổng Hợp để được bác sĩ chuyên khoa thăm khám phù hợp nhất."
                              style={{ marginBottom: 16, borderRadius: 10 }}
                            />
                          );
                        }
                        return null;
                      }}
                    </Form.Item>

                    <Form.Item name="appointmentType" label="Hình thức khám" initialValue={bookingMode === 'byFollowUp' ? 'FollowUp' : 'New'}>
                      <Radio.Group size="large" style={{ width: '100%' }}>
                        <Row gutter={12}>
                          <Col xs={24} sm={12}>
                            <Radio.Button
                              value="New"
                              style={{ width: '100%', textAlign: 'center', height: 42, lineHeight: '40px', borderRadius: 8, fontWeight: 700, marginBottom: 8 }}
                            >
                              Khám mới
                            </Radio.Button>
                          </Col>
                          <Col xs={24} sm={12}>
                            <Radio.Button
                              value="FollowUp"
                              style={{ width: '100%', textAlign: 'center', height: 42, lineHeight: '40px', borderRadius: 8, fontWeight: 700, color: '#0284c7', marginBottom: 8 }}
                            >
                              Tái khám định kỳ
                            </Radio.Button>
                          </Col>
                        </Row>
                      </Radio.Group>
                    </Form.Item>

                    <Form.Item
                      noStyle
                      shouldUpdate={(prevValues, currentValues) => prevValues.appointmentType !== currentValues.appointmentType}
                    >
                      {({ getFieldValue }) =>
                        getFieldValue('appointmentType') === 'FollowUp' ? (
                          <div
                            style={{
                              padding: 16,
                              borderRadius: 12,
                              backgroundColor: '#f0f9ff',
                              border: '1px solid #bae6fd',
                              marginBottom: 16,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#0369a1', marginBottom: 10 }}>
                              <HistoryOutlined style={{ color: '#0284c7' }} />
                              <span>Thông tin tái khám theo chỉ định</span>
                            </div>
                            <Row gutter={12}>
                              <Col xs={24} sm={12}>
                                <Form.Item
                                  name="previousRecordCode"
                                  label="Mã bệnh án (EMR) hoặc mã đơn thuốc cũ"
                                  style={{ marginBottom: 8 }}
                                >
                                  <Input
                                    prefix={<HistoryOutlined style={{ color: '#0284c7' }} />}
                                    placeholder="Ví dụ: EMR2026-0015"
                                    style={{ borderRadius: 8, fontFamily: 'monospace' }}
                                  />
                                </Form.Item>
                              </Col>
                              <Col xs={24} sm={12}>
                                <Form.Item
                                  name="followUpNotes"
                                  label="Lời dặn hoặc ghi chú tái khám"
                                  style={{ marginBottom: 8 }}
                                >
                                  <Input
                                    placeholder="Ví dụ: Tái khám sau 7 ngày"
                                    style={{ borderRadius: 8 }}
                                  />
                                </Form.Item>
                              </Col>
                            </Row>
                          </div>
                        ) : null
                      }
                    </Form.Item>

                    {/* Quyền lợi BHYT Switch */}
                    <div
                      style={{
                        padding: '12px 16px',
                        backgroundColor: '#f0f9ff',
                        borderRadius: 12,
                        border: '1.5px solid #bae6fd',
                        marginBottom: 16,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13.5, color: '#0369a1' }}>
                          <SafetyCertificateOutlined style={{ marginRight: 6 }} /> Áp dụng Bảo hiểm Y tế (BHYT)
                        </div>
                        <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                          Giảm trực tiếp <strong>{selectedPackage ? selectedPackage.bhytSupport.toLocaleString('vi-VN') : '42.100'} đ</strong> khi xuất trình thẻ tại viện.
                        </div>
                      </div>
                      <Switch
                        checked={hasBhyt}
                        onChange={setHasBhyt}
                        checkedChildren="Áp dụng"
                        unCheckedChildren="Tự túc"
                      />
                    </div>

                    {/* Lựa chọn Phương thức Thanh toán Viện phí */}
                    <div style={{ marginBottom: 16 }}>
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: '#0f172a', marginBottom: 8 }}>
                        Hình thức thanh toán viện phí:
                      </div>
                      {!isPreBilledVisit ? (
                        <Alert
                          type="info"
                          showIcon
                          style={{ borderRadius: 12, borderColor: '#bae6fd', backgroundColor: '#f0f9ff' }}
                          message="Chốt phí sau Sàng lọc & Thanh toán tại Quầy Thu ngân / VietQR SePay"
                          description="Đối với đặt lịch trực tuyến, hệ thống KHÔNG chốt khoa hay thu tiền trước theo khoa dự kiến. Sau khi bạn quét QR check-in tại Tiếp nhận và qua Nhân viên Sàng lọc (Triage) phân đúng chuyên khoa chính thức, hệ thống mới lập hóa đơn để thanh toán qua VietQR SePay hoặc Quầy Thu ngân."
                        />
                      ) : (
                      <Row gutter={[10, 10]}>
                        <Col xs={24} sm={8}>
                          <div
                            className={`payment-method-card ${paymentMethod === 'vnpay' ? 'selected' : ''}`}
                            onClick={() => setPaymentMethod('vnpay')}
                            style={{
                              borderColor: paymentMethod === 'vnpay' ? '#005baa' : undefined,
                              backgroundColor: paymentMethod === 'vnpay' ? '#f0f9ff' : undefined,
                              position: 'relative',
                            }}
                          >
                            <Tag
                              color="blue"
                              style={{
                                position: 'absolute',
                                top: -8,
                                right: -4,
                                fontSize: 10,
                                fontWeight: 800,
                                borderRadius: 8,
                                margin: 0,
                              }}
                            >
                              Khuyên Dùng
                            </Tag>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <div
                                style={{
                                  backgroundColor: '#005baa',
                                  color: '#ffffff',
                                  width: 28,
                                  height: 28,
                                  borderRadius: 6,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontWeight: 900,
                                  fontSize: 10,
                                  flexShrink: 0,
                                }}
                              >
                                VNPAY
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 800, fontSize: 12.5, color: '#005baa' }}>
                                  Cổng VNPAY (ATM & OTP)
                                </div>
                                <div style={{ fontSize: 10.5, color: '#64748b' }}>
                                  Thẻ ATM, Ngân hàng, OTP
                                </div>
                              </div>
                            </div>
                            <Radio checked={paymentMethod === 'vnpay'} />
                          </div>
                        </Col>
                        <Col xs={24} sm={8}>
                          <div
                            className={`payment-method-card ${paymentMethod === 'vietqr' ? 'selected' : ''}`}
                            onClick={() => setPaymentMethod('vietqr')}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <QrcodeOutlined style={{ fontSize: 22, color: '#0284c7', flexShrink: 0 }} />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 800, fontSize: 12.5, color: '#0f172a' }}>
                                  VietQR Napas 247
                                </div>
                                <div style={{ fontSize: 10.5, color: '#64748b' }}>
                                  Quét QR chuyển khoản
                                </div>
                              </div>
                            </div>
                            <Radio checked={paymentMethod === 'vietqr'} />
                          </div>
                        </Col>
                        <Col xs={24} sm={8}>
                          <div
                            className={`payment-method-card ${paymentMethod === 'kiosk' ? 'selected' : ''}`}
                            onClick={() => setPaymentMethod('kiosk')}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <CreditCardOutlined style={{ fontSize: 22, color: '#64748b', flexShrink: 0 }} />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 800, fontSize: 12.5, color: '#0f172a' }}>
                                  Tại Kiosk / Viện
                                </div>
                                <div style={{ fontSize: 10.5, color: '#64748b' }}>
                                  Tại quầy tiếp đón
                                </div>
                              </div>
                            </div>
                            <Radio checked={paymentMethod === 'kiosk'} />
                          </div>
                        </Col>
                      </Row>
                      )}
                    </div>

                    <Form.Item name="symptoms" label="Triệu chứng hoặc lý do khám">
                      <Input.TextArea
                        rows={3}
                        placeholder="Mô tả triệu chứng (ví dụ: đau đầu, sốt nhẹ, ho kéo dài...)"
                        style={{ borderRadius: 10 }}
                      />
                    </Form.Item>
                  </Form>
                </Col>

                {/* Summary Card with Real-time Pricing */}
                <Col xs={24} md={10}>
                  {(() => {
                    const pricing = calculatePricing();
                    return (
                      <div className="booking-summary-card booking-summary-sticky">
                        <div className="summary-card-header">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <MedicineBoxOutlined style={{ color: '#0284c7', fontSize: 18 }} />
                            <span style={{ fontWeight: 800, fontSize: 14.5, color: '#0369a1', letterSpacing: '-0.01em' }}>
                              PHIẾU TẠM TÍNH DỊCH VỤ KHÁM
                            </span>
                          </div>
                          <Tag color="cyan" style={{ margin: 0, fontWeight: 700, borderRadius: 12, fontSize: 11 }}>
                            Tiếp nhận 1 chạm
                          </Tag>
                        </div>

                        <div className="summary-details-list">
                          {selectedPackage ? (
                            <div className="summary-item-row">
                              <span className="summary-item-label">Gói khám:</span>
                              <strong className="summary-item-value highlight">{selectedPackage.name}</strong>
                            </div>
                          ) : (
                            <div className="summary-item-row">
                              <span className="summary-item-label">Chuyên khoa:</span>
                              <strong className="summary-item-value highlight">{selectedDept.name}</strong>
                            </div>
                          )}

                          <div className="summary-item-row">
                            <span className="summary-item-label">Vị trí phòng khám:</span>
                            <span className="summary-item-value location-badge"><EnvironmentOutlined style={{ marginRight: 4 }} />{selectedDept.location}</span>
                          </div>

                          <div className="summary-item-row">
                            <span className="summary-item-label">Bác sĩ khám:</span>
                            <strong className="summary-item-value">
                              {selectedDoctor ? (
                                <span>
                                  {selectedDoctor.name}
                                  <Tag color="blue" style={{ marginLeft: 6, fontSize: 11, borderRadius: 4 }}>Chỉ định</Tag>
                                </span>
                              ) : (
                                <span>
                                  Bệnh viện sắp xếp bác sĩ
                                  <Tag color="cyan" style={{ marginLeft: 6, fontSize: 11, borderRadius: 4 }}>Tự động tại viện</Tag>
                                </span>
                              )}
                            </strong>
                          </div>

                          <div className="summary-item-row">
                            <span className="summary-item-label">Ngày khám:</span>
                            <strong className="summary-item-value text-sky">
                              {dayjs(selectedDate).format('DD/MM/YYYY')}
                            </strong>
                          </div>

                          <div className="summary-item-row">
                            <span className="summary-item-label">Khung giờ hẹn:</span>
                            <Tag color="processing" style={{ margin: 0, fontWeight: 800, fontSize: 12.5, borderRadius: 6 }}>
                              {selectedSlot}
                            </Tag>
                          </div>
                        </div>

                        <div className="summary-divider-dashed" />

                        <div className="summary-pricing-breakdown">
                          <div className="summary-item-row">
                            <span className="summary-item-label">Giá khám niêm yết:</span>
                            <span className="summary-item-value">{pricing.basePrice.toLocaleString('vi-VN')} đ</span>
                          </div>

                          <div className="summary-item-row">
                            <span className="summary-item-label">Hỗ trợ BHYT:</span>
                            <span style={{ color: hasBhyt ? '#15803d' : '#94a3b8', fontWeight: 700 }}>
                              {hasBhyt ? `-${pricing.effectiveBhyt.toLocaleString('vi-VN')} đ` : '0 đ (Chưa áp dụng)'}
                            </span>
                          </div>

                          <div className="summary-item-row">
                            <span className="summary-item-label">Phương thức:</span>
                            <Tag
                              color={!isPreBilledVisit ? 'cyan' : paymentMethod === 'vnpay' ? 'blue' : paymentMethod === 'vietqr' ? 'cyan' : 'default'}
                              style={{ margin: 0, fontWeight: 700 }}
                            >
                              {!isPreBilledVisit
                                ? 'Chốt sau Sàng lọc (Thu ngân / SePay)'
                                : paymentMethod === 'vnpay'
                                  ? 'Cổng VNPAY (ATM/OTP)'
                                  : paymentMethod === 'vietqr'
                                    ? 'VietQR SePay'
                                    : 'Thu ngân tại viện'}
                            </Tag>
                          </div>
                        </div>

                        <div className="summary-divider-dashed" />

                        <div className="summary-total-box">
                          <div className="summary-total-label">
                            {isPreBilledVisit ? 'TỔNG TIỀN THANH TOÁN:' : 'PHÍ KHÁM THAM KHẢO (CHƯA THU):'}
                          </div>
                          <div className="summary-total-amount">
                            {isPreBilledVisit ? (
                              <>
                                {pricing.finalTotal.toLocaleString('vi-VN')} <span style={{ fontSize: 14 }}>VNĐ</span>
                              </>
                            ) : (
                              <span style={{ fontSize: 15, color: '#0369a1' }}>
                                ~{pricing.finalTotal.toLocaleString('vi-VN')} đ (Chốt sau Triage)
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="summary-guarantee-note">
                          {!isPreBilledVisit ? (
                            <span>Đặt lịch cấp ngay <strong>Mã QR Check-in</strong>. Đến viện quét QR &rarr; <strong>Sàng lọc phân đúng khoa</strong> &rarr; <strong>Quầy Thu ngân</strong> (Tiền mặt / VietQR SePay).</span>
                          ) : paymentMethod === 'vnpay' ? (
                            <span>Thanh toán bảo mật qua <strong>Cổng VNPAY</strong> (Hỗ trợ 40+ Ngân hàng, thẻ ATM, OTP). Được cấp <strong>Thẻ Khám Ưu Tiên</strong> vào thẳng buồng khám!</span>
                          ) : paymentMethod === 'vietqr' ? (
                            <span>Thanh toán trực tuyến qua <strong>VietQR SePay</strong> được tự động xác nhận qua Webhook. Đến viện vào thẳng buồng khám!</span>
                          ) : (
                            <span>Sau khi đặt thành công, hệ thống cấp <strong>Mã QR Tiếp Nhận</strong> và tạo hóa đơn chờ tại Quầy Thu ngân.</span>
                          )}
                        </div>

                        <Button
                          type="primary"
                          size="large"
                          className="booking-submit-btn"
                          loading={bookingLoading}
                          onClick={handleCompleteBooking}
                          block
                        >
                          XÁC NHẬN ĐẶT LỊCH NGAY
                        </Button>

                        <div className="summary-trust-badge">
                          <span><SafetyCertificateOutlined style={{ marginRight: 6 }} />Bảo mật thông tin bệnh án theo chuẩn Bộ Y Tế</span>
                        </div>
                      </div>
                    );
                  })()}
                </Col>
              </Row>

              <div style={{ marginTop: 24 }}>
                <Button
                  icon={<ArrowLeftOutlined />}
                  onClick={() => setCurrentStep(isDeptMode ? 2 : 1)}
                >
                  Quay lại đổi giờ khám
                </Button>
              </div>
            </div>
          )}

          {/* ================= BƯỚC HOÀN TẤT: PHIẾU KHÁM QR & MÃ VIETQR ================= */}
          {currentStep === completionStepIndex && createdAppointment && (
            <div style={{ textAlign: 'center', padding: '16px 0' }}>
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: '50%',
                  backgroundColor: '#dcfce7',
                  color: '#16a34a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 32,
                  margin: '0 auto 16px',
                }}
              >
                <CheckCircleOutlined />
              </div>

              <Title level={2} style={{ color: '#0369a1', fontWeight: 900, margin: '0 0 8px' }}>
                Đặt khám thành công
              </Title>
              <Paragraph style={{ color: '#64748b', fontSize: 14, maxWidth: 620, margin: '0 auto 24px' }}>
                {isPreBilledVisit && createdAppointment.billingId ? (
                  <>Lịch hẹn đã được xác nhận. Vui lòng <strong>lưu mã QR</strong> hoặc thanh toán trực tuyến qua <strong>VNPAY / VietQR SePay</strong> bên dưới.</>
                ) : (
                  <>Phiếu hẹn đã được tạo. Khi tới viện, quý khách quét mã QR bên dưới để qua <strong>Bàn Sàng Lọc phân đúng khoa</strong> rồi mới chốt hóa đơn tại Quầy Thu ngân.</>
                )}
              </Paragraph>

              <Row gutter={[24, 24]} style={{ maxWidth: 1000, margin: '0 auto 24px', textAlign: 'left' }}>
                {/* Thẻ 1: Phiếu Khám Tiếp Nhận Điện Tử */}
                <Col xs={24} md={(isPreBilledVisit && paymentMethod === 'kiosk') ? 24 : 12}>
                  <div id="qr-ticket-card" className="qr-ticket-wrapper" style={{ height: '100%' }}>
                    <div style={{ marginBottom: 10, textAlign: 'center' }}>
                      <img
                        src="/logo.png"
                        alt="Bệnh viện Đa khoa D-Medical"
                        style={{ height: 42, objectFit: 'contain' }}
                      />
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <Tag color="cyan" style={{ fontSize: 12, padding: '3px 12px', borderRadius: 20, fontWeight: 800 }}>
                        Phiếu Khám Điện Tử • Check-in QR
                      </Tag>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#64748b', textAlign: 'center', marginTop: 4, marginBottom: 12 }}>
                      (Quét mã tại kiosk hoặc quầy tiếp đón để vào thẳng buồng khám)
                    </div>

                    <div style={{ textAlign: 'center' }}>
                      <div
                        style={{
                          display: 'inline-block',
                          padding: 12,
                          backgroundColor: '#ffffff',
                          borderRadius: 14,
                          border: '2px solid #bae6fd',
                          margin: '4px 0 8px',
                        }}
                      >
                        <QRCodeSVG
                          value={appointmentService.getScannableQrValue(createdAppointment)}
                          size={200}
                          level="M"
                          marginSize={2}
                          fgColor="#0f172a"
                          bgColor="#ffffff"
                        />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 }}>
                        <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: 16, color: '#0284c7' }}>
                          {createdAppointment.id.toUpperCase()}
                        </span>
                        <Tooltip title="Sao chép mã phiếu hẹn">
                          <Button
                            size="small"
                            type="text"
                            icon={<CopyOutlined style={{ color: '#0284c7', fontSize: 14 }} />}
                            onClick={() => {
                              navigator.clipboard.writeText(createdAppointment.id.toUpperCase());
                              showToast('Đã sao chép mã phiếu hẹn!', 'success');
                            }}
                            style={{ padding: '2px 6px', height: 'auto' }}
                          />
                        </Tooltip>
                      </div>
                    </div>

                    <Divider style={{ margin: '12px 0' }} />

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748b' }}>Bệnh nhân:</span>
                        <strong style={{ color: '#0f172a' }}>{createdAppointment.patientName}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748b' }}>Mã Bệnh Nhân:</span>
                        <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
                          {createdAppointment.patientCode}
                        </span>
                      </div>
                      {selectedPackage && (
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: '#64748b' }}>Gói khám:</span>
                          <strong style={{ color: '#0284c7' }}>{selectedPackage.name}</strong>
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748b' }}>Chuyên khoa:</span>
                        <strong style={{ color: '#0284c7' }}>{createdAppointment.departmentName}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ color: '#64748b' }}>Bác sĩ phụ trách:</span>
                        <span>
                          {createdAppointment.doctorName.includes('sắp xếp') ? (
                            <Tag color="cyan" style={{ margin: 0, fontWeight: 700, borderRadius: 6 }}>
                              🏥 {createdAppointment.doctorName}
                            </Tag>
                          ) : (
                            <strong style={{ color: '#0f172a' }}>{createdAppointment.doctorName}</strong>
                          )}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748b' }}>Ngày & Giờ khám:</span>
                        <strong style={{ color: '#0369a1' }}>
                          {createdAppointment.appointmentTime} • {dayjs(createdAppointment.appointmentDate).format('DD/MM/YYYY')}
                        </strong>
                      </div>
                    </div>

                    {createdAppointment.doctorName.includes('sắp xếp') && (
                      <div
                        style={{
                          marginTop: 10,
                          padding: '8px 12px',
                          borderRadius: 8,
                          backgroundColor: '#f0fdf4',
                          border: '1px solid #bbf7d0',
                          fontSize: 12,
                          color: '#15803d',
                          fontWeight: 600,
                        }}
                      >
                        ℹ️ Bệnh viện sẽ phân công bác sĩ tiếp nhận ngay khi bạn quét mã QR tại Kiosk sảnh A.
                      </div>
                    )}

                    <div
                      style={{
                        marginTop: 14,
                        padding: '10px 12px',
                        borderRadius: 8,
                        backgroundColor: '#f0f9ff',
                        border: '1px solid #bae6fd',
                        fontSize: 12,
                        color: '#0369a1',
                      }}
                    >
                      Đến bệnh viện trước 15 phút và quét mã QR tại Kiosk sảnh A để nhận số phòng khám.
                    </div>
                  </div>
                </Col>

                {/* Thẻ 2C: Quy trình Cách 1 cho Khám Mới (Chốt khoa & hóa đơn sau khi qua Nhân viên Sàng lọc) */}
                {/* Thông báo quy trình thanh toán sau Tiếp nhận & Sàng lọc */}
                {(!createdAppointment.billingId || createdAppointment.paymentStatus === 'PendingTriage') && (
                  <Col xs={24} md={12}>
                    <div className="vietqr-wrapper-card" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                        <span style={{ fontWeight: 800, fontSize: 14.5, color: '#0369a1' }}>
                          THANH TOÁN SAU SÀNG LỌC (CÁCH 1)
                        </span>
                        <Tag color="geekblue" style={{ margin: 0, fontWeight: 800, borderRadius: 12 }}>
                          CHỜ SÀNG LỌC PHÂN KHOA
                        </Tag>
                      </div>

                      <Alert
                        type="info"
                        showIcon
                        message="Chưa thu tiền trước khi gặp Nhân viên Sàng lọc"
                        description="Vì đơn giá công khám phụ thuộc chuyên khoa thực tế được Nhân viên Sàng lọc (Triage) chỉ định, hóa đơn sẽ chỉ được phát hành sau khi bạn đo sinh hiệu & phân khoa tại viện."
                        style={{ marginBottom: 14, borderRadius: 10 }}
                      />

                      <div
                        style={{
                          backgroundColor: '#f8fafc',
                          padding: '14px 16px',
                          borderRadius: 12,
                          border: '1px solid #bae6fd',
                          fontSize: 13,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                          lineHeight: 1.5,
                        }}
                      >
                        <div>
                          <strong style={{ color: '#0284c7' }}>Bước 1 • Check-in tại Kiosk Sảnh:</strong> Quét mã QR bên trái để nhận số tiếp đón mà không bị đòi đóng tiền trước.
                        </div>
                        <div>
                          <strong style={{ color: '#0284c7' }}>Bước 2 • Bàn Sàng Lọc (Triage):</strong> Nhân viên y tế đo sinh hiệu, đánh giá triệu chứng và chốt đúng Chuyên khoa khám.
                        </div>
                        <div>
                          <strong style={{ color: '#0284c7' }}>Bước 3 • Quầy Thu ngân:</strong> Hóa đơn đúng giá chuyên khoa (kèm mã VietQR SePay <code>HAI...</code>) được mở để bạn đóng bằng Tiền mặt hoặc quét VietQR SePay tự động.
                        </div>
                      </div>
                    </div>
                  </Col>
                )}

                {/* Thẻ 2A: Thanh Toán Viện Phí Qua Cổng VNPAY (Chỉ hiển thị khi đã có BillingId từ Sàng lọc và cấu hình VNPay Merchant bật) */}
                {createdAppointment.billingId && createdAppointment.paymentStatus !== 'PendingTriage' && qrConfig?.vnpayEnabled && (
                  <Col xs={24} md={12}>
                    <div
                      className={`vietqr-wrapper-card ${isVnPayPaid ? 'paid' : ''}`}
                      style={{
                        borderColor: isVnPayPaid ? '#10b981' : '#005baa',
                        boxShadow: '0 8px 24px rgba(0, 91, 170, 0.1)',
                        display: 'flex',
                        flexDirection: 'column',
                        height: '100%',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div
                            style={{
                              backgroundColor: '#005baa',
                              color: '#fff',
                              fontSize: 10,
                              fontWeight: 900,
                              padding: '2px 6px',
                              borderRadius: 4,
                            }}
                          >
                            VNPAY
                          </div>
                          <span style={{ fontWeight: 800, fontSize: 14.5, color: '#005baa' }}>
                            CỔNG THANH TOÁN VNPAY
                          </span>
                        </div>
                        {isVnPayPaid ? (
                          <Tag color="green" style={{ margin: 0, fontWeight: 800, padding: '2px 10px', borderRadius: 12 }}>
                            ĐÃ THANH TOÁN
                          </Tag>
                        ) : (
                          <Tag color="processing" style={{ margin: 0, fontWeight: 700, padding: '2px 8px', borderRadius: 12 }}>
                            CHỜ THANH TOÁN
                          </Tag>
                        )}
                      </div>

                      <p style={{ fontSize: 12, color: '#64748b', margin: '0 0 12px' }}>
                        Thanh toán trực tuyến bảo mật qua cổng VNPAY chính thức do máy chủ ký xác thực HMAC-SHA512.
                      </p>

                      <div
                        style={{
                          backgroundColor: isVnPayPaid ? '#f0fdf4' : '#f0f9ff',
                          padding: '16px',
                          borderRadius: 12,
                          border: isVnPayPaid ? '1px solid #bbf7d0' : '1px solid #bae6fd',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                          marginBottom: 16,
                          fontSize: 13,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: '#64748b' }}>Số tiền viện phí:</span>
                          <strong style={{ color: '#005baa', fontSize: 16 }}>
                            {calculatePricing().finalTotal.toLocaleString('vi-VN')} VND
                          </strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: '#64748b' }}>Đơn vị thụ hưởng:</span>
                          <strong style={{ color: '#0f172a' }}>BV Đa Khoa D-Medical</strong>
                        </div>
                        {isVnPayPaid && vnPayTransactionInfo && (
                          <>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>Mã GD VNPAY:</span>
                              <strong style={{ fontFamily: 'monospace', color: '#005baa' }}>{vnPayTransactionInfo.transactionNo}</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>Ngân hàng:</span>
                              <strong>{vnPayTransactionInfo.bankCode}</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>Chủ thẻ:</span>
                              <strong>{vnPayTransactionInfo.cardHolder}</strong>
                            </div>
                          </>
                        )}
                        {!isVnPayPaid && qrConfig?.vnpayIsSandbox && (
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: '#64748b' }}>Môi trường cổng:</span>
                            <span style={{ color: '#d97706', fontWeight: 700 }}>VNPAY Sandbox</span>
                          </div>
                        )}
                      </div>

                      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {isVnPayPaid ? (
                          <div
                            style={{
                              padding: 10,
                              borderRadius: 8,
                              backgroundColor: '#ecfdf5',
                              border: '1px solid #a7f3d0',
                              color: '#065f46',
                              textAlign: 'center',
                              fontSize: 12.5,
                              fontWeight: 700,
                            }}
                          >
                            <CheckCircleFilled style={{ color: '#10b981', marginRight: 6 }} />
                            Đã xác thực chữ ký số VNPAY! Thẻ Khám Ưu Tiên đã kích hoạt.
                          </div>
                        ) : (
                          <>
                            <Button
                              type="primary"
                              size="large"
                              icon={<GlobalOutlined />}
                              style={{
                                backgroundColor: '#005baa',
                                borderColor: '#005baa',
                                fontWeight: 800,
                                height: 44,
                                borderRadius: 10,
                                boxShadow: '0 4px 14px rgba(0, 91, 170, 0.3)',
                              }}
                              block
                              onClick={async () => {
                                try {
                                  showToast('Đang tạo liên kết cổng thanh toán VNPAY...', 'info');
                                  const returnUrl = `${window.location.origin}/booking`;
                                  const res = await api.post('/payment/create-payment-url', {
                                    orderId: createdAppointment.billingId,
                                    amount: createdAppointment.billingAmount ?? 0,
                                    orderDescription: `Thanh toan vien phi ${createdAppointment.paymentCode || createdAppointment.billingId}`,
                                    returnUrl: returnUrl,
                                  });
                                  if (res.data?.url) {
                                    window.location.href = res.data.url;
                                  } else {
                                    showErrorAlert('Lỗi khởi tạo VNPAY', 'Không nhận được đường dẫn thanh toán VNPAY từ máy chủ.');
                                  }
                                } catch (err: any) {
                                  const msg = err?.response?.data?.message || err?.message || 'Không thể kết nối cổng VNPAY.';
                                  showErrorAlert('Lỗi khởi tạo VNPAY', msg);
                                }
                              }}
                            >
                              {qrConfig?.vnpayIsSandbox ? 'THANH TOÁN QUA VNPAY (SANDBOX)' : 'THANH TOÁN QUA CỔNG VNPAY'}
                            </Button>
                            <div style={{ textAlign: 'center', fontSize: 11.5, color: '#64748b' }}>
                              <LockOutlined style={{ marginRight: 4, color: '#16a34a' }} />
                              Bảo mật theo tiêu chuẩn quốc tế PCI-DSS & 3D-Secure
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </Col>
                )}

                {/* Thẻ 2B: Thanh Toán Viện Phí Qua SePay VietQR (Hiển thị khi Sàng lọc đã chốt hóa đơn, Auto-Poll 3s) */}
                {createdAppointment.billingId && createdAppointment.paymentStatus !== 'PendingTriage' && (
                  <Col xs={24} md={12}>
                    <div className={`vietqr-wrapper-card ${isVietQrPaid ? 'paid' : ''}`}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <Space size={6}>
                          <span style={{ fontWeight: 800, fontSize: 14.5, color: '#0369a1' }}>
                            THANH TOÁN VIETQR SEPAY
                          </span>
                          {(liveBillingStatus?.isSandbox ?? qrConfig?.isSandbox ?? false) && (
                            <Tag color="orange" style={{ margin: 0, fontWeight: 800, fontSize: 10.5 }}>
                              SANDBOX
                            </Tag>
                          )}
                        </Space>
                        {isVietQrPaid ? (
                          <Tag color="green" style={{ margin: 0, fontWeight: 800, padding: '2px 10px', borderRadius: 12 }}>
                            ĐÃ XÁC NHẬN
                          </Tag>
                        ) : isBillingCancelled ? (
                          <Tag color="red" style={{ margin: 0, fontWeight: 700, padding: '2px 8px', borderRadius: 12 }}>
                            HÓA ĐƠN ĐÃ HỦY
                          </Tag>
                        ) : (
                          <Tag color="processing" icon={<SyncOutlined spin />} style={{ margin: 0, fontWeight: 700, padding: '2px 8px', borderRadius: 12 }}>
                            CHỜ WEBHOOK SEPAY (3s)
                          </Tag>
                        )}
                      </div>

                      {(liveBillingStatus?.isSandbox ?? qrConfig?.isSandbox ?? false) && (
                        <Alert
                          type="info"
                          showIcon
                          message="Chế độ kiểm thử Sandbox — Không chuyển tiền thật vào tài khoản giả lập"
                          style={{ marginBottom: 10, padding: '6px 10px', fontSize: 11.5, borderRadius: 8 }}
                        />
                      )}

                      {liveBillingStatus?.discrepancyNote && (
                        <Alert
                          type="warning"
                          showIcon
                          message="Phát hiện sai lệch giao dịch"
                          description={liveBillingStatus.discrepancyNote}
                          style={{ marginBottom: 10, padding: '6px 10px', fontSize: 11.5, borderRadius: 8 }}
                        />
                      )}

                      <p style={{ fontSize: 12, color: '#64748b', margin: '0 0 12px' }}>
                        Quét mã VietQR bên dưới hoặc thanh toán trực tiếp tại Quầy Thu Ngân (cùng mã hóa đơn):
                      </p>

                      <div style={{ textAlign: 'center', marginBottom: 12 }}>
                        <div
                          style={{
                            display: 'inline-block',
                            padding: 10,
                            backgroundColor: '#ffffff',
                            borderRadius: 14,
                            border: '1.5px solid #bae6fd',
                            boxShadow: '0 4px 12px rgba(2, 132, 199, 0.1)',
                          }}
                        >
                          {(liveBillingStatus?.vietQrUrl || createdAppointment.paymentQrUrl) ? (
                            <img
                              src={liveBillingStatus?.vietQrUrl || createdAppointment.paymentQrUrl}
                              alt="Mã VietQR SePay Thanh Toán Viện Phí"
                              style={{ width: 175, height: 'auto', display: 'block' }}
                            />
                          ) : (
                            <div style={{ width: 175, padding: '24px 8px', color: '#64748b', fontSize: 12 }}>
                              {isVietQrPaid
                                ? 'Hóa đơn đã hoàn tất thanh toán.'
                                : 'Chưa lấy được ảnh QR từ máy chủ Backend.'}
                            </div>
                          )}
                        </div>
                      </div>

                      <div
                        style={{
                          backgroundColor: '#f8fafc',
                          padding: '12px 14px',
                          borderRadius: 10,
                          border: '1px solid #e2e8f0',
                          fontSize: 12.5,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                          marginBottom: 12,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ color: '#64748b' }}>Ngân hàng:</span>
                          <strong style={{ color: '#0f172a' }}>{qrConfig?.bankCode || 'MB Bank'}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ color: '#64748b' }}>Số tài khoản:</span>
                          <span style={{ fontFamily: 'monospace', fontWeight: 800, color: '#0284c7', fontSize: 13 }}>
                            {qrConfig?.accountNumber || '---'}{' '}
                            {qrConfig?.accountNumber && (
                              <Button
                                type="text"
                                size="small"
                                icon={<CopyOutlined />}
                                onClick={() => {
                                  navigator.clipboard.writeText(qrConfig.accountNumber);
                                  showToast('Đã sao chép số tài khoản!', 'success');
                                }}
                              />
                            )}
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ color: '#64748b' }}>Chủ tài khoản:</span>
                          <strong style={{ color: '#0f172a' }}>{qrConfig?.accountName || '---'}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ color: '#64748b' }}>Số tiền:</span>
                          <strong style={{ color: '#0284c7', fontSize: 14 }}>
                            {(liveBillingStatus?.totalAmount ?? createdAppointment.billingAmount ?? calculatePricing().finalTotal).toLocaleString('vi-VN')} VNĐ
                          </strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ color: '#64748b' }}>Mã TT (Nội dung CK):</span>
                          <span style={{ fontFamily: 'monospace', fontWeight: 800, color: '#f43f5e', fontSize: 12.5 }}>
                            {liveBillingStatus?.paymentCode || createdAppointment.paymentCode || '---'}{' '}
                            {(liveBillingStatus?.paymentCode || createdAppointment.paymentCode) && (
                              <Button
                                type="text"
                                size="small"
                                icon={<CopyOutlined />}
                                onClick={() => {
                                  const code = liveBillingStatus?.paymentCode || createdAppointment.paymentCode || '';
                                  navigator.clipboard.writeText(code);
                                  showToast(`Đã sao chép mã ${code}!`, 'success');
                                }}
                              />
                            )}
                          </span>
                        </div>
                      </div>

                      <div style={{ marginTop: 'auto' }}>
                        {isVietQrPaid ? (
                          <div
                            style={{
                              padding: 10,
                              borderRadius: 8,
                              backgroundColor: '#ecfdf5',
                              border: '1px solid #a7f3d0',
                              color: '#065f46',
                              textAlign: 'center',
                              fontSize: 12.5,
                              fontWeight: 700,
                            }}
                          >
                            <CheckCircleFilled style={{ color: '#10b981', marginRight: 6 }} />
                            Đã xác thực thanh toán từ Backend! Bạn có thể quét QR Kiosk để nhận STT.
                          </div>
                        ) : isBillingCancelled ? (
                          <Alert
                            type="error"
                            showIcon
                            message="Hóa đơn đã bị hủy. Vui lòng đặt lịch mới hoặc liên hệ Quầy Thu Ngân."
                          />
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <div
                              style={{
                                padding: '10px 12px',
                                borderRadius: 10,
                                backgroundColor: '#f0f9ff',
                                border: '1px dashed #0284c7',
                                color: '#0369a1',
                                textAlign: 'center',
                                fontSize: 12,
                                fontWeight: 700,
                              }}
                            >
                              <SyncOutlined spin style={{ marginRight: 6 }} />
                              Hệ thống đang đối soát tự động qua Webhook SePay (3s/lần)...
                            </div>
                            {qrConfig?.sepayApiSyncEnabled && createdAppointment.billingId && (
                              <Button
                                type="primary"
                                block
                                icon={<SyncOutlined />}
                                loading={syncingSepay}
                                style={{
                                  backgroundColor: '#0284c7',
                                  borderColor: '#0284c7',
                                  fontWeight: 700,
                                  borderRadius: 10,
                                  height: 40,
                                }}
                                onClick={async () => {
                                  setSyncingSepay(true);
                                  try {
                                    const syncRes = await billingService.syncSepayTransactions(createdAppointment.billingId!);
                                    const latest = await billingService.getBillingStatus(createdAppointment.billingId!);
                                    setLiveBillingStatus(latest);
                                    if (latest.status === 'Paid') {
                                      setIsVietQrPaid(true);
                                      setIsVnPayPaid(true);
                                      showSuccessAlert(
                                        'Thanh toán SePay Thành công!',
                                        `Hóa đơn ${latest.paymentCode} đã được xác thực chuyển khoản thật từ SePay.`
                                      );
                                    } else {
                                      showToast(syncRes?.message || 'Chưa nhận được giao dịch khớp trên SePay, vui lòng đợi vài giây.', 'info');
                                    }
                                  } catch (err: any) {
                                    const msg = err?.response?.data?.message || err?.message || 'Không thể kiểm tra giao dịch SePay.';
                                    showErrorAlert('Lỗi kiểm tra SePay', msg);
                                  } finally {
                                    setSyncingSepay(false);
                                  }
                                }}
                              >
                                Tôi đã chuyển khoản — Kiểm tra SePay ngay
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </Col>
                )}
              </Row>

              {/* Action Buttons */}
              <div className="ticket-action-btns" style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                <Button
                  icon={<PrinterOutlined />}
                  size="large"
                  onClick={() => window.print()}
                  style={{ fontWeight: 600, borderRadius: 10 }}
                >
                  In phiếu khám
                </Button>

                <Button
                  icon={<DownloadOutlined />}
                  size="large"
                  onClick={handleDownloadQrImage}
                  style={{ borderColor: '#bae6fd', color: '#0369a1', fontWeight: 600, borderRadius: 10 }}
                >
                  Lưu ảnh QR
                </Button>

                <Button
                  icon={<CalendarOutlined style={{ color: '#0284c7' }} />}
                  size="large"
                  style={{ borderColor: '#bae6fd', color: '#0369a1', fontWeight: 600, borderRadius: 10 }}
                  onClick={() => {
                    const title = encodeURIComponent(`Lịch Khám D-Medical Bình Dương: ${createdAppointment.departmentName}`);
                    const details = encodeURIComponent(
                      `Bác sĩ: ${createdAppointment.doctorName}\nMã phiếu: ${createdAppointment.id.toUpperCase()}\nĐịa chỉ: Số 01 Đường Lê Lợi, P. Phú Cường, TP. Thủ Dầu Một, Bình Dương\nQuét mã QR tại Kiosk để vào khám.`
                    );
                    const location = encodeURIComponent('Bệnh viện Đa khoa D-Medical Bình Dương, Số 01 Đường Lê Lợi, Thủ Dầu Một, Bình Dương');
                    const datePart = dayjs(createdAppointment.appointmentDate).format('YYYY-MM-DD');
                    const slotText = selectedSlot || createdAppointment.appointmentTime || '08:00 - 08:30';
                    const timeParts = slotText.split('-').map((t) => t.trim());
                    const startStr = timeParts[0] || '08:00';
                    const endStr = timeParts[1] || dayjs(`${datePart} ${startStr}`).add(30, 'minute').format('HH:mm');
                    const startUtc = dayjs(`${datePart} ${startStr}`).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
                    const endUtc = dayjs(`${datePart} ${endStr}`).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
                    const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&details=${details}&location=${location}&dates=${startUtc}/${endUtc}`;
                    window.open(url, '_blank');
                  }}
                >
                  Thêm vào Google Calendar
                </Button>

                {createdAppointment.status !== 'Cancelled' && createdAppointment.status !== 'Completed' && (
                  <>
                    <Button
                      icon={<SwapOutlined />}
                      size="large"
                      style={{ borderColor: '#0284c7', color: '#0284c7', fontWeight: 700, borderRadius: 10 }}
                      onClick={() => handleOpenReschedule(createdAppointment)}
                    >
                      Đổi giờ khám
                    </Button>
                    <Button
                      danger
                      icon={<CloseCircleOutlined />}
                      size="large"
                      style={{ fontWeight: 700, borderRadius: 10 }}
                      onClick={() => handleOpenCancel(createdAppointment)}
                    >
                      Hủy lịch hẹn
                    </Button>
                  </>
                )}

                <Button
                  type="primary"
                  size="large"
                  icon={<ReloadOutlined />}
                  style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', fontWeight: 700, borderRadius: 10 }}
                  onClick={handleResetBooking}
                >
                  Đặt lịch mới
                </Button>
                <Button
                  size="large"
                  icon={<HomeOutlined />}
                  onClick={() => navigate('/')}
                  style={{ fontWeight: 600, borderRadius: 10 }}
                >
                  Về Trang Chủ
                </Button>
              </div>
            </div>
          )}
        </Card>
      </main>

      {/* MODAL LỊCH KHÁM CỦA TÔI / TRA CỨU LỊCH HẸN & XEM LẠI MÃ QR */}
      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#0369a1', fontSize: 16 }}>
            {user ? <CalendarOutlined /> : <SearchOutlined />}
            <span>{user ? 'Lịch khám của tài khoản' : 'Tra cứu lịch hẹn khám'}</span>
          </div>
        }
        open={lookupModalOpen}
        onCancel={() => setLookupModalOpen(false)}
        footer={null}
        width={640}
        style={{ maxWidth: '95vw', margin: '16px auto' }}
        styles={{ body: { maxHeight: '78vh', overflowY: 'auto' } }}
        centered
      >
        <div style={{ padding: '8px 0' }}>
          {user ? (
            <p style={{ fontSize: 13, color: '#334155', marginBottom: 14 }}>
              Đang hiển thị lịch khám thuộc tài khoản <strong>{user.hoTen || user.tenDangNhap}</strong>
              {user.soDienThoai ? ` (${user.soDienThoai})` : ''}. Bạn có thể lọc nhanh bên dưới:
            </p>
          ) : (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 10,
                backgroundColor: '#f0f9ff',
                border: '1px solid #bae6fd',
                marginBottom: 16,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: 13, color: '#334155' }}>
                Vui lòng đăng nhập để hệ thống tự động hiển thị lịch khám của tài khoản bạn.
              </span>
              <Button
                type="primary"
                size="small"
                icon={<LoginOutlined />}
                style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', fontWeight: 600 }}
                onClick={() => {
                  setLookupModalOpen(false);
                  navigate('/login');
                }}
              >
                Đăng nhập
              </Button>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
            <Input
              size="large"
              allowClear
              placeholder={
                user
                  ? 'Lọc nhanh theo chuyên khoa, bác sĩ, mã phiếu hoặc SĐT...'
                  : 'Nhập SĐT (0987...) hoặc Mã phiếu (apt-...)'
              }
              value={lookupPhone}
              onChange={(e) => {
                const nextVal = e.target.value;
                setLookupPhone(nextVal);
                if (user) {
                  setLookupResults(
                    appointmentService.filterAppointmentsByQuery(patientPastAppointments, nextVal)
                  );
                }
              }}
              onPressEnter={handleLookup}
              prefix={<SearchOutlined style={{ color: '#0284c7' }} />}
              style={{ borderRadius: 10 }}
            />
            <Button
              type="primary"
              size="large"
              icon={user ? <ReloadOutlined /> : undefined}
              onClick={handleLookup}
              loading={lookupLoading}
              style={{ backgroundColor: '#0284c7', fontWeight: 600, borderRadius: 10 }}
            >
              {user ? 'Làm mới' : 'Tìm kiếm'}
            </Button>
          </div>

          {lookupLoading && lookupResults.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px 0', color: '#64748b' }}>
              <Spin />
              <div style={{ marginTop: 8, fontSize: 13 }}>Đang tải lịch khám của tài khoản...</div>
            </div>
          ) : lookupResults.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', gap: 8, paddingBottom: 6 }}>
                <Button
                  size="small"
                  type={lookupTypeFilter === 'ALL' ? 'primary' : 'default'}
                  onClick={() => setLookupTypeFilter('ALL')}
                  style={{
                    borderRadius: 16,
                    fontWeight: 600,
                    backgroundColor: lookupTypeFilter === 'ALL' ? '#0284c7' : undefined,
                  }}
                >
                  Tất cả ({lookupResults.length})
                </Button>
                <Button
                  size="small"
                  type={lookupTypeFilter === 'New' ? 'primary' : 'default'}
                  onClick={() => setLookupTypeFilter('New')}
                  style={{
                    borderRadius: 16,
                    fontWeight: 600,
                    backgroundColor: lookupTypeFilter === 'New' ? '#0284c7' : undefined,
                  }}
                >
                  Khám mới
                </Button>
                <Button
                  size="small"
                  type={lookupTypeFilter === 'FollowUp' ? 'primary' : 'default'}
                  onClick={() => setLookupTypeFilter('FollowUp')}
                  style={{
                    borderRadius: 16,
                    fontWeight: 600,
                    backgroundColor: lookupTypeFilter === 'FollowUp' ? '#0284c7' : undefined,
                  }}
                >
                  Tái khám
                </Button>
              </div>

              {lookupResults
                .filter((item) => {
                  const isFollowUp = item.appointmentType === 'FollowUp' || item.symptomsReason?.toLowerCase().includes('tái khám');
                  if (lookupTypeFilter === 'FollowUp') return isFollowUp;
                  if (lookupTypeFilter === 'New') return !isFollowUp;
                  return true;
                })
                .map((item) => {
                  const isCancelled = item.status === 'Cancelled';
                  const isCompleted = item.status === 'Completed';
                  const canModify = !isCancelled && !isCompleted;

                  return (
                    <div
                      key={item.id}
                      style={{
                        padding: 16,
                        borderRadius: 14,
                        border: isCancelled ? '1px dashed #cbd5e1' : '1px solid #bae6fd',
                        backgroundColor: isCancelled ? '#f8fafc' : '#f0f9ff',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 15, color: '#0f172a' }}>{item.patientName}</strong>
                            <Tag color="cyan" style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                              {item.patientCode}
                            </Tag>
                            <Tag color={isCancelled ? 'error' : isCompleted ? 'cyan' : 'green'}>
                              {isCancelled ? 'Đã hủy' : isCompleted ? 'Đã tiếp nhận (QR)' : 'Chờ khám'}
                            </Tag>
                          </div>
                          <div style={{ fontSize: 13, color: '#0284c7', fontWeight: 700, marginTop: 4 }}>
                            {item.departmentName} • {item.doctorName}
                          </div>
                          <div style={{ fontSize: 12.5, color: '#334155', marginTop: 2 }}>
                            Giờ khám: <strong>{item.appointmentTime}</strong> ngày <strong>{dayjs(item.appointmentDate).format('DD/MM/YYYY')}</strong>
                          </div>
                        </div>

                        {!isCancelled && (
                          <div style={{ textAlign: 'center', flexShrink: 0 }}>
                            <div style={{ padding: 4, background: '#fff', borderRadius: 8, border: '1px solid #bae6fd' }}>
                              <QRCodeSVG
                                value={appointmentService.getScannableQrValue(item)}
                                size={72}
                                level="M"
                                marginSize={2}
                                fgColor="#0f172a"
                                bgColor="#ffffff"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, borderTop: '1px solid #e0f2fe', paddingTop: 8 }}>
                        <Button
                          size="small"
                          icon={<QrcodeOutlined />}
                          style={{ borderColor: '#bae6fd', color: '#0369a1', fontWeight: 600 }}
                          onClick={() => {
                            setViewingTicketAppointment(item);
                            setTicketDetailModalOpen(true);
                          }}
                        >
                          Xem Phiếu & QR To
                        </Button>
                        {canModify && (
                          <>
                            <Button
                              size="small"
                              icon={<SwapOutlined />}
                              style={{ borderColor: '#0284c7', color: '#0284c7', fontWeight: 700 }}
                              onClick={() => handleOpenReschedule(item)}
                            >
                              Đổi Giờ
                            </Button>
                            <Button
                              size="small"
                              danger
                              icon={<CloseCircleOutlined />}
                              onClick={() => handleOpenCancel(item)}
                            >
                              Hủy Lịch
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          ) : !lookupLoading && (user || lookupPhone) ? (
            <div style={{ textAlign: 'center', padding: '24px 0', color: '#64748b' }}>
              {lookupPhone
                ? 'Không tìm thấy lịch hẹn phù hợp với từ khóa vừa lọc.'
                : 'Tài khoản này chưa có lịch hẹn khám nào.'}
            </div>
          ) : null}
        </div>
      </Modal>

      {/* MODAL XEM CHI TIẾT PHIẾU KHÁM & MÃ QR TO TRONG TRA CỨU */}
      <Modal
        title={<span style={{ color: '#0369a1', fontWeight: 800 }}>Phiếu Tiếp Nhận Khám Điện Tử</span>}
        open={ticketDetailModalOpen}
        onCancel={() => setTicketDetailModalOpen(false)}
        footer={null}
        width={480}
        centered
        destroyOnClose
      >
        {viewingTicketAppointment && (
          <div id="printable-appointment-qr" style={{ textAlign: 'center', padding: '10px 0' }}>
            <div style={{ display: 'inline-block', padding: 14, background: '#fff', borderRadius: 16, border: '2px solid #bae6fd', marginBottom: 12 }}>
              <QRCodeSVG
                value={appointmentService.getScannableQrValue(viewingTicketAppointment)}
                size={220}
                level="M"
                marginSize={2}
                fgColor="#0f172a"
                bgColor="#ffffff"
              />
            </div>
            <div style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: 16, color: '#0284c7' }}>
              {viewingTicketAppointment.id.toUpperCase()}
            </div>
            <Divider style={{ margin: '14px 0' }} />
            <div style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
              <div><strong>Bệnh nhân:</strong> {viewingTicketAppointment.patientName} ({viewingTicketAppointment.patientCode})</div>
              <div><strong>Chuyên khoa:</strong> {viewingTicketAppointment.departmentName}</div>
              <div><strong>Bác sĩ:</strong> {viewingTicketAppointment.doctorName}</div>
              <div><strong>Giờ khám:</strong> {viewingTicketAppointment.appointmentTime} ngày {dayjs(viewingTicketAppointment.appointmentDate).format('DD/MM/YYYY')}</div>
            </div>
            <div style={{ marginTop: 16 }}>
              <Button type="primary" style={{ backgroundColor: '#0284c7' }} onClick={() => window.print()} block>
                In Phiếu Khám Này
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL ĐỔI LỊCH */}
      <Modal
        title={<span style={{ color: '#0369a1', fontWeight: 800 }}>Đổi Lịch Khám - Mã {reschedulingAppointment?.id.toUpperCase()}</span>}
        open={rescheduleModalOpen}
        onCancel={() => setRescheduleModalOpen(false)}
        footer={null}
        width={560}
        centered
        destroyOnClose
      >
        {reschedulingAppointment && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>1. Chọn ngày khám mới:</div>
              <Input
                type="date"
                value={rescheduleDate}
                min={dayjs().format('YYYY-MM-DD')}
                onChange={(e) => handleChangeRescheduleDate(e.target.value)}
                style={{ width: '100%', borderRadius: 8, padding: '8px 12px' }}
              />
            </div>

            <div>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>2. Chọn khung giờ khám mới:</div>
              {rescheduleSlotsLoading ? (
                <div style={{ textAlign: 'center', padding: 20 }}><Spin /></div>
              ) : (
                <Row gutter={[8, 8]}>
                  {rescheduleSlots.map((slot: any) => {
                    const isSelected = rescheduleSlot === slot.timeSlot;
                    const isExpired = isSlotPast(slot.timeSlot, rescheduleDate);
                    const isBlocked = slot.isLocked || slot.bookedCount >= slot.maxCapacity || isExpired;

                    return (
                      <Col xs={12} sm={8} key={slot.id}>
                        <div
                          onClick={() => {
                            if (isBlocked) {
                              showToast(isExpired ? 'Khung giờ này đã qua trong ngày!' : 'Khung giờ này đã đầy chỗ hoặc bị khóa!', 'warning');
                              return;
                            }
                            setRescheduleSlot(slot.timeSlot);
                          }}
                          style={{
                            padding: '8px 4px',
                            textAlign: 'center',
                            borderRadius: 8,
                            cursor: isBlocked ? 'not-allowed' : 'pointer',
                            background: isBlocked ? '#f1f5f9' : isSelected ? '#0284c7' : '#fff',
                            color: isBlocked ? '#94a3b8' : isSelected ? '#fff' : '#0f172a',
                            border: isSelected ? '2px solid #0284c7' : '1px solid #bae6fd',
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          <div style={{ textDecoration: isBlocked ? 'line-through' : 'none' }}>{slot.timeSlot}</div>
                          {isExpired ? (
                            <Tag color="default" style={{ margin: 0, fontSize: 9 }}>ĐÃ QUA GIỜ</Tag>
                          ) : slot.bookedCount >= slot.maxCapacity ? (
                            <Tag color="warning" style={{ margin: 0, fontSize: 9 }}>HẾT CHỖ</Tag>
                          ) : (
                            <span style={{ fontSize: 10, color: isSelected ? '#fff' : '#0284c7' }}>
                              Còn {slot.maxCapacity - slot.bookedCount} chỗ
                            </span>
                          )}
                        </div>
                      </Col>
                    );
                  })}
                </Row>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
              <Button onClick={() => setRescheduleModalOpen(false)}>Hủy</Button>
              <Button
                type="primary"
                style={{ backgroundColor: '#0284c7' }}
                disabled={!rescheduleSlot}
                loading={rescheduleSubmitting}
                onClick={handleConfirmReschedule}
              >
                Xác Nhận Đổi Lịch
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL HỦY LỊCH */}
      <Modal
        title={<span style={{ color: '#ef4444', fontWeight: 800 }}>Xác Nhận Hủy Lịch Khám</span>}
        open={cancelModalOpen}
        onCancel={() => setCancelModalOpen(false)}
        footer={null}
        width={460}
        centered
        destroyOnClose
      >
        {cancellingAppointment && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p>Bạn có chắc chắn muốn hủy lịch hẹn khám của <strong>{cancellingAppointment.patientName}</strong> lúc <strong>{cancellingAppointment.appointmentTime} ngày {dayjs(cancellingAppointment.appointmentDate).format('DD/MM/YYYY')}</strong>?</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button onClick={() => setCancelModalOpen(false)}>Giữ Lại Lịch</Button>
              <Button danger type="primary" loading={cancelSubmitting} onClick={handleConfirmCancel}>
                Xác Nhận Hủy
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Detail Modals */}
      <Modal
        title={<span style={{ color: '#0369a1', fontWeight: 800 }}>Hồ Sơ Bác Sĩ</span>}
        open={doctorDetailModalOpen}
        onCancel={() => setDoctorDetailModalOpen(false)}
        footer={null}
        width={600}
        centered
        destroyOnClose
      >
        {viewingDoctor && (
          <div>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 14 }}>
              <Avatar src={viewingDoctor.avatar} size={76} style={{ border: '2px solid #0284c7' }} />
              <div>
                <h3 style={{ margin: 0, color: '#0f172a' }}>{viewingDoctor.name}</h3>
                <div style={{ color: '#0284c7', fontWeight: 600 }}>{viewingDoctor.department}</div>
                <div style={{ color: '#64748b', fontSize: 13 }}>{viewingDoctor.title}</div>
              </div>
            </div>
            <p style={{ color: '#475569', fontSize: 13, lineHeight: 1.6 }}>{viewingDoctor.bio}</p>
            <Button
              type="primary"
              style={{ backgroundColor: '#0284c7', marginTop: 10 }}
              block
              onClick={() => {
                setDoctorDetailModalOpen(false);
                handleSelectDoctorDirect(viewingDoctor);
              }}
            >
              Đặt Lịch Khám Với Bác Sĩ Này
            </Button>
          </div>
        )}
      </Modal>

      <Modal
        title={<span style={{ color: '#0369a1', fontWeight: 800 }}>Chi Tiết Gói Khám</span>}
        open={packageDetailModalOpen}
        onCancel={() => setPackageDetailModalOpen(false)}
        footer={null}
        width={620}
        centered
        destroyOnClose
      >
        {viewingPackage && (
          <div>
            <h3 style={{ margin: '0 0 6px', color: '#0f172a' }}>{viewingPackage.name}</h3>
            <div style={{ fontSize: 18, fontWeight: 800, color: '#0284c7', marginBottom: 12 }}>
              {viewingPackage.discountPrice.toLocaleString('vi-VN')} đ{' '}
              <span style={{ fontSize: 13, color: '#94a3b8', textDecoration: 'line-through' }}>
                {viewingPackage.originalPrice.toLocaleString('vi-VN')} đ
              </span>
            </div>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Danh mục khám bao gồm:</div>
            <ul style={{ paddingLeft: 18, color: '#475569', fontSize: 13 }}>
              {viewingPackage.items.map((item, idx) => (
                <li key={idx} style={{ marginBottom: 4 }}>{item}</li>
              ))}
            </ul>
            <Button
              type="primary"
              style={{ backgroundColor: '#0284c7', marginTop: 14 }}
              block
              onClick={() => {
                setPackageDetailModalOpen(false);
                handleSelectPackage(viewingPackage);
              }}
            >
              Đăng Ký Gói Khám Này
            </Button>
          </div>
        )}
      </Modal>

      {/* Login, Profile */}
      <RequireLoginModal
        open={requireLoginModalOpen}
        onCancel={() => setRequireLoginModalOpen(false)}
        actionTitle={requireLoginActionTitle}
        redirectPath="/booking"
      />
      <CompleteProfileModal
        open={completeProfileModalOpen}
        allowClose={completeProfileAllowClose}
        onCancel={() => setCompleteProfileModalOpen(false)}
        onSuccess={(updated) => {
          setCompleteProfileModalOpen(false);
          form.setFieldsValue({
            fullName: updated.hoTen,
            phoneNumber: updated.soDienThoai,
            gender: updated.gioiTinh || 'Nam',
            birthYear: updated.namSinh || (updated.ngaySinh ? dayjs(updated.ngaySinh).year() : ''),
            identityNumber: updated.soCCCD || '',
          });
        }}
      />

      {/* Portal Footer */}
      <PatientPortalFooter />
    </div>
  );
};

export default PatientBookingPage;
