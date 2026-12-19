import { contentData } from '@anvaddya/content';
import {
  careTemplate,
  comboPattern,
  compatibilityPair,
  crop,
  cropRegionVariant,
  district,
  livestockUnit,
  recommend,
  riskCalendarEntry,
  rotationRule,
  type CareTemplate,
  type Crop,
  type CropRegionVariant,
  type EngineOutput,
  type MonthDayWindow,
  type RiskCalendarEntry,
  type SoilType,
  type WaterSource,
} from '@anvaddya/shared';
import type { z } from 'zod';

/**
 * K5/K6 content pages (C09 crop library, C10 care plans, C11 rules bench, C12 risk calendars):
 * read-only views of the content files built into the console, parsed with the shared schemas.
 * No database reads. Edits stay in `packages/content` and go live with `pnpm content:publish`.
 */
const list = <T>(schema: z.ZodType<T>, data: unknown): T[] =>
  (Array.isArray(data) ? data : []).flatMap((x) => {
    const r = schema.safeParse(x);
    return r.success ? [r.data] : [];
  });
const placeholder = (x: unknown) => typeof (x as { _placeholderNote?: unknown })?._placeholderNote === 'string' && !(x as { _verifiedBy?: unknown })._verifiedBy;

export const crops: Crop[] = list(crop, contentData.crops);
export const variants: CropRegionVariant[] = list(cropRegionVariant, contentData.variants);
export const careTemplates: CareTemplate[] = list(careTemplate, contentData.careTemplates);
export const riskCalendar: RiskCalendarEntry[] = list(riskCalendarEntry, contentData.riskCalendar);
export const districts = list(district, contentData.districts);

export interface CropRow { crop: Crop; variants: number; regions: string[]; placeholder: boolean }
/** One row per crop with its variants and regions. */
export function cropRows(): CropRow[] {
  const raw = contentData.crops as unknown[];
  return crops.map((c) => {
    const v = variants.filter((x) => x.cropId === c.id);
    return { crop: c, variants: v.length, regions: [...new Set(v.map((x) => x.agroRegionId))], placeholder: placeholder(raw.find((r) => (r as { id?: string }).id === c.id)) };
  });
}

/** The care plan of one crop variant, in day order; tasks with an organic option list it first. */
export function careFor(variantId: string) {
  const v = variants.find((x) => x.id === variantId);
  const t = v ? careTemplates.find((x) => x.id === v.careTemplateId) : undefined;
  return t ? [...t.tasks].sort((a, b) => a.dayOffset - b.dayOffset) : [];
}

/** Is month-day `md` (MM-DD) inside the window? Windows may wrap the new year (11-15 → 02-10). */
export function inWindow(w: MonthDayWindow, md: string): boolean {
  return w.from <= w.to ? md >= w.from && md <= w.to : md >= w.from || md <= w.to;
}

/** Calendar rows for a district (or all), running now first, then most likely. */
export function calendarRows(districtId: string | 'all', today: string) {
  const md = today.slice(5);
  const raw = contentData.riskCalendar as unknown[];
  return riskCalendar
    .map((e, i) => ({ ...e, now: inWindow(e.window, md), placeholder: placeholder(raw[i]) }))
    .filter((e) => districtId === 'all' || e.districtId === districtId)
    .sort((a, b) => Number(b.now) - Number(a.now) || b.annualProbability - a.annualProbability);
}

export interface BenchInput { districtId: string; soilType: SoilType; waterSources: WaterSource[]; floodProne: boolean; sowDate: string; named?: string }
/** C11 test bench: the same engine the Worker runs, on a made-up plot, with the bundled content. */
export function runBench(i: BenchInput): EngineOutput | null {
  const d = districts.find((x) => x.id === i.districtId);
  if (!d) return null;
  const median = (contentData.mandiPlaceholders as { medianRsPerQtlByCrop?: Record<string, unknown> }).medianRsPerQtlByCrop ?? {};
  return recommend({
    plot: { agroRegionId: d.agroRegionId, districtId: d.id, soilType: i.soilType, waterSources: i.waterSources, floodProne: i.floodProne },
    targetSowDate: i.sowDate,
    history: [],
    content: {
      crops,
      variants,
      riskCalendar,
      medianRsPerQtl: Object.fromEntries(Object.entries(median).filter((e): e is [string, number] => typeof e[1] === 'number')),
      compatibility: list(compatibilityPair, contentData.compatibility),
      combos: list(comboPattern, contentData.combos),
      livestock: list(livestockUnit, contentData.livestock),
      rotations: list(rotationRule, contentData.rotations),
    },
    ...(i.named ? { named: i.named } : {}),
  });
}
