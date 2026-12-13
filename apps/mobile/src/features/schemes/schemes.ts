import { z } from 'zod';
import { localDate, scheme, type ContentBundle, type HomeDoc, type Season } from '@anvaddya/shared';

const localized = z.object({ hi: z.string(), en: z.string() }).catchall(z.string());

/**
 * A scheme as served in the bundle JSON: the shared fields plus the extras the console's content
 * carries (documents, eligibility, seasonal deadlines). Parsed from the raw bundle because the
 * shared `contentBundle` schema does not list them yet.
 */
export const schemeEntry = scheme.extend({
  documentsNeeded: z.array(localized).default([]),
  eligibilitySummary: localized.optional(),
  kharifDeadline: localDate.optional(),
  rabiDeadline: localDate.optional(),
});
export type SchemeEntry = z.infer<typeof schemeEntry>;

/** All schemes from the raw bundle JSON; entries that do not parse are left out. */
export function schemesFromRaw(raw: string): SchemeEntry[] {
  try {
    const list = (JSON.parse(raw) as { schemes?: unknown[] }).schemes ?? [];
    return list.flatMap((s) => {
      const r = schemeEntry.safeParse(s);
      return r.success ? [r.data] : [];
    });
  } catch {
    return [];
  }
}

/**
 * F34 eligibility, Phase 1: central schemes (no states listed) for everyone, state schemes for
 * farmers of that state. Central first, then by name. Finer rules come with content later.
 */
export function schemesFor(all: SchemeEntry[], stateId: string | null): SchemeEntry[] {
  return all
    .filter((s) => s.states.length === 0 || (!!stateId && (s.states as string[]).includes(stateId)))
    .sort((a, b) => Number(a.states.length > 0) - Number(b.states.length > 0) || a.id.localeCompare(b.id));
}

export interface Deadline {
  season: Extract<Season, 'kharif' | 'rabi'>;
  date: string;
  /** Days from today; negative once passed. */
  daysLeft: number;
  /** One of the farmer's running crops is in this season. */
  mine: boolean;
}

const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** F35: an insurance scheme's enrolment deadlines, soonest open one first, marked for the farmer's crop seasons. */
export function deadlinesOf(s: SchemeEntry, today: string, mySeasons: Set<Season>): Deadline[] {
  const out: Deadline[] = [];
  if (s.kharifDeadline) out.push({ season: 'kharif', date: s.kharifDeadline, daysLeft: days(today, s.kharifDeadline), mine: mySeasons.has('kharif') });
  if (s.rabiDeadline) out.push({ season: 'rabi', date: s.rabiDeadline, daysLeft: days(today, s.rabiDeadline), mine: mySeasons.has('rabi') });
  return out.sort((a, b) => Number(a.daysLeft < 0) - Number(b.daysLeft < 0) || a.daysLeft - b.daysLeft);
}

/** Seasons of the farmer's running crops, from the bundle variants of those crops. */
export function seasonsOf(bundle: Pick<ContentBundle, 'variants'>, crops: HomeDoc['crops']): Set<Season> {
  const set = new Set<Season>();
  for (const c of crops) {
    const v = bundle.variants.find((x) => x.cropId === c.cropId && x.stages.some((s) => s.key === c.stageKey)) ?? bundle.variants.find((x) => x.cropId === c.cropId);
    if (v) set.add(v.season);
  }
  return set;
}
