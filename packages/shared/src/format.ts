/** ₹ with Indian digit grouping: 125000 -> ₹1,25,000. Input in whole rupees. */
export function formatINR(rupees: number): string {
  const sign = rupees < 0 ? '-' : '';
  return `${sign}₹${groupIndian(Math.round(Math.abs(rupees)))}`;
}

export function groupIndian(n: number): string {
  const s = Math.trunc(Math.abs(n)).toString();
  if (s.length <= 3) return s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}

const round1 = (n: number) => (Math.round(n * 10) / 10).toString();

/** "2.5 bigha (1.6 acre)". Labels are passed in already translated. */
export function formatArea(
  acres: number,
  local?: { value: number; label: string },
  acreLabel = 'acre',
): string {
  const a = `${round1(acres)} ${acreLabel}`;
  return local && local.label !== acreLabel ? `${round1(local.value)} ${local.label} (${a})` : a;
}

/** Normalises an Indian mobile number to E.164. Returns null if invalid. */
export function toE164India(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let local = digits;
  if (digits.length === 12 && digits.startsWith('91')) local = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) local = digits.slice(1);
  return /^[6-9]\d{9}$/.test(local) ? `+91${local}` : null;
}

/** Masks a phone for staff views: +91******3210. Never log full phones. */
export function maskPhone(e164: string): string {
  return e164.length > 7
    ? `${e164.slice(0, 3)}${'*'.repeat(e164.length - 7)}${e164.slice(-4)}`
    : '****';
}
