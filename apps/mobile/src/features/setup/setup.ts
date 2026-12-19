import { SCHEMA_VERSION, SETUP_KINDS, SETUP_STAGES, type SetupItem, type SetupProject } from '@anvaddya/shared';

export type SetupKind = (typeof SETUP_KINDS)[number];
export type SetupStage = (typeof SETUP_STAGES)[number];
export type Quote = NonNullable<SetupProject['quote']>;

/** The stages the farmer sees (closed is shown as a word, not a step). */
export const STAGE_STEPS = SETUP_STAGES.filter((s) => s !== 'closed');
export const stageIndex = (s: SetupStage): number => (s === 'closed' ? STAGE_STEPS.length : STAGE_STEPS.indexOf(s));

export const isSetupKind = (k: string): k is SetupKind => (SETUP_KINDS as readonly string[]).includes(k);

/** Catalogue cards in the app's order, only known kinds (content may lag the app or run ahead). */
export const catalogue = (items: SetupItem[] | undefined): SetupItem[] =>
  SETUP_KINDS.flatMap((k) => (items ?? []).filter((i) => i.kind === k).slice(0, 1));

export interface QuoteRow {
  item: string;
  qty: number;
  unitRs: number;
  amountRs: number;
  subsidyRs: number;
}
/** One row per quote line with its amount; the farmer pays total − subsidy. */
export function quoteRows(q: Quote): { rows: QuoteRow[]; totalRs: number; subsidyRs: number; payRs: number } {
  const rows = q.lines.map((l) => ({ item: l.item, qty: l.qty, unitRs: l.unitRs, amountRs: Math.round(l.qty * l.unitRs), subsidyRs: l.subsidyRs ?? 0 }));
  return { rows, totalRs: q.totalRs, subsidyRs: q.subsidyRs, payRs: Math.max(0, q.totalRs - q.subsidyRs) };
}

/** What the farmer pays in so far, from the recorded payments. */
export const paidSoFar = (p: Pick<SetupProject, 'payments'>): number => (p.payments ?? []).reduce((s, x) => s + x.amountRs, 0);

export interface SurveyForm {
  plotId: string | null;
  dates: string[];
  notes: string;
}
export const emptySurvey = (): SurveyForm => ({ plotId: null, dates: [], notes: '' });

/** Up to 3 preferred days; tapping a chosen day removes it. */
export function toggleDate(dates: string[], d: string): string[] {
  if (dates.includes(d)) return dates.filter((x) => x !== d);
  return dates.length >= 3 ? dates : [...dates, d].sort();
}

/** The setupProjects doc the farmer writes (rules: stage survey, no quote, no payments). */
export function buildSurvey(kind: SetupKind, f: SurveyForm, who: { farmerId: string; zoneId?: string | null }): Record<string, unknown> {
  const notes = f.notes.trim().slice(0, 500);
  return {
    farmerId: who.farmerId,
    ...(who.zoneId ? { zoneId: who.zoneId } : {}),
    kind,
    ...(f.plotId ? { plotId: f.plotId } : {}),
    stage: 'survey',
    ...(f.dates.length ? { preferredDates: f.dates.slice(0, 3) } : {}),
    ...(notes ? { notes } : {}),
    payments: [],
    schemaVersion: SCHEMA_VERSION,
  };
}
