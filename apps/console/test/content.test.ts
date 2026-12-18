import { describe, expect, it } from 'vitest';
import { contentSummary, CONTENT_FILES } from '../src/features/content/summary';
import { consoleEn } from '../src/i18n/en';
import { consoleHi } from '../src/i18n/hi';

describe('C10 content page', () => {
  it('lists every content file, the 1.1 ones included, with counts and open placeholders', () => {
    const rows = contentSummary();
    expect(rows.map((r) => r.key)).toEqual([...CONTENT_FILES]);
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(by.commodities!.records).toBeGreaterThan(0);
    expect(by.msp!.placeholders).toBe(by.msp!.records);
    expect(by.costs!.records).toBe(0);
    expect(by.thresholds11).toEqual({ key: 'thresholds11', records: 1, placeholders: 1 });
    // C12c: the combo files are counted and every record is still PLACEHOLDER.
    for (const k of ['compatibility', 'combos', 'livestock', 'rotations'] as const) {
      expect(by[k]!.records).toBeGreaterThan(0);
      expect(by[k]!.placeholders).toBe(by[k]!.records);
    }
  });

  it('a verified record no longer counts as a placeholder', () => {
    const rows = contentSummary({
      ...Object.fromEntries(CONTENT_FILES.map((k) => [k, []])),
      msp: [{ _placeholderNote: 'PLACEHOLDER x' }, { _verifiedBy: 'founder', _placeholderNote: 'PLACEHOLDER x' }],
    } as never);
    expect(rows.find((r) => r.key === 'msp')).toEqual({ key: 'msp', records: 2, placeholders: 1 });
  });

  it('has a name for every file in English and Hindi', () => {
    for (const k of CONTENT_FILES) {
      expect(consoleEn.contentPage.files[k]).toBeTruthy();
      expect(consoleHi.contentPage.files[k]).toBeTruthy();
    }
  });
});
