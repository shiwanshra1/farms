import { farmer, type District, type LanguageCode } from '@anvaddya/shared';
import { fallbackChain } from '@anvaddya/i18n';

/** What the F04 form holds. */
export interface AboutForm {
  name: string;
  stateId: string | null;
  districtId: string | null;
  villageName: string;
  adult: boolean;
  /** U6: set when the farmer picked the village in the place search (LGD codes). */
  villageId?: string;
  subDistrictLgd?: string;
  /** Shown on the picked-place row: "Ballia, Uttar Pradesh". */
  placeLabel?: string;
}

/** An LGD code (digits): a district from the place search that has no content of its own yet. */
export const isLgdCode = (id: string) => /^\d{1,8}$/.test(id);

export type AboutField = 'name' | 'state' | 'district' | 'village' | 'adult';

export interface Signer {
  uid: string;
  email?: string | null;
}

/** The farmer document without the server-set times. */
const farmerDraft = farmer.omit({ createdAt: true, updatedAt: true });

/** Fields still to fill (in screen order). An under-18 answer always blocks. */
export function missingFields(f: AboutForm, districts: District[]): AboutField[] {
  const out: AboutField[] = [];
  if (!f.name.trim()) out.push('name');
  if (!f.stateId) out.push('state');
  if (!f.districtId || !(isLgdCode(f.districtId) || districts.some((d) => d.id === f.districtId && d.stateId === f.stateId))) out.push('district');
  if (!f.villageName.trim()) out.push('village');
  if (!f.adult) out.push('adult');
  return out;
}

/**
 * Builds farmers/{farmerId} for a farmer signing themself up (F04). Validated with the shared
 * schema; the Firestore rules accept exactly this shape (no zone: staff assign it later).
 */
export function farmerDoc(farmerId: string, f: AboutForm, signer: Signer, language: LanguageCode, districts: District[]) {
  if (missingFields(f, districts).length) throw new Error('about form incomplete');
  return farmerDraft.parse({
    farmerId,
    authUid: signer.uid,
    name: f.name.trim(),
    ...(signer.email ? { email: signer.email } : {}),
    language,
    channels: ['app'],
    stateId: f.stateId,
    districtId: f.districtId,
    villageName: f.villageName.trim(),
    ...(f.villageId ? { villageId: f.villageId } : {}),
    ...(f.subDistrictLgd ? { subDistrictLgd: f.subDistrictLgd } : {}),
    hasSmartphone: true,
    isAdultConfirmed: f.adult,
    createdBy: { uid: signer.uid, role: 'farmer' },
    schemaVersion: 1,
  });
}

/** A district's name in the nearest language we have. */
export function districtName(d: District, lang: LanguageCode): string {
  const names = d.name as Partial<Record<LanguageCode, string>>;
  for (const l of fallbackChain(lang)) if (names[l]) return names[l];
  return d.name.en;
}

/** States that have at least one launch district, in first-seen order. */
export function statesWithDistricts(districts: District[]): string[] {
  return [...new Set(districts.map((d) => d.stateId))];
}

/** Districts of a state whose name (in any language) contains the search text. */
export function findDistricts(districts: District[], stateId: string | null, search: string, lang: LanguageCode): District[] {
  const q = search.trim().toLocaleLowerCase();
  return districts
    .filter((d) => d.stateId === stateId)
    .filter((d) => !q || Object.values(d.name).some((n) => typeof n === 'string' && n.toLocaleLowerCase().includes(q)))
    .sort((a, b) => districtName(a, lang).localeCompare(districtName(b, lang)));
}
