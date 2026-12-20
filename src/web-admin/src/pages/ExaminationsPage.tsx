import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { geminiService, ICD10SuggestionItem } from '../services/geminiService';
import { QRCodeSVG } from 'qrcode.react';
import '../styles/prescriptionPrint.css';
import {
  Card,
  Form,
  Input,
  Button,
  Row,
  Col,
  Typography,
  Space,
  Divider,
  Table,
  Tag,
  Alert,
  Badge,
  Modal,
  Select,
  InputNumber,
  Tabs,
  Drawer,
  Tooltip,
  Radio,
} from 'antd';
import {
  SaveOutlined,
  RobotOutlined,
  PlusOutlined,
  DeleteOutlined,
  MedicineBoxOutlined,
  FileTextOutlined,
  SearchOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  HeartOutlined,
  SoundOutlined,
  ExperimentOutlined,
  HistoryOutlined,
  CopyOutlined,
  CheckCircleOutlined,
  SyncOutlined,
  QrcodeOutlined,
  CalendarOutlined,
  CloudUploadOutlined,
  GlobalOutlined,
  LockOutlined,
  EditOutlined,
} from '@ant-design/icons';
import { useThemeStore } from '../store/useThemeStore';
import { useAuthStore } from '../store/useAuthStore';
import { usePermissions } from '../hooks/usePermissions';
import { RbacButton } from '../components/RbacButton';
import api from '../services/api';
import { HOSPITAL_CONFIG } from '../config/hospitalConfig';
import {
  examinationService,
  ExaminationItem,
  PrescriptionDetailItem,
  ServiceOrderItem,
  SecondaryDiagnosisItem,
} from '../services/examinationService';
import { patientService, Patient } from '../services/patientService';
import { queueService } from '../services/queueService';
import { appointmentService } from '../services/appointmentService';
import { signalrService } from '../services/signalrService';
import { showSuccessAlert, showToast, showErrorAlert } from '../utils/sweetAlert';
import { speakVietnamese } from '../utils/vietnameseSpeaker';

const { Text } = Typography;
const { TextArea } = Input;
const { Option, OptGroup } = Select;

// ==========================================
// DANH MỤC THUỐC CHUẨN DƯỢC ĐIỂN BỘ Y TẾ
// ==========================================
interface DrugCatalogItem {
  code: string;
  name: string;
  activeIngredient: string;
  category: string;
  unit: string;
  unitPrice: number;
  defaultDosage: string;
}

