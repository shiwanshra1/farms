/** ₹ with Indian digit grouping: 125000 -> ₹1,25,000. Input in paise. */
export function formatINR(paise: number, opts: { decimals?: boolean } = {}): string {
  const rupees = paise / 100;
  const neg = rupees < 0;
  const abs = Math.abs(rupees);
  const whole = Math.floor(abs);
  const fraction = opts.decimals ? (abs - whole).toFixed(2).slice(1) : '';
  return `${neg ? '-' : ''}₹${groupIndian(opts.decimals ? whole : Math.round(abs))}${fraction}`;
}

export function groupIndian(n: number): string {
  const s = Math.trunc(Math.abs(n)).toString();
  if (s.length <= 3) return s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}

/** "2.5 bigha (1.6 acre)" */
export function formatArea(acres: number, local?: { value: number; label: string }): string {
  const a = `${round(acres)} acre`;
  return local && local.label !== 'acre' ? `${round(local.value)} ${local.label} (${a})` : a;
}

const round = (n: number) => (Math.round(n * 10) / 10).toString();

/** Normalises an Indian mobile number to E.164. Returns null if invalid. */
export function toE164India(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(local) ? `+91${local}` : null;
}

/** Masks a phone for logs and staff views: +91******3210 */
export function maskPhone(e164: string): string {
  return e164.length > 7 ? `${e164.slice(0, 3)}${'*'.repeat(e164.length - 7)}${e164.slice(-4)}` : '****';
}
