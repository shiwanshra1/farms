import { z } from 'zod';
import { UPI_ID_RE } from './models/farmer';

/** A UPI transaction reference (UTR or app ref) the payer types after paying: letters and digits. */
export const upiRef = z.string().trim().regex(/^[A-Za-z0-9]{6,40}$/, 'Write the UPI reference from your app');

export interface UpiIntentInput {
  /** Payee UPI ID, e.g. ravi.k@okaxis. */
  vpa: string;
  /** Payee name shown in the UPI app. */
  name: string;
  /** Whole rupees, above 0. */
  amountRs: number;
  /** Our reference for this payment, e.g. a booking id (letters and digits are kept, ≤ 35). */
  ref: string;
  /** Short note shown to the payer (defaults to the reference). */
  note?: string;
}

/**
 * §12.1 UPI intent: `upi://pay?pa=<vpa>&pn=<name>&am=<amount>&tr=<ref>&tn=<note>&cu=INR`. Opens the
 * payer's UPI app (and is what the QR carries). Free, no gateway. Returns null for a bad UPI ID or
 * amount, so the caller hides the Pay button rather than sending money nowhere.
 */
export function upiIntent(p: UpiIntentInput): string | null {
  const vpa = p.vpa.trim();
  if (!UPI_ID_RE.test(vpa)) return null;
  if (!Number.isInteger(p.amountRs) || p.amountRs <= 0 || p.amountRs > 1_00_00_000) return null;
  const tr = p.ref.replace(/[^A-Za-z0-9]/g, '').slice(0, 35);
  if (!tr) return null;
  const name = p.name.trim().slice(0, 50) || vpa;
  const note = (p.note ?? tr).trim().slice(0, 50);
  const q = [
    `pa=${encodeURIComponent(vpa).replace(/%40/g, '@')}`,
    `pn=${encodeURIComponent(name)}`,
    `am=${p.amountRs}.00`,
    `tr=${tr}`,
    `tn=${encodeURIComponent(note)}`,
    'cu=INR',
  ];
  return `upi://pay?${q.join('&')}`;
}
