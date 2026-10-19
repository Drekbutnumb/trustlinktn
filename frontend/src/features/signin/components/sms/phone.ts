export const COUNTRY_PREFIX = "+216";

export const CODE_LENGTH = 6;

export function isValidPhone(digits: string): boolean {
  return /^[2-9]\d{7}$/.test(digits);
}

export function cleanPhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length > 8 && digits.startsWith("00216")) digits = digits.slice(5);
  else if (digits.length > 8 && digits.startsWith("216")) digits = digits.slice(3);
  return digits.slice(0, 8);
}

export function formatPhone(digits: string): string {
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)} ${digits.slice(2)}`;
  return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}

export function toE164(digits: string): string {
  return `${COUNTRY_PREFIX}${digits}`;
}

export function formatFullPhone(digits: string): string {
  return `${COUNTRY_PREFIX} ${formatPhone(digits)}`;
}

export function editedPhone(previous: string, raw: string, caret: number | null): string {
  const digits = cleanPhone(raw);
  if (digits !== previous || raw.length >= formatPhone(previous).length) return digits;
  const before = raw.slice(0, caret ?? raw.length).replace(/\D/g, "").length;
  if (before === 0) return digits;
  return previous.slice(0, before - 1) + previous.slice(before);
}

export function cleanCode(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
}
