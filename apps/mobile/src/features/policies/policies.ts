import { addDays, type Policy, type Season } from '@anvaddya/shared';
import { fireAtIST, REMINDER_HOUR_IST } from '@/features/alerts/reminders';

export type SavedPolicy = Omit<Policy, 'createdAt' | 'updatedAt' | 'schemaVersion'> & { id: string };

export interface PolicyDraft {
  scheme: Policy['scheme'] | null;
  policyNo: string;
  insurer: string;
  cropId: string | null;
  season: Season | null;
  year: string;
  sumInsured: string;
  premium: string;
  expiry: string;
}
export const emptyPolicy = (year: number): PolicyDraft => ({ scheme: null, policyNo: '', insurer: '', cropId: null, season: null, year: String(year), sumInsured: '', premium: '', expiry: '' });

export type PolicyError = 'policies.err.scheme' | 'policies.err.number' | 'policies.err.insurer' | 'policies.err.crop' | 'policies.err.season' | 'policies.err.year' | 'policies.err.money' | 'policies.err.expiry';

const rupees = (s: string): number | null | undefined => {
  const t = s.replace(/,/g, '').trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 && n <= 100_000_000 ? n : null;
};

/** The policy doc fields from the form (rules check the same). Pure. */
export function draftToPolicy(d: PolicyDraft): { ok: true; data: Omit<SavedPolicy, 'id'> } | { ok: false; error: PolicyError } {
  if (!d.scheme) return { ok: false, error: 'policies.err.scheme' };
  const policyNo = d.policyNo.trim();
  if (!policyNo || policyNo.length > 40) return { ok: false, error: 'policies.err.number' };
  const insurer = d.insurer.trim();
  if (!insurer || insurer.length > 80) return { ok: false, error: 'policies.err.insurer' };
  if (!d.cropId) return { ok: false, error: 'policies.err.crop' };
  if (!d.season) return { ok: false, error: 'policies.err.season' };
  const year = Number(d.year.trim());
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return { ok: false, error: 'policies.err.year' };
  const sum = rupees(d.sumInsured);
  const premium = rupees(d.premium);
  if (sum === null || premium === null) return { ok: false, error: 'policies.err.money' };
  const expiry = d.expiry.trim();
  if (expiry && (!/^\d{4}-\d{2}-\d{2}$/.test(expiry) || Number.isNaN(Date.parse(expiry)))) return { ok: false, error: 'policies.err.expiry' };
  return {
    ok: true,
    data: { scheme: d.scheme, policyNo, insurer, cropId: d.cropId, season: d.season, year, ...(sum !== undefined ? { sumInsuredRs: sum } : {}), ...(premium !== undefined ? { premiumRs: premium } : {}), ...(expiry ? { expiry } : {}) },
  };
}

/** Days before the policy end date that a phone reminder fires. */
export const POLICY_REMIND_DAYS = [7, 1] as const;

export interface PolicyReminder {
  id: string;
  policyId: string;
  daysLeft: number;
  expiry: string;
  policyNo: string;
  fireAt: Date;
}

/** Local reminders 7 days and 1 day before each policy ends, at the farmer's reminder hour. Pure. */
export function policyReminders(policies: SavedPolicy[], now: Date, hour: number = REMINDER_HOUR_IST): PolicyReminder[] {
  return policies
    .flatMap((p) =>
      p.expiry
        ? POLICY_REMIND_DAYS.map((daysLeft) => ({ id: `policy:${p.id}:${daysLeft}`, policyId: p.id, daysLeft, expiry: p.expiry!, policyNo: p.policyNo, fireAt: fireAtIST(addDays(p.expiry!, -daysLeft), hour) }))
        : [],
    )
    .filter((r) => r.fireAt.getTime() > now.getTime())
    .sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
}
