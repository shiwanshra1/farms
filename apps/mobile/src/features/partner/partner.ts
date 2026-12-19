import type { BookingService, PARTNER_RADII_KM, PartnerApplyReq } from '@anvaddya/shared';

/** A28 partner mode (§10.2). Pure: the application form and what each job screen shows. */
export interface ApplyForm {
  name: string;
  phone: string;
  skills: BookingService[];
  machines: string[];
  radiusKm: (typeof PARTNER_RADII_KM)[number];
  centre: { lat: number; lng: number } | null;
  upiId: string;
}

export const emptyApply = (): ApplyForm => ({ name: '', phone: '', skills: [], machines: [], radiusKm: 10, centre: null, upiId: '' });

export type ApplyError = 'name' | 'phone' | 'skills' | 'centre' | 'upi';

export function buildApplication(f: ApplyForm): { ok: true; data: PartnerApplyReq } | { ok: false; error: ApplyError } {
  const name = f.name.trim();
  if (!name) return { ok: false, error: 'name' };
  const digits = f.phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  if (!/^[6-9]\d{9}$/.test(digits)) return { ok: false, error: 'phone' };
  if (!f.skills.length) return { ok: false, error: 'skills' };
  if (!f.centre) return { ok: false, error: 'centre' };
  const upi = f.upiId.trim();
  if (upi && !/^[\w.-]{2,256}@[a-zA-Z]{2,64}$/.test(upi)) return { ok: false, error: 'upi' };
  return {
    ok: true,
    data: {
      name: name.slice(0, 80),
      phone: `+91${digits}`,
      skills: f.skills,
      machines: f.skills.includes('equipment') ? f.machines : [],
      centre: { lat: Math.round(f.centre.lat * 1e5) / 1e5, lng: Math.round(f.centre.lng * 1e5) / 1e5 },
      radiusKm: f.radiusKm,
      ...(upi ? { upiId: upi } : {}),
    },
  };
}

export const toggle = <T,>(list: readonly T[], x: T): T[] => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

/** Minutes left in the current round (for "answer in N min"), or null. */
export function minutesLeft(roundEndsAt: string | undefined, now: Date): number | null {
  if (!roundEndsAt) return null;
  const ms = Date.parse(roundEndsAt) - now.getTime();
  return ms > 0 ? Math.ceil(ms / 60_000) : 0;
}
