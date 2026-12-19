import type { Crop, Localized, RotationRule, Season } from '../content';

/**
 * M-NEXT (§6, §8.4): what to grow after the last crop, from the founder's rotation content.
 * Pure. Values are PLACEHOLDERs until the founder verifies them.
 */
export const NEXT = {
  /** Score points per unit of rotation bonus (bonus is −1..1), added to the 0..100 score. PLACEHOLDER — founder to verify. */
  rotationPoints: 20,
  /** Month-day each season's sowing starts, for "next season". PLACEHOLDER — founder to verify. */
  seasonStart: { zaid: '03-01', kharif: '06-15', rabi: '10-25' } as Record<Season, string>,
} as const;

type CropRef = { cropId?: string | undefined; family?: string | undefined };
const matches = (ref: CropRef, crop: Pick<Crop, 'id' | 'family'>) =>
  ref.cropId ? ref.cropId === crop.id : !!ref.family && ref.family === crop.family;

export interface RotationPick {
  cropId: string;
  /** Sum of the matching rules' bonuses, clamped to −1..1. */
  bonus: number;
  /** The matching rules, strongest first: their reasons are the soil reasons shown. */
  rules: { id: string; kind: RotationRule['kind']; bonus: number; reason: Localized }[];
}

/** Every crop's rotation bonus after `lastCropId`. Crops no rule touches get 0 and no rules. */
export function rotationBonuses(
  lastCropId: string | null | undefined,
  crops: readonly Pick<Crop, 'id' | 'family'>[],
  rules: readonly RotationRule[] | undefined,
): Map<string, RotationPick> {
  const out = new Map<string, RotationPick>();
  const last = lastCropId ? crops.find((c) => c.id === lastCropId) : undefined;
  for (const crop of crops) {
    const hit = last ? (rules ?? []).filter((r) => matches(r.after, last) && r.next.some((n) => matches(n, crop))) : [];
    const bonus = Math.max(-1, Math.min(1, hit.reduce((n, r) => n + r.bonus, 0)));
    out.set(crop.id, {
      cropId: crop.id,
      bonus: Math.round(bonus * 100) / 100,
      rules: hit
        .map((r) => ({ id: r.id, kind: r.kind, bonus: r.bonus, reason: r.reason }))
        .sort((a, b) => Math.abs(b.bonus) - Math.abs(a.bonus) || a.id.localeCompare(b.id)),
    });
  }
  return out;
}

/**
 * The rotation shortlist for the next season: crops the content prefers after the last one,
 * best first (then the rest of `candidates` with no rule, then any the content says to avoid, last).
 */
export function rotationShortlist(
  lastCropId: string | null | undefined,
  crops: readonly Pick<Crop, 'id' | 'family'>[],
  rules: readonly RotationRule[] | undefined,
  candidates: readonly string[] = crops.map((c) => c.id),
): RotationPick[] {
  const all = rotationBonuses(lastCropId, crops, rules);
  return candidates
    .filter((id) => id !== lastCropId)
    .map((id) => all.get(id) ?? { cropId: id, bonus: 0, rules: [] })
    .sort((a, b) => b.bonus - a.bonus || a.cropId.localeCompare(b.cropId));
}

/** The first season whose sowing starts after `dateIso` (e.g. after a wheat harvest in April → kharif). */
export function nextSeasonAfter(dateIso: string): { season: Season; year: number; sowDate: string } {
  const year = Number(dateIso.slice(0, 4));
  const starts = [year, year + 1].flatMap((y) =>
    (Object.keys(NEXT.seasonStart) as Season[]).map((season) => ({ season, year: y, sowDate: `${y}-${NEXT.seasonStart[season]}` })),
  );
  return starts.sort((a, b) => a.sowDate.localeCompare(b.sowDate)).find((s) => s.sowDate > dateIso)!;
}
