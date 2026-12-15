import { sanitizeMedicalPromptForAI, SanitizationOptions } from '../utils/aiPrivacySanitizer';
import { useAuthStore } from '../store/useAuthStore';
import api from './api';

export interface GeminiResponse {
  text: string;
  sources?: string[];
  icd10Suggestions?: ICD10SuggestionItem[];
  drugWarnings?: string[];
  modelUsed?: string;
  piiSanitized?: boolean;
  success?: boolean;
}

export interface MongoAILogDocument {
  id?: string;
  _id: string;
  timestamp: string;
  userRole: string;
  doctorName: string;
  actionType: 'CHAT_ASSISTANT' | 'ICD10_SUGGESTION' | 'DRUG_SAFETY_CHECK' | 'EMR_SUMMARY';
  modelUsed: string;
  promptText: string;
  responseText: string;
  latencyMs: number;
  piiRedacted: boolean;
  redactedCategories?: string[];
  sources?: string[];
  status: 'SUCCESS' | 'WARNING' | 'ERROR';
}

export interface ICD10ClinicalContext {
  subjective: string;
  vitals?: {
    pulse?: number;
    temp?: number;
    bp?: string;
    respiratoryRate?: number;
    bmi?: number;
    weight?: number;
    height?: number;
  };
  medicalHistory?: string;
  patientAge?: number;
  patientGender?: string;
  patientName?: string;
  patientCode?: string;
}

export interface ICD10SuggestionItem {
  code: string;
  name: string;
  match: string;
  category?: 'CHÍNH' | 'PHÂN_BIỆT';
  rationale?: string;
}

export interface DrugSafetyCheckParams {
  prescriptions: Array<{
    medicineName: string;
    activeIngredient?: string;
    dosageInstruction?: string;
    quantity?: number;
    unit?: string;
  }>;
  allergies?: string[];
  medicalHistory?: string;
  patientAge?: number;
  patientGender?: string;
  patientName?: string;
  patientCode?: string;
}

function getCurrentDoctorInfo() {
  const user = useAuthStore.getState().user;
  return {
    doctorName: user?.hoTen || 'Nhân viên Y tế',
    userRole: user?.chucDanh || user?.vaiTro?.[0] || 'Doctor',
  };
}

