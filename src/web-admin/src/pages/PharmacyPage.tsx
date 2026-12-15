import React, { useState, useMemo, useEffect, useCallback } from 'react';
import api from '../services/api';
import { geminiService } from '../services/geminiService';
import '../styles/prescriptionPrint.css';
import {
  Card,
  Table,
  Tabs,
  Button,
  Tag,
  Typography,
  Modal,
  Form,
  Input,
  Select,
  InputNumber,
  Tooltip,
  Row,
  Col,
  Statistic,
  Descriptions,
  Divider,
  Alert,
  Space,
} from 'antd';
import {
  MedicineBoxOutlined,
  CheckCircleOutlined,
  PrinterOutlined,
  SearchOutlined,
  PlusOutlined,
  WarningOutlined,
  LockOutlined,
  SafetyCertificateOutlined,
  SyncOutlined,
  ThunderboltOutlined,
  EyeOutlined,
  InboxOutlined,
  AlertOutlined,
} from '@ant-design/icons';
import { formatCurrency } from '../utils/formatters';
import { usePermissions } from '../hooks/usePermissions';
import { RbacButton } from '../components/RbacButton';
import { showSuccessAlert, showToast } from '../utils/sweetAlert';
import { resolveBhytCoverageRate } from '../utils/bhytHelper';
import { HOSPITAL_CONFIG } from '../config/hospitalConfig';
import {
  HospitalDrugItem,
  PrescriptionDispenseItem,
  HOSPITAL_DRUG_CATALOG,
  SAMPLE_DISPENSING_PRESCRIPTIONS,
} from '../data/drugCatalogData';

const { Title, Text, Paragraph } = Typography;
const { Option } = Select;