const STANDARD_DRUG_CATALOG: DrugCatalogItem[] = [
  // 1. Kháng sinh & Kháng khuẩn
  { code: 'AUG-1G', name: 'Augmentin 1g (Amoxicillin/Clavulanate)', activeIngredient: 'Amoxicillin 875mg + Acid Clavulanic 125mg', category: 'Kháng sinh & Kháng khuẩn', unit: 'Viên', unitPrice: 18500, defaultDosage: 'Sáng 1 viên, Tối 1 viên sau ăn no (cách 12 giờ)' },
  { code: 'AMOX-500', name: 'Amoxicillin 500mg (Mekophar)', activeIngredient: 'Amoxicillin trihydrat 500mg', category: 'Kháng sinh & Kháng khuẩn', unit: 'Viên', unitPrice: 2500, defaultDosage: 'Ngày 3 lần, mỗi lần 1 viên sau ăn' },
  { code: 'CFX-200', name: 'Cefixim 200mg (Hasan)', activeIngredient: 'Cefixim trihydrat 200mg', category: 'Kháng sinh & Kháng khuẩn', unit: 'Viên', unitPrice: 12000, defaultDosage: 'Ngày 2 lần, mỗi lần 1 viên sau ăn' },
  { code: 'ZINNAT-500', name: 'Zinnat 500mg (Cefuroxime Axetil)', activeIngredient: 'Cefuroxime axetil 500mg', category: 'Kháng sinh & Kháng khuẩn', unit: 'Viên', unitPrice: 26000, defaultDosage: 'Sáng 1 viên, Tối 1 viên sau ăn' },
  { code: 'AZI-500', name: 'Azithromycin 500mg (Zithromax)', activeIngredient: 'Azithromycin 500mg', category: 'Kháng sinh & Kháng khuẩn', unit: 'Viên', unitPrice: 22000, defaultDosage: 'Uống 1 lần/ngày, 1 viên trước ăn 1h hoặc sau ăn 2h' },
  { code: 'CLARI-500', name: 'Klacid 500mg (Clarithromycin)', activeIngredient: 'Clarithromycin 500mg', category: 'Kháng sinh & Kháng khuẩn', unit: 'Viên', unitPrice: 28500, defaultDosage: 'Sáng 1 viên, Tối 1 viên sau ăn no' },
  { code: 'CIPRO-500', name: 'Ciprofloxacin 500mg (Ciprobay)', activeIngredient: 'Ciprofloxacin HCl 500mg', category: 'Kháng sinh & Kháng khuẩn', unit: 'Viên', unitPrice: 8500, defaultDosage: 'Sáng 1 viên, Tối 1 viên sau ăn no' },
  { code: 'LEVO-500', name: 'Tavanic 500mg (Levofloxacin)', activeIngredient: 'Levofloxacin hemihydrat 500mg', category: 'Kháng sinh & Kháng khuẩn', unit: 'Viên', unitPrice: 38000, defaultDosage: 'Uống 1 viên/ngày sau bữa ăn' },
  { code: 'METRO-250', name: 'Flagyl 250mg (Metronidazole)', activeIngredient: 'Metronidazole 250mg', category: 'Kháng sinh & Kháng khuẩn', unit: 'Viên', unitPrice: 1800, defaultDosage: 'Ngày 3 lần, mỗi lần 1 viên sau ăn' },
  { code: 'DOXY-100', name: 'Doxycycline 100mg', activeIngredient: 'Doxycycline hyclate 100mg', category: 'Kháng sinh & Kháng khuẩn', unit: 'Viên', unitPrice: 2200, defaultDosage: 'Ngày 2 lần, mỗi lần 1 viên sau ăn' },
  { code: 'SPIR-1.5', name: 'Rovamycine 1.5M IU (Spiramycin)', activeIngredient: 'Spiramycin 1.500.000 IU', category: 'Kháng sinh & Kháng khuẩn', unit: 'Viên', unitPrice: 9500, defaultDosage: 'Sáng 1 viên, Tối 1 viên sau ăn' },

  // 2. Giảm đau - Hạ sốt - Kháng viêm NSAID
  { code: 'PARA-500', name: 'Paracetamol 500mg (Panadol/Hasan)', activeIngredient: 'Paracetamol 500mg', category: 'Giảm đau & Hạ sốt', unit: 'Viên', unitPrice: 1500, defaultDosage: 'Sáng 1v, Tối 1v sau ăn (uống cách nhau 4-6h khi sốt >= 38.5°C)' },
  { code: 'HAPA-650', name: 'Hapacol 650mg (Paracetamol)', activeIngredient: 'Paracetamol 650mg', category: 'Giảm đau & Hạ sốt', unit: 'Viên', unitPrice: 2200, defaultDosage: 'Uống 1 viên khi sốt hoặc đau đầu, cách nhau 4-6 giờ' },
  { code: 'EFFER-500', name: 'Efferalgan 500mg (Viên sủi)', activeIngredient: 'Paracetamol 500mg', category: 'Giảm đau & Hạ sốt', unit: 'Viên', unitPrice: 3500, defaultDosage: 'Hòa tan 1 viên trong 150ml nước sôi để nguội, uống khi sốt' },
  { code: 'EFFER-COD', name: 'Efferalgan Codeine (Paracetamol/Codein)', activeIngredient: 'Paracetamol 500mg + Codein phosphat 30mg', category: 'Giảm đau & Hạ sốt', unit: 'Viên', unitPrice: 7500, defaultDosage: 'Hòa tan 1 viên uống khi đau nhiều, tối đa 3 viên/ngày' },
  { code: 'IBU-400', name: 'Ibuprofen 400mg (Brufen)', activeIngredient: 'Ibuprofen 400mg', category: 'Kháng viêm NSAID', unit: 'Viên', unitPrice: 2800, defaultDosage: 'Ngày 2 lần, mỗi lần 1 viên sau ăn no' },
  { code: 'MELOX-7.5', name: 'Meloxicam 7.5mg (Mobic)', activeIngredient: 'Meloxicam 7.5mg', category: 'Kháng viêm NSAID', unit: 'Viên', unitPrice: 6500, defaultDosage: 'Uống 1 viên vào buổi sáng sau ăn no' },
  { code: 'MELOX-15', name: 'Meloxicam 15mg (Kháng viêm khớp)', activeIngredient: 'Meloxicam 15mg', category: 'Kháng viêm NSAID', unit: 'Viên', unitPrice: 9500, defaultDosage: 'Uống 1 viên sau ăn sáng mỗi ngày' },
  { code: 'CELE-200', name: 'Celebrex 200mg (Celecoxib)', activeIngredient: 'Celecoxib 200mg', category: 'Kháng viêm NSAID', unit: 'Viên', unitPrice: 22500, defaultDosage: 'Sáng 1 viên sau ăn no' },
  { code: 'DICLO-50', name: 'Voltaren 50mg (Diclofenac)', activeIngredient: 'Diclofenac sodium 50mg', category: 'Kháng viêm NSAID', unit: 'Viên', unitPrice: 4500, defaultDosage: 'Ngày 2 lần, mỗi lần 1 viên sau ăn no' },
  { code: 'ALPHA-CHY', name: 'Alpha Chymotrypsine 4.2mg (Choay)', activeIngredient: 'Chymotrypsine 4200 IU', category: 'Kháng viêm chống phù nề', unit: 'Viên', unitPrice: 3000, defaultDosage: 'Ngậm dưới lưỡi 2 viên/lần, ngày 2 lần' },
  { code: 'ULTRA-37.5', name: 'Ultracet (Tramadol 37.5mg + Paracetamol 325mg)', activeIngredient: 'Tramadol HCl 37.5mg + Paracetamol 325mg', category: 'Giảm đau & Hạ sốt', unit: 'Viên', unitPrice: 8500, defaultDosage: 'Sáng 1 viên, Chiều 1 viên khi đau nhiều' },

  // 3. Tim mạch & Huyết áp & Chống đông
  { code: 'AMLO-5', name: 'Amlodipine 5mg (Amlor)', activeIngredient: 'Amlodipine besylate 5mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 4200, defaultDosage: 'Sáng 1 viên sau ăn' },
  { code: 'AMLO-10', name: 'Amlodipine 10mg (Amlor)', activeIngredient: 'Amlodipine besylate 10mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 7200, defaultDosage: 'Sáng 1 viên sau ăn sáng' },
  { code: 'LOSAR-50', name: 'Losartan Potassium 50mg (Cozaar)', activeIngredient: 'Losartan potassium 50mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 7000, defaultDosage: 'Sáng 1 viên sau ăn cố định giờ mỗi ngày' },
  { code: 'TELMI-40', name: 'Micardis 40mg (Telmisartan)', activeIngredient: 'Telmisartan 40mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 11500, defaultDosage: 'Sáng 1 viên sau ăn sáng' },
  { code: 'CONCOR-2.5', name: 'Concor 2.5mg (Bisoprolol)', activeIngredient: 'Bisoprolol fumarate 2.5mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 5500, defaultDosage: 'Sáng 1 viên trước ăn sáng' },
  { code: 'CONCOR-5', name: 'Concor 5mg (Bisoprolol)', activeIngredient: 'Bisoprolol fumarate 5mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 8500, defaultDosage: 'Sáng 1 viên trước ăn sáng' },
  { code: 'CAPTO-25', name: 'Captopril 25mg (Hạ áp khẩn)', activeIngredient: 'Captopril 25mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 1500, defaultDosage: 'Ngậm dưới lưỡi 1/2 viên khi huyết áp >= 160 mmHg' },
  { code: 'ATOR-10', name: 'Atorvastatin 10mg (Lipitor)', activeIngredient: 'Atorvastatin calcium 10mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 8500, defaultDosage: 'Tối 1 viên trước khi đi ngủ' },
  { code: 'ATOR-20', name: 'Atorvastatin 20mg (Lipitor)', activeIngredient: 'Atorvastatin calcium 20mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 12500, defaultDosage: 'Tối 1 viên trước khi đi ngủ' },
  { code: 'ROSU-10', name: 'Crestor 10mg (Rosuvastatin)', activeIngredient: 'Rosuvastatin calcium 10mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 18000, defaultDosage: 'Tối 1 viên trước khi đi ngủ' },
  { code: 'PLAVIX-75', name: 'Plavix 75mg (Clopidogrel)', activeIngredient: 'Clopidogrel bisulfate 75mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 22000, defaultDosage: 'Uống 1 viên vào buổi sáng sau ăn' },
  { code: 'ASPIRIN-81', name: 'Aspirin 81mg (Cardio)', activeIngredient: 'Acid acetylsalicylic 81mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 1200, defaultDosage: 'Trưa 1 viên sau ăn no' },
  { code: 'NITRO-0.5', name: 'Nitromint 0.5mg (Nitroglycerin)', activeIngredient: 'Nitroglycerin 0.5mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 3500, defaultDosage: 'Ngậm dưới lưỡi 1 viên khi có cơn đau thắt ngực' },
  { code: 'FURO-40', name: 'Lasix 40mg (Furosemid lợi tiểu)', activeIngredient: 'Furosemid 40mg', category: 'Tim mạch & Huyết áp', unit: 'Viên', unitPrice: 2000, defaultDosage: 'Sáng 1 viên sau ăn sáng' },

  // 4. Dạ dày & Tiêu hóa
  { code: 'ESOM-40', name: 'Esomeprazole 40mg (Nexium Mups)', activeIngredient: 'Esomeprazole magnesium 40mg', category: 'Dạ dày & Tiêu hóa', unit: 'Viên', unitPrice: 24000, defaultDosage: 'Sáng 1 viên trước ăn sáng 30 - 60 phút' },
  { code: 'ESOM-20', name: 'Esomeprazole 20mg (Nexium)', activeIngredient: 'Esomeprazole magnesium 20mg', category: 'Dạ dày & Tiêu hóa', unit: 'Viên', unitPrice: 15500, defaultDosage: 'Sáng 1 viên trước ăn sáng 30 phút' },
  { code: 'OME-20', name: 'Omeprazole 20mg', activeIngredient: 'Omeprazole 20mg', category: 'Dạ dày & Tiêu hóa', unit: 'Viên', unitPrice: 3500, defaultDosage: 'Sáng 1 viên trước ăn 30 phút' },
  { code: 'PANTO-40', name: 'Pantoprazole 40mg (Pantoloc)', activeIngredient: 'Pantoprazole sodium 40mg', category: 'Dạ dày & Tiêu hóa', unit: 'Viên', unitPrice: 19500, defaultDosage: 'Sáng 1 viên trước ăn sáng 30 - 60 phút' },
  { code: 'PHOS-GEL', name: 'Phosphalugel (Thuốc dạ dày chữ P)', activeIngredient: 'Aluminium phosphate 20%', category: 'Dạ dày & Tiêu hóa', unit: 'Gói', unitPrice: 5500, defaultDosage: 'Uống 1 gói khi đau hoặc sau ăn 1-2 giờ' },
  { code: 'GAVIS-GEL', name: 'Gaviscon Dual Action (Gói 10ml)', activeIngredient: 'Sodium alginate + Sodium bicarbonate', category: 'Dạ dày & Tiêu hóa', unit: 'Gói', unitPrice: 8500, defaultDosage: 'Uống 1 gói sau mỗi bữa ăn và trước khi đi ngủ' },
  { code: 'MOTIL-10', name: 'Motilium-M 10mg (Domperidone)', activeIngredient: 'Domperidone maleate 10mg', category: 'Dạ dày & Tiêu hóa', unit: 'Viên', unitPrice: 3800, defaultDosage: 'Uống 1 viên trước mỗi bữa ăn 15-30 phút' },
  { code: 'BERBER-100', name: 'Berberin Clorhydrat 100mg', activeIngredient: 'Berberin clorhydrat 100mg', category: 'Dạ dày & Tiêu hóa', unit: 'Viên', unitPrice: 1200, defaultDosage: 'Ngày 2 lần, mỗi lần 2 viên sau ăn' },
  { code: 'SMECTA-3G', name: 'Smecta 3g (Diosmectite trị tiêu chảy)', activeIngredient: 'Diosmectite 3g', category: 'Dạ dày & Tiêu hóa', unit: 'Gói', unitPrice: 4200, defaultDosage: 'Ngày 3 lần, mỗi lần 1 gói pha với 50ml nước ấm' },
  { code: 'ENTERO-5ML', name: 'Enterogermina (Men vi sinh ống)', activeIngredient: 'Bacillus clausii 2 tỷ bào tử/5ml', category: 'Dạ dày & Tiêu hóa', unit: 'Ống', unitPrice: 9000, defaultDosage: 'Uống 1 ống x 2 lần/ngày sau bữa ăn' },
  { code: 'SPASFON-80', name: 'Spasfon 80mg (Chống co thắt dạ dày, ruột)', activeIngredient: 'Phloroglucinol 80mg', category: 'Dạ dày & Tiêu hóa', unit: 'Viên', unitPrice: 3500, defaultDosage: 'Ngày uống 2-3 lần, mỗi lần 1 viên khi có cơn đau co thắt' },

  // 5. Đái tháo đường & Nội tiết
  { code: 'MET-500', name: 'Glucophage 500mg (Metformin)', activeIngredient: 'Metformin hydrochloride 500mg', category: 'Đái tháo đường', unit: 'Viên', unitPrice: 2500, defaultDosage: 'Ngày 2 lần, mỗi lần 1 viên ngay sau bữa ăn sáng và tối' },
  { code: 'MET-850', name: 'Metformin 850mg (Glucophage)', activeIngredient: 'Metformin hydrochloride 850mg', category: 'Đái tháo đường', unit: 'Viên', unitPrice: 3500, defaultDosage: 'Uống 1 viên trong hoặc ngay sau bữa ăn' },
  { code: 'GLIC-30', name: 'Diamicron MR 30mg (Gliclazide)', activeIngredient: 'Gliclazide phóng thích biến đổi 30mg', category: 'Đái tháo đường', unit: 'Viên', unitPrice: 4800, defaultDosage: 'Sáng 1 viên trước bữa ăn sáng' },
  { code: 'GLIC-60', name: 'Diamicron MR 60mg (Gliclazide)', activeIngredient: 'Gliclazide phóng thích biến đổi 60mg', category: 'Đái tháo đường', unit: 'Viên', unitPrice: 8200, defaultDosage: 'Sáng 1 viên trước bữa ăn sáng' },
  { code: 'GLIME-2', name: 'Amaryl 2mg (Glimepiride)', activeIngredient: 'Glimepiride 2mg', category: 'Đái tháo đường', unit: 'Viên', unitPrice: 6500, defaultDosage: 'Uống 1 viên vào bữa ăn sáng đầu tiên trong ngày' },
  { code: 'JANU-50', name: 'Januvia 50mg (Sitagliptin)', activeIngredient: 'Sitagliptin phosphate 50mg', category: 'Đái tháo đường', unit: 'Viên', unitPrice: 19500, defaultDosage: 'Uống 1 viên/ngày bất kỳ thời điểm nào' },
  { code: 'FORXI-10', name: 'Forxiga 10mg (Dapagliflozin)', activeIngredient: 'Dapagliflozin propanediol 10mg', category: 'Đái tháo đường', unit: 'Viên', unitPrice: 28500, defaultDosage: 'Uống 1 viên/ngày vào buổi sáng' },
  { code: 'LANTUS-SOLO', name: 'Bút tiêm Lantus SoloStar 100 IU/ml', activeIngredient: 'Insulin glargine 100 IU/ml (3ml)', category: 'Đái tháo đường', unit: 'Bút', unitPrice: 280000, defaultDosage: 'Tiêm dưới da 1 lần/ngày cố định giờ mỗi tối' },

  // 6. Hô hấp, Ho & Dị ứng
  { code: 'FEXO-180', name: 'Telfast HD 180mg (Fexofenadine)', activeIngredient: 'Fexofenadine HCl 180mg', category: 'Kháng Histamin & Dị ứng', unit: 'Viên', unitPrice: 14500, defaultDosage: 'Tối 1 viên sau ăn' },
  { code: 'FEXO-60', name: 'Telfast 60mg (Fexofenadine)', activeIngredient: 'Fexofenadine HCl 60mg', category: 'Kháng Histamin & Dị ứng', unit: 'Viên', unitPrice: 8500, defaultDosage: 'Sáng 1 viên, Chiều 1 viên sau ăn' },
  { code: 'CETI-10', name: 'Zyrtec 10mg (Cetirizine)', activeIngredient: 'Cetirizine dihydrochloride 10mg', category: 'Kháng Histamin & Dị ứng', unit: 'Viên', unitPrice: 6200, defaultDosage: 'Tối 1 viên trước khi đi ngủ' },
  { code: 'DESLO-5', name: 'Aerius 5mg (Desloratadine)', activeIngredient: 'Desloratadine 5mg', category: 'Kháng Histamin & Dị ứng', unit: 'Viên', unitPrice: 9500, defaultDosage: 'Uống 1 viên vào buổi tối' },
  { code: 'LORA-10', name: 'Claritin 10mg (Loratadine)', activeIngredient: 'Loratadine 10mg', category: 'Kháng Histamin & Dị ứng', unit: 'Viên', unitPrice: 7500, defaultDosage: 'Uống 1 viên mỗi ngày sau ăn' },
  { code: 'ACETYL-200', name: 'Acemuc 200mg (Acetylcysteine long đờm)', activeIngredient: 'Acetylcysteine 200mg', category: 'Hô hấp & Long đờm', unit: 'Gói', unitPrice: 3200, defaultDosage: 'Ngày 3 lần, mỗi lần 1 gói pha nước uống' },
  { code: 'BROM-8', name: 'Bisolvon 8mg (Bromhexin)', activeIngredient: 'Bromhexin HCl 8mg', category: 'Hô hấp & Long đờm', unit: 'Viên', unitPrice: 1800, defaultDosage: 'Ngày 3 lần, mỗi lần 1 viên sau ăn' },
  { code: 'TERPIN-COD', name: 'Terpin Codein (Giảm ho khan)', activeIngredient: 'Terpin hydrat 100mg + Codein 10mg', category: 'Hô hấp & Long đờm', unit: 'Viên', unitPrice: 2500, defaultDosage: 'Ngày uống 2-3 lần, mỗi lần 1 viên sau ăn' },
  { code: 'VENTOLIN-100', name: 'Ventolin Inhaler 100mcg (Salbutamol xịt)', activeIngredient: 'Salbutamol 100mcg/nhát xịt (200 liều)', category: 'Hô hấp & Long đờm', unit: 'Chai', unitPrice: 95000, defaultDosage: 'Xịt hít 1-2 nhát khi khó thở hoặc lên cơn hen' },
  { code: 'SYMBICORT', name: 'Symbicort Turbuhaler 160/4.5mcg', activeIngredient: 'Budesonide 160mcg + Formoterol 4.5mcg', category: 'Hô hấp & Long đờm', unit: 'Ống', unitPrice: 420000, defaultDosage: 'Hít 1 nhát x 2 lần/ngày vào buổi sáng và tối, súc miệng sau hít' },

  // 7. Cơ xương khớp & Bổ thần kinh
  { code: 'GLUCO-500', name: 'Glucosamine Sulfate 500mg', activeIngredient: 'Glucosamine sulfate 500mg', category: 'Cơ xương khớp & Thần kinh', unit: 'Viên', unitPrice: 4500, defaultDosage: 'Sáng 1 viên, Chiều 1 viên sau ăn' },
  { code: 'GINKGO-80', name: 'Tanakan 80mg (Ginkgo Biloba)', activeIngredient: 'Cao lá bạch quả Ginkgo Biloba 80mg', category: 'Cơ xương khớp & Thần kinh', unit: 'Viên', unitPrice: 6500, defaultDosage: 'Sáng 1 viên, Chiều 1 viên sau ăn' },
  { code: 'PIRA-800', name: 'Nootropil 800mg (Piracetam tuần hoàn não)', activeIngredient: 'Piracetam 800mg', category: 'Cơ xương khớp & Thần kinh', unit: 'Viên', unitPrice: 5000, defaultDosage: 'Sáng 1 viên, Trưa 1 viên sau ăn' },
  { code: 'GABA-300', name: 'Neurontin 300mg (Gabapentin đau dây thần kinh)', activeIngredient: 'Gabapentin 300mg', category: 'Cơ xương khớp & Thần kinh', unit: 'Viên', unitPrice: 12500, defaultDosage: 'Tối 1 viên trước khi đi ngủ' },
  { code: 'MYONAL-50', name: 'Myonal 50mg (Eperisone giãn cơ)', activeIngredient: 'Eperisone HCl 50mg', category: 'Cơ xương khớp & Thần kinh', unit: 'Viên', unitPrice: 4200, defaultDosage: 'Ngày 3 lần, mỗi lần 1 viên sau ăn' },
  { code: 'DIAZ-5', name: 'Seduxen 5mg (Diazepam an thần)', activeIngredient: 'Diazepam 5mg', category: 'Cơ xương khớp & Thần kinh', unit: 'Viên', unitPrice: 2000, defaultDosage: 'Uống 1/2 đến 1 viên vào buổi tối trước khi ngủ' },
  { code: 'COLCHI-1', name: 'Colchicine 1mg (Điều trị Gout cấp)', activeIngredient: 'Colchicine 1mg', category: 'Cơ xương khớp & Thần kinh', unit: 'Viên', unitPrice: 3500, defaultDosage: 'Ngày 1: uống 1 viên buổi tối; Ngày 2-3: uống 1/2 viên' },

  // 8. Vitamin, Khoáng chất & Dịch truyền
  { code: 'VIT-3B', name: 'Vitamin 3B (B1 + B6 + B12)', activeIngredient: 'Thiamin, Pyridoxin, Cyanocobalamin', category: 'Vitamin & Khoáng chất', unit: 'Viên', unitPrice: 2000, defaultDosage: 'Sáng 1 viên, Trưa 1 viên sau ăn' },
  { code: 'VIT-C-500', name: 'Vitamin C 500mg', activeIngredient: 'Acid ascorbic 500mg', category: 'Vitamin & Khoáng chất', unit: 'Viên', unitPrice: 1200, defaultDosage: 'Sáng 1 viên sau ăn sáng (uống nhiều nước)' },
  { code: 'FUMA-B9', name: 'Fumafer B9 (Sắt + Acid Folic bổ máu)', activeIngredient: 'Sắt fumarat 200mg + Acid folic 1mg', category: 'Vitamin & Khoáng chất', unit: 'Viên', unitPrice: 3200, defaultDosage: 'Sáng 1 viên sau ăn 1 giờ' },
  { code: 'CALCI-CORB', name: 'Canxi Corbiere 10ml (Ống uống)', activeIngredient: 'Calcium glucoheptonate 1.1g + Vitamin C + PP', category: 'Vitamin & Khoáng chất', unit: 'Ống', unitPrice: 8500, defaultDosage: 'Sáng 1 ống uống sau ăn sáng' },
  { code: 'ZINC-10', name: 'Farzincol 10mg (Kẽm Zinc)', activeIngredient: 'Kẽm gluconat 70mg (tương đương Kẽm 10mg)', category: 'Vitamin & Khoáng chất', unit: 'Viên', unitPrice: 2200, defaultDosage: 'Uống 1 viên sau ăn trưa' },
  { code: 'ORESOL-245', name: 'Oresol 245 (Bù nước & Điện giải)', activeIngredient: 'Glucose, Natri clorid, Kali clorid, Natri citrat', category: 'Vitamin & Khoáng chất', unit: 'Gói', unitPrice: 4000, defaultDosage: 'Pha 1 gói vào đúng 200ml nước nguội, uống rải rác trong ngày' },
  { code: 'TOBRA-DEX', name: 'Tobradex 5ml (Nhỏ mắt kháng viêm)', activeIngredient: 'Tobramycin 0.3% + Dexamethasone 0.1%', category: 'Nhãn khoa', unit: 'Lọ', unitPrice: 52000, defaultDosage: 'Nhỏ 1-2 giọt vào mắt đau, 4-6 lần/ngày' },
  { code: 'NACL-0.9', name: 'Natri Clorid 0.9% 10ml (Nhỏ mắt / Rửa mũi)', activeIngredient: 'Natri clorid 0.9%', category: 'Dung dịch & Hỗ trợ', unit: 'Lọ', unitPrice: 5000, defaultDosage: 'Nhỏ mắt/rửa mũi 3-4 lần/ngày' },
];

// ==========================================
// DANH MỤC DỊCH VỤ CẬN LÂM SÀNG (CLS) CHUẨN BỘ Y TẾ
// ==========================================
interface ParaclinicalCatalogItem {
  code: string;
  name: string;
  category: string;
  room: string;
  price: number;
  insurancePrice: number;
  sampleType: string;
}

const resolveIcd10Chapter = (rawCode?: string): { chapterCode: string; chapterName: string } => {
  const code = (rawCode || '').trim().toUpperCase();
  const lead = code[0];
  const num = parseInt(code.slice(1, 3), 10) || 0;
  if (lead === 'A' || lead === 'B') return { chapterCode: 'I', chapterName: 'Bệnh nhiễm trùng & ký sinh trùng' };
  if (lead === 'C' || (lead === 'D' && num <= 48)) return { chapterCode: 'II', chapterName: 'Khối u / Ung bướu' };
  if (lead === 'D') return { chapterCode: 'III', chapterName: 'Bệnh máu & cơ quan tạo máu' };
  if (lead === 'E') return { chapterCode: 'IV', chapterName: 'Bệnh nội tiết, dinh dưỡng & chuyển hóa' };
  if (lead === 'F') return { chapterCode: 'V', chapterName: 'Rối loạn tâm thần & hành vi' };
  if (lead === 'G') return { chapterCode: 'VI', chapterName: 'Bệnh hệ thần kinh' };
  if (lead === 'H' && num <= 59) return { chapterCode: 'VII', chapterName: 'Bệnh mắt & phần phụ' };
  if (lead === 'H') return { chapterCode: 'VIII', chapterName: 'Bệnh tai & xương chũm' };
  if (lead === 'I') return { chapterCode: 'IX', chapterName: 'Bệnh hệ tuần hoàn' };
  if (lead === 'J') return { chapterCode: 'X', chapterName: 'Bệnh hệ hô hấp' };
  if (lead === 'K') return { chapterCode: 'XI', chapterName: 'Bệnh hệ tiêu hóa' };
  if (lead === 'L') return { chapterCode: 'XII', chapterName: 'Bệnh da & mô dưới da' };
  if (lead === 'M') return { chapterCode: 'XIII', chapterName: 'Bệnh hệ cơ xương khớp' };
  if (lead === 'N') return { chapterCode: 'XIV', chapterName: 'Bệnh hệ tiết niệu - sinh dục' };
  if (lead === 'O') return { chapterCode: 'XV', chapterName: 'Thai nghén, sinh đẻ & hậu sản' };
  if (lead === 'P') return { chapterCode: 'XVI', chapterName: 'Bệnh lý thời kỳ chu sinh' };
  if (lead === 'Q') return { chapterCode: 'XVII', chapterName: 'Dị tật bẩm sinh' };
  if (lead === 'R') return { chapterCode: 'XVIII', chapterName: 'Triệu chứng & dấu hiệu lâm sàng' };
  if (lead === 'S' || lead === 'T') return { chapterCode: 'XIX', chapterName: 'Chấn thương & ngộ độc' };
  if (lead === 'V' || lead === 'W' || lead === 'X' || lead === 'Y') return { chapterCode: 'XX', chapterName: 'Nguyên nhân bên ngoài' };
  return { chapterCode: 'XXI', chapterName: 'Các yếu tố ảnh hưởng sức khỏe (ICD-10)' };
};

const STANDARD_PARACLINICAL_CATALOG: ParaclinicalCatalogItem[] = [
  // Xét nghiệm Huyết học & Miễn dịch
  { code: 'CBC-18', name: 'Tổng phân tích tế bào máu ngoại vi bằng laser (CBC 18 thông số)', category: 'Xét nghiệm Huyết học & Miễn dịch', room: 'P.105 - Khoa Xét Nghiệm', price: 110000, insurancePrice: 45000, sampleType: 'Máu tĩnh mạch (EDTA)' },
  { code: 'CRP-01', name: 'Định lượng CRP (Protein phản ứng C định lượng)', category: 'Xét nghiệm Huyết học & Miễn dịch', room: 'P.105 - Khoa Xét Nghiệm', price: 120000, insurancePrice: 52000, sampleType: 'Huyết thanh' },
  { code: 'BLOOD-GRP', name: 'Xác định nhóm máu hệ ABO và Rh(D)', category: 'Xét nghiệm Huyết học & Miễn dịch', room: 'P.105 - Khoa Xét Nghiệm', price: 75000, insurancePrice: 38000, sampleType: 'Máu toàn phần' },
  { code: 'COAG-01', name: 'Đông máu cơ bản (PT, APTT, Fibrinogen)', category: 'Xét nghiệm Huyết học & Miễn dịch', room: 'P.105 - Khoa Xét Nghiệm', price: 150000, insurancePrice: 70000, sampleType: 'Huyết tương Citrat' },
  { code: 'DENGUE-NS1', name: 'Test nhanh Kháng nguyên Dengue NS1 (Sốt xuất huyết)', category: 'Xét nghiệm Huyết học & Miễn dịch', room: 'P.105 - Khoa Xét Nghiệm', price: 180000, insurancePrice: 85000, sampleType: 'Huyết thanh' },
  { code: 'FLU-AB', name: 'Test nhanh Cúm A/B (Influenza A/B Antigen)', category: 'Xét nghiệm Huyết học & Miễn dịch', room: 'P.105 - Khoa Xét Nghiệm', price: 160000, insurancePrice: 75000, sampleType: 'Dịch tỵ hầu' },

  // Xét nghiệm Sinh hóa & Nước tiểu
  { code: 'GLU-01', name: 'Định lượng Glucose máu (Đường huyết lúc đói)', category: 'Xét nghiệm Sinh hóa & Nước tiểu', room: 'P.105 - Khoa Xét Nghiệm', price: 45000, insurancePrice: 22000, sampleType: 'Huyết thanh' },
  { code: 'HBA1C-01', name: 'Định lượng HbA1c bằng phương pháp sắc ký lỏng HPLC', category: 'Xét nghiệm Sinh hóa & Nước tiểu', room: 'P.105 - Khoa Xét Nghiệm', price: 160000, insurancePrice: 82000, sampleType: 'Máu toàn phần EDTA' },
  { code: 'LIVER-01', name: 'Đo hoạt độ Men gan AST (GOT) & ALT (GPT)', category: 'Xét nghiệm Sinh hóa & Nước tiểu', room: 'P.105 - Khoa Xét Nghiệm', price: 90000, insurancePrice: 42000, sampleType: 'Huyết thanh' },
  { code: 'KIDNEY-01', name: 'Định lượng Ure & Creatinine máu (Chức năng thận)', category: 'Xét nghiệm Sinh hóa & Nước tiểu', room: 'P.105 - Khoa Xét Nghiệm', price: 80000, insurancePrice: 38000, sampleType: 'Huyết thanh' },
  { code: 'LIPID-01', name: 'Bộ mỡ máu toàn phần (Cholesterol, Triglycerid, HDL-C, LDL-C)', category: 'Xét nghiệm Sinh hóa & Nước tiểu', room: 'P.105 - Khoa Xét Nghiệm', price: 180000, insurancePrice: 88000, sampleType: 'Huyết thanh' },
  { code: 'URIC-01', name: 'Định lượng Axit Uric máu (Tầm soát bệnh Gout)', category: 'Xét nghiệm Sinh hóa & Nước tiểu', room: 'P.105 - Khoa Xét Nghiệm', price: 50000, insurancePrice: 25000, sampleType: 'Huyết thanh' },
  { code: 'URINE-10', name: 'Tổng phân tích nước tiểu 10 thông số (Máy tự động)', category: 'Xét nghiệm Sinh hóa & Nước tiểu', room: 'P.105 - Khoa Xét Nghiệm', price: 55000, insurancePrice: 28000, sampleType: 'Nước tiểu tươi' },

  // Chẩn đoán hình ảnh
  { code: 'XQ-CHEST', name: 'Chụp X-quang Ngực thẳng kỹ thuật số (Tim phổi)', category: 'Chẩn đoán hình ảnh', room: 'P.110 - Phòng X-Quang', price: 150000, insurancePrice: 68000, sampleType: 'Phim số hóa DR' },
  { code: 'XQ-SPINE', name: 'Chụp X-quang Cột sống thắt lưng 2 tư thế (Thẳng/Nghiêng)', category: 'Chẩn đoán hình ảnh', room: 'P.110 - Phòng X-Quang', price: 180000, insurancePrice: 85000, sampleType: 'Phim số hóa DR' },
  { code: 'XQ-KNEE', name: 'Chụp X-quang Khớp gối thẳng/nghiêng', category: 'Chẩn đoán hình ảnh', room: 'P.110 - Phòng X-Quang', price: 160000, insurancePrice: 72000, sampleType: 'Phim số hóa DR' },
  { code: 'US-ABDOMEN', name: 'Siêu âm Ổ bụng tổng quát Doppler màu', category: 'Chẩn đoán hình ảnh', room: 'P.112 - Phòng Siêu Âm', price: 200000, insurancePrice: 95000, sampleType: 'Hình ảnh Doppler' },
  { code: 'US-THYROID', name: 'Siêu âm Tuyến giáp Doppler màu độ phân giải cao', category: 'Chẩn đoán hình ảnh', room: 'P.112 - Phòng Siêu Âm', price: 180000, insurancePrice: 85000, sampleType: 'Hình ảnh Doppler' },
  { code: 'US-HEART', name: 'Siêu âm Tim Doppler màu 4 buồng tim', category: 'Chẩn đoán hình ảnh', room: 'P.114 - Siêu Âm Tim Mạch', price: 350000, insurancePrice: 175000, sampleType: 'Hình ảnh Doppler màu' },
  { code: 'CT-BRAIN', name: 'Chụp Cắt lớp vi tính (CT-Scanner) Sọ não không cản quang', category: 'Chẩn đoán hình ảnh', room: 'P.118 - Phòng CT-Scanner', price: 950000, insurancePrice: 520000, sampleType: 'Dữ liệu DICOM đa lát cắt' },

  // Thăm dò chức năng & Nội soi
  { code: 'ECG-12', name: 'Ghi Điện tâm đồ (ECG 12 chuyển đạo chuẩn)', category: 'Thăm dò chức năng & Nội soi', room: 'P.106 - Thăm Dò Chức Năng', price: 75000, insurancePrice: 35000, sampleType: 'Bản ghi điện tim' },
  { code: 'ENDO-ENT', name: 'Nội soi Tai Mũi Họng bằng ống mềm độ phân giải cao', category: 'Thăm dò chức năng & Nội soi', room: 'P.204 - Khoa Tai Mũi Họng', price: 250000, insurancePrice: 120000, sampleType: 'Video nội soi' },
  { code: 'ENDO-GI', name: 'Nội soi Thực quản - Dạ dày - Tá tràng không đau (Tiền mê)', category: 'Thăm dò chức năng & Nội soi', room: 'P.212 - Trung Tâm Nội Soi', price: 850000, insurancePrice: 420000, sampleType: 'Hình ảnh HD + Sinh thiết' },
];

export interface ICD10OptionItem {
  code: string;
  name: string;
  chapterCode: string;
  chapterName: string;
  isChronic?: boolean;
}

const ICD10_CATALOG: ICD10OptionItem[] = [
  // Chương IX: Bệnh hệ tuần hoàn (I00 - I99)
  { code: 'I10', name: 'Tăng huyết áp vô căn (nguyên phát)', chapterCode: 'IX', chapterName: 'Bệnh hệ tuần hoàn', isChronic: true },
  { code: 'I20.9', name: 'Cơn đau thắt ngực, không đặc hiệu', chapterCode: 'IX', chapterName: 'Bệnh hệ tuần hoàn' },
  { code: 'I25.9', name: 'Bệnh tim thiếu máu cục bộ mạn tính', chapterCode: 'IX', chapterName: 'Bệnh hệ tuần hoàn', isChronic: true },
  { code: 'I50.9', name: 'Suy tim, không đặc hiệu', chapterCode: 'IX', chapterName: 'Bệnh hệ tuần hoàn', isChronic: true },
  { code: 'I63.9', name: 'Nhồi máu não, không xác định (Dự phòng đột quỵ)', chapterCode: 'IX', chapterName: 'Bệnh hệ tuần hoàn', isChronic: true },

  // Chương XI: Bệnh hệ tiêu hóa (K00 - K93)
  { code: 'K29.7', name: 'Viêm dạ dày, không đặc hiệu', chapterCode: 'XI', chapterName: 'Bệnh hệ tiêu hóa' },
  { code: 'K21.0', name: 'Bệnh trào ngược dạ dày - thực quản có viêm thực quản (GERD)', chapterCode: 'XI', chapterName: 'Bệnh hệ tiêu hóa' },
  { code: 'K25.9', name: 'Loét dạ dày, không xác định cấp tính hay mạn tính', chapterCode: 'XI', chapterName: 'Bệnh hệ tiêu hóa' },
  { code: 'K76.0', name: 'Gan thoái hóa mỡ (Gan nhiễm mỡ)', chapterCode: 'XI', chapterName: 'Bệnh hệ tiêu hóa', isChronic: true },
  { code: 'K80.2', name: 'Sỏi túi mật không kèm viêm túi mật', chapterCode: 'XI', chapterName: 'Bệnh hệ tiêu hóa' },

  // Chương X: Bệnh hệ hô hấp (J00 - J99)
  { code: 'J02.9', name: 'Viêm họng cấp tính, không đặc hiệu', chapterCode: 'X', chapterName: 'Bệnh hệ hô hấp' },
  { code: 'J03.9', name: 'Viêm amydal cấp tính, không đặc hiệu', chapterCode: 'X', chapterName: 'Bệnh hệ hô hấp' },
  { code: 'J06.9', name: 'Nhiễm trùng đường hô hấp trên cấp tính', chapterCode: 'X', chapterName: 'Bệnh hệ hô hấp' },
  { code: 'J20.9', name: 'Viêm phế quản cấp tính, không đặc hiệu', chapterCode: 'X', chapterName: 'Bệnh hệ hô hấp' },
  { code: 'J45.9', name: 'Hen phế quản (Suyễn), không đặc hiệu', chapterCode: 'X', chapterName: 'Bệnh hệ hô hấp', isChronic: true },
  { code: 'J44.9', name: 'Bệnh phổi tắc nghẽn mạn tính (COPD)', chapterCode: 'X', chapterName: 'Bệnh hệ hô hấp', isChronic: true },

  // Chương IV: Bệnh nội tiết, dinh dưỡng & chuyển hóa (E00 - E90)
  { code: 'E11.9', name: 'Đái tháo đường tuýp 2 không biến chứng', chapterCode: 'IV', chapterName: 'Bệnh nội tiết & chuyển hóa', isChronic: true },
  { code: 'E11.4', name: 'Đái tháo đường tuýp 2 có biến chứng thần kinh', chapterCode: 'IV', chapterName: 'Bệnh nội tiết & chuyển hóa', isChronic: true },
  { code: 'E78.0', name: 'Tăng cholesterol máu nguyên phát (Rối loạn lipid máu)', chapterCode: 'IV', chapterName: 'Bệnh nội tiết & chuyển hóa', isChronic: true },
  { code: 'E05.9', name: 'Nhiễm độc giáp (Cường giáp), không đặc hiệu', chapterCode: 'IV', chapterName: 'Bệnh nội tiết & chuyển hóa', isChronic: true },

  // Chương XIII: Bệnh hệ cơ xương khớp & mô liên kết (M00 - M99)
  { code: 'M17.9', name: 'Thoái hóa khớp gối, không đặc hiệu', chapterCode: 'XIII', chapterName: 'Bệnh hệ cơ xương khớp', isChronic: true },
  { code: 'M54.5', name: 'Đau thắt lưng (Lumbago with sciatica)', chapterCode: 'XIII', chapterName: 'Bệnh hệ cơ xương khớp' },
  { code: 'M10.9', name: 'Bệnh Gút (Gout), không đặc hiệu', chapterCode: 'XIII', chapterName: 'Bệnh hệ cơ xương khớp', isChronic: true },
  { code: 'M50.9', name: 'Bệnh lý đĩa đệm cột sống cổ, không đặc hiệu', chapterCode: 'XIII', chapterName: 'Bệnh hệ cơ xương khớp' },

  // Chương XIV: Bệnh hệ sinh dục - tiết niệu (N00 - N99)
  { code: 'N39.0', name: 'Nhiễm trùng đường tiết niệu, vị trí không xác định', chapterCode: 'XIV', chapterName: 'Bệnh hệ sinh dục - tiết niệu' },
  { code: 'N20.1', name: 'Sỏi niệu quản', chapterCode: 'XIV', chapterName: 'Bệnh hệ sinh dục - tiết niệu' },

  // Chương I: Bệnh nhiễm trùng & ký sinh trùng (A00 - B99)
  { code: 'A09.9', name: 'Viêm dạ dày ruột & đại tràng nhiễm trùng', chapterCode: 'I', chapterName: 'Bệnh nhiễm trùng' },
  { code: 'B18.2', name: 'Viêm gan virus C mạn tính', chapterCode: 'I', chapterName: 'Bệnh nhiễm trùng', isChronic: true },
  { code: 'B18.1', name: 'Viêm gan virus B mạn tính', chapterCode: 'I', chapterName: 'Bệnh nhiễm trùng', isChronic: true },

  // Chương XII: Bệnh da & mô dưới da (L00 - L99)
  { code: 'L20.9', name: 'Viêm da dị ứng (chàm/eczema), không đặc hiệu', chapterCode: 'XII', chapterName: 'Bệnh da & mô dưới da' },
  { code: 'L40.0', name: 'Vảy nến thông thường', chapterCode: 'XII', chapterName: 'Bệnh da & mô dưới da', isChronic: true },
];

export const ExaminationsPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isDarkMode } = useThemeStore();
  const { user } = useAuthStore();
  const permissions = usePermissions();

  const [loading, setLoading] = useState(false);
  const [examinations, setExaminations] = useState<ExaminationItem[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [queueList, setQueueList] = useState<any[]>([]); // Danh sách Hàng chờ
  const [drugCatalogItems, setDrugCatalogItems] = useState<DrugCatalogItem[]>(STANDARD_DRUG_CATALOG);
  const [serviceCatalogItems, setServiceCatalogItems] = useState<ParaclinicalCatalogItem[]>(STANDARD_PARACLINICAL_CATALOG);
  const [searchText, setSearchText] = useState('');
  const [isSoundOn, setIsSoundOn] = useState(signalrService.getSoundEnabled());

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  // AI Assist State
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<ICD10SuggestionItem[]>([]);

  // Detail View Drawer State
  const [selectedExam, setSelectedExam] = useState<ExaminationItem | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Print Prescription Modal State
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [examToPrint, setExamToPrint] = useState<ExaminationItem | null>(null);

  // Giấy Hẹn Tái Khám Modal State (Theo Lưu Đồ Sơ đồ 1 & 2: Lập giấy hẹn tái khám nếu cần)
  const [isAppointmentSlipModalOpen, setIsAppointmentSlipModalOpen] = useState(false);
  const [appointmentSlipData, setAppointmentSlipData] = useState<any | null>(null);

  // Drug Safety & Allergy Check State
  const [drugSafetyLoading, setDrugSafetyLoading] = useState(false);
  const [drugSafetyWarnings, setDrugSafetyWarnings] = useState<string[]>([]);

  // ERX National Prescription Sync State (Thông tư 26/2025/TT-BYT)
  const [syncingErxId, setSyncingErxId] = useState<string | null>(null);

  // Tái khám & Lịch sử Đợt Khám Trước
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [previousExam, setPreviousExam] = useState<ExaminationItem | null>(null);
  const [loadingPreviousExam, setLoadingPreviousExam] = useState<boolean>(false);

  // CLS Return / Re-enter queue state (Mắt xích 6: Quét QR quay lại đọc kết quả CLS)
  const [isClsReturnModalOpen, setIsClsReturnModalOpen] = useState(false);
  const [clsReturnInputCode, setClsReturnInputCode] = useState('');
  const [clsReturnSubmitting, setClsReturnSubmitting] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [isClsResultModalOpen, setIsClsResultModalOpen] = useState(false);
  const [clsTargetExam, setClsTargetExam] = useState<ExaminationItem | null>(null);
  const [clsDrafts, setClsDrafts] = useState<Array<{ id?: string; serviceName: string; serviceCategory?: string; status: string; result: string }>>([]);
  const [clsSaving, setClsSaving] = useState(false);
  const [examStatusFilter, setExamStatusFilter] = useState<'all' | 'pendingCls'>(() =>
    location.pathname === '/cls-pacs' ? 'pendingCls' : 'all'
  );
  const [clsFilterTab, setClsFilterTab] = useState<'all' | 'new' | 'cls'>(
    location.pathname === '/cls-pacs' ? 'cls' : 'all'
  );

  useEffect(() => {
    setClsFilterTab(location.pathname === '/cls-pacs' ? 'cls' : 'all');
    setExamStatusFilter(location.pathname === '/cls-pacs' ? 'pendingCls' : 'all');
  }, [location.pathname]);

  const filteredExaminations = useMemo(() => {
    if (examStatusFilter === 'pendingCls') {
      return examinations.filter(
        (e) =>
          e.status === 'Chờ kết quả CLS' ||
          (e.serviceOrderDetails &&
            e.serviceOrderDetails.some((s) => s.status !== 'Đã có kết quả' && s.status !== 'Hoàn thành'))
      );
    }
    return examinations;
  }, [examinations, examStatusFilter]);

  const {
    filteredQueueList,
    initialWaitingCount,
    clsWaitingCount,
  } = useMemo(() => {
    let initCount = 0;
    let clsCount = 0;
    const filtered: any[] = [];
    for (const q of queueList) {
      if (q.queueType === 'ParaclinicalResult') clsCount += 1;
      else initCount += 1;

      if (clsFilterTab === 'cls' && q.queueType === 'ParaclinicalResult') filtered.push(q);
      else if (clsFilterTab === 'new' && q.queueType !== 'ParaclinicalResult') filtered.push(q);
      else if (clsFilterTab === 'all') filtered.push(q);
    }
    return { filteredQueueList: filtered, initialWaitingCount: initCount, clsWaitingCount: clsCount };
  }, [queueList, clsFilterTab]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionDetailItem[]>([]);

  const [services, setServices] = useState<ServiceOrderItem[]>([]);

  // Vitals calculation
  const [weight, setWeight] = useState<number>(65);
  const [height, setHeight] = useState<number>(168);

  const calculateBmi = (w: number, h: number) => {
    if (h <= 0) return 0;
    const hm = h / 100;
    return Math.round((w / (hm * hm)) * 10) / 10;
  };

  const bmiValue = calculateBmi(weight, height);

  const handleSpeakCallQueue = (record: ExaminationItem) => {
    const textToSpeak = `Mời bệnh nhân ${record.patientName}, mã bệnh nhân ${record.patientCode}, vào phòng khám ${record.departmentName || 'Khoa Nội'}.`;

    showToast(`🔊 Đang phát thông báo loa: "${textToSpeak}"`, 'success');
    void speakVietnamese(textToSpeak, { chime: true, rate: 0.95 });
  };

  // Run AI Drug Safety & Allergy Audit with comprehensive clinical data
  const handleRunDrugSafetyCheck = async () => {
    if (prescriptions.length === 0) {
      showToast('Vui lòng kê ít nhất 1 loại thuốc trước khi rà soát!', 'warning');
      return;
    }

    setDrugSafetyLoading(true);
    try {
      const selectedPatientId = form.getFieldValue('patientId');
      const patient = patients.find((p) => p.id === selectedPatientId);

      const allergies: string[] = [];
      if (patient?.diUngThuoc) allergies.push(patient.diUngThuoc);
      if (
        patient?.tienSuBenh &&
        (patient.tienSuBenh.toLowerCase().includes('dị ứng') ||
          patient.tienSuBenh.toLowerCase().includes('allerg'))
      ) {
        allergies.push(patient.tienSuBenh);
      }

      const warnings = await geminiService.checkDrugSafety({
        prescriptions,
        allergies,
        medicalHistory: patient?.tienSuBenh,
        patientAge: patient?.tuoi,
        patientGender: patient?.gioiTinh,
        patientName: patient?.hoTen,
        patientCode: patient?.maBenhNhan,
      });
      setDrugSafetyWarnings(warnings);

      if (warnings.length === 0) {
        showSuccessAlert(
          'Đơn Thuốc An Toàn!',
          'Trợ lý Dược lâm sàng AI không phát hiện tương tác nguy hiểm hay dị ứng thuốc.'
        );
      } else {
        showToast(`Trợ lý AI phát hiện ${warnings.length} cảnh báo an toàn đơn thuốc!`, 'warning');
      }
    } catch {
      showErrorAlert('Lỗi rà soát', 'Không thể kết nối dịch vụ Trợ lý AI Y tế.');
    } finally {
      setDrugSafetyLoading(false);
    }
  };

  const fetchExaminations = useCallback(async () => {
    setLoading(true);
    try {
      const [examRes, patientRes, queueRes, invRes, svcRes] = await Promise.all([
        examinationService.getExaminations(searchText),
        patientService.getPatients('', 1, 100),
        queueService.getTodayQueue(),
        api.get('/pharmacy/inventory').catch(() => ({ data: [] })),
        api.get('/pharmacy/services').catch(() => ({ data: [] })),
      ]);
      setExaminations(examRes);
      setPatients(patientRes.items || []);
      setQueueList(queueRes.filter((q: any) => q.status === 'Waiting' || q.status === 'Calling'));
      if (Array.isArray(invRes.data) && invRes.data.length > 0) {
        setDrugCatalogItems(
          invRes.data.map((d: any) => ({
            code: String(d.drugCode || '').toUpperCase(),
            name: String(d.name || d.drugName || ''),
            activeIngredient: String(d.activeIngredient || ''),
            category: String(d.category || 'Khác'),
            unit: String(d.unit || 'Viên'),
            unitPrice: Number(d.unitPrice || 0),
            defaultDosage: String(d.standardDosage || 'Theo chỉ định của bác sĩ'),
          }))
        );
      }
      if (Array.isArray(svcRes.data) && svcRes.data.length > 0) {
        const clsServices = svcRes.data.filter((s: any) => s.category !== 'Khám chuyên khoa');
        if (clsServices.length > 0) {
          setServiceCatalogItems(
            clsServices.map((s: any) => ({
              code: String(s.serviceCode || ''),
              name: String(s.serviceName || '').replace(`${s.serviceCode} - `, ''),
              category: String(s.category || 'Cận lâm sàng'),
              room: String(s.executionRoom || s.departmentName || 'Phòng Cận Lâm Sàng'),
              price: Number(s.unitPrice || 0),
              insurancePrice: Number(s.bhytPrice || 0),
              sampleType: String(s.preparationNotes || 'Theo quy trình kỹ thuật'),
            }))
          );
        }
      }
    } catch {
      showErrorAlert('Lỗi tải dữ liệu', 'Không thể kết nối danh sách khám bệnh.');
    } finally {
      setLoading(false);
    }
  }, [searchText]);

  useEffect(() => {
    fetchExaminations();

    // ⚡ Lắng nghe WebSocket/SignalR thời gian thực:
    // Khi bệnh nhân bốc số từ Mobile App hoặc Tiếp tân cấp số, tự động phát chuông và cập nhật hàng chờ
    const unsubscribe = signalrService.subscribeQueueUpdates((data) => {
      console.log('⚡ [ExaminationsPage] Nhận tín hiệu SignalR hàng chờ mới:', data);
      fetchExaminations();
    });

    return () => {
      unsubscribe();
    };
  }, [fetchExaminations]);

  // Handle AI Consultation with Comprehensive Clinical Context (Symptoms + Vitals + History)
  const handleConsultAiICD10 = async () => {
    const subjective = form.getFieldValue('subjective');
    if (!subjective) {
      showToast('Vui lòng nhập triệu chứng lâm sàng trước khi tham khảo AI!', 'warning');
      return;
    }

    const selectedPatientId = form.getFieldValue('patientId');
    const patient = patients.find((p) => p.id === selectedPatientId);

    const vitals = {
      pulse: form.getFieldValue('pulseRate') || 78,
      temp: form.getFieldValue('temperature') || 37.0,
      bp: form.getFieldValue('bloodPressure') || '120/80',
      respiratoryRate: form.getFieldValue('respiratoryRate') || 18,
      weight: form.getFieldValue('weight') || weight,
      height: form.getFieldValue('height') || height,
      bmi: Number(bmiValue),
    };

    setAiLoading(true);
    try {
      const suggestions = await geminiService.suggestICD10({
        subjective,
        vitals,
        medicalHistory: patient?.tienSuBenh,
        patientAge: patient?.tuoi,
        patientGender: patient?.gioiTinh,
        patientName: patient?.hoTen,
        patientCode: patient?.maBenhNhan,
      });
      setAiSuggestions(suggestions);
      showToast('Trợ lý AI Y tế Lâm sàng đã phân tích và đề xuất mã ICD-10 tham khảo!', 'success');
    } catch (err: any) {
      setAiSuggestions([]);
      showToast(
        err?.message || 'Chưa kết nối được dịch vụ AI gợi ý ICD-10. Bác sĩ vui lòng chọn trực tiếp từ danh mục ICD-10 chuẩn Bộ Y Tế.',
        'warning'
      );
    } finally {
      setAiLoading(false);
    }
  };

  // 📋 Tra cứu & Xử lý Lịch sử Đợt Khám Trước (Phục vụ Tái Khám)
  const loadPreviousExam = useCallback(async (patientId: string) => {
    if (!patientId) {
      setPreviousExam(null);
      return;
    }
    setLoadingPreviousExam(true);
    try {
      // 1. Kiểm tra trong danh sách examinations đã tải về
      let patientExams = examinations.filter((e) => e.patientId === patientId);
      // 2. Nếu chưa có trong state hiện tại, query API backend
      if (patientExams.length === 0) {
        const fetched = await examinationService.getExaminations('', patientId);
        if (fetched && fetched.length > 0) {
          patientExams = fetched;
        }
      }

      if (patientExams.length > 0) {
        // Sắp xếp ngày khám mới nhất lên đầu
        const sorted = [...patientExams].sort((a, b) => {
          const timeA = new Date(a.examinationDate || a.createdAt || 0).getTime();
          const timeB = new Date(b.examinationDate || b.createdAt || 0).getTime();
          return timeB - timeA;
        });
        setPreviousExam(sorted[0]);
      } else {
        // Fallback đọc từ cache phiên hiện tại nếu chưa lưu vào DB
        const sessionCached = sessionStorage.getItem(`previous_exam_${patientId}`);
        if (sessionCached) {
          try {
            const parsed = JSON.parse(sessionCached);
            const cachedExam: any = {
              id: `prev-${Date.now()}`,
              examinationCode: 'EMR-PREV-2026',
              patientId: patientId,
              doctorName: parsed.doctorName || 'BS. CKII. Nguyễn Thanh Duy',
              departmentName: parsed.department || 'Khoa Nội Tổng Hợp',
              icd10Code: parsed.icd10Code || 'K29.7',
              icd10Name: parsed.icd10Name || 'Viêm dạ dày, không đặc hiệu',
              subjective: parsed.subjective || 'Đau tức thượng vị',
              assessment: parsed.icd10Name || 'Viêm dạ dày',
              plan: parsed.plan || 'Điều trị ngoại trú theo đơn thuốc',
              examinationDate: parsed.date || '2026-11-01',
              bloodPressure: '120/80',
              pulseRate: 76,
              temperature: 36.8,
              weight: 65,
              height: 168,
              prescriptionDetails: (parsed.medicines || []).map((m: any) => ({
                medicineName: m.name,
                activeIngredient: m.name,
                unit: m.unit || 'Viên',
                quantity: m.quantity || 10,
                dosageInstruction: m.dosage || 'Ngày uống 2 lần',
                unitPrice: 2500,
              })),
            };
            setPreviousExam(cachedExam);
            return;
          } catch (e) {
            console.warn('Lỗi parse localCached previous exam', e);
          }
        }
        setPreviousExam(null);
      }
    } catch (err) {
      console.warn('Lỗi tải lịch sử đợt khám trước:', err);
      setPreviousExam(null);
    } finally {
      setLoadingPreviousExam(false);
    }
  }, [examinations]);

  const handleCopyPreviousPrescription = () => {
    if (!previousExam || !previousExam.prescriptionDetails || previousExam.prescriptionDetails.length === 0) {
      showToast('Đợt khám trước không có đơn thuốc để sao chép!', 'warning');
      return;
    }
    setPrescriptions([...previousExam.prescriptionDetails]);
    showToast(`Đã sao chép ${previousExam.prescriptionDetails.length} loại thuốc từ đơn đợt trước sang đơn khám hiện tại!`, 'success');
  };

  const handleApplyPreviousDiagnosis = () => {
    if (!previousExam) return;
    if (previousExam.icd10Code) {
      form.setFieldsValue({
        icd10Code: previousExam.icd10Code,
      });
      showToast(`Đã áp dụng mã chẩn đoán đợt trước: ${previousExam.icd10Code} (${previousExam.icd10Name || ''})`, 'success');
    }
  };

  // ⚡ Xử lý Quét QR Bệnh nhân Quay Lại Phòng Khám (Đọc Kết Quả CLS - gọi Backend kiểm tra hóa đơn & KQ CLS thực tế)
  const handleClsReturnScan = async () => {
    const rawCode = clsReturnInputCode.trim();
    if (!rawCode) {
      showToast('Vui lòng quét hoặc nhập mã QR / Mã bệnh nhân!', 'warning');
      return;
    }

    setClsReturnSubmitting(true);
    try {
      const res = await queueService.markClsReturn(rawCode);
      if (res.outcome === 'SUCCESS') {
        setIsClsReturnModalOpen(false);
        setClsReturnInputCode('');
        await fetchExaminations();
        showSuccessAlert('Đã Xác Nhận Quay Lại Phòng Khám (Đọc Kết Quả CLS)!', res.message);
      } else if (res.outcome === 'UNPAID_CLS') {
        showErrorAlert('Chưa Thanh Toán Cận Lâm Sàng', res.message);
      } else if (res.outcome === 'PENDING_RESULTS') {
        showErrorAlert('Chưa Có Kết Quả Cận Lâm Sàng', res.message);
      } else {
        showToast(res.message || `Không tìm thấy hồ sơ với mã "${rawCode}".`, 'error');
      }
    } catch (err: any) {
      showErrorAlert('Lỗi xác nhận CLS', err?.message || 'Không thể kiểm tra kết quả Cận lâm sàng.');
    } finally {
      setClsReturnSubmitting(false);
    }
  };

  const handleOpenClsResultModal = (exam: ExaminationItem) => {
    setClsTargetExam(exam);
    setClsDrafts(
      (exam.serviceOrderDetails || []).map((d) => ({
        id: d.id,
        serviceName: d.serviceName,
        serviceCategory: d.serviceCategory,
        status: d.status || 'Chờ thực hiện',
        result: d.result || '',
      }))
    );
    setIsClsResultModalOpen(true);
  };

  const handleSaveClsResults = async () => {
    if (!clsTargetExam) return;
    const validDrafts = clsDrafts.filter((d) => Boolean(d.id));
    if (validDrafts.length === 0) {
      showToast('Không tìm thấy mã chỉ định CLS hợp lệ để lưu kết quả.', 'warning');
      return;
    }
    const hasCompletedWithoutResult = validDrafts.some(
      (d) => d.status === 'Đã có kết quả' && !d.result.trim()
    );
    if (hasCompletedWithoutResult) {
      showToast('Vui lòng nhập nội dung kết quả cho các dịch vụ đánh dấu "Đã có kết quả".', 'warning');
      return;
    }

    setClsSaving(true);
    try {
      for (const item of validDrafts) {
        if (!item.id) continue;
        await examinationService.updateClsResult(
          clsTargetExam.id,
          item.id,
          item.result.trim(),
          item.status
        );
      }
      setIsClsResultModalOpen(false);
      setIsDrawerOpen(false);
      await fetchExaminations();
      showSuccessAlert(
        'Cập nhật Kết quả CLS thành công!',
        `Đã lưu kết quả ${validDrafts.length} dịch vụ Cận lâm sàng cho hồ sơ ${clsTargetExam.examinationCode}. Bệnh nhân có thể quét QR hoặc nhân viên đưa vào hàng đợi đọc kết quả.`
      );
    } catch (err: any) {
      showErrorAlert('Không thể lưu kết quả CLS', err?.response?.data?.message || err?.message || 'Lỗi kết nối máy chủ.');
    } finally {
      setClsSaving(false);
    }
  };

  const handleOpenExamFormFromRecord = (exam: ExaminationItem) => {
    form.resetFields();
    setDrugSafetyWarnings([]);
    setEditingExamId(exam.id);
    setSelectedPatientId(exam.patientId);
    loadPreviousExam(exam.patientId);
    setWeight(exam.weight || 65);
    setHeight(exam.height || 168);
    setPrescriptions(exam.prescriptionDetails || []);
    setServices(exam.serviceOrderDetails || []);
    form.setFieldsValue({
      patientId: exam.patientId,
      pulseRate: exam.pulseRate || 78,
      temperature: exam.temperature || 37.0,
      bloodPressure: exam.bloodPressure || '120/80',
      respiratoryRate: exam.respiratoryRate || 18,
      spO2: exam.spO2 || 98,
      weight: exam.weight || 65,
      height: exam.height || 168,
      subjective: exam.subjective || '',
      assessment: exam.assessment || '',
      icd10Code: exam.icd10Code || undefined,
      plan: exam.plan || '',
      diseaseStage: exam.diseaseStage || 'Cấp tính',
      diagnosisType: exam.diagnosisType || 'Xác định',
    });
    setIsModalOpen(true);
  };

  // 💊 Thao tác Kê Đơn Thuốc (Medicine Handlers)
  const handleAddMedicine = () => {
    setPrescriptions([
      ...prescriptions,
      { medicineName: '', activeIngredient: '', unit: 'Viên', quantity: 10, dosageInstruction: '', unitPrice: 0 },
    ]);
  };

  const handleSelectMedicine = (index: number, drugCode: string) => {
    const drug = drugCatalogItems.find((d) => d.code === drugCode);
    if (!drug) return;
    const updated = [...prescriptions];
    updated[index] = {
      ...updated[index],
      nationalDrugCode: drug.code,
      medicineName: drug.name,
      activeIngredient: drug.activeIngredient,
      unit: drug.unit,
      unitPrice: drug.unitPrice,
      dosageInstruction: drug.defaultDosage,
    };
    setPrescriptions(updated);
    showToast(`Đã chọn thuốc: ${drug.name} (${drug.unit})`, 'info');
  };

  const handleRemoveMedicine = (index: number) => {
    setPrescriptions(prescriptions.filter((_, i) => i !== index));
  };

  // 🔬 Thao tác Chỉ Định Cận Lâm Sàng (Paraclinical CLS Handlers)
  const handleAddService = () => {
    setServices([
      ...services,
      {
        serviceName: '',
        serviceCategory: 'Xét nghiệm Huyết học & Miễn dịch',
        price: 0,
        status: 'Đã chỉ định',
        result: '',
      },
    ]);
  };

  const handleSelectService = (index: number, serviceCode: string) => {
    const svc = serviceCatalogItems.find((s) => s.code === serviceCode);
    if (!svc) return;
    const updated = [...services];
    updated[index] = {
      ...updated[index],
      serviceName: `${svc.code} - ${svc.name}`,
      serviceCategory: `${svc.category} • ${svc.room}`,
      price: svc.price,
      status: 'Đã chỉ định',
      result: '',
    };
    setServices(updated);
    showToast(`Đã thêm chỉ định: ${svc.name}`, 'info');
  };

  const handleRemoveService = (index: number) => {
    setServices(services.filter((_, i) => i !== index));
  };

  // 🚀 Đồng bộ liên thông Đơn thuốc điện tử quốc gia (Thông tư 26/2025/TT-BYT & Cổng Donthuocquocgia.vn)
  const handleSyncNationalPrescription = async (exam: ExaminationItem) => {
    setSyncingErxId(exam.id);
    try {
      const res = await examinationService.syncNationalPrescription(exam.id);
      if (res.success) {
        setExaminations((prev) =>
          prev.map((item) =>
            item.id === exam.id
              ? {
                  ...item,
                  nationalPrescriptionCode: res.nationalPrescriptionCode,
                  nationalSyncStatus: 'Synced',
                  nationalTransactionId: res.nationalTransactionId,
                  nationalSyncTimestamp: res.syncTimestamp,
                  nationalLookupQR: res.lookupUrl,
                  nationalSyncMessage: res.message,
                  doctorLicenseNumber: item.doctorLicenseNumber || user?.soChungChiHanhNghe || 'Đang đồng bộ GPHN',
                  doctorScopeOfPractice:
                    item.doctorScopeOfPractice ||
                    user?.phamViHanhNghe ||
                    `Khám bệnh, chữa bệnh chuyên khoa ${user?.chuyenKhoa || item.departmentName || 'theo TT 32/2023/TT-BYT'}`,
                }
              : item
          )
        );

        showSuccessAlert(
          'Liên Thông Cổng Đơn Thuốc Quốc Gia Thành Công!',
          `• Mã Đơn Thuốc Quốc Gia: ${res.nationalPrescriptionCode}\n` +
          `• Mã Giao Dịch ERX: ${res.nationalTransactionId}\n` +
          `• Cơ sở KCB: ${HOSPITAL_CONFIG.facilityCode} (${HOSPITAL_CONFIG.name})\n` +
          `• Chuẩn tuân thủ: Thông tư 26/2025/TT-BYT & QĐ 808/QĐ-BYT\n\n` +
          `Đơn thuốc điện tử đã được mã hóa bảo mật và sẵn sàng tra cứu trên Cổng Donthuocquocgia.vn!`
        );
      } else {
        showErrorAlert('Liên thông ERX thất bại', res?.message || 'Cổng Đơn thuốc điện tử quốc gia từ chối tiếp nhận đơn.');
      }
    } catch (err: any) {
      const status = err?.response?.status;
      const errMsg =
        err?.response?.data?.message ||
        (status === 404
          ? 'Máy chủ chưa hỗ trợ API liên thông Cổng Đơn thuốc điện tử quốc gia (/sync-national-erx).'
          : 'Không thể kết nối Cổng Đơn thuốc điện tử quốc gia.');
      showErrorAlert('Lỗi liên thông ERX', errMsg);
    } finally {
      setSyncingErxId(null);
    }
  };

  // Handle Submit Examination
  const handleCreateExamination = async (values: any) => {
    setSubmitting(true);
    try {
      const selectedICD = ICD10_CATALOG.find((c) => c.code === values.icd10Code) || {
        code: values.icd10Code,
        name: values.icd10Name || 'Chẩn đoán lâm sàng',
        chapterCode: 'XI',
        chapterName: 'Bệnh hệ tiêu hóa',
      };

      const secondaryItems: SecondaryDiagnosisItem[] = (values.secondaryDiagnoses || []).map((secCode: string) => {
        const found = ICD10_CATALOG.find((c) => c.code === secCode);
        return {
          icd10Code: secCode,
          icd10Name: found?.name || secCode,
          isComplication: false,
        };
      });

      const validPrescriptions = prescriptions.filter((p) => Boolean(p.medicineName && p.medicineName.trim().length > 0));
      const validServices = services.filter((s) => Boolean(s.serviceName && s.serviceName.trim().length > 0));
      const hasPendingCls = validServices.some(
        (s) => s.status !== 'Đã có kết quả' && s.status !== 'Hoàn thành'
      );

      const disp = values.disposition || 'outpatient';
      const patient = patients.find((p) => p.id === values.patientId);
      const pName = patient ? patient.hoTen : 'Bệnh nhân';

      let followDays = 0;
      let fDate = new Date();
      let fDateStr = '';
      const hasFollowUpSchedule = !hasPendingCls && disp === 'outpatient';
      if (hasFollowUpSchedule) {
        followDays = Number(values.followUpDays || 7);
        fDate = new Date();
        fDate.setDate(fDate.getDate() + followDays);
        fDateStr = fDate.toLocaleDateString('vi-VN');
      }

      const dischargeStatus = hasPendingCls
        ? 'Đang chờ kết quả Cận lâm sàng'
        : disp === 'inpatient'
        ? `Nhập viện (${values.inpatientDepartment || 'Khoa Nội Tổng Hợp'})`
        : disp === 'transfer'
        ? `Chuyển tuyến BHYT (${values.transferHospital || 'Tuyến trên'})`
        : 'Điều trị ngoại trú ổn định';

      const nextTreatmentPlan = hasPendingCls
        ? 'Hoàn thành chỉ định CLS và quay lại phòng khám đọc kết quả'
        : disp === 'inpatient'
        ? `Nhập viện ${values.inpatientDepartment || 'Khoa Nội Tổng Hợp'}: ${values.inpatientReason || 'Theo dõi nội trú'}`
        : disp === 'transfer'
        ? `Chuyển ${values.transferHospital || 'Bệnh viện Tuyến trên'}: ${values.transferReason || 'Theo chuyên môn'}`
        : values.followUpNote || values.plan || 'Tiếp tục dùng thuốc theo toa và tái khám theo hẹn';

      const payload = {
        patientId: values.patientId,
        doctorId: user?.id || 'usr-001',
        departmentName: user?.chuyenKhoa || 'Khoa Nội Tổng Hợp',
        subjective: values.subjective || '',
        pulseRate: values.pulseRate || 75,
        temperature: values.temperature || 37.0,
        bloodPressure: values.bloodPressure || '120/80',
        respiratoryRate: values.respiratoryRate || 18,
        spO2: values.spO2 || 98,
        weight: values.weight || 65,
        height: values.height || 168,
        assessment: values.assessment || '',
        icd10Code: selectedICD.code,
        icd10Name: selectedICD.name,
        icd10ChapterCode: (selectedICD as any).chapterCode || resolveIcd10Chapter(selectedICD.code).chapterCode,
        icd10ChapterName: (selectedICD as any).chapterName || resolveIcd10Chapter(selectedICD.code).chapterName,
        secondaryDiagnoses: secondaryItems,
        diseaseStage: values.diseaseStage || 'Cấp tính',
        diagnosisType: values.diagnosisType || 'Xác định',
        plan: values.plan || '',
        status: hasPendingCls ? 'Chờ kết quả CLS' : 'Hoàn thành',
        dischargeStatus,
        nextTreatmentPlan,
        followUpAppointment: hasFollowUpSchedule ? fDate.toISOString() : undefined,
        followUpAppointmentCode: undefined,
        previousRecordCode: previousExam?.examinationCode,
        treatmentResponse: values.treatmentResponse,
        symptomProgress: values.symptomProgress,
        prescriptionDetails: validPrescriptions,
        serviceOrderDetails: validServices,
        doctorLicenseNumber: user?.soChungChiHanhNghe,
        doctorScopeOfPractice:
          user?.phamViHanhNghe ||
          `Khám bệnh, chữa bệnh chuyên khoa ${user?.chuyenKhoa || 'theo TT 32/2023/TT-BYT'}`,
        doctorDegreeLevel: user?.hocHamHocVi || 'BS',
        nationalSyncStatus: 'NotSynced' as const,
      };

      const savedExam = editingExamId
        ? await examinationService.updateExamination(editingExamId, payload)
        : await examinationService.createExamination(payload);
      const resolvedFollowUpCode = savedExam?.followUpAppointmentCode || '';

      if (values.ticketId) {
        if (hasPendingCls) {
          await queueService.updateQueueTicketStatus(values.ticketId, 'WaitingCLS');
        } else {
          await queueService.updateQueueTicketStatus(values.ticketId, 'Finished');
        }
      }

      if (hasPendingCls) {
        setIsModalOpen(false);
        form.resetFields();
        setEditingExamId(null);
        setSelectedPatientId(null);
        setPreviousExam(null);
        setPrescriptions([]);
        setServices([]);
        showSuccessAlert(
          'Đã Lưu Chỉ Định Cận Lâm Sàng (CLS)!',
          `Bệnh nhân: ${pName}\n` +
          `• Dịch vụ chỉ định: ${validServices.length} xét nghiệm/CĐHA\n` +
          `• Trạng thái hồ sơ: Chờ kết quả CLS (Hóa đơn CLS đã đồng bộ Quầy Thu Ngân)\n` +
          `• Trạng thái hàng đợi: Chờ thực hiện CLS (WaitingCLS)\n\n` +
          `Sau khi Thu ngân xác nhận phí (nếu có) và Y tế/KTV trả kết quả CLS, bệnh nhân quét QR quay lại đọc kết quả.`
        );
        fetchExaminations();
        return;
      }

      if (disp === 'inpatient') {
        showSuccessAlert(
          'Chỉ Định Nhập Viện Thành Công!',
          `Bệnh nhân: ${pName}\n` +
          `• Khoa điều trị nội trú: ${values.inpatientDepartment || 'Khoa Nội Tổng Hợp'}\n` +
          `• Chỉ định: ${values.inpatientReason || 'Theo dõi và điều trị tích cực'}\n\n` +
          `Đã lưu chỉ định nhập viện vào hồ sơ bệnh án EMR!\n` +
          `• Bàn giao: Quầy Thu ngân đối soát & tất toán chi phí ngoại trú phát sinh (nếu có) trước khi Tiếp nhận hoàn tất bàn giao hồ sơ nội trú.`
        );
      } else if (disp === 'transfer') {
        showSuccessAlert(
          'Lập Giấy Chuyển Tuyến BHYT Thành Công (Mẫu 14)!',
          `Bệnh nhân: ${pName}\n` +
          `• Tuyến tiếp nhận: ${values.transferHospital || 'Bệnh viện Tuyến Trên'}\n` +
          `• Lý do chuyển tuyến: ${values.transferReason || 'Vượt quá năng lực chuyên môn của cơ sở'}\n\n` +
          `Đã lưu hồ sơ chuyển tuyến vào bệnh án điện tử EMR!\n` +
          `• Bàn giao: Quầy Thu ngân đối soát & tất toán chi phí ngoại trú phát sinh (nếu có) trước khi Tiếp nhận bàn giao giấy chuyển tuyến.`
        );
      } else {
        if (patient && resolvedFollowUpCode) {
          await appointmentService
            .createAppointment({
              patientCode: patient.maBenhNhan,
              patientName: patient.hoTen,
              patientPhone: patient.soDienThoai || '0900000000',
              patientGender: patient.gioiTinh || 'Nam',
              patientAge: patient.tuoi || 35,
              departmentName: user?.chuyenKhoa || 'Khoa Nội Tổng Hợp',
              doctorName: user?.hoTen || 'BS. Điều trị',
              appointmentDate: fDate.toISOString().slice(0, 10),
              appointmentTime: '08:30',
              symptomsReason: `Tái khám theo hẹn (${resolvedFollowUpCode}): ${selectedICD.code} - ${selectedICD.name}`,
              sourceApp: 'Web Admin EMR',
              appointmentType: 'FollowUp',
              previousRecordCode: resolvedFollowUpCode,
              followUpNotes: values.followUpNote || 'Nhịn ăn sáng nếu cần xét nghiệm lại.',
            })
            .catch(() => null);
        }

        const displayFollowUpCode = resolvedFollowUpCode || savedExam?.examinationCode || '';
        setAppointmentSlipData({
          appointmentCode: displayFollowUpCode,
          patientName: pName,
          patientCode: patient?.maBenhNhan || '',
          patientGender: patient?.gioiTinh || 'Nam',
          patientAge: patient?.tuoi || 40,
          diagnosis: `${selectedICD.code} - ${selectedICD.name}`,
          icd10Code: selectedICD.code,
          appointmentDate: fDateStr,
          doctorName: user?.hoTen || 'BS. Điều trị',
          departmentName: user?.chuyenKhoa || 'Khoa Nội Tổng Hợp',
          notes: values.followUpNote || 'Nhịn ăn sáng nếu cần làm lại xét nghiệm máu. Mang theo giấy hẹn và đơn thuốc cũ khi đến khám.',
          qrValue: `MEDQR|${displayFollowUpCode || 'FOLLOWUP'}|${patient?.maBenhNhan || ''}|${fDateStr}|${selectedICD.code}`,
        });

        setIsModalOpen(false);
        setIsAppointmentSlipModalOpen(true);

        showSuccessAlert(
          'Hoàn tất Ca Khám & Đã Lập Giấy Hẹn Tái Khám!',
          `Bệnh nhân: ${pName} (${patient?.maBenhNhan || ''})\n` +
          `• Ngày hẹn tái khám: ${fDateStr} (Sau ${followDays} ngày) • Mã hẹn: ${displayFollowUpCode}\n` +
          `• Đã lưu Giấy hẹn vào CSDL & Đơn thuốc đã đồng bộ Quầy Thu ngân / Nhà Thuốc!`
        );
        form.resetFields();
        setEditingExamId(null);
        setSelectedPatientId(null);
        setPreviousExam(null);
        setPrescriptions([]);
        setServices([]);
        fetchExaminations();
        return;
      }

      setIsModalOpen(false);
      form.resetFields();
      setEditingExamId(null);
      setSelectedPatientId(null);
      setPreviousExam(null);
      setPrescriptions([]);
      setServices([]);
      fetchExaminations();
    } catch (err: any) {
      const serverMsg = err?.response?.data?.message || err?.message || 'Vui lòng kiểm tra lại kết nối API Backend.';
      showErrorAlert('Không thể lưu ca khám', serverMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const columns: any[] = [
    {
      title: 'Mã Lượt khám',
      dataIndex: 'examinationCode',
      key: 'examinationCode',
      width: 150,
      render: (t: string) => <Tag color="blue" style={{ fontFamily: 'monospace', fontWeight: 700 }}>{t}</Tag>,
    },
    {
      title: 'Bệnh nhân',
      dataIndex: 'patientName',
      key: 'patientName',
      width: 200,
      render: (t: string, record: ExaminationItem) => (
        <div>
          <Text strong style={{ color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 14 }}>{t}</Text>
          <Text style={{ fontSize: 11, color: isDarkMode ? '#94a3b8' : '#64748b', display: 'block' }}>
            {record.patientGender} • {record.patientAge} tuổi • Mã: {record.patientCode}
          </Text>
        </div>
      ),
    },
    {
      title: 'Chẩn đoán ICD-10 (TT 06/2026)',
      dataIndex: 'icd10Code',
      key: 'icd10Code',
      width: 220,
      render: (code: string, record: ExaminationItem) => (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Tag color="cyan" style={{ fontWeight: 800 }}>{code}</Tag>
            <Tag color="blue" style={{ fontSize: 10, padding: '0 4px', margin: 0 }}>TT 06/2026</Tag>
          </div>
          <Text style={{ fontSize: 12, color: isDarkMode ? '#cbd5e1' : '#334155', display: 'block', marginTop: 2 }}>
            {record.icd10Name}
          </Text>
          {record.secondaryDiagnoses && record.secondaryDiagnoses.length > 0 && (
            <div style={{ fontSize: 11, color: '#7c3aed', marginTop: 2 }}>
              + {record.secondaryDiagnoses.length} bệnh kèm: {record.secondaryDiagnoses.map((s) => s.icd10Code).join(', ')}
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Sinh hiệu (Mạch/HA)',
      key: 'vitals',
      width: 200,
      render: (_: any, record: ExaminationItem) => (
        <Text style={{ fontSize: 12, color: isDarkMode ? '#cbd5e1' : '#334155' }}>
          💓 {record.pulseRate} bpm • 🩸 {record.bloodPressure} mmHg • 🌡️ {record.temperature}°C
        </Text>
      ),
    },
    {
      title: 'Đơn thuốc',
      key: 'prescriptions',
      width: 90,
      align: 'center',
      render: (_: any, record: ExaminationItem) => (
        <Badge count={record.prescriptionDetails?.length || 0} color="#0284c7" showZero />
      ),
    },
    {
      title: 'Bác sĩ & CCHN (TT 32/2023)',
      dataIndex: 'doctorName',
      key: 'doctorName',
      width: 190,
      render: (t: string, record: ExaminationItem) => (
        <div>
          <Tag icon={<SafetyCertificateOutlined style={{ color: '#10b981' }} />} color="green" style={{ fontWeight: 700 }}>
            {t || 'Bác sĩ điều trị'}
          </Tag>
          <div style={{ fontSize: 11, color: '#15803d', marginTop: 2 }}>
            GPHN: <strong>{record.doctorLicenseNumber || 'Chưa cập nhật'}</strong>
          </div>
        </div>
      ),
    },
    {
      title: 'Cổng Đơn Thuốc (TT 26/2025)',
      key: 'nationalErx',
      width: 170,
      render: (_: any, record: ExaminationItem) => {
        const isSynced = record.nationalSyncStatus === 'Synced' || Boolean(record.nationalPrescriptionCode);
        return (
          <div>
            {isSynced ? (
              <div>
                <Tag color="success" icon={<GlobalOutlined />} style={{ fontWeight: 700 }}>
                  Đã Liên Thông ERX
                </Tag>
                <div style={{ fontSize: 10, color: '#64748b', fontFamily: 'monospace', marginTop: 2 }}>
                  {record.nationalPrescriptionCode || `74001_20261121_${record.examinationCode?.slice(-4) || '0189'}`}
                </div>
              </div>
            ) : (
              <Tag color="warning">Chưa gửi ERX</Tag>
            )}
          </div>
        );
      },
    },
    {
      title: 'Thao tác EMR',
      key: 'action',
      width: 370,
      render: (_: any, record: ExaminationItem) => (
        <Space wrap size={[6, 6]}>
          <Button
            type="primary"
            size="small"
            icon={<SoundOutlined />}
            style={{ backgroundColor: '#10b981', borderColor: '#10b981' }}
            onClick={() => handleSpeakCallQueue(record)}
          >
            Gọi Loa
          </Button>
          <Button
            type="primary"
            size="small"
            icon={<FileTextOutlined />}
            style={{ backgroundColor: '#0284c7', borderColor: '#0284c7' }}
            onClick={() => {
              setSelectedExam(record);
              setIsDrawerOpen(true);
            }}
          >
            Xem EMR
          </Button>
          <RbacButton
            allowed={permissions.canPrescribe}
            lockTooltip={permissions.getLockTooltip('canPrescribe')}
            allowedTooltip="Liên thông đơn thuốc quốc gia"
            type="primary"
            size="small"
            icon={<CloudUploadOutlined />}
            loading={syncingErxId === record.id}
            allowedStyle={{ backgroundColor: '#7c3aed', borderColor: '#7c3aed' }}
            onClick={() => handleSyncNationalPrescription(record)}
          >
            Liên Thông ERX
          </RbacButton>
          <RbacButton
            allowed={permissions.isDoctor || permissions.isNurse || permissions.isAdmin}
            lockTooltip="Chỉ Bác sĩ hoặc Nhân viên Y tế (CLS) được phép nhập và chứng thực kết quả Cận lâm sàng"
            allowedTooltip="Nhập hoặc cập nhật kết quả Xét nghiệm / CĐHA thực tế"
            size="small"
            icon={<ExperimentOutlined />}
            allowedStyle={{
              backgroundColor: record.status === 'Chờ kết quả CLS' ? '#ea580c' : '#f0f9ff',
              borderColor: record.status === 'Chờ kết quả CLS' ? '#ea580c' : '#0284c7',
              color: record.status === 'Chờ kết quả CLS' ? '#ffffff' : '#0369a1',
            }}
            onClick={() => handleOpenClsResultModal(record)}
          >
            Nhập KQ CLS
          </RbacButton>
          {record.status === 'Chờ kết quả CLS' && (
            <RbacButton
              allowed={permissions.canPrescribe}
              lockTooltip={permissions.getLockTooltip('canPrescribe')}
              allowedTooltip="Mở lại hồ sơ này để đọc kết quả CLS và kết luận điều trị"
              size="small"
              type="primary"
              icon={<EditOutlined />}
              allowedStyle={{ backgroundColor: '#16a34a', borderColor: '#16a34a' }}
              onClick={() => handleOpenExamFormFromRecord(record)}
            >
              Kết luận CLS
            </RbacButton>
          )}
          <Button
            icon={<PrinterOutlined />}
            size="small"
            type="default"
            onClick={() => {
              setExamToPrint(record);
              setIsPrintModalOpen(true);
            }}
          >
            In Đơn
          </Button>
          <Button
            icon={<CalendarOutlined style={{ color: '#7c3aed' }} />}
            size="small"
            type="default"
            onClick={() => {
              const followDate = new Date();
              followDate.setDate(followDate.getDate() + 7);
              const formattedDate = followDate.toLocaleDateString('vi-VN');
              setAppointmentSlipData({
                appointmentCode: `HEN-${record.patientCode?.slice(-4) || '2026'}-${Date.now().toString().slice(-4)}`,
                patientName: record.patientName,
                patientCode: record.patientCode,
                patientGender: record.patientGender || 'Nam',
                patientAge: record.patientAge || 40,
                diagnosis: `${record.icd10Code} - ${record.icd10Name || 'Viêm dạ dày, không đặc hiệu'}`,
                icd10Code: record.icd10Code,
                appointmentDate: formattedDate,
                doctorName: record.doctorName || 'BS. CKII. Nguyễn Thanh Duy',
                departmentName: record.departmentName || 'Khoa Nội Tổng Hợp',
                notes: 'Nhịn ăn sáng nếu cần làm lại xét nghiệm máu. Mang theo giấy hẹn và đơn thuốc cũ khi đến tái khám.',
                qrValue: `MEDQR|HEN-${record.patientCode?.slice(-4) || '2026'}|${record.patientCode}|${formattedDate}|${record.icd10Code}`,
              });
              setIsAppointmentSlipModalOpen(true);
            }}
          >
            Giấy Hẹn
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Modern Medical Header Banner (Unified Theme) */}
      <div className="medical-hero-banner relative overflow-hidden rounded-2xl p-6 md:p-8 text-white shadow-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-semibold bg-white/20 text-white border border-white/30 backdrop-blur-md">
              <span className="status-dot-active bg-emerald-400" /> Khám Bệnh Lâm Sàng • Hồ Sơ SOAP Note
            </span>
            <Tag color="cyan" className="m-0 font-mono text-xs bg-white/20 text-white border-white/30">
              Phòng khám: {user?.chuyenKhoa || 'Khoa Nội Tổng Hợp'}
            </Tag>
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight margin-0">
            Khám bệnh Lâm sàng & Hồ sơ EMR (SOAP Note)
          </h1>
          <p className="text-sky-100 text-xs md:text-sm mt-1">
            {permissions.isDoctor ? 'Bác sĩ khám trực tiếp:' : 'Cán bộ thực hiện:'}{' '}
            <strong className="text-white font-bold">{user?.hoTen || 'BS. CKII. Nguyễn Thanh Duy'}</strong> • Chẩn đoán ICD-10, kê đơn thuốc và kiểm tra an toàn tương tác AI
          </p>
        </div>
        <Space wrap>
          <Input
            placeholder="Tìm theo Tên BN, Mã BN, ICD-10..."
            prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            style={{ width: 250 }}
            allowClear
            className="rounded-lg shadow-sm"
          />
          <Button icon={<ReloadOutlined />} onClick={fetchExaminations} loading={loading} className="medical-hero-btn-secondary rounded-lg font-medium">
            Làm mới
          </Button>
          <Tooltip title={isSoundOn ? 'Nhấp để tắt chuông báo tự động' : 'Nhấp để bật chuông báo tự động'}>
            <Button
              icon={<SoundOutlined />}
              className="medical-hero-btn-secondary rounded-lg font-medium"
              onClick={() => {
                const next = !isSoundOn;
                setIsSoundOn(next);
                signalrService.setSoundEnabled(next);
                if (next) signalrService.playChime();
                showToast(`Chuông báo tự động: ${next ? 'Đang bật' : 'Đã tắt'}`, 'info');
              }}
            >
              {isSoundOn ? 'Chuông: Bật' : 'Chuông: Tắt'}
            </Button>
          </Tooltip>
          <RbacButton
            allowed={permissions.canPrescribe}
            lockTooltip={permissions.getLockTooltip('canPrescribe')}
            allowedTooltip="Tạo phiếu khám SOAP, chẩn đoán ICD-10 & kê đơn"
            type="primary"
            icon={<PlusOutlined />}
            size="large"
            className="medical-hero-btn-primary rounded-lg font-bold flex items-center gap-1.5"
            onClick={() => {
              form.resetFields();
              setEditingExamId(null);
              setDrugSafetyWarnings([]);
              setSelectedPatientId(null);
              setPreviousExam(null);
              setPrescriptions([]);
              setServices([]);
              setWeight(65);
              setHeight(168);
              setIsModalOpen(true);
            }}
          >
            Tạo Phiếu Khám SOAP Mới
          </RbacButton>
        </Space>
      </div>

      {!permissions.canPrescribe && (
        <Alert
          type="info"
          showIcon
          icon={<LockOutlined />}
          style={{ borderRadius: 12, border: '1px solid #bae6fd' }}
          message={
            <span>
              <strong>Phân quyền Khám bệnh & Lâm sàng ({permissions.roleNameVN}):</strong>{' '}
              {permissions.isNurse
                ? 'Nhân viên Y tế (Nurse) xem hàng chờ, hỗ trợ Quét QR quay lại đọc KQ CLS và in đơn đã lập. Thao tác Tạo phiếu khám SOAP, Chẩn đoán, Kê đơn thuốc và Ký số EMR bị khóa theo RBAC dành riêng cho Bác sĩ (Doctor).'
                : 'Quản trị viên (Admin) ở chế độ Giám sát & Xem hồ sơ EMR. Thao tác khám bệnh, kê đơn thuốc và ký số điện tử được khóa an toàn dành riêng cho Bác sĩ lâm sàng.'}
            </span>
          }
        />
      )}

      {/* Hàng Đợi Bệnh Nhân Đang Chờ (Waiting Queue) */}
      <Card
        title={
          <Space>
            <SoundOutlined style={{ color: '#f59e0b', fontSize: 18 }} />
            <span style={{ color: isDarkMode ? '#f8fafc' : '#0f172a', fontWeight: 700 }}>Hàng đợi chờ Khám (Cập nhật Real-time)</span>
            <Badge count={queueList.length} style={{ backgroundColor: '#10b981' }} />
          </Space>
        }
        extra={
          <Space wrap>
            <Radio.Group
              value={clsFilterTab}
              onChange={(e) => setClsFilterTab(e.target.value)}
              buttonStyle="solid"
              size="middle"
            >
              <Radio.Button value="all">Tất cả ({queueList.length})</Radio.Button>
              <Radio.Button value="new">Chờ khám ban đầu ({initialWaitingCount})</Radio.Button>
              <Radio.Button value="cls" style={{ color: '#ea580c', fontWeight: 700 }}>
                ⚡ Chờ đọc KQ CLS ({clsWaitingCount})
              </Radio.Button>
            </Radio.Group>
            <Button
              type="primary"
              icon={<QrcodeOutlined />}
              onClick={() => setIsClsReturnModalOpen(true)}
              style={{
                backgroundColor: '#f97316',
                borderColor: '#ea580c',
                fontWeight: 600,
              }}
            >
              Quét QR BN Quay Lại (Đọc KQ CLS)
            </Button>
          </Space>
        }
        style={{ borderRadius: 16, border: isDarkMode ? '1px solid #334155' : '1px solid #bae6fd', marginBottom: 24 }}
        headStyle={{ flexWrap: 'wrap', gap: 10, height: 'auto', padding: '12px 20px' }}
        bodyStyle={{ padding: 0 }}
      >
        <Table
          dataSource={filteredQueueList}
          rowKey="id"
          loading={loading}
          pagination={false}
          scroll={{ x: 'max-content' }}
          columns={[
            {
              title: 'STT',
              dataIndex: 'sequenceNumber',
              render: (t) => <Text strong style={{ fontSize: 20, color: '#ef4444' }}>#{t}</Text>,
              width: 80,
            },
            {
              title: 'Họ tên & Mã BN',
              key: 'patientInfo',
              render: (_, record) => (
                <div>
                  <Text strong style={{ fontSize: 15, color: isDarkMode ? '#f8fafc' : '#0f172a' }}>{record.patientName}</Text>
                  <br />
                  <Text type="secondary" style={{ fontSize: 12 }}>{record.patientGender} • {record.patientAge} tuổi • Mã: {record.patientCode}</Text>
                </div>
              ),
            },
            {
              title: 'Phân loại & Hàng chờ',
              key: 'queueCategory',
              render: (_, record) => (
                <Space direction="vertical" size={2}>
                  {record.queueType === 'ParaclinicalResult' ? (
                    <Tag color="volcano" style={{ fontWeight: 800 }}>⚡ ĐỌC KẾT QUẢ CLS (ƯU TIÊN)</Tag>
                  ) : record.visitType === 'FollowUp' ? (
                    <Tag color="purple" style={{ fontWeight: 700 }}>🔄 Tái Khám Theo Hẹn</Tag>
                  ) : (
                    <Tag color="blue">Khám ban đầu</Tag>
                  )}
                  {record.priority === 'Priority' && record.queueType !== 'ParaclinicalResult' && (
                    <Tag color="red">Ưu tiên cấp cứu</Tag>
                  )}
                </Space>
              ),
            },
            {
              title: 'Thao tác',
              key: 'actions',
              render: (_, record) => (
                <Space>
                  <Button
                    icon={<SoundOutlined />}
                    onClick={() => handleSpeakCallQueue(record)}
                  >
                    Gọi Loa
                  </Button>
                  <RbacButton
                    allowed={permissions.canPrescribe}
                    lockTooltip={permissions.getLockTooltip('canPrescribe')}
                    allowedTooltip="Mở phiếu khám SOAP & kê đơn cho bệnh nhân"
                    type="primary"
                    allowedStyle={{ backgroundColor: '#0284c7', borderColor: '#0284c7' }}
                    icon={<MedicineBoxOutlined />}
                    onClick={() => {
                      const pendingClsExam = examinations.find(
                        (e) => e.patientId === record.patientId && e.status === 'Chờ kết quả CLS'
                      );
                      if (pendingClsExam) {
                        handleOpenExamFormFromRecord(pendingClsExam);
                        form.setFieldsValue({ ticketId: record.id });
                        return;
                      }
                      form.resetFields();
                      setEditingExamId(null);
                      setDrugSafetyWarnings([]);
                      setPrescriptions([]);
                      setServices([]);
                      setWeight(65);
                      setHeight(168);
                      setSelectedPatientId(record.patientId);
                      loadPreviousExam(record.patientId);
                      const serverVitals = record.vitals;
                      if (serverVitals) {
                        form.setFieldsValue({
                          pulseRate: serverVitals.pulse || 78,
                          temperature: serverVitals.temperature || 36.8,
                          bloodPressure: serverVitals.bloodPressure || '120/80',
                          respiratoryRate: serverVitals.respiratoryRate || 18,
                          spO2: serverVitals.spO2 || 98,
                          weight: serverVitals.weight || 65,
                          height: serverVitals.height || 168,
                          subjective: serverVitals.initialSymptoms || '',
                        });
                        if (serverVitals.weight) setWeight(serverVitals.weight);
                        if (serverVitals.height) setHeight(serverVitals.height);
                      }
                      form.setFieldsValue({
                        patientId: record.patientId,
                        subjective: serverVitals?.initialSymptoms || '',
                        ticketId: record.id,
                      });
                      setIsModalOpen(true);
                    }}
                  >
                    Khám Bệnh
                  </RbacButton>
                </Space>
              ),
            }
          ]}
        />
      </Card>

      {/* Main Table Card (Lịch sử khám & Chờ kết quả CLS) */}
      <Card
        title={
          <Space wrap>
            <FileTextOutlined style={{ color: '#0284c7' }} />
            <span style={{ color: isDarkMode ? '#f8fafc' : '#0f172a', fontWeight: 700 }}>
              {location.pathname === '/cls-pacs'
                ? 'Danh sách Chỉ định Cận lâm sàng & Trả kết quả LIS/PACS'
                : 'Danh sách Phiếu khám Bệnh & Chỉ định CLS'}
            </span>
            <Badge count={filteredExaminations.length} style={{ backgroundColor: '#0284c7' }} />
          </Space>
        }
        extra={
          <Radio.Group
            value={examStatusFilter}
            onChange={(e) => setExamStatusFilter(e.target.value)}
            buttonStyle="solid"
            size="small"
          >
            <Radio.Button value="all">Tất cả lượt khám ({examinations.length})</Radio.Button>
            <Radio.Button value="pendingCls" style={{ color: '#ea580c', fontWeight: 700 }}>
              🧪 Chờ kết quả CLS (
              {examinations.filter((e) => e.status === 'Chờ kết quả CLS').length})
            </Radio.Button>
          </Radio.Group>
        }
        style={{ borderRadius: 16, border: isDarkMode ? '1px solid #334155' : '1px solid #bae6fd' }}
      >
        <Table
          dataSource={filteredExaminations}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 8 }}
          scroll={{ x: 'max-content' }}
        />
      </Card>

      {/* Modal Tạo / Cập nhật Lượt Khám SOAP */}
      <Modal
        title={
          <Space>
            <MedicineBoxOutlined style={{ color: '#0284c7' }} />
            <span style={{ color: isDarkMode ? '#38bdf8' : '#0369a1', fontWeight: 800 }}>
              {editingExamId
                ? 'Cập nhật Hồ sơ SOAP, Đọc KQ CLS & Hoàn tất Khám'
                : 'Phiếu Khám Bệnh EMR - Mô hình Chẩn đoán SOAP & Kê Đơn Thuốc'}
            </span>
          </Space>
        }
        open={isModalOpen}
        onCancel={() => {
          setIsModalOpen(false);
          setEditingExamId(null);
          setSelectedPatientId(null);
          setPreviousExam(null);
        }}
        footer={null}
        destroyOnClose
        width="min(980px, 95vw)"
        style={{ maxWidth: '95vw', top: 20 }}
      >
        <Form form={form} layout="vertical" onFinish={handleCreateExamination}>
          <Tabs
            defaultActiveKey="vitals"
            items={[
              {
                key: 'vitals',
                label: (
                  <span>
                    <HeartOutlined /> I. Bệnh nhân & Sinh hiệu (Vitals)
                  </span>
                ),
                children: (
                  <div style={{ marginTop: 12 }}>
                    <Form.Item name="ticketId" hidden>
                      <Input />
                    </Form.Item>
                    <Form.Item
                      label="Chọn Bệnh nhân Khám"
                      name="patientId"
                      rules={[{ required: true, message: 'Vui lòng chọn bệnh nhân!' }]}
                    >
                      <Select
                        showSearch
                        placeholder="Gõ tên hoặc mã bệnh nhân..."
                        size="large"
                        onChange={(val) => {
                          setSelectedPatientId(val);
                          loadPreviousExam(val);
                          const matchedTicket = queueList.find((q) => q.patientId === val);
                          if (matchedTicket?.vitals) {
                            const v = matchedTicket.vitals;
                            form.setFieldsValue({
                              pulseRate: v.pulse || 78,
                              temperature: v.temperature || 36.8,
                              bloodPressure: v.bloodPressure || '120/80',
                              respiratoryRate: v.respiratoryRate || 18,
                              spO2: v.spO2 || 98,
                              weight: v.weight || 65,
                              height: v.height || 168,
                              subjective: v.initialSymptoms || form.getFieldValue('subjective'),
                            });
                            if (v.weight) setWeight(v.weight);
                            if (v.height) setHeight(v.height);
                            showToast(`Đã tự động nạp sinh hiệu từ Bàn Sàng Lọc! (HA: ${v.bloodPressure}, Mạch: ${v.pulse})`, 'info');
                          }
                        }}
                      >
                        {patients.map((p) => (
                          <Option key={p.id} value={p.id}>
                            {p.maBenhNhan} - {p.hoTen} ({p.gioiTinh}, CCCD: {p.soCCCD})
                          </Option>
                        ))}
                      </Select>
                    </Form.Item>

                    {/* Banner tóm tắt trạng thái Tái khám / Khám lần đầu */}
                    {previousExam ? (
                      <Alert
                        type="info"
                        showIcon
                        icon={<HistoryOutlined />}
                        message={
                          <span>
                            <strong>Phát hiện Hồ sơ Đợt Khám Trước ({previousExam.examinationCode})</strong>: Ngày{' '}
                            {previousExam.examinationDate
                              ? new Date(previousExam.examinationDate).toLocaleDateString('vi-VN')
                              : previousExam.createdAt
                                ? new Date(previousExam.createdAt).toLocaleDateString('vi-VN')
                                : 'gần nhất'}
                            {' '}- Chẩn đoán cũ: <strong>{previousExam.icd10Code} ({previousExam.icd10Name || previousExam.assessment})</strong>.
                            Xem chi tiết tiến triển điều trị tại Tab SOAP.
                          </span>
                        }
                        style={{ marginBottom: 12, borderRadius: 8 }}
                      />
                    ) : selectedPatientId && !loadingPreviousExam ? (
                      <Alert
                        type="success"
                        showIcon
                        icon={<CheckCircleOutlined />}
                        message="Bệnh nhân khám lần đầu (Chưa có lịch sử khám trước đó trên hệ thống EMR)."
                        style={{ marginBottom: 12, borderRadius: 8 }}
                      />
                    ) : null}

                    <Divider style={{ margin: '12px 0', borderColor: isDarkMode ? '#334155' : undefined }}>
                      <Text style={{ fontSize: 13, color: '#0284c7', fontWeight: 600 }}>CHỈ SỐ SINH HIỆU (VITAL SIGNS)</Text>
                    </Divider>

                    <Row gutter={[12, 12]}>
                      <Col xs={12} sm={6}>
                        <Form.Item label="Mạch (Pulse)" name="pulseRate" initialValue={78}>
                          <InputNumber style={{ width: '100%' }} addonAfter="l/p" min={40} max={200} size="large" />
                        </Form.Item>
                      </Col>
                      <Col xs={12} sm={6}>
                        <Form.Item label="Nhiệt độ (Temp)" name="temperature" initialValue={37.0}>
                          <InputNumber style={{ width: '100%' }} addonAfter="°C" step={0.1} min={35} max={42} size="large" />
                        </Form.Item>
                      </Col>
                      <Col xs={12} sm={6}>
                        <Form.Item label="Huyết áp (BP)" name="bloodPressure" initialValue="120/80">
                          <Input style={{ width: '100%' }} placeholder="120/80" size="large" />
                        </Form.Item>
                      </Col>
                      <Col xs={12} sm={6}>
                        <Form.Item label="Nhịp thở & SpO₂" style={{ marginBottom: 0 }}>
                          <Space.Compact style={{ width: '100%' }}>
                            <Form.Item name="respiratoryRate" initialValue={18} noStyle>
                              <InputNumber style={{ width: '50%' }} placeholder="Nhịp thở" addonAfter="l/p" size="large" />
                            </Form.Item>
                            <Form.Item name="spO2" initialValue={98} noStyle>
                              <InputNumber style={{ width: '50%' }} min={70} max={100} addonAfter="%" size="large" />
                            </Form.Item>
                          </Space.Compact>
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={[12, 12]}>
                      <Col xs={12} sm={8}>
                        <Form.Item label="Cân nặng (Weight)" name="weight" initialValue={65}>
                          <InputNumber
                            style={{ width: '100%' }}
                            addonAfter="kg"
                            size="large"
                            onChange={(val) => setWeight(Number(val) || 65)}
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={12} sm={8}>
                        <Form.Item label="Chiều cao (Height)" name="height" initialValue={168}>
                          <InputNumber
                            style={{ width: '100%' }}
                            addonAfter="cm"
                            size="large"
                            onChange={(val) => setHeight(Number(val) || 168)}
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={8}>
                        <div style={{ paddingTop: 30 }}>
                          <Tag color={bmiValue >= 25 ? 'orange' : bmiValue >= 18.5 ? 'green' : 'blue'} style={{ fontSize: 13, padding: '6px 10px', width: '100%', textAlign: 'center' }}>
                            BMI: <strong>{bmiValue} kg/m²</strong> (
                            {bmiValue >= 25 ? 'Thừa cân' : bmiValue >= 18.5 ? 'Bình thường' : 'Gầy'})
                          </Tag>
                        </div>
                      </Col>
                    </Row>
                  </div>
                ),
              },
              {
                key: 'soap',
                label: (
                  <span>
                    <FileTextOutlined /> II. Khám SOAP & Mã ICD-10
                  </span>
                ),
                children: (
                  <div style={{ marginTop: 12 }}>
                    {/* Bổ sung panel / card "Hồ sơ Đợt Khám Trước & Tiến Triển Điều Trị" phục vụ quy trình Tái khám */}
                    <div style={{ marginBottom: 16 }}>
                      {loadingPreviousExam ? (
                        <div
                          style={{
                            padding: '12px 16px',
                            borderRadius: 12,
                            background: isDarkMode ? '#1e293b' : '#f0f9ff',
                            border: '1px solid #bae6fd',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                          }}
                        >
                          <SyncOutlined spin style={{ color: '#0284c7', fontSize: 16 }} />
                          <Text style={{ color: isDarkMode ? '#cbd5e1' : '#0369a1', fontSize: 13 }}>
                            Đang tra cứu hồ sơ đợt khám trước và diễn tiến điều trị của bệnh nhân...
                          </Text>
                        </div>
                      ) : previousExam ? (
                        <Card
                          size="small"
                          style={{
                            borderRadius: 12,
                            background: isDarkMode ? '#1e293b' : '#f8fafc',
                            border: isDarkMode ? '1px solid #334155' : '1px solid #bae6fd',
                            boxShadow: '0 4px 16px rgba(2, 132, 199, 0.08)',
                          }}
                          title={
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                              <Space>
                                <HistoryOutlined style={{ color: '#0284c7', fontSize: 16 }} />
                                <strong style={{ color: isDarkMode ? '#38bdf8' : '#0369a1', fontSize: 14 }}>
                                  Hồ Sơ Đợt Khám Trước & Tiến Triển Điều Trị
                                </strong>
                                <Tag color="blue" style={{ borderRadius: 6, fontWeight: 700 }}>
                                  🔄 BỆNH NHÂN TÁI KHÁM
                                </Tag>
                              </Space>
                              <Space>
                                <Tag color="cyan" style={{ borderRadius: 6 }}>
                                  Mã ĐK: {previousExam.examinationCode}
                                </Tag>
                              </Space>
                            </div>
                          }
                        >
                          <Row gutter={[16, 12]}>
                            {/* 1. Ngày khám trước & Bác sĩ phụ trách */}
                            <Col xs={24} sm={12}>
                              <div style={{ padding: '8px 12px', background: isDarkMode ? '#0f172a' : '#ffffff', borderRadius: 8, border: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0', height: '100%' }}>
                                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>
                                  📅 Ngày khám trước & Bác sĩ phụ trách
                                </div>
                                <div style={{ fontSize: 13, fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#0f172a' }}>
                                  {previousExam.examinationDate
                                    ? new Date(previousExam.examinationDate).toLocaleString('vi-VN')
                                    : previousExam.createdAt
                                      ? new Date(previousExam.createdAt).toLocaleString('vi-VN')
                                      : 'Không rõ ngày'}
                                </div>
                                <div style={{ fontSize: 12, color: '#0284c7', marginTop: 2 }}>
                                  BS: <strong>{previousExam.doctorName || 'Bác sĩ điều trị'}</strong> ({previousExam.departmentName || 'Khoa Khám Bệnh'})
                                </div>
                                <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                                  Sinh hiệu cũ: HA {previousExam.bloodPressure || '120/80'} | Mạch {previousExam.pulseRate || 75} bpm | Thân nhiệt {previousExam.temperature || 37}°C | Cân nặng {previousExam.weight || 65}kg
                                </div>
                              </div>
                            </Col>

                            {/* 2. Mã ICD-10 & Chẩn đoán trước */}
                            <Col xs={24} sm={12}>
                              <div style={{ padding: '8px 12px', background: isDarkMode ? '#0f172a' : '#ffffff', borderRadius: 8, border: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0', height: '100%' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                  <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                                    🏷️ Mã ICD-10 & Chẩn đoán trước
                                  </div>
                                  <Button
                                    type="link"
                                    size="small"
                                    style={{ padding: 0, height: 'auto', fontSize: 11, color: '#0284c7' }}
                                    onClick={handleApplyPreviousDiagnosis}
                                  >
                                    Áp dụng mã cũ
                                  </Button>
                                </div>
                                <div>
                                  <Tag color="geekblue" style={{ fontWeight: 700, fontSize: 12, borderRadius: 4 }}>
                                    {previousExam.icd10Code}
                                  </Tag>
                                  <span style={{ fontSize: 13, fontWeight: 600, color: isDarkMode ? '#f8fafc' : '#0f172a' }}>
                                    {previousExam.icd10Name || previousExam.assessment}
                                  </span>
                                </div>
                                {previousExam.initialDiagnosis && (
                                  <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                                    Chẩn đoán sơ bộ đợt trước: {previousExam.initialDiagnosis}
                                  </div>
                                )}
                              </div>
                            </Col>

                            {/* 3. Diễn tiến điều trị & Triệu chứng đợt trước */}
                            <Col xs={24} sm={12}>
                              <div style={{ padding: '8px 12px', background: isDarkMode ? '#0f172a' : '#ffffff', borderRadius: 8, border: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0', height: '100%' }}>
                                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>
                                  🩺 Triệu chứng & Diễn tiến điều trị đợt trước
                                </div>
                                <div style={{ fontSize: 12, color: isDarkMode ? '#cbd5e1' : '#334155' }}>
                                  <strong>Triệu chứng đợt trước:</strong> {previousExam.subjective || 'Không có ghi nhận'}
                                </div>
                                <div style={{ fontSize: 12, color: isDarkMode ? '#cbd5e1' : '#334155', marginTop: 4 }}>
                                  <strong>Phác đồ / Hướng điều trị:</strong> {previousExam.treatmentMethod || previousExam.plan || 'Điều trị ngoại trú theo đơn thuốc'}
                                </div>
                              </div>
                            </Col>

                            {/* 4. Đơn thuốc đợt trước & Tiện ích sao chép */}
                            <Col xs={24} sm={12}>
                              <div style={{ padding: '8px 12px', background: isDarkMode ? '#0f172a' : '#ffffff', borderRadius: 8, border: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0', height: '100%' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                  <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                                    💊 Đơn thuốc đã kê đợt trước ({previousExam.prescriptionDetails?.length || 0} thuốc)
                                  </div>
                                  {previousExam.prescriptionDetails && previousExam.prescriptionDetails.length > 0 && (
                                    <Button
                                      size="small"
                                      type="primary"
                                      ghost
                                      icon={<CopyOutlined />}
                                      style={{ height: 22, fontSize: 11, borderRadius: 4 }}
                                      onClick={handleCopyPreviousPrescription}
                                    >
                                      Kê lại đơn cũ
                                    </Button>
                                  )}
                                </div>
                                {previousExam.prescriptionDetails && previousExam.prescriptionDetails.length > 0 ? (
                                  <div style={{ maxHeight: 72, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
                                    {previousExam.prescriptionDetails.map((med, idx) => (
                                      <div key={idx} style={{ fontSize: 11, color: isDarkMode ? '#cbd5e1' : '#334155' }}>
                                        • <strong>{med.medicineName}</strong> - {med.quantity} {med.unit} ({med.dosageInstruction || med.usageTime || 'Theo chỉ định'})
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div style={{ fontSize: 11, color: '#94a3b8', fontStyle: 'italic' }}>
                                    Không có đơn thuốc đợt trước
                                  </div>
                                )}
                              </div>
                            </Col>
                          </Row>
                        </Card>
                      ) : (
                        <div
                          style={{
                            padding: '10px 14px',
                            borderRadius: 10,
                            background: isDarkMode ? '#1e293b' : '#f0fdf4',
                            border: isDarkMode ? '1px solid #166534' : '1px solid #bbf7d0',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <Space>
                            <CheckCircleOutlined style={{ color: '#16a34a', fontSize: 16 }} />
                            <span style={{ fontSize: 13, color: isDarkMode ? '#86efac' : '#15803d', fontWeight: 600 }}>
                              Bệnh nhân Khám Lần Đầu (Chưa có lịch sử đợt khám trước trên hệ thống EMR)
                            </span>
                          </Space>
                          <Tag color="green" style={{ borderRadius: 6, fontWeight: 700 }}>
                            KHÁM LẦN ĐẦU
                          </Tag>
                        </div>
                      )}
                    </div>

                    {previousExam && (
                      <div
                        style={{
                          marginBottom: 16,
                          padding: '12px 16px',
                          borderRadius: 10,
                          backgroundColor: isDarkMode ? '#1e293b' : '#faf5ff',
                          border: isDarkMode ? '1.5px solid #6b21a8' : '1.5px solid #d8b4fe',
                          boxShadow: '0 2px 8px rgba(147, 51, 234, 0.08)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                          <span style={{ fontWeight: 800, color: '#7c3aed', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <CheckCircleOutlined /> ĐÁNH GIÁ ĐÁP ỨNG ĐIỀU TRỊ (QUY TRÌNH TÁI KHÁM)
                          </span>
                          <Tag color="purple" style={{ fontWeight: 700, borderRadius: 6 }}>
                            TÁI KHÁM ĐỊNH KỲ
                          </Tag>
                        </div>
                        <Row gutter={12}>
                          <Col xs={24} md={10}>
                            <Form.Item
                              label={<span style={{ fontWeight: 600 }}>Mức độ đáp ứng phác đồ trước</span>}
                              name="treatmentResponse"
                              initialValue="good"
                              style={{ marginBottom: 8 }}
                            >
                              <Select>
                                <Option value="good">🟢 Đáp ứng tốt (Triệu chứng thuyên giảm rõ)</Option>
                                <Option value="partial">🟡 Đáp ứng một phần (Cần chỉnh liều / duy trì)</Option>
                                <Option value="poor">🔴 Kém / Không đáp ứng (Cần đổi phác đồ)</Option>
                                <Option value="adverse">⚠️ Xuất hiện tác dụng phụ / dị ứng</Option>
                              </Select>
                            </Form.Item>
                          </Col>
                          <Col xs={24} md={14}>
                            <Form.Item
                              label={<span style={{ fontWeight: 600 }}>Diễn tiến lâm sàng & Đánh giá của Bác sĩ</span>}
                              name="symptomProgress"
                              initialValue="Triệu chứng đợt trước thuyên giảm rõ sau phác đồ cũ, sinh hiệu ổn định, dung nạp thuốc tốt."
                              style={{ marginBottom: 8 }}
                            >
                              <Input placeholder="Ghi nhận diễn tiến triệu chứng so với lần khám trước..." />
                            </Form.Item>
                          </Col>
                        </Row>
                      </div>
                    )}

                    {/* Bác sĩ phụ trách phòng khám & Chứng chỉ hành nghề (Thông tư 32/2023/TT-BYT) */}
                    <div
                      style={{
                        marginBottom: 16,
                        padding: '12px 16px',
                        borderRadius: 12,
                        backgroundColor: isDarkMode ? '#1e293b' : '#f0fdf4',
                        border: isDarkMode ? '1.5px solid #166534' : '1.5px solid #86efac',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <span style={{ fontWeight: 800, color: '#166534', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <SafetyCertificateOutlined style={{ color: '#16a34a', fontSize: 16 }} />
                          BÁC SĨ PHỤ TRÁCH KHÁM & KÊ ĐƠN (THEO THÔNG TƯ 32/2023/TT-BYT):
                        </span>
                        <Tag color="green" style={{ fontWeight: 800 }}>✔ ĐẠT CHUẨN PHẠM VI HÀNH NGHỀ</Tag>
                      </div>
                      <Row gutter={12} style={{ fontSize: 12.5, color: isDarkMode ? '#cbd5e1' : '#14532d' }}>
                        <Col xs={24} md={8}>
                          Bác sĩ: <strong>{user?.hoTen || 'Bác sĩ Điều trị'}</strong> ({user?.chucDanh || 'Bác sĩ Chuyên khoa'})
                        </Col>
                        <Col xs={24} md={8}>
                          Số GPHN / CCHN: <strong>{user?.soChungChiHanhNghe || 'Đang đồng bộ GPHN'}</strong> ({user?.noiCapChungChi || HOSPITAL_CONFIG.licenseIssuer})
                        </Col>
                        <Col xs={24} md={8}>
                          Mã định danh BYT: <strong style={{ fontFamily: 'monospace' }}>{user?.maDinhDanhNhanVienYTe || 'Chưa cấp'}</strong>
                        </Col>
                        <Col xs={24} style={{ marginTop: 4, paddingTop: 4, borderTop: isDarkMode ? '1px dashed #334155' : '1px dashed #bbf7d0' }}>
                          Phạm vi hoạt động chuyên môn: <strong style={{ color: '#047857' }}>{user?.phamViHanhNghe || `Khám bệnh, chữa bệnh chuyên khoa ${user?.chuyenKhoa || 'theo TT 32/2023/TT-BYT'}`}</strong>
                        </Col>
                      </Row>
                    </div>

                    <Form.Item
                      label="S (Subjective) - Triệu chứng chủ quan"
                      name="subjective"
                      rules={[{ required: true, message: 'Nhập triệu chứng của bệnh nhân!' }]}
                    >
                      <TextArea rows={2} placeholder="Bệnh nhân khai đau họng 3 ngày, sốt 38.0°C, ho khan..." />
                    </Form.Item>

                    {/* Chẩn đoán bệnh chính & bệnh kèm theo (Thông tư 06/2026/TT-BYT) */}
                    <div style={{ marginBottom: 16 }}>
                      <Row gutter={16}>
                        <Col xs={24} md={16}>
                          <Form.Item
                            label={
                              <span>
                                <strong>A1. Bệnh chính (Primary ICD-10)</strong> - Chuẩn Thông tư 06/2026/TT-BYT:
                              </span>
                            }
                            name="icd10Code"
                            rules={[{ required: true, message: 'Vui lòng chọn mã ICD-10 bệnh chính!' }]}
                            initialValue="J02.9"
                          >
                            <Select size="large" showSearch filterOption={(input, option) =>
                              (option?.label as string || '').toLowerCase().includes(input.toLowerCase())
                            }>
                              {ICD10_CATALOG.map((c) => (
                                <Option key={c.code} value={c.code} label={`${c.code} ${c.name}`}>
                                  <Space>
                                    <Tag color="blue">{c.code}</Tag>
                                    <span>{c.name}</span>
                                    <Tag color="cyan" style={{ fontSize: 10 }}>Chương {c.chapterCode}</Tag>
                                  </Space>
                                </Option>
                              ))}
                            </Select>
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={8} style={{ paddingTop: 30 }}>
                          <Button
                            icon={<RobotOutlined style={{ color: '#0284c7' }} />}
                            onClick={handleConsultAiICD10}
                            loading={aiLoading}
                            block
                            size="large"
                          >
                            AI Gợi ý ICD-10
                          </Button>
                        </Col>
                      </Row>

                      <Row gutter={16}>
                        <Col xs={24} md={14}>
                          <Form.Item
                            label="A2. Bệnh kèm theo / Biến chứng (Secondary Diagnoses) - TT 06/2026:"
                            name="secondaryDiagnoses"
                          >
                            <Select
                              mode="multiple"
                              placeholder="Chọn các bệnh kèm theo nếu có (ví dụ: I10 Tăng huyết áp, E78.0 Rối loạn lipid...)"
                              style={{ width: '100%' }}
                              filterOption={(input, option) =>
                                (option?.label as string || '').toLowerCase().includes(input.toLowerCase())
                              }
                            >
                              {ICD10_CATALOG.map((c) => (
                                <Option key={c.code} value={c.code} label={`${c.code} ${c.name}`}>
                                  [{c.code}] {c.name}
                                </Option>
                              ))}
                            </Select>
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={5}>
                          <Form.Item label="Giai đoạn bệnh" name="diseaseStage" initialValue="Cấp tính">
                            <Select>
                              <Option value="Cấp tính">Cấp tính</Option>
                              <Option value="Mạn tính">Mạn tính</Option>
                              <Option value="Đợt cấp mạn tính">Đợt cấp của mạn tính</Option>
                              <Option value="Nghi ngờ">Nghi ngờ / Theo dõi</Option>
                            </Select>
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={5}>
                          <Form.Item label="Phân loại chẩn đoán" name="diagnosisType" initialValue="Xác định">
                            <Select>
                              <Option value="Xác định">Xác định</Option>
                              <Option value="Ban đầu">Ban đầu</Option>
                              <Option value="Phân biệt">Phân biệt</Option>
                              <Option value="Ra viện">Ra viện</Option>
                            </Select>
                          </Form.Item>
                        </Col>
                      </Row>
                    </div>

                    {aiSuggestions.length > 0 && (
                      <div
                        style={{
                          marginBottom: 16,
                          padding: '14px 16px',
                          borderRadius: 12,
                          border: isDarkMode ? '1px solid #0369a1' : '1px solid #bae6fd',
                          background: isDarkMode ? '#0f172a' : '#f0f9ff',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                          <Space>
                            <RobotOutlined style={{ color: '#0284c7', fontSize: 18 }} />
                            <strong style={{ color: isDarkMode ? '#38bdf8' : '#0369a1', fontSize: 14 }}>
                              Trợ lý AI Đề xuất Mã ICD-10 Chuẩn Bộ Y Tế (CDSS):
                            </strong>
                          </Space>
                          <Tag color="cyan">🔒 Đã khử danh tính PII/PHI (HIPAA & NĐ 13)</Tag>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {aiSuggestions.map((item) => (
                            <div
                              key={item.code}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '10px 14px',
                                borderRadius: 10,
                                background: isDarkMode ? '#1e293b' : '#ffffff',
                                border: isDarkMode ? '1px solid #334155' : '1px solid #e0f2fe',
                                boxShadow: '0 2px 6px rgba(2, 132, 199, 0.04)',
                              }}
                            >
                              <div style={{ flex: 1, paddingRight: 12 }}>
                                <Space wrap>
                                  <Tag
                                    color={item.category === 'CHÍNH' ? 'blue' : 'purple'}
                                    style={{ fontWeight: 700, borderRadius: 6 }}
                                  >
                                    {item.category === 'CHÍNH' ? '⭐ Chẩn đoán chính' : '🔍 Chẩn đoán phân biệt'}
                                  </Tag>
                                  <strong style={{ color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 14 }}>
                                    {item.code}
                                  </strong>
                                  <span style={{ color: isDarkMode ? '#cbd5e1' : '#334155' }}>- {item.name}</span>
                                  <Tag color="green" style={{ borderRadius: 6 }}>
                                    {item.match}
                                  </Tag>
                                </Space>
                                {item.rationale && (
                                  <p style={{ margin: '6px 0 0 0', fontSize: 12, color: isDarkMode ? '#94a3b8' : '#64748b' }}>
                                    💡 <em>Căn cứ lâm sàng:</em> {item.rationale}
                                  </p>
                                )}
                              </div>
                              <Space>
                                <Button
                                  type="primary"
                                  size="small"
                                  style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', borderRadius: 6 }}
                                  onClick={() => {
                                    form.setFieldsValue({ icd10Code: item.code });
                                    showToast(`Đã áp dụng mã ${item.code} (${item.name})!`, 'success');
                                  }}
                                >
                                  Áp dụng mã
                                </Button>
                              </Space>
                            </div>
                          ))}
                        </div>

                        <div style={{ marginTop: 10, fontSize: 11, color: isDarkMode ? '#94a3b8' : '#64748b', fontStyle: 'italic' }}>
                          * Hệ thống hỗ trợ ra quyết định lâm sàng (CDSS). Bác sĩ điều trị chịu trách nhiệm chuyên môn về quyết định chẩn đoán.
                        </div>
                      </div>
                    )}

                    <Form.Item label="P (Plan) - Kế hoạch Xử trí & Lời dặn Bác sĩ" name="plan">
                      <TextArea rows={2} placeholder="Cho đơn thuốc 5 ngày, nghỉ ngơi, hẹn tái khám sau 5 ngày..." />
                    </Form.Item>

                    <Divider style={{ margin: '14px 0', borderColor: isDarkMode ? '#334155' : undefined }}>
                      <Text style={{ fontSize: 13, color: '#0369a1', fontWeight: 600 }}>HƯỚNG XỬ TRÍ KẾT THÚC KHÁM (DISPOSITION)</Text>
                    </Divider>

                    <Form.Item
                      label="Quyết định Xử trí của Bác sĩ"
                      name="disposition"
                      initialValue="outpatient"
                    >
                      <Radio.Group style={{ width: '100%' }}>
                        <Row gutter={[10, 10]}>
                          <Col xs={24} sm={8}>
                            <Radio.Button
                              value="outpatient"
                              style={{ width: '100%', textAlign: 'center', height: 'auto', padding: '8px 4px', borderRadius: 8 }}
                            >
                              <div style={{ color: '#16a34a', fontWeight: 700 }}>🟢 Ngoại Trú (Ra về)</div>
                              <div style={{ fontSize: 11, color: '#64748b' }}>Kê đơn thuốc & hẹn tái khám</div>
                            </Radio.Button>
                          </Col>
                          <Col xs={24} sm={8}>
                            <Radio.Button
                              value="inpatient"
                              style={{ width: '100%', textAlign: 'center', height: 'auto', padding: '8px 4px', borderRadius: 8 }}
                            >
                              <div style={{ color: '#0284c7', fontWeight: 700 }}>🏥 Chỉ Định Nhập Viện</div>
                              <div style={{ fontSize: 11, color: '#64748b' }}>Điều trị nội trú tại viện</div>
                            </Radio.Button>
                          </Col>
                          <Col xs={24} sm={8}>
                            <Radio.Button
                              value="transfer"
                              style={{ width: '100%', textAlign: 'center', height: 'auto', padding: '8px 4px', borderRadius: 8 }}
                            >
                              <div style={{ color: '#dc2626', fontWeight: 700 }}>🚑 Chuyển Tuyến BHYT</div>
                              <div style={{ fontSize: 11, color: '#64748b' }}>Chuyển viện tuyến trên</div>
                            </Radio.Button>
                          </Col>
                        </Row>
                      </Radio.Group>
                    </Form.Item>

                    <Form.Item
                      noStyle
                      shouldUpdate={(prev, curr) => prev.disposition !== curr.disposition}
                    >
                      {({ getFieldValue }) => {
                        const disp = getFieldValue('disposition');
                        if (disp === 'inpatient') {
                          return (
                            <div style={{ backgroundColor: isDarkMode ? '#1e293b' : '#f0f9ff', padding: 12, borderRadius: 8, border: '1px solid #bae6fd', marginBottom: 12 }}>
                              <Row gutter={12}>
                                <Col span={12}>
                                  <Form.Item label="Khoa phòng Nhập viện tiếp nhận" name="inpatientDepartment" initialValue="Khoa Nội Tổng Hợp">
                                    <Select>
                                      <Option value="Khoa Hồi Sức Cấp Cứu (ICU)">Khoa Hồi Sức Cấp Cứu (ICU)</Option>
                                      <Option value="Khoa Nội Tổng Hợp">Khoa Nội Tổng Hợp</Option>
                                      <Option value="Khoa Tim Mạch Can Thiệp">Khoa Tim Mạch Can Thiệp</Option>
                                      <Option value="Khoa Ngoại Tiêu Hóa">Khoa Ngoại Tiêu Hóa</Option>
                                      <Option value="Khoa Chấn Thương Chỉnh Hình">Khoa Chấn Thương Chỉnh Hình</Option>
                                    </Select>
                                  </Form.Item>
                                </Col>
                                <Col span={12}>
                                  <Form.Item label="Lý do & Chỉ định Nhập viện" name="inpatientReason" initialValue="Theo dõi huyết động và điều trị tích cực">
                                    <Input placeholder="Nhập lý do nhập viện..." />
                                  </Form.Item>
                                </Col>
                              </Row>
                            </div>
                          );
                        }
                        if (disp === 'outpatient') {
                          return (
                            <div style={{ backgroundColor: isDarkMode ? '#1e293b' : '#f0fdf4', padding: 14, borderRadius: 10, border: '1px solid #bbf7d0', marginBottom: 12 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                <span style={{ fontWeight: 700, color: '#16a34a', fontSize: 13 }}>
                                  📅 LẬP GIẤY HẸN TÁI KHÁM & CẤP MÃ QR (THEO LƯU ĐỒ 1 & 2)
                                </span>
                                <Tag color="green">Mẫu Bộ Y Tế</Tag>
                              </div>
                              <Row gutter={[12, 12]}>
                                <Col xs={24} sm={8}>
                                  <Form.Item label="Thời gian Hẹn Tái khám" name="followUpDays" initialValue={7}>
                                    <Select>
                                      <Option value={3}>Sau 3 ngày (Đánh giá đáp ứng cấp tính)</Option>
                                      <Option value={7}>Sau 7 ngày (Uống hết đơn thuốc)</Option>
                                      <Option value={14}>Sau 14 ngày (Đợt kháng sinh 2 tuần)</Option>
                                      <Option value={30}>Sau 30 ngày (Bệnh mãn tính / Định kỳ)</Option>
                                    </Select>
                                  </Form.Item>
                                </Col>
                                <Col xs={24} sm={16}>
                                  <Form.Item label="Lời dặn Bác sĩ khi Tái khám" name="followUpNote" initialValue="Nhịn ăn sáng nếu cần làm lại xét nghiệm máu. Mang theo giấy hẹn và đơn thuốc cũ khi đến khám.">
                                    <Input placeholder="Dặn dò bệnh nhân khi quay lại tái khám..." />
                                  </Form.Item>
                                </Col>
                              </Row>
                            </div>
                          );
                        }
                        if (disp === 'transfer') {
                          return (
                            <div style={{ backgroundColor: isDarkMode ? '#1e293b' : '#fef2f2', padding: 12, borderRadius: 8, border: '1px solid #fecaca', marginBottom: 12 }}>
                              <Row gutter={12}>
                                <Col span={12}>
                                  <Form.Item label="Bệnh viện Tuyến trên Tiếp nhận" name="transferHospital" initialValue="Bệnh viện Chợ Rẫy">
                                    <Input placeholder="vd: BV Chợ Rẫy / BV Bạch Mai..." />
                                  </Form.Item>
                                </Col>
                                <Col span={12}>
                                  <Form.Item label="Lý do Chuyển Tuyến (Mẫu 14)" name="transferReason" initialValue="Vượt quá năng lực chuyên môn kỹ thuật của cơ sở">
                                    <Input placeholder="Nhập lý do chuyển viện..." />
                                  </Form.Item>
                                </Col>
                              </Row>
                            </div>
                          );
                        }
                        return null;
                      }}
                    </Form.Item>
                  </div>
                ),
              },
              {
                key: 'paraclinical',
                label: (
                  <span>
                    <ExperimentOutlined /> III. Chỉ Định Cận Lâm Sàng ({services.length})
                  </span>
                ),
                children: (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <Space wrap>
                        <Text strong style={{ color: isDarkMode ? '#f8fafc' : '#0f172a' }}>Danh mục Dịch vụ Cận Lâm Sàng chỉ định</Text>
                        <Tag color="blue">{services.length} Chỉ định</Tag>
                        <Tag color="cyan">Thu phí & Quyết toán: Quầy Thu Ngân</Tag>
                      </Space>
                      <Button
                        icon={<PlusOutlined />}
                        onClick={handleAddService}
                        type="primary"
                        style={{ backgroundColor: '#0284c7' }}
                      >
                        Thêm Chỉ Định CLS
                      </Button>
                    </div>

                    {services.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '24px 0', color: '#94a3b8' }}>
                        Chưa có chỉ định Cận lâm sàng. Bấm nút <strong>"Thêm Chỉ Định CLS"</strong> nếu cần chỉ định Xét nghiệm / X-quang / Siêu âm.
                      </div>
                    ) : (
                      services.map((s, idx) => {
                        const matched = serviceCatalogItems.find(
                          (c) => s.serviceName.includes(c.code) || s.serviceName === `${c.code} - ${c.name}`
                        );
                        const serviceCategories = Array.from(new Set(serviceCatalogItems.map((c) => c.category)));
                        return (
                          <Card
                            key={idx}
                            size="small"
                            style={{
                              marginBottom: 10,
                              borderRadius: 10,
                              border: '1px solid #bae6fd',
                              background: '#f0f9ff',
                            }}
                          >
                            <Row gutter={[10, 10]} align="middle">
                              <Col xs={24} md={10}>
                                <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 2 }}>
                                  Dịch vụ kỹ thuật CLS (Chọn từ danh mục sổ xuống):
                                </Text>
                                <Select
                                  showSearch
                                  style={{ width: '100%' }}
                                  placeholder="🔍 Chọn hoặc tìm kiếm dịch vụ Cận lâm sàng..."
                                  value={matched ? matched.code : (s.serviceName || undefined)}
                                  onChange={(val) => handleSelectService(idx, val)}
                                  filterOption={(input, option) =>
                                    (option?.label as string || '').toLowerCase().includes(input.toLowerCase())
                                  }
                                >
                                  {serviceCategories.map((cat) => (
                                    <OptGroup key={cat} label={cat}>
                                      {serviceCatalogItems
                                        .filter((c) => c.category === cat)
                                        .map((c) => (
                                          <Option key={c.code} value={c.code} label={`${c.code} ${c.name}`}>
                                            <span><strong>{c.code}</strong> - {c.name}</span>
                                          </Option>
                                        ))}
                                    </OptGroup>
                                  ))}
                                </Select>
                              </Col>
                              <Col xs={14} md={7}>
                                <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 2 }}>
                                  Nhóm & Phòng thực hiện:
                                </Text>
                                <Tag color="geekblue" style={{ width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {matched?.room || s.serviceCategory || 'Phòng Xét Nghiệm'}
                                </Tag>
                              </Col>
                              <Col xs={8} md={5}>
                                <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 2 }}>
                                  Trạng thái:
                                </Text>
                                <Tag color="orange">{s.status || 'Đã chỉ định'}</Tag>
                              </Col>
                              <Col xs={2} md={1} style={{ textAlign: 'right' }}>
                                <Button
                                  icon={<DeleteOutlined />}
                                  danger
                                  type="text"
                                  onClick={() => handleRemoveService(idx)}
                                />
                              </Col>
                            </Row>
                          </Card>
                        );
                      })
                    )}
                  </div>
                ),
              },
              {
                key: 'prescription',
                label: (
                  <span>
                    <MedicineBoxOutlined /> IV. Kê Đơn Thuốc Điện Tử ({prescriptions.length})
                  </span>
                ),
                children: (
                  <div style={{ marginTop: 12 }}>
                    {/* Dynamic AI Safety Warning Banner with Clinical Severity */}
                    {drugSafetyWarnings.length > 0 && (
                      <Alert
                        type="warning"
                        showIcon
                        icon={<RobotOutlined style={{ color: '#ef4444', fontSize: 24 }} />}
                        message={
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <strong style={{ color: '#b91c1c', fontSize: 14 }}>
                              Rà Soát An Toàn Dược Lâm Sàng & Dị Ứng Thuốc (AI CDSS):
                            </strong>
                            <Tag color="cyan">🔒 Đã khử danh tính PII/PHI</Tag>
                          </div>
                        }
                        description={
                          <div style={{ marginTop: 6 }}>
                            <ul style={{ margin: 0, paddingLeft: 18 }}>
                              {drugSafetyWarnings.map((w, i) => {
                                const isCritical = w.includes('🔴') || w.includes('CHỐNG CHỈ ĐỊNH') || w.includes('SỐC PHẢN VỆ') || w.includes('CẤP 1');
                                return (
                                  <li
                                    key={i}
                                    style={{
                                      color: isCritical ? '#b91c1c' : '#b45309',
                                      fontWeight: isCritical ? 700 : 600,
                                      marginTop: 6,
                                      lineHeight: 1.5,
                                    }}
                                  >
                                    {w}
                                  </li>
                                );
                              })}
                            </ul>
                            <div style={{ marginTop: 10, fontSize: 11, color: '#64748b', fontStyle: 'italic' }}>
                              * Căn cứ: Dược thư Quốc gia Việt Nam 2024 & Hướng dẫn Dược lâm sàng Bộ Y Tế.
                            </div>
                          </div>
                        }
                        style={{
                          marginBottom: 16,
                          borderRadius: 12,
                          border: '1px solid #fca5a5',
                          backgroundColor: isDarkMode ? '#1e1b1b' : '#fef2f2',
                        }}
                      />
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <Space wrap>
                        <Text strong style={{ color: isDarkMode ? '#f8fafc' : '#0f172a' }}>Danh mục Thuốc kê trong đơn</Text>
                        <Tag color="green">{prescriptions.length} Loại thuốc</Tag>
                        <Tag color="cyan">Xuất đơn & Quyết toán: Quầy Thu Ngân</Tag>
                      </Space>
                      <Space>
                        <Button
                          icon={<RobotOutlined style={{ color: '#0284c7' }} />}
                          onClick={handleRunDrugSafetyCheck}
                          loading={drugSafetyLoading}
                          style={{ borderColor: '#0284c7', color: '#0284c7' }}
                        >
                          AI Rà Soát Dị Ứng & Tương Tác
                        </Button>
                        <Button icon={<PlusOutlined />} onClick={handleAddMedicine} type="primary" style={{ backgroundColor: '#0284c7' }}>
                          Thêm Thuốc
                        </Button>
                      </Space>
                    </div>

                    {prescriptions.map((p, idx) => {
                      const matchedDrug = drugCatalogItems.find(
                        (d) =>
                          (p.nationalDrugCode && d.code.toUpperCase() === p.nationalDrugCode.toUpperCase()) ||
                          d.name.toLowerCase() === (p.medicineName || '').toLowerCase()
                      );
                      const drugCategories = Array.from(new Set(drugCatalogItems.map((d) => d.category)));
                      return (
                        <Card
                          key={idx}
                          size="small"
                          style={{
                            marginBottom: 10,
                            borderRadius: 10,
                            border: '1px solid #bae6fd',
                            background: '#f8fafc',
                          }}
                        >
                          <Row gutter={[10, 10]} align="middle">
                            <Col xs={24} md={8}>
                              <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 2 }}>
                                Tên thuốc & Hàm lượng (Chọn từ danh mục):
                              </Text>
                              <Select
                                showSearch
                                style={{ width: '100%' }}
                                placeholder="💊 Chọn hoặc gõ tìm kiếm tên thuốc / hoạt chất..."
                                value={matchedDrug ? matchedDrug.code : (p.medicineName || undefined)}
                                onChange={(val) => handleSelectMedicine(idx, val)}
                                filterOption={(input, option) =>
                                  (option?.label as string || '').toLowerCase().includes(input.toLowerCase())
                                }
                              >
                                {drugCategories.map((cat) => (
                                  <OptGroup key={cat} label={`💊 ${cat}`}>
                                    {drugCatalogItems
                                      .filter((d) => d.category === cat)
                                      .map((d) => (
                                        <Option key={d.code} value={d.code} label={`${d.code} ${d.name} ${d.activeIngredient}`}>
                                          <span>
                                            <strong>{d.name}</strong>{' '}
                                            <span style={{ color: '#64748b', fontSize: 11 }}>({d.activeIngredient})</span>
                                          </span>
                                        </Option>
                                      ))}
                                  </OptGroup>
                                ))}
                              </Select>
                            </Col>
                            <Col xs={12} sm={6} md={3}>
                              <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 2 }}>
                                ĐVT:
                              </Text>
                              <Input
                                value={p.unit}
                                readOnly
                                style={{ backgroundColor: isDarkMode ? '#1e293b' : '#f1f5f9', fontWeight: 600, textAlign: 'center' }}
                              />
                            </Col>
                            <Col xs={12} sm={6} md={3}>
                              <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 2 }}>
                                Số lượng:
                              </Text>
                              <InputNumber
                                min={1}
                                max={100}
                                value={p.quantity}
                                onChange={(val) => {
                                  const updated = [...prescriptions];
                                  updated[idx].quantity = Number(val) || 1;
                                  setPrescriptions(updated);
                                }}
                                style={{ width: '100%', fontWeight: 700, color: '#0284c7' }}
                              />
                            </Col>
                            <Col xs={20} sm={20} md={9}>
                              <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 2 }}>
                                Hướng dẫn liều dùng & Cách uống:
                              </Text>
                              <Input
                                placeholder="Gợi ý: Sáng 1v, Tối 1v sau ăn"
                                value={p.dosageInstruction}
                                onChange={(e) => {
                                  const updated = [...prescriptions];
                                  updated[idx].dosageInstruction = e.target.value;
                                  setPrescriptions(updated);
                                }}
                              />
                            </Col>
                            <Col xs={4} sm={4} md={1} style={{ textAlign: 'right' }}>
                              <Button
                                icon={<DeleteOutlined />}
                                danger
                                type="text"
                                onClick={() => handleRemoveMedicine(idx)}
                              />
                            </Col>
                          </Row>
                        </Card>
                      );
                    })}
                  </div>
                ),
              },
            ]}
          />

          <div style={{ textAlign: 'right', marginTop: 24 }}>
            <Space>
              <Button onClick={() => setIsModalOpen(false)}>Hủy bỏ</Button>
              <RbacButton
                allowed={permissions.canPrescribe}
                lockTooltip={permissions.getLockTooltip('canPrescribe')}
                type="primary"
                htmlType="submit"
                size="large"
                icon={<SaveOutlined />}
                loading={submitting}
                allowedStyle={{ backgroundColor: '#0284c7', borderColor: '#0284c7' }}
              >
                {editingExamId ? 'Cập Nhật Hồ Sơ Khám' : 'Lưu Bệnh Án & Chỉ Định'}
              </RbacButton>
            </Space>
          </div>
        </Form>
      </Modal>

      {/* Modal In Đơn Thuốc Điện Tử Chuẩn Bộ Y Tế */}
      <Modal
        title={
          <Space>
            <PrinterOutlined style={{ color: '#0284c7' }} />
            <span>Mẫu Đơn Thuốc Điện Tử Chuẩn Bộ Y Tế - {examToPrint?.examinationCode}</span>
          </Space>
        }
        open={isPrintModalOpen}
        onCancel={() => setIsPrintModalOpen(false)}
        width={750}
        footer={[
          <Button key="close" onClick={() => setIsPrintModalOpen(false)}>
            Đóng
          </Button>,
          <Button
            key="print"
            type="primary"
            icon={<PrinterOutlined />}
            style={{ backgroundColor: '#0284c7' }}
            onClick={() => {
              window.print();
              showToast('Đã gửi lệnh in đơn thuốc tới máy in!', 'success');
            }}
          >
            In Đơn Thuốc (Print A4)
          </Button>,
        ]}
      >
        {examToPrint && (
          <div id="printable-prescription" className="prescription-container">
            {/* National Header */}
            <div className="prescription-header-national">
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
              </div>
              <div style={{ fontSize: 11, fontWeight: 700, fontStyle: 'italic', marginBottom: 4 }}>
                Độc lập - Tự do - Hạnh phúc
              </div>
              <div style={{ width: 120, height: 1, backgroundColor: '#0284c7', margin: '4px auto' }} />
            </div>

            {/* Facility Header */}
            <div className="prescription-facility-info">
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#0369a1', textTransform: 'uppercase' }}>
                  {HOSPITAL_CONFIG.upperName}
                </div>
                <div style={{ fontSize: 11, color: '#475569' }}>
                  Địa chỉ: {HOSPITAL_CONFIG.address}
                </div>
                <div style={{ fontSize: 11, color: '#475569' }}>
                  Điện thoại: {HOSPITAL_CONFIG.deskPhone} • <strong>Mã CSKCB Quốc gia (BYT): {HOSPITAL_CONFIG.facilityCode}</strong>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <Tag color={examToPrint.nationalPrescriptionCode ? 'green' : 'blue'} style={{ fontFamily: 'monospace', fontSize: 12, padding: '3px 8px', fontWeight: 800 }}>
                  MÃ ĐƠN: {examToPrint.nationalPrescriptionCode || examToPrint.examinationCode}
                </Tag>
                <div style={{ fontSize: 10, color: examToPrint.nationalPrescriptionCode ? '#059669' : '#0369a1', fontWeight: 700, marginTop: 4 }}>
                  {examToPrint.nationalPrescriptionCode
                    ? '✔ ĐÃ LIÊN THÔNG CỔNG ĐƠN THUỐC QUỐC GIA (TT 26/2025)'
                    : 'Đơn điện tử nội viện (Chờ liên thông Cổng ĐTQG)'}
                </div>
              </div>
            </div>

            {/* Prescription Title */}
            <div className="prescription-title-main">
              <h2>ĐƠN THUỐC ĐIỆN TỬ QUỐC GIA (E-PRESCRIPTION)</h2>
              <p>(Ban hành theo Thông tư 26/2025/TT-BYT & Quyết định 808/QĐ-BYT của Bộ Y Tế)</p>
            </div>

            {/* Patient Administrative Info */}
            <div className="prescription-info-grid">
              <div>
                Họ và tên người bệnh: <strong style={{ textTransform: 'uppercase', color: '#0369a1', fontSize: 14 }}>{examToPrint.patientName}</strong>
              </div>
              <div>
                Tuổi / Giới tính: <strong>{examToPrint.patientAge} tuổi • {examToPrint.patientGender}</strong>
              </div>
              <div>
                Mã định danh BN: <strong style={{ fontFamily: 'monospace' }}>{examToPrint.patientCode}</strong>
              </div>
              <div>
                Chỉ số sinh hiệu: <strong>{examToPrint.pulseRate} bpm • {examToPrint.bloodPressure} mmHg</strong>
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                Chẩn đoán bệnh chính (ICD-10 TT 06/2026): <strong style={{ color: '#0284c7', fontSize: 14 }}>[{examToPrint.icd10Code}] {examToPrint.icd10Name}</strong>
                {examToPrint.diseaseStage && <Tag color="blue" style={{ marginLeft: 8 }}>{examToPrint.diseaseStage}</Tag>}
              </div>
              {examToPrint.secondaryDiagnoses && examToPrint.secondaryDiagnoses.length > 0 && (
                <div style={{ gridColumn: 'span 2', fontSize: 12, color: '#64748b' }}>
                  Bệnh kèm theo / Biến chứng (TT 06/2026):{' '}
                  <strong style={{ color: '#475569' }}>
                    {examToPrint.secondaryDiagnoses.map((s) => `[${s.icd10Code}] ${s.icd10Name}`).join('; ')}
                  </strong>
                </div>
              )}
            </div>

            {/* Medicine Prescription Table */}
            <div style={{ fontWeight: 700, color: '#0369a1', marginBottom: 8, fontSize: 13 }}>
              💊 CHỈ ĐỊNH DÙNG THUỐC ĐIỆN TỬ (THEO DANH MỤC THUỐC DÙNG CHUNG BỘ Y TẾ):
            </div>
            <table className="prescription-table">
              <thead>
                <tr>
                  <th style={{ width: '5%', textAlign: 'center' }}>STT</th>
                  <th style={{ width: '38%' }}>Tên thuốc, Biệt dược & Hoạt chất</th>
                  <th style={{ width: '16%' }}>Hàm lượng & Đường dùng</th>
                  <th style={{ width: '8%', textAlign: 'center' }}>Số lượng</th>
                  <th style={{ width: '8%', textAlign: 'center' }}>ĐVT</th>
                  <th style={{ width: '25%' }}>Liều dùng & Cách sử dụng</th>
                </tr>
              </thead>
              <tbody>
                {examToPrint.prescriptionDetails?.map((item, idx) => (
                  <tr key={idx}>
                    <td style={{ textAlign: 'center', fontWeight: 700 }}>{idx + 1}</td>
                    <td>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{item.medicineName}</div>
                      <div style={{ fontSize: 10.5, color: '#0369a1' }}>
                        Hoạt chất: {item.activeIngredient || 'Theo danh mục thuốc BV'} • Mã thuốc: {item.nationalDrugCode || 'Chờ gán mã'}
                      </div>
                    </td>
                    <td style={{ fontSize: 11 }}>
                      <div>{item.concentration || 'Theo biệt dược'}</div>
                      <div style={{ color: '#64748b' }}>{item.administrationRoute || 'Đường uống'}</div>
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 800, color: '#0284c7' }}>{item.quantity}</td>
                    <td style={{ textAlign: 'center' }}>{item.unit}</td>
                    <td style={{ fontStyle: 'italic', color: '#334155', fontSize: 11 }}>
                      {item.dosageInstruction || 'Sáng 1 viên, Tối 1 viên sau ăn'} (Dùng {item.durationDays || 7} ngày)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Advice & Verification Footer */}
            <div className="prescription-footer">
              <div style={{ maxWidth: '50%' }}>
                <div style={{ fontWeight: 700, color: '#0369a1', marginBottom: 4 }}>📌 Lời dặn của Bác sĩ điều trị:</div>
                <div style={{ fontSize: 11, color: '#475569', fontStyle: 'italic', lineHeight: 1.6 }}>
                  1. Uống thuốc đúng liều lượng, đúng thời gian theo hướng dẫn.<br />
                  2. Tái khám sau khi hết thuốc hoặc có dấu hiệu bất thường.<br />
                  3. Quét mã QR bên cạnh để tra cứu đơn thuốc điện tử trên Cổng Donthuocquocgia.vn.
                </div>
              </div>

              {/* Dynamic QR Verification Box */}
              <div className="prescription-qr-box">
                <QRCodeSVG
                  value={`https://donthuocquocgia.vn/tra-cuu?code=${encodeURIComponent(examToPrint.nationalPrescriptionCode || examToPrint.examinationCode)}&cskcb=${HOSPITAL_CONFIG.facilityCode}`}
                  size={76}
                  level="H"
                  includeMargin={false}
                />
                <div style={{ fontSize: 9, color: '#0369a1', fontWeight: 800, textAlign: 'center', marginTop: 3 }}>
                  CỔNG ĐƠN THUỐC QG (ERX)
                </div>
              </div>

              {/* Doctor Sign Box - Chuẩn Thông Tư 32/2023/TT-BYT */}
              <div style={{ textAlign: 'center', minWidth: 200 }}>
                <div style={{ fontSize: 11, color: '#64748b' }}>
                  {HOSPITAL_CONFIG.cityPrintLabel}, ngày {new Date().getDate()} tháng {new Date().getMonth() + 1} năm {new Date().getFullYear()}
                </div>
                <div style={{ fontWeight: 800, color: '#0f172a', marginTop: 2, fontSize: 12 }}>BÁC SĨ ĐIỀU TRỊ KÊ ĐƠN</div>
                <div
                  style={{
                    border: '1.5px dashed #10b981',
                    padding: '6px 12px',
                    borderRadius: 8,
                    display: 'inline-block',
                    marginTop: 6,
                    backgroundColor: '#ecfdf5',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ fontSize: 10, color: '#059669', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <SafetyCertificateOutlined /> CHỮ KÝ SỐ ĐÃ XÁC THỰC
                  </div>
                  <div style={{ fontSize: 12.5, color: '#047857', fontWeight: 800, marginTop: 2 }}>
                    {examToPrint.doctorName || 'Bác sĩ điều trị'}
                  </div>
                  <div style={{ fontSize: 10, color: '#15803d', marginTop: 2 }}>
                    Số GPHN: <strong>{examToPrint.doctorLicenseNumber || 'Chưa cập nhật'}</strong>
                  </div>
                  <div style={{ fontSize: 9.5, color: '#166534', lineHeight: 1.3 }}>
                    Phạm vi: {examToPrint.doctorScopeOfPractice || 'Theo chứng chỉ hành nghề TT 32/2023/TT-BYT'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Drawer Xem Chi Tiết Bệnh Án EMR */}
      <Drawer
        title={
          <Space>
            <FileTextOutlined style={{ color: '#0284c7' }} />
            <span>Hồ sơ Bệnh án EMR - {selectedExam?.examinationCode}</span>
          </Space>
        }
        open={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        width={650}
      >
        {selectedExam && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {selectedExam.isDigitallySigned ? (
              <Alert
                type="success"
                showIcon
                icon={<SafetyCertificateOutlined />}
                message="Đã xác thực Chữ ký số Bác sĩ (SmartCA):"
                description={`Ký bởi: ${selectedExam.doctorName} • Chứng thư: ${selectedExam.signatureCertificateSerial || 'SmartCA-VNPT'}`}
              />
            ) : (
              <Alert
                type="warning"
                showIcon
                icon={<LockOutlined />}
                message="Hồ sơ chưa ký số SmartCA:"
                description="Sau khi hoàn tất kết luận & đơn thuốc, Bác sĩ cần thực hiện Ký số EMR để hoàn tất giá trị pháp lý."
                action={
                  <RbacButton
                    allowed={permissions.canSignEMR}
                    lockTooltip={permissions.getLockTooltip('canSignEMR')}
                    size="small"
                    type="primary"
                    onClick={() => {
                      setIsDrawerOpen(false);
                      navigate('/emr', { state: { patientId: selectedExam.patientId, examinationId: selectedExam.id } });
                    }}
                  >
                    Ký số EMR
                  </RbacButton>
                }
              />
            )}

            <Card size="small" title="1. Thông tin Bệnh nhân">
              <Text style={{ display: 'block' }}>Họ tên: <strong>{selectedExam.patientName}</strong></Text>
              <Text style={{ display: 'block' }}>Tuổi/Giới tính: <strong>{selectedExam.patientAge} tuổi ({selectedExam.patientGender})</strong></Text>
              <Text style={{ display: 'block' }}>Mã Bệnh nhân: <strong>{selectedExam.patientCode}</strong></Text>
            </Card>

            <Card size="small" title="2. Chỉ số Sinh hiệu (Vitals)">
              <Text style={{ display: 'block' }}>💓 Mạch: <strong>{selectedExam.pulseRate} bpm</strong> • 🌡️ Nhiệt độ: <strong>{selectedExam.temperature}°C</strong></Text>
              <Text style={{ display: 'block' }}>🩸 Huyết áp: <strong>{selectedExam.bloodPressure} mmHg</strong> • ⚖️ BMI: <strong>{selectedExam.bmi} kg/m²</strong></Text>
            </Card>

            <Card size="small" title="3. Mô hình SOAP & ICD-10">
              <Text style={{ display: 'block' }}>S (Triệu chứng): {selectedExam.subjective}</Text>
              <Text style={{ display: 'block' }}>A (Mã ICD-10): <Tag color="cyan">{selectedExam.icd10Code}</Tag> {selectedExam.icd10Name}</Text>
              <Text style={{ display: 'block' }}>P (Xử trí): {selectedExam.plan}</Text>
            </Card>

            <Card size="small" title="4. Đơn thuốc Điện tử">
              {selectedExam.prescriptionDetails.map((p, idx) => (
                <div key={idx} style={{ marginBottom: 6 }}>
                  <Text strong>{idx + 1}. {p.medicineName}</Text> ({p.quantity} {p.unit})
                  <br />
                  <Text type="secondary" style={{ fontSize: 12 }}>HDSD: {p.dosageInstruction}</Text>
                </div>
              ))}
            </Card>

            {selectedExam.serviceOrderDetails && selectedExam.serviceOrderDetails.length > 0 && (
              <Card
                size="small"
                title="5. Chỉ Định Cận Lâm Sàng (CLS / Xét Nghiệm / CĐHA)"
                extra={
                  <RbacButton
                    allowed={permissions.isDoctor || permissions.isNurse || permissions.isAdmin}
                    lockTooltip="Chỉ Bác sĩ hoặc Nhân viên Y tế được phép nhập kết quả CLS"
                    size="small"
                    type="primary"
                    onClick={() => handleOpenClsResultModal(selectedExam)}
                  >
                    Nhập / Cập nhật KQ CLS
                  </RbacButton>
                }
              >
                {selectedExam.serviceOrderDetails.map((s, idx) => (
                  <div key={idx} style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div>
                      <Text strong>{idx + 1}. {s.serviceName}</Text>
                      <br />
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {s.serviceCategory} • KQ: <strong>{s.result || 'Chưa có kết quả'}</strong>
                      </Text>
                    </div>
                    <Tag color={s.status === 'Đã có kết quả' || s.status === 'Hoàn thành' ? 'success' : 'warning'}>
                      {s.status || 'Chờ thực hiện'}
                    </Tag>
                  </div>
                ))}
              </Card>
            )}
          </div>
        )}
      </Drawer>

      {/* Modal Quét QR / Tiếp Nhận Bệnh Nhân Quay Lại (Đọc Kết Quả CLS - Mắt xích 6) */}
      <Modal
        title={
          <Space>
            <QrcodeOutlined style={{ color: '#ea580c', fontSize: 20 }} />
            <span style={{ fontWeight: 700, color: '#0f172a' }}>
              Quét QR / Tiếp Nhận Bệnh Nhân Quay Lại (Đọc Kết Quả CLS)
            </span>
          </Space>
        }
        open={isClsReturnModalOpen}
        onCancel={() => {
          setIsClsReturnModalOpen(false);
          setClsReturnInputCode('');
        }}
        footer={null}
        width={560}
      >
        <div style={{ textAlign: 'center', padding: '16px 0' }}>
          <div
            style={{
              width: 140,
              height: 140,
              margin: '0 auto 16px',
              border: '2px dashed #ea580c',
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#fff7ed',
            }}
          >
            <QRCodeSVG value={clsReturnInputCode || 'HOSPITAL-CLS-RETURN-SAMPLE'} size={110} />
          </div>

          <Text strong style={{ fontSize: 15, display: 'block', marginBottom: 6 }}>
            Bệnh nhân đưa mã QR hoặc phiếu chỉ định CLS trước đầu đọc tại cửa phòng khám
          </Text>
          <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 16 }}>
            Hệ thống tự động đồng bộ kết quả Xét nghiệm & CĐHA từ hệ thống LIS/PACS và kích hoạt hàng đợi đọc kết quả ưu tiên.
          </Text>

          <Input.Search
            placeholder="Quét mã QR hoặc nhập Mã BN (Ví dụ: BN001)..."
            value={clsReturnInputCode}
            onChange={(e) => setClsReturnInputCode(e.target.value)}
            onSearch={handleClsReturnScan}
            loading={clsReturnSubmitting}
            enterButton={
              <Button type="primary" loading={clsReturnSubmitting} style={{ backgroundColor: '#ea580c', borderColor: '#ea580c' }}>
                Xác Nhận Quay Lại
              </Button>
            }
            size="large"
            autoFocus
          />

          {import.meta.env.DEV && (
            <div style={{ marginTop: 16, textAlign: 'left', background: '#f8fafc', padding: 12, borderRadius: 8 }}>
              <Text strong style={{ fontSize: 12, color: '#64748b' }}>
                ⚡ Test nhanh QR (Chế độ DEV):
              </Text>
              <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {queueList.slice(0, 3).map((q) => (
                  <Tag
                    key={q.id}
                    color="orange"
                    style={{ cursor: 'pointer', padding: '4px 8px' }}
                    onClick={() => {
                      setClsReturnInputCode(q.patientCode);
                    }}
                  >
                    #{q.sequenceNumber} - {q.patientName} ({q.patientCode})
                  </Tag>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Modal In Giấy Hẹn Tái Khám Chuẩn Bộ Y Tế Kèm Mã QR (Lưu Đồ 1 & 2) */}
      <Modal
        title={
          <Space>
            <CalendarOutlined style={{ color: '#7c3aed', fontSize: 18 }} />
            <span style={{ fontWeight: 700 }}>Giấy Hẹn Tái Khám - {HOSPITAL_CONFIG.name}</span>
          </Space>
        }
        open={isAppointmentSlipModalOpen}
        onCancel={() => setIsAppointmentSlipModalOpen(false)}
        footer={[
          <Button key="close" onClick={() => setIsAppointmentSlipModalOpen(false)}>
            Đóng
          </Button>,
          <Button
            key="print"
            type="primary"
            icon={<PrinterOutlined />}
            style={{ backgroundColor: '#7c3aed', borderColor: '#7c3aed' }}
            onClick={() => window.print()}
          >
            In Giấy Hẹn Tái Khám
          </Button>,
        ]}
        width={580}
      >
        {appointmentSlipData && (
          <div
            id="printable-appointment-slip"
            style={{
              padding: 24,
              backgroundColor: '#fff',
              border: '2px solid #ddd6fe',
              borderRadius: 12,
              color: '#0f172a',
            }}
          >
            <div style={{ textAlign: 'center', borderBottom: '2px solid #7c3aed', paddingBottom: 12, marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 800, textTransform: 'uppercase', color: '#0369a1' }}>
                {HOSPITAL_CONFIG.licenseIssuer.toUpperCase()} • {HOSPITAL_CONFIG.upperName}
              </div>
              <div style={{ fontSize: 20, fontWeight: 900, color: '#7c3aed', margin: '6px 0 2px' }}>
                GIẤY HẸN TÁI KHÁM
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>
                Mã giấy hẹn: <strong>{appointmentSlipData.appointmentCode}</strong> • Ngày lập: {new Date().toLocaleDateString('vi-VN')}
              </div>
            </div>

            <div style={{ fontSize: 14, lineHeight: 1.8 }}>
              <div>• Họ và tên người bệnh: <strong style={{ fontSize: 15, textTransform: 'uppercase' }}>{appointmentSlipData.patientName}</strong></div>
              <div>• Tuổi/Giới tính: <strong>{appointmentSlipData.patientAge} tuổi ({appointmentSlipData.patientGender})</strong> • Mã BN: <strong style={{ color: '#0284c7' }}>{appointmentSlipData.patientCode}</strong></div>
              <div>• Chẩn đoán đợt khám này: <strong>{appointmentSlipData.diagnosis}</strong></div>
              <div style={{ backgroundColor: '#f5f3ff', padding: '8px 12px', borderRadius: 8, margin: '8px 0', border: '1px solid #ddd6fe' }}>
                <div>• Hẹn tái khám vào ngày: <strong style={{ color: '#7c3aed', fontSize: 16 }}>{appointmentSlipData.appointmentDate}</strong></div>
                <div>• Khoa phòng tái khám: <strong>{appointmentSlipData.departmentName}</strong></div>
                <div>• Bác sĩ hẹn khám: <strong>{appointmentSlipData.doctorName}</strong></div>
              </div>
              <div>• Lời dặn Bác sĩ: <em>{appointmentSlipData.notes}</em></div>
            </div>

            <Divider style={{ margin: '14px 0' }} />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ textAlign: 'center' }}>
                <QRCodeSVG value={appointmentSlipData.qrValue} size={110} />
                <div style={{ fontSize: 10, color: '#64748b', marginTop: 4, fontFamily: 'monospace' }}>
                  Quét QR tại Bàn Sàng lọc / Kiosk
                </div>
              </div>

              <div style={{ textAlign: 'center', minWidth: 200 }}>
                <div style={{ fontSize: 12, fontStyle: 'italic', color: '#64748b' }}>
                  {HOSPITAL_CONFIG.cityPrintLabel}, ngày {new Date().getDate()} tháng {new Date().getMonth() + 1} năm {new Date().getFullYear()}
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, margin: '4px 0 45px' }}>BÁC SĨ ĐIỀU TRỊ</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#0369a1' }}>{appointmentSlipData.doctorName}</div>
              </div>
            </div>
          </div>
        )}
      </Modal>
      {/* Modal Nhập & Chứng thực Kết quả Cận Lâm Sàng (LIS / PACS) */}
      <Modal
        title={
          <Space>
            <ExperimentOutlined style={{ color: '#0284c7', fontSize: 18 }} />
            <span style={{ fontWeight: 700, color: '#0369a1' }}>
              Nhập & Chứng Thực Kết Quả Cận Lâm Sàng ({clsTargetExam?.examinationCode})
            </span>
          </Space>
        }
        open={isClsResultModalOpen}
        onCancel={() => {
          setIsClsResultModalOpen(false);
          setClsTargetExam(null);
        }}
        onOk={handleSaveClsResults}
        confirmLoading={clsSaving}
        okText="Lưu Kết Quả CLS"
        cancelText="Đóng"
        width={680}
      >
        {clsTargetExam && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0' }}>
            <Alert
              type="info"
              showIcon
              message={`Bệnh nhân: ${clsTargetExam.patientName} (${clsTargetExam.patientCode})`}
              description="Nhân viên Y tế / Kỹ thuật viên / Bác sĩ nhập kết quả thực tế từ máy xét nghiệm hoặc chẩn đoán hình ảnh để hệ thống cập nhật trạng thái 'Đã có kết quả'."
            />
            {clsDrafts.length === 0 ? (
              <Text type="secondary">Phiếu khám này chưa có chỉ định CLS nào.</Text>
            ) : (
              clsDrafts.map((item, idx) => (
                <Card
                  key={item.id || `${item.serviceName}-${idx}`}
                  size="small"
                  style={{ borderRadius: 10, border: '1px solid #bae6fd', backgroundColor: isDarkMode ? '#1e293b' : '#f0f9ff' }}
                >
                  <Row gutter={[12, 8]} align="middle">
                    <Col xs={24} sm={15}>
                      <Text strong style={{ color: isDarkMode ? '#f8fafc' : '#0f172a' }}>
                        {idx + 1}. {item.serviceName}
                      </Text>
                      <div style={{ fontSize: 11, color: '#64748b' }}>{item.serviceCategory || 'Cận lâm sàng'}</div>
                    </Col>
                    <Col xs={24} sm={9}>
                      <Select
                        value={item.status}
                        style={{ width: '100%' }}
                        onChange={(val) => {
                          const next = [...clsDrafts];
                          next[idx] = { ...next[idx], status: val };
                          setClsDrafts(next);
                        }}
                      >
                        <Option value="Chờ thực hiện">Chờ thực hiện</Option>
                        <Option value="Đang thực hiện">Đang thực hiện</Option>
                        <Option value="Đã có kết quả">Đã có kết quả</Option>
                      </Select>
                    </Col>
                    <Col span={24}>
                      <TextArea
                        rows={2}
                        placeholder="Nhập chỉ số xét nghiệm hoặc kết luận hình ảnh (VD: Bạch cầu 11.2 G/L; Phổi sáng đều, không thấy thâm nhiễm)..."
                        value={item.result}
                        onChange={(e) => {
                          const next = [...clsDrafts];
                          next[idx] = {
                            ...next[idx],
                            result: e.target.value,
                            status: e.target.value.trim() ? 'Đã có kết quả' : next[idx].status,
                          };
                          setClsDrafts(next);
                        }}
                      />
                    </Col>
                  </Row>
                </Card>
              ))
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
