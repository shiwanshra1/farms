import { z } from 'zod';
import {
  CHANNELS,
  historyEntry,
  historyId,
  localized,
  plot,
  soilType,
  stateId,
  type Channel,
  type HISTORY_PROBLEMS,
  type District,
  type Season,
  type SoilType,
  type WaterSource,
} from '@anvaddya/shared';
import type { PlotDraft } from '@/features/plots/drafts';

/**
 * The bundle's district soil table (F06). The served bundle carries it, but the shared
 * `contentBundle` schema does not list it yet, so the app reads it from the raw bundle.
 * Requested for packages/shared under "Requests to other tracks".
 */
export const districtSoilTable = z.object({
  byDistrict: z.array(
    z.object({
      districtId: z.string(),
      stateId,
      defaultSoil: soilType,
      alternatives: z.array(soilType),
      note: localized.optional(),
    }),
  ),
  byStateFallback: z.record(z.string(), soilType),
});
export type DistrictSoilTable = z.infer<typeof districtSoilTable>;

export interface SoilGuess {
  soil: SoilType;
  /** Shown under "No, show others", the guess's alternatives first. */
  others: SoilType[];
  note?: z.infer<typeof localized>;
}

/** Soil choices the farmer can pick, in display order ('unknown' is "Not sure"). */
export const SOILS = soilType.options.filter((s) => s !== 'unknown');

/** F06: the district's soil, else the state's, else none (then the farmer picks). */
export function soilGuess(table: DistrictSoilTable | null, districtId: string, state: string): SoilGuess | null {
  const row = table?.byDistrict.find((d) => d.districtId === districtId);
  const soil = row?.defaultSoil ?? table?.byStateFallback[state];
  if (!soil || soil === 'unknown') return null;
  const first = (row?.alternatives ?? []).filter((s) => s !== soil && s !== 'unknown');
  return { soil, others: [...first, ...SOILS.filter((s) => s !== soil && !first.includes(s))], ...(row?.note ? { note: row.note } : {}) };
}

/** F08: the last two finished main seasons (kharif Jun–Oct, rabi Nov–Mar, by sowing year). */
export function lastTwoSeasons(todayIso: string): { season: Season; year: number }[] {
  const y = Number(todayIso.slice(0, 4));
  const m = Number(todayIso.slice(5, 7));
  if (m >= 11) return [{ season: 'kharif', year: y }, { season: 'rabi', year: y - 1 }];
  if (m <= 3) return [{ season: 'kharif', year: y - 1 }, { season: 'rabi', year: y - 2 }];
  return [{ season: 'rabi', year: y - 1 }, { season: 'kharif', year: y - 1 }];
}

export type Problem = (typeof HISTORY_PROBLEMS)[number];
export interface SeasonAnswer {
  season: Season;
  year: number;
  cropId: string;
  /** Typed text; empty = not given. */
  yieldText: string;
  unit: 'bags' | 'quintal';
  problems: Problem[];
}

export interface PlotAnswers {
  soil: SoilType;
  soilSource: 'guess' | 'farmer';
  water: WaterSource[];
  history: SeasonAnswer[];
}

export interface FarmerInfo {
  stateId: string;
  districtId: string;
  zoneId?: string;
}

const plotDraftDoc = plot.omit({ createdAt: true, updatedAt: true });
const historyDraftDoc = historyEntry.omit({ createdAt: true, updatedAt: true });

/**
 * The agro region for a farmer's district: the district's own content entry, else its state's
 * default (content `stateDefaultRegion`). Pilot districts without their own entry (most of them,
 * whose district id is an LGD code) need the state default, or their plots could not be saved.
 */
export function agroRegionFor(districts: readonly District[], byState: Readonly<Record<string, string>> | undefined, districtId: string, stateId: string): string | undefined {
  return districts.find((d) => d.id === districtId)?.agroRegionId ?? byState?.[stateId];
}

/** farmers/{farmerId}/plots/{draft.id}, validated with the shared schema. */
export function plotDoc(draft: PlotDraft, a: PlotAnswers, farmer: FarmerInfo, districts: District[], byState?: Record<string, string>) {
  const agroRegionId = agroRegionFor(districts, byState, farmer.districtId, farmer.stateId);
  if (!agroRegionId) throw new Error('district not in bundle');
  return plotDraftDoc.parse({
    name: draft.name,
    boundary: draft.boundary,
    centroid: draft.centroid,
    h3Cell: draft.h3Cell,
    geohash: draft.geohash,
    areaAcres: draft.areaAcres,
    localUnit: draft.localUnit,
    areaLocal: draft.areaLocal,
    stateId: farmer.stateId,
    districtId: farmer.districtId,
    agroRegionId,
    // Rules: a plot's zone copy must match its farmer's zone (none until staff assign one).
    ...(farmer.zoneId ? { zoneId: farmer.zoneId } : {}),
    soilType: a.soil,
    soilSource: a.soilSource,
    waterSources: a.water,
    schemaVersion: 1,
  });
}

/** Parses a typed yield ("12", "12.5", "१२"); null when empty or not a number. */
export function parseYield(text: string): number | null {
  const ascii = text.trim().replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966)).replace(',', '.');
  if (!ascii) return null;
  const n = Number(ascii);
  return Number.isFinite(n) && n >= 0 && n <= 10_000 ? n : null;
}

/** F08 entries with a crop chosen become history docs; seasons left blank are skipped. */
export function historyDocs(plotId: string, answers: SeasonAnswer[]) {
  return answers
    .filter((a) => a.cropId)
    .map((a) => {
      const y = parseYield(a.yieldText);
      return {
        id: historyId(plotId, a.season, a.year),
        data: historyDraftDoc.parse({
          plotId,
          season: a.season,
          year: a.year,
          cropId: a.cropId,
          ...(y !== null ? { yieldPerAcre: y } : {}),
          unit: a.unit,
          problems: a.problems,
          schemaVersion: 1,
        }),
      };
    });
}

/** F09 choices in screen order; at least one. */
export const ALERT_CHANNELS: readonly Channel[] = CHANNELS;

export function toggle<T>(list: readonly T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** A content name in the nearest language we have. */
export function localName(name: z.infer<typeof localized>, chain: readonly string[]): string {
  const names = name as Record<string, string | undefined>;
  for (const l of chain) if (names[l]) return names[l];
  return name.en;
}

/** F08 crop chips: crops grown in the farmer's agro-region, else every crop. */
export function regionCrops<C extends { id: string }>(crops: C[], variants: { cropId: string; agroRegionId: string }[], agroRegionId: string | undefined): C[] {
  const ids = new Set(variants.filter((v) => v.agroRegionId === agroRegionId).map((v) => v.cropId));
  const mine = crops.filter((c) => ids.has(c.id));
  return mine.length ? mine : crops;
}

export function emptyAnswers(guess: SoilGuess | null, todayIso: string): PlotAnswers {
  return {
    soil: guess?.soil ?? 'unknown',
    soilSource: 'guess',
    water: [],
    history: lastTwoSeasons(todayIso).map((s) => ({ ...s, cropId: '', yieldText: '', unit: 'quintal', problems: [] })),
  };
}
