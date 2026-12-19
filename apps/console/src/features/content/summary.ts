import { contentData } from '@anvaddya/content';

/** C10: one row per content file for the console's Content page. Pure; no database reads. */
export const CONTENT_FILES = [
  'crops',
  'variants',
  'careTemplates',
  'playbooks',
  'riskCalendar',
  'schemes',
  'thresholds',
  'districtSoil',
  'mandiPlaceholders',
  'commodities',
  'msp',
  'costs',
  'stateDefaultRegion',
  'thresholds11',
  'compatibility',
  'combos',
  'livestock',
  'rotations',
  'organic',
  'setup',
] as const;
export type ContentFileKey = (typeof CONTENT_FILES)[number];

export interface ContentFileRow {
  key: ContentFileKey;
  records: number;
  /** Records still marked PLACEHOLDER (not yet verified by the founder). */
  placeholders: number;
}

const isPlaceholder = (rec: unknown): boolean => {
  const r = rec as { _verifiedBy?: unknown; _placeholderNote?: unknown } | null;
  if (!r || typeof r !== 'object') return false;
  if (typeof r._verifiedBy === 'string' && r._verifiedBy) return false;
  return typeof r._placeholderNote === 'string' && r._placeholderNote.includes('PLACEHOLDER');
};

export function contentSummary(
  data: Record<ContentFileKey, unknown> = contentData,
): ContentFileRow[] {
  return CONTENT_FILES.map((key) => {
    const value = data[key];
    const list = Array.isArray(value) ? (value as unknown[]) : [value];
    return { key, records: list.length, placeholders: list.filter(isPlaceholder).length };
  });
}
