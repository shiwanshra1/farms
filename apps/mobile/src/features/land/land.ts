import type { LandListing } from '@anvaddya/shared';
import type { SavedPlot } from '@/features/plots/api';

export interface LandForm {
  kind: LandListing['kind'];
  plotId: string | null;
  price: string;
  priceUnit: LandListing['priceUnit'];
  leaseYears: string;
  road: boolean | null;
  recordNo: string;
  ownerName: string;
  declaration: LandListing['ownerDeclaration'] | null;
}

export const emptyLand = (kind: LandListing['kind']): LandForm => ({
  kind,
  plotId: null,
  price: '',
  priceUnit: kind === 'sell' ? 'per_acre' : 'per_acre_year',
  leaseYears: kind === 'lease_out' ? '1' : '',
  road: null,
  recordNo: '',
  ownerName: '',
  declaration: null,
});

export type LandFormError = 'landMkt.err.plot' | 'landMkt.err.price' | 'landMkt.err.years' | 'landMkt.err.owner' | 'landMkt.err.declare';

/**
 * §11.1 the listing doc as the owner saves it (pending): area, soil and water come from the field;
 * the boundary stays private (owner + staff) and buyers get only the village pin. Pure.
 */
export function buildLand(f: LandForm, plot: SavedPlot | undefined, me: { farmerId: string; villageId?: string; villageName: string; districtId: string; stateId: string }): { ok: true; doc: Record<string, unknown> } | { ok: false; error: LandFormError } {
  if (!plot) return { ok: false, error: 'landMkt.err.plot' };
  const price = Number(f.price.replace(/,/g, '').trim());
  if (!Number.isInteger(price) || price <= 0 || price > 1_000_000_000) return { ok: false, error: 'landMkt.err.price' };
  const years = Number(f.leaseYears.trim());
  if (f.kind === 'lease_out' && (!Number.isInteger(years) || years < 1 || years > 99)) return { ok: false, error: 'landMkt.err.years' };
  const owner = f.ownerName.trim();
  if (!owner) return { ok: false, error: 'landMkt.err.owner' };
  if (!f.declaration) return { ok: false, error: 'landMkt.err.declare' };
  return {
    ok: true,
    doc: {
      ownerFarmerId: me.farmerId,
      kind: f.kind,
      boundary: plot.boundary,
      centroid: plot.centroid,
      h3Cell: plot.h3Cell,
      areaAcres: Math.round(plot.areaAcres * 100) / 100,
      ...(me.villageId ? { villageId: me.villageId } : {}),
      villageName: me.villageName,
      districtId: me.districtId,
      stateId: me.stateId,
      priceRs: price,
      priceUnit: f.priceUnit,
      ...(f.kind === 'lease_out' ? { leaseYears: years } : {}),
      waterSources: plot.waterSources,
      ...(f.road === null ? {} : { roadAccess: f.road }),
      ...(plot.soilType ? { soilType: plot.soilType } : {}),
      ...(f.recordNo.trim() ? { landRecordNo: f.recordNo.trim().slice(0, 60) } : {}),
      ownerNameOnRecord: owner.slice(0, 80),
      ownerDeclaration: f.declaration,
      status: 'pending_verification',
    },
  };
}

/** Units the asking price can be in, by listing kind. */
export const PRICE_UNITS: Record<LandListing['kind'], LandListing['priceUnit'][]> = { sell: ['per_acre', 'total'], lease_out: ['per_acre_year'] };
