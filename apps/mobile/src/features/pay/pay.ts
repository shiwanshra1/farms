import { upiIntent, upiRef, type Booking, type SetupProject } from '@anvaddya/shared';

export interface PayInfo {
  amountRs: number;
  intent: string;
  payee: string;
}

/** §12.1 booking pay: the farmer pays the partner the final price once the work is done. */
export function bookingPay(b: Pick<Booking, 'status' | 'priceRs' | 'partnerUpi' | 'partnerName'> & { id: string }): PayInfo | null {
  if (b.status !== 'done' || !b.priceRs || !b.partnerUpi) return null;
  const payee = b.partnerName ?? b.partnerUpi;
  const intent = upiIntent({ vpa: b.partnerUpi, name: payee, amountRs: b.priceRs, ref: `BK${b.id}`, note: `Anvaddya booking ${b.id.slice(0, 8)}` });
  return intent ? { amountRs: b.priceRs, intent, payee } : null;
}

/** What is left to pay on a setup quote: farmer's share minus recorded payments. */
export function setupDue(p: Pick<SetupProject, 'quote' | 'payments'>): number {
  if (!p.quote || p.quote.status !== 'accepted') return 0;
  const paid = (p.payments ?? []).reduce((s, x) => s + x.amountRs, 0);
  return Math.max(0, p.quote.totalRs - p.quote.subsidyRs - paid);
}

/** §12.1 setup pay: the company's UPI ID from content; the farmer may pay in parts. */
export function setupPay(p: Pick<SetupProject, 'quote' | 'payments'> & { id: string }, payTo: { upiId: string; name: string } | undefined, amountRs: number): PayInfo | null {
  if (!payTo?.upiId || amountRs <= 0 || amountRs > setupDue(p)) return null;
  const intent = upiIntent({ vpa: payTo.upiId, name: payTo.name, amountRs, ref: `SP${p.id}`, note: `Anvaddya setup ${p.id.slice(0, 8)}` });
  return intent ? { amountRs, intent, payee: payTo.name } : null;
}

/** The optional UPI ref the payer types: blank is fine; otherwise letters and digits. */
export function cleanRef(s: string): { ok: true; ref?: string } | { ok: false } {
  const v = s.replace(/\s+/g, '');
  if (!v) return { ok: true };
  return upiRef.safeParse(v).success ? { ok: true, ref: v } : { ok: false };
}
