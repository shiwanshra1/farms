import {
  cellFeatures,
  seasonOutlook,
  type CellFeatures,
  type SeasonOutlook,
} from '@anvaddya/shared';
import type { Env } from '../env';
import { ML_OUTLOOK_KEY } from './models';

/**
 * Engine 2.0 inputs from the M1 feature store in D1 (B15). Every read is optional: a missing table
 * (before the production load), a missing row or a bad value gives `undefined`, and the engine uses
 * the content figures as B5 did. No personal data: cells, district codes and months only.
 * Cost: up to 3 D1 reads per plan (one per table) and 1 KV read (the founder's outlook entry).
 */

interface CellRow {
  cell: string;
  district_lgd: string;
  agro_region: string | null;
  soil_ph: number | null;
  soil_soc_gkg: number | null;
  soil_n_gkg: number | null;
  soil_cec: number | null;
  soil_texture: string | null;
  elev_m: number | null;
  slope_deg: number | null;
  climate_json: string | null;
  sources: string;
  built_at: string;
}

const opt = (v: number | null | undefined) =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

/** A D1 `cell_features` row as the shared CellFeatures (validated; null when it does not fit). */
export function cellFromRow(r: CellRow): CellFeatures | undefined {
  let climate: { rain_mm?: number[]; t_max?: number[]; t_min?: number[] } = {};
  try {
    climate = r.climate_json ? (JSON.parse(r.climate_json) as typeof climate) : {};
  } catch {
    climate = {};
  }
  const twelve = (a?: number[]) =>
    Array.isArray(a) && a.length === 12 && a.every((n) => typeof n === 'number') ? a : undefined;
  const soc = opt(r.soil_soc_gkg);
  const parsed = cellFeatures.safeParse({
    cell: r.cell,
    districtLgd: r.district_lgd,
    agroRegionId: r.agro_region ?? undefined,
    soil: {
      texture: r.soil_texture ?? undefined,
      ph: opt(r.soil_ph),
      organicCarbonPct: soc === undefined ? undefined : soc / 10, // g/kg → %
      nitrogenGPerKg: opt(r.soil_n_gkg),
      cec: opt(r.soil_cec),
    },
    rainMmByMonth: twelve(climate.rain_mm)?.map((n) => Math.max(0, n)),
    tMaxCByMonth: twelve(climate.t_max),
    tMinCByMonth: twelve(climate.t_min),
    elevationM: opt(r.elev_m),
    slopeDeg: opt(r.slope_deg),
    dataVersion: `${r.sources}@${r.built_at}`,
  });
  return parsed.success ? parsed.data : undefined;
}

/** PLACEHOLDER — founder to verify: DMI above/below which the IOD counts as positive/negative. */
export const IOD_THRESHOLD = 0.4;
/** An outlook older than this many months is not used. */
export const OUTLOOK_MAX_AGE_MONTHS = 3;

export function outlookFromRow(
  r: { month: string; oni: number | null; iod: number | null; enso_phase: string | null },
  today: string,
): SeasonOutlook | undefined {
  const age =
    (Number(today.slice(0, 4)) - Number(r.month.slice(0, 4))) * 12 +
    Number(today.slice(5, 7)) -
    Number(r.month.slice(5, 7));
  if (age > OUTLOOK_MAX_AGE_MONTHS || age < 0) return undefined;
  const iod = opt(r.iod);
  const oni = opt(r.oni);
  const parsed = seasonOutlook.safeParse({
    enso: r.enso_phase,
    ...(oni === undefined
      ? {}
      : {
          oni,
          ensoStrength: Math.abs(oni) >= 1.5 ? 'strong' : Math.abs(oni) >= 1 ? 'moderate' : 'weak',
        }),
    iod:
      iod === undefined
        ? 'neutral'
        : iod >= IOD_THRESHOLD
          ? 'positive'
          : iod <= -IOD_THRESHOLD
            ? 'negative'
            : 'neutral',
    asOf: `${r.month}-01`,
  });
  return parsed.success ? parsed.data : undefined;
}

async function safe<T>(f: () => Promise<T>): Promise<T | undefined> {
  try {
    return await f();
  } catch {
    return undefined; // table not there yet, or D1 down: the engine falls back to content figures
  }
}

export interface MlInputs {
  cell?: CellFeatures;
  districtYields?: { cropId: string; season: string; year: number; yieldTHa: number }[];
  outlook?: SeasonOutlook;
}

export async function mlInputs(
  env: Env,
  opts: { h3Cell?: string; districtLgd?: string; today: string },
): Promise<MlInputs> {
  const [cellRow, yields, outlookRow] = await Promise.all([
    opts.h3Cell
      ? safe(() =>
          env.DB.prepare('SELECT * FROM cell_features WHERE cell = ?')
            .bind(opts.h3Cell!)
            .first<CellRow>(),
        )
      : undefined,
    opts.districtLgd
      ? safe(
          async () =>
            (
              await env.DB.prepare(
                `SELECT crop_id AS cropId, season, year, yield_t_ha AS yieldTHa FROM district_crop_stats
               WHERE district_lgd = ? AND crop_id IS NOT NULL AND yield_t_ha IS NOT NULL ORDER BY year DESC LIMIT 400`,
              )
                .bind(opts.districtLgd!)
                .all<{ cropId: string; season: string; year: number; yieldTHa: number }>()
            ).results,
        )
      : undefined,
    safe(() =>
      env.DB.prepare(
        'SELECT month, oni, iod, enso_phase FROM outlook_history ORDER BY month DESC LIMIT 1',
      ).first<{
        month: string;
        oni: number | null;
        iod: number | null;
        enso_phase: string | null;
      }>(),
    ),
  ]);
  const founder = await founderOutlook(env, opts.today);
  return {
    cell: cellRow ? cellFromRow(cellRow) : undefined,
    districtYields: yields?.length ? yields : undefined,
    outlook: founder ?? (outlookRow ? outlookFromRow(outlookRow, opts.today) : undefined),
  };
}

const monthsBetween = (from: string, to: string) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7));

/**
 * The founder's outlook entry (K1 / C13; KV, 1 read), used instead of the automatic one while it is
 * at most OUTLOOK_MAX_AGE_MONTHS old: it can carry the IMD forecast, which the indices do not.
 */
export async function founderOutlook(env: Env, today: string): Promise<SeasonOutlook | undefined> {
  const raw = await safe(() => env.KV.get(ML_OUTLOOK_KEY, 'json'));
  const r = seasonOutlook.safeParse(raw);
  if (!r.success) return undefined;
  const age = monthsBetween(r.data.asOf, today);
  return age >= 0 && age <= OUTLOOK_MAX_AGE_MONTHS ? r.data : undefined;
}
