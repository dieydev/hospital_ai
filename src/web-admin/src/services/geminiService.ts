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
  status: 'SUCCESS' | 'WARNING' | 'ERROR' | 'BLOCKED';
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

type AIActionType = 'CHAT_ASSISTANT' | 'ICD10_SUGGESTION' | 'DRUG_SAFETY_CHECK' | 'EMR_SUMMARY';

const MAX_PROMPT_LENGTH = 2000;

function getCurrentDoctorInfo() {
  const user = useAuthStore.getState().user;
  return {
    doctorName: user?.hoTen || 'Nhân viên Y tế',
    userRole: user?.chucDanh || user?.vaiTro?.[0] || 'Doctor',
  };
}

export interface ClinicalAIPatientContext {
  patientId?: string;
  patientLookupQuery?: string;
}

function extractPatientLookupQuery(rawPrompt: string): string | undefined {
  if (!rawPrompt) return undefined;
  const codeMatch = rawPrompt.match(/\b(BN[0-9]{4,14})\b/i);
  if (codeMatch) return codeMatch[1].toUpperCase();

  const vnWord =
    '[A-ZÀÁẢÃẠÂẦẤẨẪẬĂẰẮẲẴẶÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ][a-zàáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]+';
  const nameRegex = new RegExp(
    `(?:\\b(?:bệnh\\s*nhân|người\\s*bệnh|bn)\\s*(?:tên\\s*(?:là)?|:)?\\s+)(${vnWord}(?:\\s+${vnWord}){1,4})`,
    'i'
  );
  const nameMatch = rawPrompt.match(nameRegex);
  if (nameMatch?.[1]) return nameMatch[1].trim();
  return undefined;
}

