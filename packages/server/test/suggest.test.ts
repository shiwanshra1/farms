import { describe, expect, it } from 'vitest';
import { suggestion, type PriceForecast } from '@anvaddya/shared';
import { buildSuggestions, cropHealth, priority, rank, type SuggestCrop, type SuggestInput } from '../src/suggest';

const TODAY = '2026-12-14';
const fc = (o: Partial<PriceForecast> = {}): PriceForecast => ({
  method: 'seasonal-naive-trend@1', granularity: 'month', basis: 'district', commodity: 'wheat', districtLgd: '126',
  asOf: '2026-11-30', lastPrice: 2000, bestPeriod: '2027-03', upChance: { '2027-03': 0.7 }, yearsUsed: 6,
  points: [
    { period: '2026-12', mid: 2050, p10: 1900, p90: 2200 },
    { period: '2027-01', mid: 2100, p10: 1950, p90: 2250 },
    { period: '2027-02', mid: 2150, p10: 2000, p90: 2300 },
    { period: '2027-03', mid: 2200, p10: 2050, p90: 2350 },
  ],
  ...o,
});
const crop = (o: Partial<SuggestCrop> = {}): SuggestCrop => ({
  planId: 'cp1', cropId: 'wheat', day: 30, durationDays: 120, forecast: null, storable: true, perishable: false, maxStorageMonths: 4, tasksDue: [], needsWater: false, ...o,
});
const input = (o: Partial<SuggestInput> = {}): SuggestInput => ({ today: TODAY, profile: { hasVillage: true, stateId: 'up' }, crops: [crop()], risks: [], schemes: [], ...o });
const kinds = (i: SuggestInput) => buildSuggestions(i).map((s) => s.kind);

