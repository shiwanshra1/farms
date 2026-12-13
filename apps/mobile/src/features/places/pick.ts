/**
 * Hands the chosen place from `places/search` back to the screen that opened it (About you,
 * Profile, Mandi). In memory only; the opener reads it once when it comes back into view.
 */
export interface PickedPlace {
  stateLgd: string;
  /** Our short state id (UP, HR…) when known, else the LGD state code. */
  stateId: string;
  districtLgd: string;
  /** Content district id (e.g. up-ballia) when we have agronomy for it, else the LGD code. */
  districtId: string;
  districtName: string;
  subDistrictLgd?: string;
  villageLgd?: string;
  villageName?: string;
  pin?: string;
}

let picked: { purpose: string; place: PickedPlace } | null = null;

export function setPicked(purpose: string, place: PickedPlace): void {
  picked = { purpose, place };
}

/** Returns and clears the place picked for `purpose`, if any. */
export function takePicked(purpose: string): PickedPlace | null {
  if (picked?.purpose !== purpose) return null;
  const p = picked.place;
  picked = null;
  return p;
}
