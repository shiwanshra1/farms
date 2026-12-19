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
  SETUP_KINDS,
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
  /** Phase 2 combo content (C12c): PLACEHOLDER until verified. */
  compatibility?: unknown[];
  combos?: unknown[];
  livestock?: unknown[];
  rotations?: unknown[];
  /** A26 organic toolkit (recipes, 3-year plan, soil actions): PLACEHOLDER until verified. */
  organic?: unknown;
  /** A29 setup catalogue (what, typical cost, subsidy hint): PLACEHOLDER until verified. */
  setup?: unknown[];
  /** A32 export section (products, benchmarks, suit threshold): PLACEHOLDER until verified. */
  exports?: unknown;
  /** A30 company UPI ID (not agronomy; blank until the founder fills it). */
  payTo?: { upiId: string; name: string; _note?: string };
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
  'compatibility',
  'combos',
  'livestock',
  'rotations',
  'setup',
] as const;
const AGRONOMIC_OBJECTS = [
  'thresholds',
  'districtSoil',
  'mandiPlaceholders',
  'stateDefaultRegion',
  'thresholds11',
  'organic',
  'exports',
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
  // A26: each organic record is marked too (recipes, plan tasks, soil actions).
  const org = (files.organic ?? {}) as Record<string, unknown[] | undefined>;
  for (const key of ['recipes', 'plan', 'soilActions'])
    (org[key] ?? []).forEach((rec, i) => {
      if (!marked(rec)) out.push(`organic.${key}[${i}]${(rec as { id?: string }).id ? ` (${(rec as { id: string }).id})` : ''}`);
    });
  return out;
}

export class ContentError extends Error {}

/**
 * C12c cross-checks the schemas cannot do: every crop and family named exists, a pair is listed
 * once, a combo never puts an `avoid` pair together, and a quick crop (`shortCycle`) really is ≤ 90
 * days in every variant. Returns readable problems (empty when fine).
 */
export function comboProblems(b: FullBundle): string[] {
  const out: string[] = [];
  const crops = new Set(b.crops.map((c) => c.id));
  const families = new Set(b.crops.map((c) => c.family).filter(Boolean));
  const crop = (where: string, id: string) => {
    if (!crops.has(id)) out.push(`${where}: unknown crop "${id}"`);
  };
  const key = (a: string, c: string) => [a, c].sort().join('|');
  const avoid = new Set<string>();
  const seen = new Set<string>();
  for (const p of b.compatibility ?? []) {
    crop(`compatibility ${p.a}+${p.b}`, p.a);
    crop(`compatibility ${p.a}+${p.b}`, p.b);
    const k = key(p.a, p.b);
    if (seen.has(k)) out.push(`compatibility: ${p.a}+${p.b} is listed twice`);
    seen.add(k);
    if (p.relation === 'avoid') avoid.add(k);
  }
  for (const c of b.combos ?? []) {
    c.crops.forEach((x) => crop(`combo ${c.id}`, x.cropId));
    for (let i = 0; i < c.crops.length; i++)
      for (let j = i + 1; j < c.crops.length; j++)
        if (avoid.has(key(c.crops[i]!.cropId, c.crops[j]!.cropId)))
          out.push(
            `combo ${c.id}: ${c.crops[i]!.cropId} and ${c.crops[j]!.cropId} are marked avoid`,
          );
  }
  for (const l of b.livestock ?? [])
    l.feedFromResidue.forEach((id) => crop(`livestock ${l.id}`, id));
  for (const r of b.rotations ?? [])
    for (const x of [r.after, ...r.next]) {
      if (x.cropId) crop(`rotation ${r.id}`, x.cropId);
      if (x.family && !families.has(x.family))
        out.push(`rotation ${r.id}: unknown family "${x.family}"`);
    }
  // A26: recipes named by the plan and soil actions exist; families exist.
  const recipes = new Set((b.organic?.recipes ?? []).map((r) => r.id));
  for (const t of [...(b.organic?.plan ?? []), ...(b.organic?.soilActions ?? [])])
    if (t.recipeId && !recipes.has(t.recipeId)) out.push(`organic ${t.id}: unknown recipe "${t.recipeId}"`);
  // A29: every setup card is a known kind, priced min ≤ max.
  for (const it of b.setup ?? []) {
    if (!(SETUP_KINDS as readonly string[]).includes(it.kind)) out.push(`setup: unknown kind "${it.kind}"`);
    if (it.costRs.min > it.costRs.max) out.push(`setup ${it.kind}: cost min above max`);
  }
  // A32: export products have unique ids and name known crops.
  const exportIds = new Set<string>();
  for (const p of b.exports?.products ?? []) {
    if (exportIds.has(p.id)) out.push(`exports: duplicate product "${p.id}"`);
    exportIds.add(p.id);
    if (p.cropId) crop(`export ${p.id}`, p.cropId);
  }
  for (const a of b.organic?.soilActions ?? [])
    if (a.when.afterFamily && !families.has(a.when.afterFamily))
      out.push(`organic ${a.id}: unknown family "${a.when.afterFamily}"`);
  for (const c of b.crops.filter((x) => x.shortCycle)) {
    const days = b.variants.filter((v) => v.cropId === c.id).map((v) => v.durationDays);
    if (!days.length || Math.max(...days) > 90)
      out.push(`crop ${c.id}: marked shortCycle but a variant takes more than 90 days`);
  }
  return out;
}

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
    ...(files.compatibility ? { compatibility: files.compatibility } : {}),
    ...(files.combos ? { combos: files.combos } : {}),
    ...(files.livestock ? { livestock: files.livestock } : {}),
    ...(files.rotations ? { rotations: files.rotations } : {}),
    ...(files.organic ? { organic: files.organic } : {}),
    ...(files.setup ? { setup: files.setup } : {}),
    ...(files.exports ? { exports: files.exports } : {}),
    ...(files.payTo ? { payTo: { upiId: files.payTo.upiId.trim(), name: files.payTo.name } } : {}),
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
  const broken = comboProblems(checked.data);
  if (broken.length) throw new ContentError(broken.join('\n'));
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
