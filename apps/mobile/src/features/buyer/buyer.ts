import { h3CellFor, toE164India, type LatLng } from '@anvaddya/shared';

export interface BuyerForm {
  name: string;
  phone: string;
  villageName: string;
  districtId: string | null;
  stateId: string | null;
  point: LatLng | null;
}
export const emptyBuyerForm: BuyerForm = { name: '', phone: '', villageName: '', districtId: null, stateId: null, point: null };

/**
 * A39 light buyer sign-up (§9.1): name, phone, village, district and where they are (only the H3
 * res-7 cell is kept, never the point). Same checks as the rules.
 */
export function buildBuyerProfile(f: BuyerForm, consent: { noticeVersion: string; at: Date; language: string }) {
  const name = f.name.trim();
  if (!name) return { ok: false as const, error: 'buyer.err.name' };
  const phone = toE164India(f.phone);
  if (!phone) return { ok: false as const, error: 'buyer.err.phone' };
  const villageName = f.villageName.trim();
  if (!villageName) return { ok: false as const, error: 'buyer.err.village' };
  if (!f.districtId || !f.stateId) return { ok: false as const, error: 'buyer.err.district' };
  if (!f.point) return { ok: false as const, error: 'buyer.err.location' };
  return {
    ok: true as const,
    doc: { name: name.slice(0, 80), phone, villageName: villageName.slice(0, 80), districtId: f.districtId, stateId: f.stateId, cell: h3CellFor(f.point), consent },
  };
}