export const geminiService = {
  /**
   * Fetch AI Audit Logs from MongoDB Store via Backend API (Admin only)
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
   * Prompt Injection Protection: Tuyệt đối KHÔNG gửi SystemPrompt từ Client; System Prompt cố định trên Backend.
   */
  async askGemini(
    prompt: string,
    actionType: AIActionType = 'CHAT_ASSISTANT',
    sanitizationOptions?: SanitizationOptions,
    patientContext?: ClinicalAIPatientContext
  ): Promise<GeminiResponse> {
    const trimmed = (prompt || '').trim();
    if (trimmed.length < 3 || trimmed.length > MAX_PROMPT_LENGTH) {
      return {
        text: `Nội dung câu hỏi lâm sàng phải từ 3 đến ${MAX_PROMPT_LENGTH} ký tự.`,
        sources: ['Kiểm tra đầu vào'],
        modelUsed: 'Input Validator',
        piiSanitized: false,
        success: false,
      };
    }

    const docInfo = getCurrentDoctorInfo();
    const detectedLookup = patientContext?.patientLookupQuery || extractPatientLookupQuery(trimmed);
    const sanitization = sanitizeMedicalPromptForAI(trimmed, {
      ...sanitizationOptions,
      knownDoctorName: sanitizationOptions?.knownDoctorName || docInfo.doctorName,
    });
    const sanitizedPrompt = sanitization.sanitizedText;

    try {
      const response = await api.post('/ai/ask', {
        prompt: sanitizedPrompt,
        actionType,
        patientId: patientContext?.patientId || undefined,
        patientLookupQuery: detectedLookup,
      }, { timeout: 35000 });

      return {
        text: response.data?.text || '',
        sources: response.data?.sources || ['Google Gemini Clinical AI (Backend Secured)'],
        modelUsed: response.data?.modelUsed,
        piiSanitized: sanitization.piiRedactedCount > 0 || Boolean(patientContext?.patientId || detectedLookup),
        success: response.data?.success !== false,
      };
    } catch (err: any) {
      const status = err?.response?.status;
      const serverData = err?.response?.data;
      const reason =
        status === 403
          ? 'Tài khoản hiện tại không thuộc đội ngũ y tế (Doctor, Nurse, Triage, Pharmacy, Admin) nên không được phép sử dụng Trợ lý AI Lâm sàng.'
          : status === 429
            ? serverData?.message || 'Bạn đã vượt quá giới hạn tần suất gọi Trợ lý AI. Vui lòng thử lại sau ít phút.'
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
   * Gợi ý mã ICD-10 dựa trên triệu chứng, sinh hiệu và tiền sử tối thiểu đã khử PII của ca bệnh hiện tại.
   */
  async suggestICD10(context: string | ICD10ClinicalContext): Promise<ICD10SuggestionItem[]> {
    const docInfo = getCurrentDoctorInfo();

    let subjective = '';
    let vitalsSummary = '';
    let historySummary = '';
    let patientDetails = '';
    let sanitizationOpts: SanitizationOptions = { knownDoctorName: docInfo.doctorName };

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

      // Data Minimization: Chỉ giữ tuổi & giới tính phục vụ lâm sàng, không truyền tên/mã BN
      if (context.patientAge || context.patientGender) {
        patientDetails = `Nhân khẩu học (ẩn danh): Giới tính: ${context.patientGender || 'Không rõ'}, Tuổi: ${context.patientAge || 'Không rõ'}`;
      }
    }

    const rawPrompt = [subjective, vitalsSummary, historySummary, patientDetails].filter(Boolean).join('. ');
    const sanitization = sanitizeMedicalPromptForAI(rawPrompt, sanitizationOpts);

    const prompt = `Dựa CHỈ trên dữ liệu lâm sàng thực tế đã ẩn danh sau: "${sanitization.sanitizedText}".
Đề xuất tối đa 3 mã ICD-10 tham khảo (1 CHÍNH, tối đa 2 PHÂN_BIỆT) dưới dạng mảng JSON hợp lệ:
[{"code":"MÃ_ICD","name":"Tên bệnh chuẩn ICD-10","match":"Phù hợp cao","category":"CHÍNH","rationale":"Căn cứ lâm sàng"}]`;

    const res = await this.askGemini(prompt, 'ICD10_SUGGESTION', sanitizationOpts);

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
   * Kiểm tra An toàn Đơn thuốc, Dị ứng & Bệnh nền qua Backend (khử PII & Data Minimization trước khi gửi).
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
    let sanOpts: SanitizationOptions = {};

    if (Array.isArray(paramsOrPrescriptions)) {
      prescriptions = paramsOrPrescriptions;
      allergies = legacyAllergies;
    } else {
      prescriptions = paramsOrPrescriptions.prescriptions || [];
      allergies = paramsOrPrescriptions.allergies || [];
      medicalHistory = paramsOrPrescriptions.medicalHistory || '';
      sanOpts = {
        knownPatientName: paramsOrPrescriptions.patientName,
        knownPatientCode: paramsOrPrescriptions.patientCode,
        patientAge: paramsOrPrescriptions.patientAge,
        patientGender: paramsOrPrescriptions.patientGender,
      };
    }

    if (prescriptions.length === 0) return [];

    // Khử PII các trường dị ứng & bệnh nền trên Client trước khi gửi API (Data Minimization)
    const rawAllergies = allergies.length > 0 ? allergies.join(', ') : '';
    const sanitizedAllergies = rawAllergies
      ? sanitizeMedicalPromptForAI(rawAllergies, sanOpts).sanitizedText
      : undefined;
    const sanitizedConditions = medicalHistory
      ? sanitizeMedicalPromptForAI(medicalHistory, sanOpts).sanitizedText
      : undefined;

    const result = await this.checkDrugInteractions({
      medicines: prescriptions.slice(0, 30).map((p) => ({
        medicineName: sanitizeMedicalPromptForAI(p.medicineName, sanOpts).sanitizedText,
        activeIngredient: p.activeIngredient
          ? sanitizeMedicalPromptForAI(p.activeIngredient, sanOpts).sanitizedText
          : undefined,
        dosage: p.dosageInstruction
          ? sanitizeMedicalPromptForAI(p.dosageInstruction, sanOpts).sanitizedText
          : undefined,
      })),
      patientAllergies: sanitizedAllergies,
      patientConditions: sanitizedConditions,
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
    // Khử PII bổ sung và chỉ gửi dữ liệu tối thiểu
    const payload = {
      medicines: (data.medicines || []).slice(0, 30).map((m) => ({
        medicineName: sanitizeMedicalPromptForAI(m.medicineName || '').sanitizedText,
        activeIngredient: m.activeIngredient
          ? sanitizeMedicalPromptForAI(m.activeIngredient).sanitizedText
          : undefined,
        dosage: m.dosage ? sanitizeMedicalPromptForAI(m.dosage).sanitizedText : undefined,
      })),
      patientAllergies: data.patientAllergies
        ? sanitizeMedicalPromptForAI(data.patientAllergies).sanitizedText
        : undefined,
      patientConditions: data.patientConditions
        ? sanitizeMedicalPromptForAI(data.patientConditions).sanitizedText
        : undefined,
    };

    const response = await api.post('/ai/check-drug-interactions', payload, { timeout: 35000 });
    return response.data;
  },
};