export const PharmacyPage: React.FC = () => {
  const permissions = usePermissions();

  const [activeTab, setActiveTab] = useState<'dispensing' | 'catalog' | 'inventory' | 'interactions'>('dispensing');

  // Dữ liệu Đơn thuốc cấp phát (đồng bộ trực tiếp từ API /pharmacy/prescriptions SQL Server)
  const [prescriptions, setPrescriptions] = useState<PrescriptionDispenseItem[]>([]);
  const [loadingPrescriptions, setLoadingPrescriptions] = useState(false);

  // Dữ liệu Kho thuốc & Danh mục thuốc (90+ thuốc từ Danh mục Dược + đồng bộ tồn kho thực tế)
  const [drugCatalog, setDrugCatalog] = useState<HospitalDrugItem[]>(HOSPITAL_DRUG_CATALOG);

  const fetchPharmacyData = useCallback(async () => {
    setLoadingPrescriptions(true);
    try {
      const [rxRes, invRes] = await Promise.all([
        api.get('/pharmacy/prescriptions'),
        api.get('/pharmacy/inventory').catch(() => ({ data: [] })),
      ]);

      const rawRx = Array.isArray(rxRes.data) ? rxRes.data : [];
      const mappedRx: PrescriptionDispenseItem[] = rawRx.map((r: any) => {
        const meds = (r.items || []).map((m: any) => ({
          drugCode: m.drugCode || m.nationalDrugCode || m.NationalDrugCode || 'RX',
          drugName: m.medicineName || m.MedicineName || '',
          unit: m.unit || m.Unit || 'Viên',
          quantity: Number(m.quantity ?? m.Quantity ?? 1),
          unitPrice: Number(m.unitPrice ?? m.UnitPrice ?? 0),
          dosage: m.dosageInstruction || m.DosageInstruction || 'Theo chỉ định bác sĩ',
        }));
        const total = Number(r.totalAmount ?? meds.reduce((s: number, it: any) => s + it.unitPrice * it.quantity, 0));
        const bhytNum = String(r.healthInsuranceNumber || '');
        const rate = resolveBhytCoverageRate(bhytNum);
        const bhytSupport =
          typeof r.bhytCoveredAmount === 'number' ? Number(r.bhytCoveredAmount) : Math.round(total * rate);
        const copayAmount =
          typeof r.patientPayableAmount === 'number' ? Number(r.patientPayableAmount) : Math.max(0, total - bhytSupport);

        const rawBillingStatus = String(r.billingStatus || r.paymentStatus || r.PaymentStatus || '').trim();
        const paymentStatus =
          rawBillingStatus === 'Paid'
            ? 'Paid'
            : rawBillingStatus === 'Unpaid' || rawBillingStatus === 'Pending'
              ? 'Unpaid'
              : 'FreeOrWaived';

        return {
          id: String(r.prescriptionId || r.PrescriptionId || r.id || r.examinationCode),
          prescriptionCode: r.examinationCode || r.ExaminationCode || r.nationalPrescriptionCode || 'DT',
          patientId: r.patientId || '',
          patientCode: r.patientCode || '',
          patientName: r.patientName || 'Bệnh nhân',
          patientGender: r.patientGender || 'Nam',
          patientAge: Number(r.patientAge || 35),
          doctorName: r.doctorName || 'Bác sĩ điều trị',
          department: r.departmentName || 'Khoa Nội Tổng Hợp',
          diagnosis: r.icd10Name || r.diagnosis || r.Assessment || 'Khám điều trị ngoại trú',
          icd10: r.icd10Code || r.icD10Code || r.ICD10Code || 'N/A',
          createdAt: r.prescribedDate || (r.examinationDate ? new Date(r.examinationDate).toLocaleString('vi-VN') : ''),
          status: (r.dispenseStatus || r.status || 'Chờ cấp phát') as PrescriptionDispenseItem['status'],
          paymentStatus,
          billingId: r.billingId || r.BillingId || undefined,
          billingCode: r.paymentCode || r.billingCode || r.BillingCode || undefined,
          dispensedAt: r.dispensedAt ? new Date(r.dispensedAt).toLocaleString('vi-VN') : undefined,
          dispensedBy: r.dispensedBy || undefined,
          medicines: meds,
          totalAmount: total,
          bhytSupport,
          copayAmount,
          note: r.doctorAdvice || (bhytNum ? `BHYT chi trả ${Math.round(rate * 100)}% (${bhytNum})` : 'Thu viện phí tự túc 100%'),
        };
      });

      setPrescriptions(mappedRx);

      const invList = Array.isArray(invRes.data) ? invRes.data : [];
      if (invList.length > 0) {
        const mappedInv: HospitalDrugItem[] = invList.map((inv: any, idx: number) => {
          const qty = Number(inv.stockQuantity ?? 0);
          const minSt = Number(inv.minThreshold ?? inv.minStock ?? 100);
          const isCovered = inv.isBhytCovered !== false;
          const bhytPct = isCovered ? Math.round(Number(inv.bhytCoveredRate ?? 1) * 100) : 0;
          const price = Number(inv.unitPrice ?? 0);
          return {
            id: String(inv.drugCode || idx),
            code: String(inv.drugCode || `TH-${idx}`).toUpperCase(),
            name: String(inv.name || inv.drugName || inv.drugCode || ''),
            activeIngredient: String(inv.activeIngredient || ''),
            category: String(inv.category || 'Khác'),
            unit: String(inv.unit || 'Viên'),
            unitPrice: price,
            bhytPrice: Math.round((price * bhytPct) / 100),
            bhytCoveredRate: bhytPct,
            stockQuantity: qty,
            minStock: minSt,
            batchNumber: String(inv.lotNumber || inv.batchNumber || 'LOT-2026'),
            expiryDate: String(inv.expiryDate || '12/2027'),
            manufacturer: String(inv.manufacturer || 'Dược Việt Nam'),
            country: String(inv.originCountry || 'Việt Nam'),
            dosageForm: String(inv.dosageForm || 'Viên nén'),
            status: qty === 0 ? ('OutOfStock' as const) : qty <= minSt ? ('LowStock' as const) : ('InStock' as const),
            defaultDosage: String(inv.standardDosage || 'Theo chỉ định của bác sĩ'),
            requiresPrescription: inv.prescriptionRequired !== false,
          };
        });
        setDrugCatalog(mappedInv);
      }
    } catch {
      setPrescriptions(SAMPLE_DISPENSING_PRESCRIPTIONS);
    } finally {
      setLoadingPrescriptions(false);
    }
  }, []);

  useEffect(() => {
    fetchPharmacyData();
  }, [fetchPharmacyData]);

  // Bộ lọc danh mục thuốc
  const [searchDrugText, setSearchDrugText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Tất cả nhóm thuốc');
  const [selectedStockFilter, setSelectedStockFilter] = useState<'all' | 'instock' | 'lowstock' | 'outofstock'>('all');

  // Modal Chi tiết đơn thuốc
  const [selectedPrescription, setSelectedPrescription] = useState<PrescriptionDispenseItem | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);

  // Modal Thêm thuốc mới
  const [isAddDrugModalOpen, setIsAddDrugModalOpen] = useState(false);
  const [addDrugForm] = Form.useForm();

  // Modal Điều chỉnh tồn kho
  const [isStockModalOpen, setIsStockModalOpen] = useState(false);
  const [editingDrug, setEditingDrug] = useState<HospitalDrugItem | null>(null);
  const [stockForm] = Form.useForm();

  // Công cụ kiểm tra tương tác thuốc
  const [selectedDrug1, setSelectedDrug1] = useState<string>('AUG-1G');
  const [selectedDrug2, setSelectedDrug2] = useState<string>('CONCOR-2.5');
  const [interactionChecking, setInteractionChecking] = useState(false);
  const [interactionWarnings, setInteractionWarnings] = useState<string[]>([]);

  const handleCheckDrugInteraction = useCallback(async (code1: string, code2: string) => {
    const d1 = drugCatalog.find((d) => d.code === code1);
    const d2 = drugCatalog.find((d) => d.code === code2);
    if (!d1 || !d2) return;
    setInteractionChecking(true);
    try {
      const warnings = await geminiService.checkDrugSafety({
        prescriptions: [
          { medicineName: `${d1.name} (${d1.activeIngredient})`, unit: d1.unit, quantity: 1, dosageInstruction: d1.defaultDosage },
          { medicineName: `${d2.name} (${d2.activeIngredient})`, unit: d2.unit, quantity: 1, dosageInstruction: d2.defaultDosage },
        ],
      });
      setInteractionWarnings(warnings || []);
    } catch {
      setInteractionWarnings([]);
    } finally {
      setInteractionChecking(false);
    }
  }, [drugCatalog]);

  // Thống kê đơn thuốc
  const stats = useMemo(() => {
    const totalPrescriptions = prescriptions.length;
    const pending = prescriptions.filter((p) => p.status === 'Chờ cấp phát').length;
    const dispensed = prescriptions.filter((p) => p.status === 'Đã cấp phát').length;
    const totalRevenue = prescriptions.reduce((sum, p) => sum + p.totalAmount, 0);
    const lowStockCount = drugCatalog.filter((d) => d.stockQuantity <= d.minStock).length;
    return { totalPrescriptions, pending, dispensed, totalRevenue, lowStockCount };
  }, [prescriptions, drugCatalog]);

  // Lọc thuốc
  const filteredDrugs = useMemo(() => {
    return drugCatalog.filter((drug) => {
      const matchSearch =
        !searchDrugText ||
        drug.name.toLowerCase().includes(searchDrugText.toLowerCase()) ||
        drug.code.toLowerCase().includes(searchDrugText.toLowerCase()) ||
        drug.activeIngredient.toLowerCase().includes(searchDrugText.toLowerCase()) ||
        drug.manufacturer.toLowerCase().includes(searchDrugText.toLowerCase());

      const matchCat = selectedCategory === 'Tất cả nhóm thuốc' || drug.category === selectedCategory;

      let matchStock = true;
      if (selectedStockFilter === 'instock') matchStock = drug.stockQuantity > drug.minStock;
      else if (selectedStockFilter === 'lowstock') matchStock = drug.stockQuantity <= drug.minStock && drug.stockQuantity > 0;
      else if (selectedStockFilter === 'outofstock') matchStock = drug.stockQuantity === 0;

      return matchSearch && matchCat && matchStock;
    });
  }, [drugCatalog, searchDrugText, selectedCategory, selectedStockFilter]);

  // Thao tác: Cấp phát đơn thuốc
  const handleDispense = async (record: PrescriptionDispenseItem) => {
    if (!permissions.canDispenseMedicine) {
      showToast(permissions.getLockTooltip('canDispenseMedicine'), 'warning');
      return;
    }

    // 1. Chống cấp phát trùng (Chống trừ kho 2 lần)
    if (record.status === 'Đã cấp phát') {
      showToast(`Toa thuốc [${record.prescriptionCode}] đã được cấp phát trước đó. Không thể cấp phát trùng!`, 'warning');
      return;
    }

    // 2. Kiểm tra đơn đã bị hủy hoặc thay thế
    if (record.status === 'Đã hủy') {
      showToast(`Toa thuốc [${record.prescriptionCode}] đã bị hủy bởi Bác sĩ lâm sàng, không được phép cấp phát!`, 'error');
      return;
    }

    // 2b. Kiểm tra thanh toán viện phí đơn thuốc (khi có hóa đơn chưa thanh toán)
    if (record.paymentStatus === 'Unpaid') {
      showToast(
        `Toa thuốc [${record.prescriptionCode}] chưa thanh toán hóa đơn viện phí ${record.billingCode || ''}. Vui lòng hướng dẫn người bệnh qua Quầy Thu Ngân trước khi cấp phát!`,
        'warning'
      );
      return;
    }

    const isGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(record.id);
    if (isGuid) {
      try {
        await api.post(`/pharmacy/prescriptions/${record.id}/dispense`);
        await fetchPharmacyData();
        showSuccessAlert(
          'Cấp phát thuốc thành công!',
          `Đã xuất kho và cập nhật trạng thái cấp phát thực tế trên máy chủ cho toa [${record.prescriptionCode}] - BN ${record.patientName}.`
        );
        if (selectedPrescription?.id === record.id) {
          setIsDetailModalOpen(false);
        }
        return;
      } catch (err: any) {
        const msg = err?.response?.data?.message || 'Không thể cấp phát đơn thuốc trên máy chủ.';
        showToast(msg, 'error');
        return;
      }
    }

    // Fallback ngoại tuyến cho đơn mẫu cục bộ

    // 3. Kiểm tra số lượng tồn kho và hạn sử dụng (HSD)
    for (const med of record.medicines) {
      const drug = drugCatalog.find((d) => d.code === med.drugCode);
      if (drug) {
        if (drug.stockQuantity < med.quantity) {
          showToast(`Thuốc [${drug.name}] không đủ tồn kho để cấp phát (Yêu cầu: ${med.quantity}, Tồn: ${drug.stockQuantity})!`, 'error');
          return;
        }
        if (drug.expiryDate) {
          const expDate = new Date(drug.expiryDate);
          if (expDate < new Date()) {
            showToast(`Thuốc [${drug.name}] đã hết hạn sử dụng (${drug.expiryDate}), nghiêm cấm cấp phát cho người bệnh!`, 'error');
            return;
          }
        }
      }
    }

    const updated = prescriptions.map((item) => {
      if (item.id === record.id) {
        return {
          ...item,
          status: 'Đã cấp phát' as const,
          dispensedAt: new Date().toLocaleString('vi-VN'),
          dispensedBy: 'Nhà thuốc (D-Medical)',
        };
      }
      return item;
    });

    setPrescriptions(updated);

    // Tự động trừ kho thuốc tương ứng
    const updatedCatalog = drugCatalog.map((drug) => {
      const match = record.medicines.find((m) => m.drugCode === drug.code);
      if (match) {
        const nextQty = Math.max(0, drug.stockQuantity - match.quantity);
        return {
          ...drug,
          stockQuantity: nextQty,
          status: (nextQty === 0 ? 'OutOfStock' : nextQty <= drug.minStock ? 'LowStock' : 'InStock') as any,
        };
      }
      return drug;
    });

    setDrugCatalog(updatedCatalog);

    showSuccessAlert(
      'Cấp phát thuốc thành công!',
      `Đã hoàn tất cấp phát toa thuốc [${record.prescriptionCode}] cho bệnh nhân ${record.patientName}. Tồn kho thuốc đã được trừ tự động.`
    );

    if (selectedPrescription?.id === record.id) {
      setIsDetailModalOpen(false);
    }
  };

  // Thao tác: Thêm thuốc mới vào kho (lưu qua API /pharmacy/inventory)
  const handleAddNewDrug = async (values: any) => {
    if (!permissions.canManagePharmacyInventory) {
      showToast(permissions.getLockTooltip('canManagePharmacyInventory'), 'warning');
      return;
    }

    const normalizedCode = values.code.toUpperCase().trim();
    const batchNumber = values.batchNumber || `LOT-${Date.now().toString().slice(-6)}`;
    const expiryDate = values.expiryDate ? values.expiryDate.format('MM/YYYY') : '12/2027';

    try {
      await api.post('/pharmacy/inventory', {
        drugCode: normalizedCode,
        name: values.name.trim(),
        activeIngredient: values.activeIngredient?.trim() || '',
        category: values.category || 'Khác',
        unit: values.unit || 'Viên',
        unitPrice: Number(values.unitPrice),
        stockQuantity: Number(values.stockQuantity || 100),
        minThreshold: Number(values.minStock || 100),
        lotNumber: batchNumber,
        expiryDate,
        manufacturer: values.manufacturer || 'Dược phẩm Việt Nam',
        isBhytCovered: values.category ? !String(values.category).includes('Ngoài DM BHYT') : true,
        bhytCoveredRate: values.category && String(values.category).includes('Ngoài DM BHYT') ? 0.0 : 1.0,
        standardDosage: values.defaultDosage || 'Theo chỉ định của bác sĩ',
      });
      await fetchPharmacyData();
    } catch (err: any) {
      if (err?.response) {
        showToast(err.response?.data?.message || 'Không thể lưu thuốc mới vào kho máy chủ.', 'error');
        return;
      }
    }

    const newDrug: HospitalDrugItem = {
      id: `D-${Date.now()}`,
      code: normalizedCode,
      name: values.name,
      activeIngredient: values.activeIngredient,
      category: values.category,
      unit: values.unit,
      unitPrice: Number(values.unitPrice),
      bhytPrice: Number(values.bhytPrice || 0),
      bhytCoveredRate: Number(values.bhytCoveredRate || 80),
      stockQuantity: Number(values.stockQuantity || 100),
      minStock: Number(values.minStock || 50),
      batchNumber,
      expiryDate,
      manufacturer: values.manufacturer || 'Dược phẩm Việt Nam',
      country: values.country || 'Việt Nam',
      dosageForm: values.dosageForm || 'Viên nén',
      status: 'InStock',
      defaultDosage: values.defaultDosage || 'Theo chỉ định của bác sĩ',
      requiresPrescription: values.requiresPrescription ?? true,
    };

    const nextCatalog = [newDrug, ...drugCatalog];
    setDrugCatalog(nextCatalog);

    setIsAddDrugModalOpen(false);
    addDrugForm.resetFields();
    showSuccessAlert('Thêm thuốc thành công!', `Thuốc ${newDrug.name} (${newDrug.code}) đã được nhập vào danh mục Dược viện.`);
  };

  // Thao tác: Cập nhật tồn kho (đồng bộ qua API /pharmacy/inventory/{drugCode})
  const handleUpdateStock = async (values: any) => {
    if (!permissions.canManagePharmacyInventory || !editingDrug) return;

    const nextQty = Number(values.stockQuantity);
    const nextMin = Number(values.minStock);

    try {
      await api.put(`/pharmacy/inventory/${encodeURIComponent(editingDrug.code)}`, {
        drugCode: editingDrug.code,
        name: editingDrug.name,
        stockQuantity: nextQty,
        minThreshold: nextMin,
        unitPrice: editingDrug.unitPrice,
        lotNumber: editingDrug.batchNumber,
        expiryDate: editingDrug.expiryDate,
        isBhytCovered: editingDrug.bhytCoveredRate > 0,
        bhytCoveredRate: editingDrug.bhytCoveredRate > 0 ? editingDrug.bhytCoveredRate / 100 : 0,
      });
      await fetchPharmacyData();
    } catch (err: any) {
      if (err?.response) {
        showToast(err.response?.data?.message || 'Không thể cập nhật tồn kho trên máy chủ.', 'error');
        return;
      }
    }

    const updated = drugCatalog.map((d) => {
      if (d.id === editingDrug.id) {
        return {
          ...d,
          stockQuantity: nextQty,
          minStock: nextMin,
          status: (nextQty === 0 ? 'OutOfStock' : nextQty <= nextMin ? 'LowStock' : 'InStock') as any,
        };
      }
      return d;
    });

    setDrugCatalog(updated);

    setIsStockModalOpen(false);
    showToast(`Đã cập nhật tồn kho cho thuốc ${editingDrug.name}: ${nextQty} ${editingDrug.unit}`, 'success');
  };

  // In đơn thuốc (mở bản xem trước #printable-prescription trước khi gọi window.print để tránh in trang trắng)
  const handlePrintPrescription = (record: PrescriptionDispenseItem) => {
    setSelectedPrescription(record);
    if (!isDetailModalOpen) {
      setIsDetailModalOpen(true);
      setTimeout(() => window.print(), 260);
    } else {
      window.print();
    }
  };

  return (
    <div style={{ padding: '0 4px', maxWidth: 1600, margin: '0 auto' }}>
      {/* Header Banner & Phân quyền */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
          borderRadius: 16,
          padding: '20px 24px',
          color: '#ffffff',
          marginBottom: 20,
          boxShadow: '0 10px 30px rgba(2, 132, 199, 0.2)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
            <MedicineBoxOutlined style={{ fontSize: 28 }} />
            <Title level={3} style={{ color: '#ffffff', margin: 0, fontWeight: 700 }}>
              Dược &amp; Nhà Thuốc {HOSPITAL_CONFIG.shortName}
            </Title>
            <Tag color="cyan" style={{ fontSize: 13, padding: '2px 10px', borderRadius: 12, fontWeight: 600 }}>
              Kho Dược GPP Chuẩn
            </Tag>
          </div>
          <Paragraph style={{ color: '#e0f2fe', margin: 0, fontSize: 14 }}>
            Hệ thống Cấp phát thuốc theo đơn điện tử liên thông, Quản lý kho dược phẩm, Kiểm tra tương tác thuốc & Cảnh báo an toàn người bệnh.
          </Paragraph>
        </div>

        {/* Thẻ hiển thị Vai trò hiện tại & Quyền hạn */}
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.15)',
            backdropFilter: 'blur(8px)',
            borderRadius: 12,
            padding: '10px 16px',
            border: '1px solid rgba(255, 255, 255, 0.3)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <SafetyCertificateOutlined style={{ color: '#38bdf8', fontSize: 16 }} />
            <Text style={{ color: '#ffffff', fontWeight: 600, fontSize: 13 }}>Vai trò đang đăng nhập:</Text>
            <Tag color={permissions.isAdmin ? 'gold' : permissions.isPharmacy ? 'green' : 'blue'} style={{ fontWeight: 700, margin: 0 }}>
              {permissions.roleNameVN}
            </Tag>
          </div>
          <Text style={{ color: '#e0f2fe', fontSize: 12 }}>
            {permissions.canDispenseMedicine ? (
              <span style={{ color: '#a7f3d0' }}>
                <CheckCircleOutlined /> Có toàn quyền Cấp phát thuốc & Quản lý kho dược
              </span>
            ) : (
              <span style={{ color: '#fef08a' }}>
                <LockOutlined /> Chế độ Xem danh mục (Không có quyền Cấp phát trực tiếp)
              </span>
            )}
          </Text>
        </div>
      </div>

      {/* Thông báo phân quyền nếu không phải Dược sĩ / Admin */}
      {!permissions.canDispenseMedicine && (
        <Alert
          message={
            <span>
              <strong>Thông báo phân quyền nghiệp vụ y tế:</strong> Bạn đang truy cập Nhà thuốc dưới vai trò{' '}
              <Tag color="blue">{permissions.roleNameVN}</Tag>. Chức năng <strong>Xác nhận cấp phát thuốc</strong> và{' '}
              <strong>Nhập kho/Chỉnh sửa số lượng</strong> được khóa an toàn, chỉ dành riêng cho{' '}
              <strong>Dược sĩ Nhà thuốc (Pharmacy)</strong>.
            </span>
          }
          type="info"
          showIcon
          icon={<LockOutlined />}
          style={{ marginBottom: 18, borderRadius: 10, border: '1px solid #bae6fd' }}
        />
      )}

      {/* Thẻ Thống kê nhanh */}
      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={24} sm={12} md={6}>
          <Card
            bordered={false}
            style={{
              borderRadius: 14,
              boxShadow: '0 4px 20px rgba(2, 132, 199, 0.08)',
              border: '1px solid #bae6fd',
            }}
          >
            <Statistic
              title={<Text style={{ color: '#64748b', fontSize: 13, fontWeight: 600 }}>TỔNG TOA THUỐC HÔM NAY</Text>}
              value={stats.totalPrescriptions}
              suffix="đơn"
              valueStyle={{ color: '#0284c7', fontWeight: 700 }}
              prefix={<MedicineBoxOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card
            bordered={false}
            style={{
              borderRadius: 14,
              boxShadow: '0 4px 20px rgba(2, 132, 199, 0.08)',
              border: '1px solid #fef08a',
              background: '#fefce8',
            }}
          >
            <Statistic
              title={<Text style={{ color: '#854d0e', fontSize: 13, fontWeight: 600 }}>CHỜ CẤP PHÁT THUỐC</Text>}
              value={stats.pending}
              suffix="đơn"
              valueStyle={{ color: '#ca8a04', fontWeight: 700 }}
              prefix={<ThunderboltOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card
            bordered={false}
            style={{
              borderRadius: 14,
              boxShadow: '0 4px 20px rgba(2, 132, 199, 0.08)',
              border: '1px solid #bbf7d0',
              background: '#f0fdf4',
            }}
          >
            <Statistic
              title={<Text style={{ color: '#166534', fontSize: 13, fontWeight: 600 }}>ĐÃ HOÀN TẤT CẤP PHÁT</Text>}
              value={stats.dispensed}
              suffix="đơn"
              valueStyle={{ color: '#16a34a', fontWeight: 700 }}
              prefix={<CheckCircleOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card
            bordered={false}
            style={{
              borderRadius: 14,
              boxShadow: '0 4px 20px rgba(2, 132, 199, 0.08)',
              border: stats.lowStockCount > 0 ? '1px solid #fecaca' : '1px solid #bae6fd',
              background: stats.lowStockCount > 0 ? '#fff1f2' : '#ffffff',
            }}
          >
            <Statistic
              title={<Text style={{ color: stats.lowStockCount > 0 ? '#9f1239' : '#64748b', fontSize: 13, fontWeight: 600 }}>CẢNH BÁO TỒN KHO THẤP</Text>}
              value={stats.lowStockCount}
              suffix="loại thuốc"
              valueStyle={{ color: stats.lowStockCount > 0 ? '#e11d48' : '#0284c7', fontWeight: 700 }}
              prefix={<WarningOutlined />}
            />
          </Card>
        </Col>
      </Row>

      {/* Tabs điều hướng Nghiệp vụ Nhà thuốc */}
      <Card
        bordered={false}
        style={{
          borderRadius: 16,
          boxShadow: '0 10px 30px rgba(2, 132, 199, 0.08)',
          border: '1px solid #bae6fd',
        }}
      >
        <Tabs
          activeKey={activeTab}
          onChange={(k: any) => setActiveTab(k)}
          size="large"
          items={[
            {
              key: 'dispensing',
              label: (
                <span style={{ fontWeight: 600, fontSize: 15 }}>
                  <MedicineBoxOutlined /> Cấp Phát Thuốc Theo Đơn ({stats.pending} chờ)
                </span>
              ),
              children: (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <Title level={4} style={{ margin: 0, color: '#0369a1' }}>
                        Danh Sách Đơn Thuốc Lâm Sàng Chờ Cấp Phát
                      </Title>
                      <Text type="secondary">Toa thuốc điện tử được ký duyệt liên thông trực tiếp từ Phòng khám Bác sĩ.</Text>
                    </div>

                    <Space>
                      <Button
                        icon={<SyncOutlined spin={loadingPrescriptions} />}
                        onClick={() => {
                          fetchPharmacyData();
                          showToast('Đang đồng bộ danh sách đơn thuốc thực tế từ CSDL Bệnh viện.', 'info');
                        }}
                      >
                        Làm mới
                      </Button>
                    </Space>
                  </div>

                  <Table
                    rowKey="id"
                    dataSource={prescriptions}
                    loading={loadingPrescriptions}
                    scroll={{ x: 'max-content' }}
                    pagination={{ pageSize: 8, showTotal: (t) => `Tổng cộng ${t} đơn thuốc` }}
                    bordered
                    columns={[
                      {
                        title: 'Mã Toa',
                        dataIndex: 'prescriptionCode',
                        key: 'prescriptionCode',
                        width: 140,
                        render: (text) => <strong style={{ color: '#0284c7' }}>{text}</strong>,
                      },
                      {
                        title: 'Bệnh Nhân',
                        key: 'patient',
                        render: (_, record) => (
                          <div>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{record.patientName}</div>
                            <Text type="secondary" style={{ fontSize: 12 }}>
                              {record.patientCode} • {record.patientGender}, {record.patientAge} tuổi
                            </Text>
                          </div>
                        ),
                      },
                      {
                        title: 'Bác Sĩ Kê Đơn & Khoa',
                        key: 'doctor',
                        render: (_, record) => (
                          <div>
                            <div style={{ fontWeight: 500 }}>{record.doctorName}</div>
                            <Tag color="geekblue" style={{ fontSize: 11, borderRadius: 6, margin: 0 }}>
                              {record.department}
                            </Tag>
                          </div>
                        ),
                      },
                      {
                        title: 'Chẩn Đoán (ICD-10)',
                        dataIndex: 'diagnosis',
                        key: 'diagnosis',
                        render: (text, record) => (
                          <div>
                            <div style={{ fontSize: 13 }}>{text}</div>
                            <Tag color="cyan" style={{ fontSize: 11, borderRadius: 6, margin: 0 }}>
                              Mã ICD: {record.icd10}
                            </Tag>
                          </div>
                        ),
                      },
                      {
                        title: 'Chi Phí Thuốc',
                        key: 'amount',
                        width: 170,
                        render: (_, record) => (
                          <div>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{formatCurrency(record.totalAmount)}</div>
                            <div style={{ fontSize: 11, color: '#16a34a' }}>BHYT: -{formatCurrency(record.bhytSupport)}</div>
                            <div style={{ fontSize: 11, color: '#e11d48', fontWeight: 600 }}>
                              Người bệnh trả: {formatCurrency(record.copayAmount)}
                            </div>
                          </div>
                        ),
                      },
                      {
                        title: 'Trạng Thái',
                        dataIndex: 'status',
                        key: 'status',
                        width: 170,
                        align: 'center',
                        render: (status: string, record: PrescriptionDispenseItem) => (
                          <Space direction="vertical" size={4} align="center">
                            {status === 'Đã cấp phát' ? (
                              <Tag color="success" style={{ fontWeight: 600, borderRadius: 10, margin: 0 }}>Đã Cấp Phát</Tag>
                            ) : status === 'Chờ cấp phát' ? (
                              <Tag color="warning" style={{ fontWeight: 600, borderRadius: 10, margin: 0 }}>Chờ Cấp Thuốc</Tag>
                            ) : (
                              <Tag color="default" style={{ margin: 0 }}>{status}</Tag>
                            )}
                            {record.paymentStatus === 'Unpaid' ? (
                              <Tag color="error" style={{ fontSize: 11, margin: 0 }}>
                                Chưa nộp tiền {record.billingCode ? `(${record.billingCode})` : ''}
                              </Tag>
                            ) : status === 'Chờ cấp phát' ? (
                              <Tag color="cyan" style={{ fontSize: 11, margin: 0 }}>
                                Đã thu phí / BHYT miễn
                              </Tag>
                            ) : null}
                          </Space>
                        ),
                      },
                      {
                        title: 'Thao Tác Nghiệp Vụ',
                        key: 'action',
                        width: 200,
                        align: 'center',
                        render: (_, record) => (
                          <Space size="small">
                            <Tooltip title="Xem chi tiết danh sách thuốc & Liều lượng">
                              <Button
                                size="small"
                                icon={<EyeOutlined />}
                                onClick={() => {
                                  setSelectedPrescription(record);
                                  setIsDetailModalOpen(true);
                                }}
                              >
                                Xem
                              </Button>
                            </Tooltip>

                            {/* Nút Cấp phát thuốc - Khóa nếu không phải Dược sĩ hoặc đơn chưa thanh toán */}
                            {record.status === 'Chờ cấp phát' ? (
                              <RbacButton
                                allowed={permissions.canDispenseMedicine}
                                extraDisabled={record.paymentStatus === 'Unpaid'}
                                lockTooltip={permissions.getLockTooltip('canDispenseMedicine')}
                                allowedTooltip={
                                  record.paymentStatus === 'Unpaid'
                                    ? `Chưa thể cấp phát: Chờ thanh toán hóa đơn ${record.billingCode || 'thuốc'} tại Quầy Thu Ngân`
                                    : 'Xác nhận cấp phát thuốc cho người bệnh'
                                }
                                size="small"
                                type="primary"
                                icon={<CheckCircleOutlined />}
                                onClick={() => handleDispense(record)}
                                allowedStyle={{
                                  backgroundColor: record.paymentStatus === 'Unpaid' ? '#94a3b8' : '#0284c7',
                                  borderColor: record.paymentStatus === 'Unpaid' ? '#94a3b8' : '#0284c7',
                                }}
                              >
                                Cấp Phát
                              </RbacButton>
                            ) : (
                              <Tooltip title="In Phiếu Cấp Phát / Toa Thuốc">
                                <Button size="small" icon={<PrinterOutlined />} onClick={() => handlePrintPrescription(record)}>
                                  In Phiếu
                                </Button>
                              </Tooltip>
                            )}
                          </Space>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: 'catalog',
              label: (
                <span style={{ fontWeight: 600, fontSize: 15 }}>
                  <InboxOutlined /> Kho Dược & Danh Mục Thuốc ({drugCatalog.length} mặt hàng)
                </span>
              ),
              children: (
                <div>
                  {/* Thanh tìm kiếm & Bộ lọc kho Dược */}
                  <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
                    <Col xs={24} sm={10} md={8}>
                      <Input
                        placeholder="Tìm theo tên thuốc, hoạt chất, mã thuốc, hãng SX..."
                        prefix={<SearchOutlined style={{ color: '#0284c7' }} />}
                        value={searchDrugText}
                        onChange={(e) => setSearchDrugText(e.target.value)}
                        allowClear
                        size="middle"
                      />
                    </Col>
                    <Col xs={24} sm={7} md={6}>
                      <Select
                        value={selectedCategory}
                        onChange={setSelectedCategory}
                        style={{ width: '100%' }}
                        size="middle"
                      >
                        {['Tất cả nhóm thuốc', ...Array.from(new Set(drugCatalog.map((d) => d.category)))].map((cat) => (
                          <Option key={cat} value={cat}>
                            {cat}
                          </Option>
                        ))}
                      </Select>
                    </Col>
                    <Col xs={24} sm={7} md={5}>
                      <Select
                        value={selectedStockFilter}
                        onChange={setSelectedStockFilter}
                        style={{ width: '100%' }}
                        size="middle"
                      >
                        <Option value="all">Tất cả tình trạng kho</Option>
                        <Option value="instock">Còn hàng dồi dào</Option>
                        <Option value="lowstock">Cảnh báo sắp hết</Option>
                        <Option value="outofstock">Tạm hết hàng</Option>
                      </Select>
                    </Col>
                    <Col xs={24} md={5} style={{ textAlign: 'right' }}>
                      <RbacButton
                        allowed={permissions.canManagePharmacyInventory}
                        lockTooltip={permissions.getLockTooltip('canManagePharmacyInventory')}
                        allowedTooltip="Nhập mặt hàng thuốc mới vào kho"
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={() => setIsAddDrugModalOpen(true)}
                        allowedStyle={{
                          backgroundColor: '#0284c7',
                          borderColor: '#0284c7',
                        }}
                      >
                        Nhập Thuốc Mới
                      </RbacButton>
                    </Col>
                  </Row>

                  {/* Bảng Danh mục thuốc đầy đủ */}
                  <Table
                    rowKey="id"
                    dataSource={filteredDrugs}
                    scroll={{ x: 'max-content' }}
                    pagination={{ pageSize: 10, showTotal: (t) => `Hiển thị ${t} / ${drugCatalog.length} loại thuốc` }}
                    bordered
                    columns={[
                      {
                        title: 'Mã Thuốc',
                        dataIndex: 'code',
                        key: 'code',
                        width: 110,
                        render: (code) => <Tag color="blue" style={{ fontWeight: 600 }}>{code}</Tag>,
                      },
                      {
                        title: 'Tên Biệt Dược & Hoạt Chất',
                        key: 'name',
                        render: (_, record) => (
                          <div>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{record.name}</div>
                            <Text type="secondary" style={{ fontSize: 12 }}>
                              Hoạt chất: {record.activeIngredient}
                            </Text>
                            <div>
                              <Tag color="cyan" style={{ fontSize: 11, borderRadius: 6, margin: '2px 0 0 0' }}>
                                {record.category}
                              </Tag>
                              <span style={{ fontSize: 11, color: '#64748b', marginLeft: 8 }}>
                                Dạng: {record.dosageForm}
                              </span>
                            </div>
                          </div>
                        ),
                      },
                      {
                        title: 'ĐVT',
                        dataIndex: 'unit',
                        key: 'unit',
                        width: 80,
                        align: 'center',
                      },
                      {
                        title: 'Đơn Giá (VND)',
                        key: 'price',
                        width: 140,
                        render: (_, record) => (
                          <div>
                            <div style={{ fontWeight: 600, color: '#0284c7' }}>{formatCurrency(record.unitPrice)}</div>
                            {record.bhytCoveredRate > 0 ? (
                              <Text style={{ fontSize: 11, color: '#16a34a' }}>BHYT {record.bhytCoveredRate}%</Text>
                            ) : (
                              <Text style={{ fontSize: 11, color: '#94a3b8' }}>Thu phí 100%</Text>
                            )}
                          </div>
                        ),
                      },
                      {
                        title: 'Tồn Kho Hiện Tại',
                        key: 'stock',
                        width: 160,
                        render: (_, record) => {
                          const isLow = record.stockQuantity <= record.minStock;
                          const isOut = record.stockQuantity === 0;
                          return (
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 14, color: isOut ? '#e11d48' : isLow ? '#d97706' : '#16a34a' }}>
                                {record.stockQuantity.toLocaleString()} {record.unit}
                              </div>
                              <Text type="secondary" style={{ fontSize: 11 }}>
                                Định mức tối thiểu: {record.minStock} {record.unit}
                              </Text>
                            </div>
                          );
                        },
                      },
                      {
                        title: 'Lô SX & Hạn Dùng',
                        key: 'batch',
                        width: 150,
                        render: (_, record) => (
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 500 }}>{record.batchNumber}</div>
                            <div style={{ fontSize: 11, color: '#64748b' }}>HSD: {record.expiryDate}</div>
                            <div style={{ fontSize: 11, color: '#94a3b8' }}>{record.manufacturer}</div>
                          </div>
                        ),
                      },
                      {
                        title: 'Tình Trạng',
                        key: 'status',
                        width: 130,
                        align: 'center',
                        render: (_, record) => {
                          if (record.stockQuantity === 0) return <Tag color="error">Hết hàng</Tag>;
                          if (record.stockQuantity <= record.minStock) return <Tag color="warning">Sắp hết</Tag>;
                          return <Tag color="success">Sẵn sàng</Tag>;
                        },
                      },
                      {
                        title: 'Quản Lý Kho',
                        key: 'action',
                        width: 110,
                        align: 'center',
                        render: (_, record) => (
                          <RbacButton
                            allowed={permissions.canManagePharmacyInventory}
                            lockTooltip={permissions.getLockTooltip('canManagePharmacyInventory')}
                            allowedTooltip="Điều chỉnh số lượng thực tế trong kho"
                            size="small"
                            onClick={() => {
                              setEditingDrug(record);
                              stockForm.setFieldsValue({
                                stockQuantity: record.stockQuantity,
                                minStock: record.minStock,
                              });
                              setIsStockModalOpen(true);
                            }}
                          >
                            Chỉnh Kho
                          </RbacButton>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: 'interactions',
              label: (
                <span style={{ fontWeight: 600, fontSize: 15 }}>
                  <AlertOutlined /> Tra Cứu Tương Tác Dược & Dị Ứng
                </span>
              ),
              children: (
                <div style={{ maxWidth: 900, margin: '0 auto', padding: '12px 0' }}>
                  <Alert
                    message="Hệ thống Kiểm thử An toàn Dược lâm sàng (Clinical Drug Interaction Checker)"
                    description="Công cụ hỗ trợ Bác sĩ và Dược sĩ kiểm tra tương tác chéo giữa các thuốc, chống chỉ định và liều an toàn trước khi cấp phát cho bệnh nhân."
                    type="warning"
                    showIcon
                    style={{ marginBottom: 20, borderRadius: 12 }}
                  />

                  <Card
                    title="Kiểm Tra Tương Tác Giữa 2 Loại Thuốc"
                    style={{ borderRadius: 12, border: '1px solid #bae6fd' }}
                  >
                    <Row gutter={16}>
                      <Col span={12}>
                        <Form.Item label="Chọn Thuốc thứ nhất:">
                          <Select
                            value={selectedDrug1}
                            onChange={(val) => {
                              setSelectedDrug1(val);
                              void handleCheckDrugInteraction(val, selectedDrug2);
                            }}
                            style={{ width: '100%' }}
                            showSearch
                            optionFilterProp="children"
                          >
                            {drugCatalog.map((d) => (
                              <Option key={d.code} value={d.code}>
                                {d.name} ({d.activeIngredient})
                              </Option>
                            ))}
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col span={12}>
                        <Form.Item label="Chọn Thuốc thứ hai:">
                          <Select
                            value={selectedDrug2}
                            onChange={(val) => {
                              setSelectedDrug2(val);
                              void handleCheckDrugInteraction(selectedDrug1, val);
                            }}
                            style={{ width: '100%' }}
                            showSearch
                            optionFilterProp="children"
                          >
                            {drugCatalog.map((d) => (
                              <Option key={d.code} value={d.code}>
                                {d.name} ({d.activeIngredient})
                              </Option>
                            ))}
                          </Select>
                        </Form.Item>
                      </Col>
                    </Row>

                    <div style={{ marginBottom: 12 }}>
                      <Button
                        type="primary"
                        icon={<ThunderboltOutlined />}
                        loading={interactionChecking}
                        onClick={() => void handleCheckDrugInteraction(selectedDrug1, selectedDrug2)}
                        style={{ backgroundColor: '#0284c7', borderColor: '#0284c7' }}
                      >
                        Phân Tích Tương Tác Dược Lâm Sàng (AI)
                      </Button>
                    </div>

                    <Divider />

                    {/* Kết quả phân tích tương tác */}
                    <div style={{ background: '#f8fafc', padding: 16, borderRadius: 10, border: '1px solid #e2e8f0' }}>
                      <Title level={5} style={{ color: '#0f172a', marginBottom: 8 }}>
                        Kết Quả Phân Tích Dược Lâm Sàng:
                      </Title>
                      {interactionWarnings.length > 0 ? (
                        <div>
                          <Tag color="error">Mức độ: Phát hiện {interactionWarnings.length} cảnh báo tương tác / thận trọng</Tag>
                          <ul style={{ marginTop: 10, paddingLeft: 18, color: '#991b1b', fontWeight: 500 }}>
                            {interactionWarnings.map((w, idx) => (
                              <li key={idx} style={{ marginBottom: 4 }}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      ) : selectedDrug1 === selectedDrug2 ? (
                        <div>
                          <Tag color="warning">Cảnh báo: Trùng hoạt chất / Hai lựa chọn giống nhau</Tag>
                          <p style={{ marginTop: 8, color: '#92400e' }}>
                            Hai thuốc đang chọn có cùng mã thuốc. Tránh kê trùng gây quá liều hoạt chất cho người bệnh.
                          </p>
                        </div>
                      ) : (
                        <div>
                          <Tag color="green">Mức độ: Chưa ghi nhận tương tác đối kháng nghiêm trọng</Tag>
                          <p style={{ marginTop: 8, color: '#334155' }}>
                            Hệ thống Dược lâm sàng AI chưa ghi nhận tương tác chống chỉ định giữa cặp thuốc đã chọn. Luôn đối chiếu thêm tiền sử dị ứng và chức năng gan/thận trên hồ sơ EMR trước khi cấp phát.
                          </p>
                        </div>
                      )}
                    </div>
                  </Card>
                </div>
              ),
            },
          ]}
        />
      </Card>

      {/* Modal Chi tiết đơn thuốc */}
      <Modal
        open={isDetailModalOpen}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <MedicineBoxOutlined style={{ color: '#0284c7', fontSize: 20 }} />
            <span>Chi Tiết Toa Thuốc #{selectedPrescription?.prescriptionCode}</span>
          </div>
        }
        onCancel={() => setIsDetailModalOpen(false)}
        footer={[
          <Button key="close" onClick={() => setIsDetailModalOpen(false)}>
            Đóng
          </Button>,
          <Button
            key="print"
            icon={<PrinterOutlined />}
            onClick={() => selectedPrescription && handlePrintPrescription(selectedPrescription)}
          >
            In Toa Thuốc
          </Button>,
          selectedPrescription?.status === 'Chờ cấp phát' && (
            <RbacButton
              key="dispense"
              allowed={permissions.canDispenseMedicine}
              extraDisabled={selectedPrescription?.paymentStatus === 'Unpaid'}
              lockTooltip={permissions.getLockTooltip('canDispenseMedicine')}
              allowedTooltip={
                selectedPrescription?.paymentStatus === 'Unpaid'
                  ? `Chưa thể cấp phát: Chờ thanh toán hóa đơn ${selectedPrescription?.billingCode || 'thuốc'}`
                  : 'Xác nhận cấp phát toa thuốc'
              }
              type="primary"
              icon={<CheckCircleOutlined />}
              onClick={() => selectedPrescription && handleDispense(selectedPrescription)}
              allowedStyle={{
                backgroundColor: selectedPrescription?.paymentStatus === 'Unpaid' ? '#94a3b8' : '#0284c7',
                borderColor: selectedPrescription?.paymentStatus === 'Unpaid' ? '#94a3b8' : '#0284c7',
              }}
            >
              Xác Nhận Cấp Phát
            </RbacButton>
          ),
        ]}
        width={750}
        centered
      >
        {selectedPrescription && (
          <div id="printable-prescription" style={{ background: '#ffffff', color: '#0f172a', padding: 12, borderRadius: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #0284c7', paddingBottom: 8, marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: '#0369a1' }}>
                  {HOSPITAL_CONFIG.upperName} - KHOA DƯỢC
                </div>
                <div style={{ fontSize: 11, color: '#64748b' }}>
                  {HOSPITAL_CONFIG.address} • Hotline: {HOSPITAL_CONFIG.deskPhone}
                </div>
              </div>
              <div style={{ textAlign: 'right', fontSize: 11 }}>
                <div>Mã toa: <strong style={{ fontFamily: 'monospace', color: '#0284c7' }}>{selectedPrescription.prescriptionCode}</strong></div>
                <div>Ngày kê: <strong>{selectedPrescription.createdAt}</strong></div>
              </div>
            </div>
            <Descriptions bordered size="small" column={2} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Bệnh nhân">
                <strong>{selectedPrescription.patientName}</strong> ({selectedPrescription.patientCode})
              </Descriptions.Item>
              <Descriptions.Item label="Tuổi / Giới tính">
                {selectedPrescription.patientAge} tuổi • {selectedPrescription.patientGender}
              </Descriptions.Item>
              <Descriptions.Item label="Bác sĩ kê đơn">
                {selectedPrescription.doctorName}
              </Descriptions.Item>
              <Descriptions.Item label="Chuyên khoa">
                {selectedPrescription.department}
              </Descriptions.Item>
              <Descriptions.Item label="Chẩn đoán lâm sàng" span={2}>
                {selectedPrescription.diagnosis} (ICD-10: <strong>{selectedPrescription.icd10}</strong>)
              </Descriptions.Item>
              <Descriptions.Item label="Thời gian tạo">
                {selectedPrescription.createdAt}
              </Descriptions.Item>
              <Descriptions.Item label="Trạng thái">
                <Tag color={selectedPrescription.status === 'Đã cấp phát' ? 'success' : 'warning'}>
                  {selectedPrescription.status}
                </Tag>
              </Descriptions.Item>
            </Descriptions>

            <Title level={5} style={{ color: '#0369a1', marginBottom: 8 }}>
              Danh Sách Thuốc Kê Trong Toa:
            </Title>
            <Table
              dataSource={selectedPrescription.medicines}
              rowKey={(r, idx) => `${r.drugCode}-${r.drugName}-${idx ?? 0}`}
              pagination={false}
              scroll={{ x: 'max-content' }}
              size="small"
              bordered
              columns={[
                {
                  title: 'Tên Thuốc & Biệt Dược',
                  dataIndex: 'drugName',
                  key: 'drugName',
                  render: (text) => <strong>{text}</strong>,
                },
                {
                  title: 'ĐVT',
                  dataIndex: 'unit',
                  key: 'unit',
                  width: 70,
                  align: 'center',
                },
                {
                  title: 'Số Lượng',
                  dataIndex: 'quantity',
                  key: 'quantity',
                  width: 90,
                  align: 'center',
                  render: (qty, r) => <span style={{ fontWeight: 700, color: '#0284c7' }}>{qty} {r.unit}</span>,
                },
                {
                  title: 'Đơn Giá',
                  dataIndex: 'unitPrice',
                  key: 'unitPrice',
                  width: 100,
                  render: (p) => formatCurrency(p),
                },
                {
                  title: 'Hướng Dẫn Sử Dụng & Liều Dùng',
                  dataIndex: 'dosage',
                  key: 'dosage',
                },
              ]}
            />

            <div
              style={{
                marginTop: 16,
                padding: 12,
                background: '#f0f9ff',
                borderRadius: 8,
                border: '1px solid #bae6fd',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <Text type="secondary">Ghi chú dược:</Text> <span>{selectedPrescription.note || 'Không có ghi chú'}</span>
              </div>
              <div style={{ textAlign: 'right' }}>
                <Text style={{ fontSize: 13 }}>Tổng tiền: </Text>
                <strong style={{ fontSize: 16, color: '#0284c7' }}>{formatCurrency(selectedPrescription.totalAmount)}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 18, fontSize: 12, textAlign: 'center' }}>
              <div style={{ width: '44%' }}>
                <strong>DƯỢC SĨ CẤP PHÁT</strong>
                <div style={{ marginTop: 22, color: '#0369a1' }}>
                  {selectedPrescription.dispensedBy || `Quầy Dược ${HOSPITAL_CONFIG.shortName}`}
                </div>
              </div>
              <div style={{ width: '44%' }}>
                <strong>BÁC SĨ KÊ ĐƠN</strong>
                <div style={{ marginTop: 22, color: '#0369a1' }}>{selectedPrescription.doctorName}</div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Thêm Thuốc Mới */}
      <Modal
        open={isAddDrugModalOpen}
        title="Nhập Dược Phẩm Mới Vào Kho Thuốc Bệnh Viện"
        onCancel={() => setIsAddDrugModalOpen(false)}
        onOk={() => addDrugForm.submit()}
        okText="Lưu Thuốc Mới"
        cancelText="Hủy bỏ"
        width={680}
      >
        <Form form={addDrugForm} layout="vertical" onFinish={handleAddNewDrug}>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="code" label="Mã Thuốc" rules={[{ required: true, message: 'Nhập mã thuốc' }]}>
                <Input placeholder="VD: AUG-1G" />
              </Form.Item>
            </Col>
            <Col span={16}>
              <Form.Item name="name" label="Tên Biệt Dược" rules={[{ required: true, message: 'Nhập tên biệt dược' }]}>
                <Input placeholder="VD: Augmentin 1g" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={14}>
              <Form.Item name="activeIngredient" label="Hoạt Chất & Hàm Lượng" rules={[{ required: true, message: 'Nhập hoạt chất' }]}>
                <Input placeholder="VD: Amoxicillin 875mg + Acid Clavulanic 125mg" />
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item name="category" label="Nhóm Thuốc Lâm Sàng" initialValue="Kháng sinh & Kháng khuẩn">
                <Select>
                  {['Kháng sinh Beta-lactam', 'Kháng sinh Cephalosporin', 'Kháng sinh Macrolide', 'Kháng sinh Quinolon', 'Giảm đau - Hạ sốt', 'Cơ xương khớp - NSAID', 'Tim mạch - Huyết áp', 'Nội tiết - Đái tháo đường', 'Tiêu hóa - Giảm acid PPI', 'Hô hấp - Long đờm', 'Chống dị ứng', 'Nhãn khoa', 'Da liễu - Kháng sinh tại chỗ', 'Vitamin & Hỗ trợ (Ngoài DM BHYT)'].map((cat) => (
                    <Option key={cat} value={cat}>
                      {cat}
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={6}>
              <Form.Item name="unit" label="Đơn Vị Tính" initialValue="Viên">
                <Select>
                  <Option value="Viên">Viên</Option>
                  <Option value="Hộp">Hộp</Option>
                  <Option value="Chai">Chai</Option>
                  <Option value="Lọ">Lọ</Option>
                  <Option value="Gói">Gói</Option>
                  <Option value="Ống">Ống</Option>
                  <Option value="Bút">Bút tiêm</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={9}>
              <Form.Item name="unitPrice" label="Đơn Giá Viện Phí (VND)" rules={[{ required: true, message: 'Nhập đơn giá' }]}>
                <InputNumber style={{ width: '100%' }} min={100} step={500} placeholder="18500" />
              </Form.Item>
            </Col>
            <Col span={9}>
              <Form.Item name="stockQuantity" label="Số Lượng Nhập Ban Đầu" initialValue={500}>
                <InputNumber style={{ width: '100%' }} min={0} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="manufacturer" label="Nhà Sản Xuất" initialValue="Dược Hậu Giang (DHG)">
                <Input placeholder="VD: GlaxoSmithKline (GSK)" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="defaultDosage" label="Liều Dùng Tiêu Chuẩn" initialValue="Theo chỉ định của bác sĩ">
                <Input placeholder="VD: Sáng 1 viên, Tối 1 viên sau ăn" />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      {/* Modal Chỉnh Sửa Tồn Kho */}
      <Modal
        open={isStockModalOpen}
        title={`Điều Chỉnh Tồn Kho: ${editingDrug?.name}`}
        onCancel={() => setIsStockModalOpen(false)}
        onOk={() => stockForm.submit()}
        okText="Cập Nhật Tồn Kho"
        cancelText="Hủy"
        width={450}
      >
        <Form form={stockForm} layout="vertical" onFinish={handleUpdateStock}>
          <Form.Item
            name="stockQuantity"
            label={`Số lượng tồn kho thực tế (${editingDrug?.unit})`}
            rules={[{ required: true, message: 'Nhập số lượng tồn kho' }]}
          >
            <InputNumber style={{ width: '100%' }} min={0} />
          </Form.Item>
          <Form.Item
            name="minStock"
            label={`Định mức cảnh báo tồn kho tối thiểu (${editingDrug?.unit})`}
            rules={[{ required: true, message: 'Nhập định mức' }]}
          >
            <InputNumber style={{ width: '100%' }} min={0} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default PharmacyPage;
