import { placesStateFile, type PlaceDistrict, type PlaceState, type PlaceSubDistrict, type PlaceVillage, type PlacesStateFile } from '@anvaddya/shared';
import { SAMPLE_PLACES } from './sample';
import { villagesWithPin } from './search';

/**
 * U6 places source. Until D2 lands it reads the bundled SAMPLE file; D2 switches these functions
 * to `/v1/places/*` (cached on the phone, so they work offline after the first load).
 * Cost: 0 Firestore reads.
 */
const files = (): PlacesStateFile[] => SAMPLE_PLACES.map((f) => placesStateFile.parse(f));
let cache: PlacesStateFile[] | null = null;
const all = () => (cache ??= files());

export async function loadStates(): Promise<PlaceState[]> {
  return all().map((f) => f.state);
}

export async function loadDistricts(stateLgd: string): Promise<PlaceDistrict[]> {
  return all().find((f) => f.state.lgd === stateLgd)?.districts ?? [];
}

export async function loadSubDistricts(districtLgd: string): Promise<PlaceSubDistrict[]> {
  return all().flatMap((f) => f.subDistricts.filter((s) => s[1] === districtLgd));
}

export async function loadVillages(districtLgd: string): Promise<PlaceVillage[]> {
  for (const f of all()) if (f.villages[districtLgd]) return f.villages[districtLgd]!;
  return [];
}

export interface PinResult {
  state: PlaceState;
  district: PlaceDistrict;
  villages: PlaceVillage[];
}

/** A 6-digit PIN → its district and villages (the first district that has it). */
export async function lookupPin(pin: string): Promise<PinResult | null> {
  if (!/^\d{6}$/.test(pin)) return null;
  for (const f of all()) {
    for (const [districtLgd, list] of Object.entries(f.villages)) {
      const villages = villagesWithPin(list, pin);
      const district = f.districts.find((d) => d.lgd === districtLgd);
      if (villages.length && district) return { state: f.state, district, villages };
    }
  }
  return null;
}

/** The LGD state and district for a content district (for "Use my location" before D3). */
export async function placeForContentDistrict(contentName: string, stateCode: string): Promise<{ state: PlaceState; district: PlaceDistrict } | null> {
  const f = all().find((x) => x.state.code === stateCode);
  const d = f?.districts.find((x) => x.name.en.toLowerCase() === contentName.toLowerCase());
  return f && d ? { state: f.state, district: d } : null;
}
