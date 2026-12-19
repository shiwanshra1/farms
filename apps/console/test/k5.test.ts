import { describe, expect, it } from 'vitest';
import { calendarRows, careFor, cropRows, crops, districts, inWindow, runBench, variants } from '../src/features/contentViews/contentViews';
import { plusDays, upcoming, type CentreEvent } from '../src/features/contentViews/weatherCentre';
import { LATER_NAV_ITEMS, PHASE1_NAV_ITEMS } from '../src/lib/navigation';
import { consoleEn } from '../src/i18n/en';
import { consoleHi } from '../src/i18n/hi';

describe('K5 content pages and the weather centre', () => {
  it('parses the bundled content with the shared schemas (nothing dropped)', () => {
    expect(crops.length).toBeGreaterThan(10);
    expect(cropRows().every((r) => r.variants >= 0)).toBe(true);
    expect(variants.length).toBeGreaterThan(0);
    expect(districts.length).toBeGreaterThan(0);
  });

  it('care plan in day order with the template of the variant', () => {
    const v = variants[0]!;
    const tasks = careFor(v.id);
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks.map((t) => t.dayOffset)).toEqual([...tasks.map((t) => t.dayOffset)].sort((a, b) => a - b));
    expect(careFor('nope')).toEqual([]);
  });

  it('calendar windows, including ones that wrap the new year; open ones first', () => {
    expect(inWindow({ from: '07-15', to: '09-20' }, '08-01')).toBe(true);
    expect(inWindow({ from: '07-15', to: '09-20' }, '10-01')).toBe(false);
    expect(inWindow({ from: '12-01', to: '02-10' }, '01-05')).toBe(true);
    expect(inWindow({ from: '12-01', to: '02-10' }, '03-05')).toBe(false);
    const rows = calendarRows('all', '2026-08-01');
    const firstClosed = rows.findIndex((r) => !r.now);
    expect(rows.slice(firstClosed).some((r) => r.now)).toBe(false);
  });

  it('bench runs the engine on a made-up plot', () => {
    const d = districts[0]!;
    const out = runBench({ districtId: d.id, soilType: 'alluvial', waterSources: ['tubewell'], floodProne: false, sowDate: '2026-11-10' });
    expect(out?.engineVersion).toBeTruthy();
    expect(Array.isArray(out?.ranked)).toBe(true);
    expect(runBench({ districtId: 'nowhere', soilType: 'alluvial', waterSources: [], floodProne: false, sowDate: '2026-11-10' })).toBeNull();
  });

  it('weather centre: next 10 days only, zone managers see their zones', () => {
    const e = (id: string, from: string, to: string, zoneIds: string[]): CentreEvent => ({ id, threat: 'flood', from, to, severity: 2, affectedFarmerIds: [], status: 'draft', zoneIds, cells: ['c'] });
    expect(plusDays('2026-12-25', 10)).toBe('2027-01-04');
    const list = [e('a', '2026-12-20', '2026-12-22', ['z1']), e('b', '2027-01-10', '2027-01-12', ['z1']), e('c', '2026-12-18', '2026-12-19', ['z2']), e('d', '2026-12-10', '2026-12-18', ['z1'])];
    expect(upcoming(list, '2026-12-19', 10, 'all').map((x) => x.id)).toEqual(['c', 'a']);
    expect(upcoming(list, '2026-12-19', 10, ['z1']).map((x) => x.id)).toEqual(['a']);
  });

  it('nav and strings', () => {
    for (const id of ['cropLibrary', 'carePlans', 'rulesBench', 'riskCalendars', 'weatherCentre']) expect(PHASE1_NAV_ITEMS.some((i) => i.id === id)).toBe(true);
    expect(LATER_NAV_ITEMS.some((i) => ['crop-library', 'care-builder', 'rules-bench', 'risk-calendars', 'weather-centre'].includes(i.slug))).toBe(false);
    for (const p of [consoleEn, consoleHi]) {
      expect(p.contentViews.th.frostC).toBeTruthy();
      expect(p.contentViews.status.false_alarm).toBeTruthy();
      expect(p.nav.carePlans).toBeTruthy();
    }
  });
});