describe('suggestion rules (UX 1.1 §11): each fires and does not fire', () => {
  it('price_rising: best month ≥ +8% and ≥ 60% of past years up', () => {
    const s = buildSuggestions(input({ crops: [crop({ forecast: fc() })] }));
    expect(s.map((x) => x.kind)).toEqual(['price_rising']);
    expect(s[0]).toMatchObject({ id: 'price_rising:cp1:wheat', planId: 'cp1', params: { crop: 'wheat', month: '2027-03', pct: 10 }, titleKey: 'suggest.price_rising.title', action: { route: '/mandi' } });
    expect(suggestion.parse(s[0])).toBeTruthy();
    expect(kinds(input({ crops: [crop({ forecast: fc({ upChance: { '2027-03': 0.5 } }) })] }))).toEqual([]);
    expect(kinds(input({ crops: [crop({ forecast: fc({ lastPrice: 2100 }) })] }))).toEqual([]);
  });

  it('no price suggestion with fewer than 3 years of data', () => {
    expect(kinds(input({ crops: [crop({ forecast: fc({ yearsUsed: 2 }) })] }))).toEqual([]);
  });

  it('sell_now: perishable near harvest, or falling next month, or today above the band', () => {
    const tomato = crop({ cropId: 'tomato', perishable: true, storable: false, day: 110, forecast: fc({ bestPeriod: null, upChance: undefined }) });
    expect(kinds(input({ crops: [tomato] }))).toContain('sell_now');
    expect(kinds(input({ crops: [{ ...tomato, day: 50 }] }))).not.toContain('sell_now');
    const falling = crop({ day: 115, forecast: fc({ lastPrice: 2200, bestPeriod: null, points: [{ period: '2026-12', mid: 2050, p10: 1900, p90: 2300 }] }) });
    expect(kinds(input({ crops: [falling] }))).toEqual(['sell_now', 'next_crop']);
    const steady = crop({ day: 115, forecast: fc({ lastPrice: 2050, bestPeriod: null, points: [{ period: '2026-12', mid: 2050, p10: 1900, p90: 2300 }] }) });
    expect(kinds(input({ crops: [steady] }))).not.toContain('sell_now');
  });

  it('hold: harvested storable crop, best month within storage, gain above storage cost', () => {
    const h = buildSuggestions(input({ crops: [crop({ harvested: true, forecast: fc({ upChance: undefined }) })] }));
    expect(h.map((s) => s.kind)).toEqual(['hold']);
    expect(h[0]!.params).toEqual({ crop: 'wheat', month: '2027-03', gain: 120 });
    expect(kinds(input({ crops: [crop({ harvested: true, maxStorageMonths: 2, forecast: fc({ upChance: undefined }) })] }))).toEqual([]);
    expect(kinds(input({ crops: [crop({ harvested: true, perishable: true, forecast: fc({ upChance: undefined }) })] }))).not.toContain('hold');
  });

  it('task_due: the first task due today or tomorrow', () => {
    const s = buildSuggestions(input({ crops: [crop({ tasksDue: [{ taskId: 't2', kind: 'spray', due: '2026-12-15' }, { taskId: 't1', kind: 'feed', due: TODAY }] })] }));
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ kind: 'task_due', params: { crop: 'wheat', task: 'feed', when: 'today' }, expiresOn: TODAY, action: { route: '/crop/cp1' } });
    expect(kinds(input())).toEqual([]);
  });

  it('weather_prep: the worst approved event in the next 10 days only', () => {
    const risks = [
      { id: 'r1', threat: 'heavy_rain', from: '2026-12-16', to: '2026-12-17', severity: 2 },
      { id: 'r2', threat: 'frost', from: '2026-12-18', to: '2026-12-19', severity: 3 },
      { id: 'r3', threat: 'heatwave', from: '2026-12-30', to: '2026-12-31', severity: 3 },
    ];
    const s = buildSuggestions(input({ risks }));
    expect(s.map((x) => [x.kind, x.params.threat])).toEqual([['weather_prep', 'frost']]);
    expect(kinds(input({ risks: [risks[2]!] }))).toEqual([]);
  });

  it('irrigate: only when the soil data says so', () => {
    expect(kinds(input({ crops: [crop({ needsWater: true })] }))).toEqual(['irrigate']);
  });

  it('next_crop: a plan ending within 30 days', () => {
    expect(kinds(input({ crops: [crop({ day: 100 })] }))).toEqual(['next_crop']);
    expect(kinds(input({ crops: [crop({ day: 80 })] }))).toEqual([]);
  });

  it('scheme / insurance_deadline: state matches and the deadline is within 21 days', () => {
    const schemes = [
      { id: 'pmfby', kind: 'insurance', states: [], deadlines: ['2026-07-31', '2026-12-31'] },
      { id: 'up-seed', kind: 'subsidy', states: ['up'], deadlines: ['2026-12-20'] },
      { id: 'mh-only', kind: 'subsidy', states: ['mh'], deadlines: ['2026-12-20'] },
      { id: 'later', kind: 'subsidy', states: [], deadlines: ['2027-02-01'] },
    ];
    const s = buildSuggestions(input({ schemes }));
    expect(s.map((x) => [x.kind, x.params.scheme, x.params.date])).toEqual([
      ['insurance_deadline', 'pmfby', '2026-12-31'],
      ['scheme', 'up-seed', '2026-12-20'],
    ]);
    // Nothing to insure without a crop.
    expect(kinds(input({ schemes, crops: [] }))).toEqual(['add_crop']);
  });

  it('complete_profile and add_crop when data is missing', () => {
    expect(kinds(input({ profile: { hasVillage: false }, crops: [] }))).toEqual(['add_crop', 'complete_profile']);
  });
});

