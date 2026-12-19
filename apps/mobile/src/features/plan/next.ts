import { nextSeasonAfter, rotationShortlist, type ContentBundle, type RotationPick, type Season } from '@anvaddya/shared';

/** A25 Plan next season: the last crop on this plot, the next season, and the rotation shortlist. Pure. */
export interface NextSeasonView {
  lastCropId: string | null;
  season: Season;
  year: number;
  sowDate: string;
  picks: RotationPick[];
}

const SEASON_RANK = { zaid: 0, kharif: 1, rabi: 2 } as const;

export function nextSeasonView(
  bundle: Pick<ContentBundle, 'crops' | 'variants' | 'rotations'>,
  agroRegionId: string | undefined,
  harvested: { cropId: string; sowDate: string }[],
  history: { cropId: string; season: Season; year: number }[],
  today: string,
  max = 6,
): NextSeasonView {
  // The newest crop grown here: a harvested plan, else the history the farmer gave (F08).
  const fromHistory = [...history].sort((a, b) => b.year - a.year || SEASON_RANK[b.season] - SEASON_RANK[a.season])[0];
  const lastPlan = harvested[0];
  const lastCropId =
    lastPlan && (!fromHistory || Number(lastPlan.sowDate.slice(0, 4)) >= fromHistory.year) ? lastPlan.cropId : (fromHistory?.cropId ?? null);
  const next = nextSeasonAfter(today);
  // Only crops this region grows in that season.
  const candidates = [
    ...new Set(bundle.variants.filter((v) => v.season === next.season && (!agroRegionId || v.agroRegionId === agroRegionId)).map((v) => v.cropId)),
  ];
  return { lastCropId, ...next, picks: rotationShortlist(lastCropId, bundle.crops, bundle.rotations, candidates).slice(0, max) };
}
