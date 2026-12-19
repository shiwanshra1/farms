import { toE164India, type BUYER_KINDS, type BuyerBusiness } from '@anvaddya/shared';

/** C20 buyers directory (§9.2): traders, FPOs, processors and cold stores farmers can call. */
export type DirBuyer = Omit<BuyerBusiness, 'createdAt' | 'updatedAt' | 'schemaVersion'> & { id: string };
export interface BuyerForm { name: string; kind: (typeof BUYER_KINDS)[number]; crops: string; phone: string; whatsapp: boolean; verified: boolean; note: string }
export const emptyBuyerForm: BuyerForm = { name: '', kind: 'trader', crops: '', phone: '', whatsapp: false, verified: false, note: '' };

/** Checks the form like the rules do; crops are content crop ids, comma separated. */
export function buildBuyer(f: BuyerForm, place: { districtId: string; stateId: string }) {
  const name = f.name.trim();
  if (!name || name.length > 120) return { ok: false as const, error: 'name' };
  const phone = toE164India(f.phone);
  if (!phone) return { ok: false as const, error: 'phone' };
  const cropIds = [...new Set(f.crops.split(',').map((c) => c.trim().toLowerCase()).filter(Boolean))];
  if (cropIds.length > 40 || cropIds.some((c) => !/^[a-z0-9_-]{1,40}$/.test(c))) return { ok: false as const, error: 'crops' };
  const note = f.note.trim().slice(0, 300);
  return { ok: true as const, doc: { name, kind: f.kind, cropIds, districtId: place.districtId, stateId: place.stateId, phone, whatsapp: f.whatsapp, verified: f.verified, ...(note ? { note } : {}) } };
}

export const toForm = (b: DirBuyer): BuyerForm => ({ name: b.name, kind: b.kind, crops: b.cropIds.join(', '), phone: b.phone.replace(/^\+91/, ''), whatsapp: b.whatsapp, verified: b.verified, note: b.note ?? '' });