describe('ranking and de-duplication', () => {
  it('priority = base + urgency + money', () => {
    expect(priority('task_due')).toBe(70);
    expect(priority('task_due', 0)).toBe(80);
    expect(priority('price_rising', undefined, 999)).toBe(61);
    expect(priority('weather_prep', 0, 1e9)).toBe(100);
  });

  it('one price suggestion per crop, one per id, at most 6, highest first', () => {
    const s = (kind: Parameters<typeof priority>[0], id: string, crop: string, p: number) =>
      ({ id, kind, priority: p, titleKey: 'x', bodyKey: 'x', params: { crop }, expiresOn: TODAY }) as const;
    const out = rank([
      s('price_rising', 'a', 'wheat', 55),
      s('sell_now', 'b', 'wheat', 65),
      s('task_due', 'c', 'wheat', 70),
      s('task_due', 'c', 'wheat', 70),
      s('hold', 'd', 'mustard', 55),
      ...['e', 'f', 'g', 'h'].map((id, i) => s('scheme', id, '', 40 - i)),
    ]);
    expect(out.map((x) => x.id)).toEqual(['c', 'b', 'd', 'e', 'f', 'g']);
  });

  it('a full farmer ranks weather and today’s task above prices, capped at 6', () => {
    const many = Array.from({ length: 5 }, (_, i) =>
      crop({ planId: `cp${i}`, cropId: `c${i}`, day: 95, forecast: fc(), tasksDue: [{ taskId: 't', kind: 'spray', due: TODAY }] }),
    );
    const s = buildSuggestions(input({ crops: many, risks: [{ id: 'r', threat: 'hail', from: '2026-12-15', to: '2026-12-15', severity: 3 }] }));
    expect(s).toHaveLength(6);
    expect(s[0]!.kind).toBe('weather_prep');
    expect(s.slice(1).every((x) => x.kind === 'task_due')).toBe(true);
  });
});

describe('cropHealth (UX 1.1 §10A)', () => {
  const ok = { lateTasks: 0, day: 30, durationDays: 120, needsWater: false, priceBelowCost: false };
  it('100 and good with nothing wrong', () => {
    expect(cropHealth(ok)).toEqual({ score: 100, band: 'good', reasons: ['on_schedule'] });
  });
  it('each penalty', () => {
    expect(cropHealth({ ...ok, lateTasks: 2 })).toEqual({ score: 84, band: 'good', reasons: ['tasks_late'] });
    expect(cropHealth({ ...ok, riskSeverity: 2 }).score).toBe(85);
    expect(cropHealth({ ...ok, riskSeverity: 3 })).toMatchObject({ score: 75, reasons: ['risk_severe'] });
    expect(cropHealth({ ...ok, day: 145 })).toMatchObject({ score: 90, reasons: ['past_duration'] });
    expect(cropHealth({ ...ok, day: 144 }).score).toBe(100);
    expect(cropHealth({ ...ok, needsWater: true })).toMatchObject({ score: 90, reasons: ['needs_water'] });
    expect(cropHealth({ ...ok, priceBelowCost: true })).toMatchObject({ score: 95, reasons: ['price_below_cost'] });
  });
  it('late tasks cap at −40; bands; at most 3 reasons, biggest first; never below 0', () => {
    expect(cropHealth({ ...ok, lateTasks: 9 })).toMatchObject({ score: 60, band: 'watch' });
    const worst = cropHealth({ lateTasks: 9, riskSeverity: 3, day: 200, durationDays: 120, needsWater: true, priceBelowCost: true });
    expect(worst).toEqual({ score: 10, band: 'act', reasons: ['tasks_late', 'risk_severe', 'past_duration'] });
    const harsh = { ...ok, lateTasks: 9, riskSeverity: 3 as const, needsWater: true };
    expect(cropHealth(harsh, { priceRisingPct: 8, priceRisingChance: 0.6, sellNowFallPct: 5, storageRsPerQtlMonth: 20, health: { perLateTask: 50, lateTaskCap: 90, riskSoon: 15, riskSevere: 25, pastDuration: 10, needsWater: 10, priceBelowCost: 5 } }).score).toBe(0);
  });
});