export const geminiService = {
  /**
   * Fetch all AI Logs from MongoDB Store via Backend API (Admin only)
   */
  async getAILogsFromMongo(): Promise<MongoAILogDocument[]> {
    try {
      const response = await api.get('/ailogs');
      const items = Array.isArray(response.data) ? response.data : [];
      return items.map((doc: any, idx: number) => {
        const resolvedId = String(doc?._id || doc?.id || `ai-log-${idx}`);
        return {
          ...doc,
          id: resolvedId,
          _id: resolvedId,
          doctorName: doc?.doctorName || 'Bác sĩ',
          promptText: doc?.promptText || '',
          responseText: doc?.responseText || '',
          actionType: doc?.actionType || 'CHAT_ASSISTANT',
        };
      });
    } catch (error) {
      console.error('Failed to fetch AI logs from Backend:', error);
      return [];
    }
  },

  /**
   * Hỏi đáp trợ lý AI y tế qua Backend Proxy bảo mật.
   * Không tự bịa câu trả lời mẫu nếu dịch vụ AI ngoại tuyến hoặc người dùng không thuộc đội ngũ y tế.
   */
  async askGemini(
    prompt: string,
    customSystemPrompt?: string,
    sanitizationOptions?: SanitizationOptions
  ): Promise<GeminiResponse> {
    const sanitization = sanitizeMedicalPromptForAI(prompt, sanitizationOptions);
    const sanitizedPrompt = sanitization.sanitizedText;

    const systemPrompt =
      customSystemPrompt ||
      `Bạn là Trợ lý AI Y tế Lâm sàng (Clinical CDSS) hỗ trợ riêng cho đội ngũ y tế Bệnh viện Hospital AI.
QUY TẮC CỐT LÕI:
- Chỉ trả lời các nội dung chuyên môn y tế dựa trên thông tin thực tế được cung cấp; tuyệt đối không tự bịa chỉ số xét nghiệm, bệnh án giả định hoặc độ tin cậy phần trăm.
- Dữ liệu đã được khử danh tính PII theo Luật Bảo vệ DLCN 91/2025/QH15 & chuẩn HIPAA.
- Luôn nêu rõ phạm vi tham khảo để nhân viên y tế / bác sĩ đối chiếu chuyên môn trước khi quyết định.`;

    try {
      const response = await api.post('/ai/ask', {
        prompt: sanitizedPrompt,
        systemPrompt,
        actionType: 'CHAT_ASSISTANT',
      });

      return {
        text: response.data?.text || '',
        sources: response.data?.sources || ['Google Gemini Clinical AI (Backend Secured)'],
        modelUsed: response.data?.modelUsed,
        piiSanitized: sanitization.piiRedactedCount > 0,
        success: response.data?.success !== false,
      };
    } catch (err: any) {
      const status = err?.response?.status;
      const serverData = err?.response?.data;
      const reason =
        status === 403
          ? 'Tài khoản hiện tại không thuộc đội ngũ y tế (Doctor, Nurse, Triage, Pharmacy, Admin) nên không được phép sử dụng Trợ lý AI Lâm sàng.'
          : serverData?.text ||
            serverData?.message ||
            'Dịch vụ AI Gemini hiện chưa sẵn sàng (chưa cấu hình GEMINI_API_KEY hoặc mất kết nối máy chủ). Hệ thống không tự sinh khuyến nghị y khoa khi thiếu căn cứ.';

      return {
        text: reason,
        sources: ['Thông báo hệ thống'],
        modelUsed: serverData?.modelUsed || 'Unavailable',
        piiSanitized: sanitization.piiRedactedCount > 0,
        success: false,
      };
    }
  },

  /**
   * Gợi ý mã ICD-10 dựa trên triệu chứng, sinh hiệu và tiền sử thực tế của ca bệnh hiện tại.
   * Tuyệt đối không bịa kết quả J02.9 hay phần trăm giả khi dịch vụ AI không khả dụng.
   */
  async suggestICD10(context: string | ICD10ClinicalContext): Promise<ICD10SuggestionItem[]> {
    const docInfo = getCurrentDoctorInfo();

    let subjective = '';
    let vitalsSummary = '';
    let historySummary = '';
    let patientDetails = '';
    let sanitizationOpts: SanitizationOptions = {};

    if (typeof context === 'string') {
      subjective = context;
    } else {
      subjective = context.subjective || '';
      sanitizationOpts = {
        knownPatientName: context.patientName,
        knownPatientCode: context.patientCode,
        patientAge: context.patientAge,
        patientGender: context.patientGender,
        knownDoctorName: docInfo.doctorName,
      };

      if (context.vitals) {
        const v = context.vitals;
        const vParts: string[] = [];
        if (v.temp) vParts.push(`Nhiệt độ: ${v.temp}°C`);
        if (v.pulse) vParts.push(`Mạch: ${v.pulse} l/p`);
        if (v.bp) vParts.push(`Huyết áp: ${v.bp} mmHg`);
        if (v.respiratoryRate) vParts.push(`Nhịp thở: ${v.respiratoryRate} l/p`);
        if (v.bmi) vParts.push(`BMI: ${v.bmi}`);
        if (vParts.length > 0) vitalsSummary = `Sinh hiệu: ${vParts.join(', ')}`;
      }

      if (context.medicalHistory) {
        historySummary = `Tiền sử bệnh lý: ${context.medicalHistory}`;
      }

      if (context.patientAge || context.patientGender) {
        patientDetails = `Nhân khẩu học (đã ẩn danh): Giới tính: ${context.patientGender || 'Không rõ'}, Tuổi: ${context.patientAge || 'Không rõ'}`;
      }
    }

    const rawPrompt = [subjective, vitalsSummary, historySummary, patientDetails].filter(Boolean).join('. ');
    const sanitization = sanitizeMedicalPromptForAI(rawPrompt, sanitizationOpts);

    const prompt = `Dựa CHỈ trên dữ liệu lâm sàng thực tế sau: "${sanitization.sanitizedText}".
Hãy đề xuất tối đa 3 mã ICD-10 tham khảo theo chuẩn Bộ Y Tế Việt Nam gồm 1 mã CHÍNH và tối đa 2 mã PHÂN_BIỆT.
Yêu cầu:
- Căn cứ trực tiếp từ triệu chứng/sinh hiệu được cung cấp, KHÔNG bịa thêm triệu chứng hay số liệu xét nghiệm không có.
- Không bịa phần trăm thống kê; trường "match" chỉ ghi định tính ("Phù hợp cao", "Trung bình", "Cần phân biệt").
Trả về DUY NHẤT mảng JSON hợp lệ:
[
  {"code": "MÃ_ICD", "name": "Tên bệnh chuẩn ICD-10", "match": "Phù hợp cao", "category": "CHÍNH", "rationale": "Căn cứ trực tiếp từ triệu chứng đầu vào."}
]`;

    const res = await this.askGemini(
      prompt,
      'Bạn là Chuyên gia Mã hóa Lâm sàng ICD-10 hỗ trợ Bác sĩ Bộ Y Tế.',
      sanitizationOpts
    );

    if (res.success === false) {
      throw new Error(res.text || 'Dịch vụ AI gợi ý ICD-10 chưa khả dụng.');
    }

    const jsonMatch = res.text.match(/\[\s*\{[\s\S]*\}\s*\]/);
    if (!jsonMatch) {
      throw new Error('Phản hồi AI không đúng định dạng danh sách ICD-10 hợp lệ.');
    }

    const parsed = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error('AI không tìm thấy đủ dữ liệu lâm sàng để đề xuất mã ICD-10.');
    }

    return parsed.map((item: any) => ({
      code: String(item.code || '').trim(),
      name: String(item.name || '').trim(),
      match: String(item.match || 'Tham khảo').trim(),
      category: item.category === 'CHÍNH' ? 'CHÍNH' : 'PHÂN_BIỆT',
      rationale: item.rationale ? String(item.rationale).trim() : '',
    }));
  },

  /**
   * Kiểm tra An toàn Đơn thuốc, Dị ứng & Tương tác Thuốc qua nguồn chuẩn duy nhất trên Backend
   * (Kết hợp Ma trận Dược thư Quốc gia tất định + Gemini AI nếu trực tuyến, kèm MongoDB audit log).
   */
  async checkDrugSafety(
    paramsOrPrescriptions: DrugSafetyCheckParams | Array<{
      medicineName: string;
      activeIngredient?: string;
      dosageInstruction?: string;
      quantity?: number;
      unit?: string;
    }>,
    legacyAllergies: string[] = []
  ): Promise<string[]> {
    let prescriptions: Array<{
      medicineName: string;
      activeIngredient?: string;
      dosageInstruction?: string;
      quantity?: number;
      unit?: string;
    }> = [];
    let allergies: string[] = [];
    let medicalHistory = '';

    if (Array.isArray(paramsOrPrescriptions)) {
      prescriptions = paramsOrPrescriptions;
      allergies = legacyAllergies;
    } else {
      prescriptions = paramsOrPrescriptions.prescriptions || [];
      allergies = paramsOrPrescriptions.allergies || [];
      medicalHistory = paramsOrPrescriptions.medicalHistory || '';
    }

    if (prescriptions.length === 0) return [];

    const result = await this.checkDrugInteractions({
      medicines: prescriptions.map((p) => ({
        medicineName: p.medicineName,
        activeIngredient: p.activeIngredient,
        dosage: p.dosageInstruction,
        unit: p.unit,
        quantity: p.quantity,
      })),
      patientAllergies: allergies.length > 0 ? allergies.join(', ') : undefined,
      patientConditions: medicalHistory || undefined,
    });

    const pairs = Array.isArray(result?.interactions) ? result.interactions : [];
    return pairs.map((pair: any) => {
      const sev = String(pair.severity || 'MODERATE').toUpperCase();
      const prefix =
        sev === 'CONTRAINDICATED'
          ? '🔴 [CHỐNG CHỈ ĐỊNH]'
          : sev === 'HIGH'
            ? '🔴 [MỨC ĐỘ CAO]'
            : '⚠️ [THẬN TRỌNG]';
      const sourceNote = pair.source ? ` (${pair.source})` : '';
      return `${prefix} ${pair.drugA} ⟷ ${pair.drugB}: ${pair.clinicalEffect} — Hướng xử trí: ${pair.managementAdvice}${sourceNote}`;
    });
  },

  /**
   * Phân tích Hình ảnh Y khoa (X-Quang, CT, MRI, Phiếu xét nghiệm) qua Backend Gemini Vision
   */
  async analyzeMedicalImage(data: {
    imageBase64: string;
    mimeType?: string;
    modality?: string;
    clinicalNote?: string;
    patientAge?: number;
    patientGender?: string;
  }) {
    const response = await api.post('/ai/analyze-image', data);
    return response.data;
  },

  /**
   * Kiểm tra Tương tác Thuốc Đa đơn Dược thư Quốc gia + Gemini AI (Backend)
   */
  async checkDrugInteractions(data: {
    medicines: Array<{
      medicineName: string;
      activeIngredient?: string;
      dosage?: string;
      unit?: string;
      quantity?: number;
    }>;
    patientAllergies?: string;
    patientConditions?: string;
  }) {
    const response = await api.post('/ai/check-drug-interactions', data);
    return response.data;
  },
};
