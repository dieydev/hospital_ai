/**
 * Tính toán mức hưởng BHYT theo Quyết định 1351/QĐ-BHXH và Luật BHYT sửa đổi 51/2024/QH15.
 * Lưu ý về phân bổ thuốc: tham chiếu Thông tư 37/2024/TT-BYT (thuốc bổ/OTC ngoài danh mục không hưởng BHYT).
 */
const FULL_COVERAGE_PREFIXES = new Set([
  'CC', 'TE', 'CK', 'CB', 'KC', 'HN', 'DT', 'DK', 'XD', 'BT', 'PV',
]);

const NINETY_FIVE_PREFIXES = new Set(['HT', 'TC', 'CN']);

export function normalizeBhytCard(card?: string | null): string {
  if (!card) return '';
  return card.trim().toUpperCase().replace(/[\s-]+/g, '');
}

export function resolveBhytCoverageRate(card?: string | null): number {
  const clean = normalizeBhytCard(card);
  if (!clean) return 0;

  if (/^[A-Z]{2}[1-5]\d{12}$/.test(clean)) {
    const level = clean[2];
    if (level === '1' || level === '2' || level === '5') return 1.0;
    if (level === '3') return 0.95;
    return 0.8;
  }

  if (clean.length >= 3 && /^[A-Z]{2}/.test(clean)) {
    const prefix = clean.slice(0, 2);
    const level = clean[2];
    if (level >= '1' && level <= '5') {
      if (level === '1' || level === '2' || level === '5') return 1.0;
      if (level === '3') return 0.95;
      return 0.8;
    }
    if (FULL_COVERAGE_PREFIXES.has(prefix)) return 1.0;
    if (NINETY_FIVE_PREFIXES.has(prefix)) return 0.95;
    return 0.8;
  }

  if (/^\d{10}$/.test(clean)) {
    return 0.8;
  }

  return 0;
}

export function resolveBhytBenefitPercent(card?: string | null): number {
  return Math.round(resolveBhytCoverageRate(card) * 100);
}

export function resolveBhytBenefitDescription(card?: string | null): string {
  const pct = resolveBhytBenefitPercent(card);
  if (pct <= 0) return 'Không có BHYT (Tự túc 100%)';
  return `BHYT chi trả ${pct}% (QĐ 1351/QĐ-BHXH) — BN đồng chi trả ${100 - pct}%`;
}
