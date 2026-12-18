import { z } from 'zod';
import {
  contentBundle,
  crop,
  district,
  localUnit,
  localDate,
  localized,
  scheme,
  soilType,
  stateId,
  waterSource,
} from '@anvaddya/shared';

/**
 * The bundle the app downloads (B3): the shared `contentBundle` plus the fields C2 added.
 * PROPOSED for packages/shared (founder-gated): until it moves there, the app validates the
 * shared part only.
 */
const thresholds = z.object({
  heavyRainMm: z.number().positive(),
  veryHeavyRainMm: z.number().positive(),
  highWindKmh: z.number().positive(),
  heatC: z.number(),
  coldC: z.number(),
  frostC: z.number(),
  dryDays: z.number().int().positive(),
});

const districtSoil = z.object({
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

const mandis = z.object({
  mandis: z.array(z.object({ id: z.string(), districtId: z.string(), stateId, name: localized })),
  medianRsPerQtlByCrop: z.record(z.string(), z.unknown()),
});

export const fullBundle = contentBundle.extend({
  crops: z.array(crop.extend({ supportedWaterSources: z.array(waterSource).min(1) })),
  districts: z.array(district.extend({ localLandUnit: localUnit })),
  schemes: z.array(
    scheme.extend({
      documentsNeeded: z.array(localized).default([]),
      eligibilitySummary: localized.optional(),
      /** PMFBY-style seasonal enrolment deadlines (F35). PLACEHOLDER dates from content. */
      kharifDeadline: localDate.optional(),
      rabiDeadline: localDate.optional(),
    }),
  ),
  thresholds,
  districtSoil,
  mandis,
});
export type FullBundle = z.infer<typeof fullBundle>;

/** The source files in packages/content/data. */
export interface ContentFiles {
  crops: unknown[];
  variants: unknown[];
  careTemplates: unknown[];
  playbooks: unknown[];
  riskCalendar: unknown[];
  schemes: unknown[];
  agroRegions: unknown[];
  districts: unknown[];
  thresholds: unknown;
  districtSoil: unknown;
  mandiPlaceholders: unknown;
  /** UX 1.1 (C10). Optional so an older content package still builds. */
  commodities?: unknown[];
  msp?: unknown[];
  costs?: unknown[];
  stateDefaultRegion?: unknown;
  thresholds11?: unknown;
  /** Phase 2 (D14): pilot districts; not agronomy, so no PLACEHOLDER mark. */
  pilotRegions?: unknown[];
  /** M7: trained model files for the phone (not `serverOnly`; checked by the content script). */
  models?: unknown[];
}

/** M7 acceptance: the models may add at most 2 MB to the bundle the phone downloads. */
export const MAX_PHONE_MODEL_BYTES = 2 * 1024 * 1024;

/** Files whose records hold agronomic numbers, costs, dates or rules the founder must verify. */
const AGRONOMIC_LISTS = [
  'crops',
  'variants',
  'careTemplates',
  'playbooks',
  'riskCalendar',
  'schemes',
  'commodities',
  'msp',
  'costs',
] as const;
const AGRONOMIC_OBJECTS = [
  'thresholds',
  'districtSoil',
  'mandiPlaceholders',
  'stateDefaultRegion',
  'thresholds11',
] as const;

const marked = (rec: unknown): boolean => {
  const r = rec as Record<string, unknown> | null;
  if (!r || typeof r !== 'object') return false;
  if (typeof r._verifiedBy === 'string' && r._verifiedBy.length > 0) return true;
  return typeof r._placeholderNote === 'string' && r._placeholderNote.includes('PLACEHOLDER');
};

/**
 * AGENTS.md: never invent agronomy. Every agronomic record carries a `PLACEHOLDER` note until the
 * founder verifies it (then `_verifiedBy` replaces the note). Returns the records that have neither.
 */
export function unmarkedRecords(files: ContentFiles): string[] {
  const out: string[] = [];
  for (const key of AGRONOMIC_LISTS) {
    (files[key] ?? []).forEach((rec, i) => {
      if (!marked(rec))
        out.push(
          `${key}[${i}]${(rec as { id?: string }).id ? ` (${(rec as { id: string }).id})` : ''}`,
        );
    });
  }
  for (const key of AGRONOMIC_OBJECTS)
    if (files[key] !== undefined && !marked(files[key])) out.push(key);
  return out;
}

export class ContentError extends Error {}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Validates the files and builds the bundle. The version is a hash of the content, so the same
 * data always gives the same version (and ETag), and any change gives a new one.
 */
export async function buildBundle(
  files: ContentFiles,
  now: Date,
): Promise<{ bundle: FullBundle; json: string }> {
  const unmarked = unmarkedRecords(files);
  if (unmarked.length)
    throw new ContentError(`Not marked PLACEHOLDER or verified: ${unmarked.join(', ')}`);
  const content = {
    crops: files.crops,
    variants: files.variants,
    careTemplates: files.careTemplates,
    playbooks: files.playbooks,
    riskCalendar: files.riskCalendar,
    schemes: files.schemes,
    agroRegions: files.agroRegions,
    districts: files.districts,
    thresholds: files.thresholds,
    districtSoil: files.districtSoil,
    mandis: files.mandiPlaceholders,
    ...(files.commodities ? { commodities: files.commodities } : {}),
    ...(files.msp ? { msp: files.msp } : {}),
    ...(files.costs ? { costs: files.costs } : {}),
    ...(files.stateDefaultRegion
      ? { stateDefaultRegion: (files.stateDefaultRegion as { byState: unknown }).byState }
      : {}),
    ...(files.thresholds11 ? { thresholds11: files.thresholds11 } : {}),
    ...(files.pilotRegions ? { pilotRegions: files.pilotRegions } : {}),
    ...(files.models?.length ? { models: files.models } : {}),
  };
  const modelBytes = files.models?.length ? JSON.stringify(files.models).length : 0;
  if (modelBytes > MAX_PHONE_MODEL_BYTES)
    throw new ContentError(
      `Phone models are ${(modelBytes / 1048576).toFixed(2)} MB, over 2 MB: mark the big ones serverOnly.`,
    );
  if ((files.models ?? []).some((m) => (m as { serverOnly?: boolean }).serverOnly))
    throw new ContentError('A serverOnly model cannot go in the phone bundle.');
  const checked = fullBundle.safeParse({
    version: 'pending',
    publishedAt: now.toISOString(),
    ...content,
  });
  if (!checked.success) throw new ContentError(z.prettifyError(checked.error));
  const { version: _v, publishedAt: _p, ...body } = checked.data;
  const version = (await sha256Hex(JSON.stringify(body))).slice(0, 16);
  const bundle: FullBundle = { ...checked.data, version };
  return { bundle, json: JSON.stringify(bundle) };
}

/** Workers KV keys. The version is read alone for a 304, so it lives in its own key. */
export const CONTENT_VERSION_KEY = 'content:version';
export const CONTENT_BUNDLE_KEY = 'content:bundle';

/** The published bundle, or null before the first publish (callers that can do without it). 1 KV read. */
export async function readBundle(env: { KV: KVNamespace }): Promise<FullBundle | null> {
  const raw = await env.KV.get(CONTENT_BUNDLE_KEY);
  if (!raw) return null;
  const r = fullBundle.safeParse(JSON.parse(raw));
  return r.success ? r.data : null;
}

/** Latest MSP for a crop, ₹/qtl (D8 content). */
export function latestMsp(bundle: FullBundle | null, cropId: string): number | undefined {
  const rows = (bundle?.msp ?? [])
    .filter((m) => m.cropId === cropId)
    .sort((a, b) => b.year.localeCompare(a.year));
  return rows[0]?.rsPerQtl;
}
