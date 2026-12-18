/**
 * Medical PII / PHI De-identification & Anonymization Engine for Third-Party AI Services
 * Tuân thủ Luật Bảo vệ DLCN 91/2025/QH15, Nghị định 13/2023/NĐ-CP & HIPAA Safe Harbor.
 */

export interface SanitizationOptions {
  knownPatientName?: string;
  knownPatientCode?: string;
  knownDoctorName?: string;
  patientAge?: number;
  patientGender?: string;
}

export interface SanitizationResult {
  sanitizedText: string;
  piiRedactedCount: number;
  redactedCategories: string[];
}

const VN_TITLE_WORD =
  '[A-ZÀÁẢÃẠÂẦẤẨẪẬĂẰẮẲẴẶÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ][a-zàáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]+';

export function sanitizeMedicalPromptForAI(
  inputText: string,
  options?: SanitizationOptions
): SanitizationResult {
  if (!inputText) {
    return { sanitizedText: '', piiRedactedCount: 0, redactedCategories: [] };
  }

  let sanitized = inputText;
  let count = 0;
  const categoriesSet = new Set<string>();

  // 0. Strip accidental API Keys
  const keyRegex = /\b(?:AIzaSy[A-Za-z0-9_-]{10,}|AQ\.[A-Za-z0-9_.-]{10,})\b/g;
  if (keyRegex.test(sanitized)) {
    count++;
    categoriesSet.add('API Key');
    sanitized = sanitized.replace(keyRegex, '[KEY_REDACTED]');
  }

  // 1. Redact CCCD / CMND (12 digits or 9 digits)
  const cccdRegex = /\b(0\d{11}|\d{9})\b/g;
  if (cccdRegex.test(sanitized)) {
    count++;
    categoriesSet.add('CCCD / CMND');
    sanitized = sanitized.replace(cccdRegex, '[CCCD_REDACTED]');
  }

  // 2. Redact Health Insurance Code / Thẻ BHYT
  const bhytRegex = /\b[A-Z]{2}\d{13}\b/gi;
  if (bhytRegex.test(sanitized)) {
    count++;
    categoriesSet.add('Mã thẻ BHYT');
    sanitized = sanitized.replace(bhytRegex, '[BHYT_REDACTED]');
  }

  // 3. Redact Phone Numbers (VN phone: 03x, 05x, 07x, 08x, 09x, +84)
  const phoneRegex = /(^|[^\w])(\+84|0)[35789][0-9]{8}\b/g;
  if (phoneRegex.test(sanitized)) {
    count++;
    categoriesSet.add('Số điện thoại');
    sanitized = sanitized.replace(phoneRegex, '$1[PHONE_REDACTED]');
  }

  // 4. Redact Email Addresses
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  if (emailRegex.test(sanitized)) {
    count++;
    categoriesSet.add('Địa chỉ Email');
    sanitized = sanitized.replace(emailRegex, '[EMAIL_REDACTED]');
  }

  // 5. Redact Specific House, Street, Ward, District, City Addresses
  const addressLabelRegex = /(địa chỉ|thường trú|nơi ở|chỗ ở|tạm trú|cư trú|ngụ tại|ở tại)\s*:?\s*[^,\n.;]+/gi;
  if (addressLabelRegex.test(sanitized)) {
    count++;
    categoriesSet.add('Địa chỉ riêng');
    sanitized = sanitized.replace(addressLabelRegex, '$1: [ADDRESS_REDACTED]');
  }

  const geoAddressRegex = /\b(?:số\s+\d+[A-Za-z0-9/]*\s+đường\s+[^,\n.;]+|(?:phường|xã|thị\s*trấn|quận|huyện|thị\s*xã|thành\s*phố|tp\.|tỉnh)\s+[^,\n.;]+)/gi;
  if (geoAddressRegex.test(sanitized)) {
    count++;
    categoriesSet.add('Địa chỉ riêng');
    sanitized = sanitized.replace(geoAddressRegex, '[ADDRESS_REDACTED]');
  }

  // 6. Redact Known Patient Name & Patient Code if provided
  if (options?.knownPatientName && options.knownPatientName.trim().length > 1) {
    const namePattern = new RegExp(options.knownPatientName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    if (namePattern.test(sanitized)) {
      count++;
      categoriesSet.add('Họ tên người bệnh');
      const safeLabel =
        options.patientAge && options.patientGender
          ? `[BN_${options.patientGender.toUpperCase()}_${options.patientAge}T]`
          : '[BỆNH_NHÂN_ANONYMIZED]';
      sanitized = sanitized.replace(namePattern, safeLabel);
    }
  }

  if (options?.knownPatientCode && options.knownPatientCode.trim().length > 1) {
    const codePattern = new RegExp(options.knownPatientCode.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    if (codePattern.test(sanitized)) {
      count++;
      categoriesSet.add('Mã số bệnh nhân (EMR ID)');
      sanitized = sanitized.replace(codePattern, '[MÃ_BN_ANONYMIZED]');
    }
  }

  // 7. Labeled & unlabeled Vietnamese person names (case-sensitive TitleCase for name tokens)
  const generalPatientNameRegex = new RegExp(
    `(bệnh nhân|người bệnh|họ và tên|họ tên|bn)\\s*:\\s*(${VN_TITLE_WORD}(?:\\s+${VN_TITLE_WORD})+)`,
    'gi'
  );
  if (generalPatientNameRegex.test(sanitized)) {
    count++;
    categoriesSet.add('Họ tên người bệnh');
    sanitized = sanitized.replace(generalPatientNameRegex, '$1: [BỆNH_NHÂN_ANONYMIZED]');
  }

  const inlineNameRegex = new RegExp(
    `(\\b(?:bệnh nhân|người bệnh|bn|ông|bà|anh|chị|cháu|bé|tên là)\\s+)(${VN_TITLE_WORD}(?:\\s+${VN_TITLE_WORD}){1,4})`,
    'g'
  );
  // Case-insensitive match only on prefix? Handle both capitalized & lowercase prefixes explicitly:
  const inlineNameRegexFull = new RegExp(
    `(\\b(?:[Bb]ệnh\\s+nhân|[Nn]gười\\s+bệnh|BN|bn|[Ôô]ng|[Bb]à|[Aa]nh|[Cc]hị|[Cc]háu|[Bb]é|[Tt]ên\\s+là)\\s+)(${VN_TITLE_WORD}(?:\\s+${VN_TITLE_WORD}){1,4})`,
    'g'
  );
  if (inlineNameRegex.test(sanitized) || inlineNameRegexFull.test(sanitized)) {
    count++;
    categoriesSet.add('Họ tên người bệnh');
    sanitized = sanitized.replace(inlineNameRegexFull, '$1[BỆNH_NHÂN_ANONYMIZED]');
  }

  // 8. General Patient Code (BN..., LK..., HS..., Mã BN...)
  const generalPatientCodeRegex = /\b(?:(?:BN|LK|HS)\d{4,14}|(?:mã\s*(?:bn|bệnh\s*nhân|hồ\s*sơ|lượt\s*khám))\s*:?\s*[\w\d-]+)\b/gi;
  if (generalPatientCodeRegex.test(sanitized)) {
    count++;
    categoriesSet.add('Mã số bệnh nhân (EMR ID)');
    sanitized = sanitized.replace(generalPatientCodeRegex, '[MÃ_BN_ANONYMIZED]');
  }

  // 9. Redact Known Doctor Name or general Doctor mentions
  if (options?.knownDoctorName && options.knownDoctorName.trim().length > 1) {
    const docPattern = new RegExp(options.knownDoctorName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    if (docPattern.test(sanitized)) {
      count++;
      categoriesSet.add('Danh tính Bác sĩ');
      sanitized = sanitized.replace(docPattern, '[BÁC_SĨ_ĐIỀU_TRỊ]');
    }
  }
  const generalDoctorRegex = new RegExp(
    `((?:BS|Bác\\s*sĩ)\\.?\\s*(?:CK[I|II]\\.?\\s*)?${VN_TITLE_WORD}(?:\\s+${VN_TITLE_WORD})+)`,
    'g'
  );
  if (generalDoctorRegex.test(sanitized)) {
    count++;
    categoriesSet.add('Danh tính Bác sĩ');
    sanitized = sanitized.replace(generalDoctorRegex, '[BÁC_SĨ_ĐIỀU_TRỊ]');
  }

  // 10. Date of Birth detailed day/month redaction (preserving age context)
  const dobRegex = /(ngày sinh|sinh ngày|ns)\s*:?\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-](\d{4}))/gi;
  if (dobRegex.test(sanitized)) {
    count++;
    categoriesSet.add('Ngày sinh chi tiết');
    sanitized = sanitized.replace(dobRegex, (_match, p1, _p2, p3) => {
      const birthYear = parseInt(p3, 10);
      const approxAge = !isNaN(birthYear) ? new Date().getFullYear() - birthYear : null;
      return approxAge ? `${p1}: [${approxAge} TUỔI]` : `${p1}: [NĂM_SINH_${p3}]`;
    });
  }

  return {
    sanitizedText: sanitized,
    piiRedactedCount: count,
    redactedCategories: Array.from(categoriesSet),
  };
}
