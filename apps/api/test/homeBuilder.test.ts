import { describe, expect, it } from 'vitest';
import type { FsDoc } from '@anvaddya/server';
import { HOME_DOC_MAX_BYTES, SUGGESTION_KINDS, homeDoc, type PriceForecast, type RiskEvent } from '@anvaddya/shared';
import { SUGGEST_TEXT, suggestText } from '../src/i18n/suggest';
import { buildHome, isActive, nextTasksFor, priceNudge, type HomeBundle } from '../src/jobs/homeBuilder';

const NOW = new Date('2026-12-13T03:00:00Z');
const TODAY = '2026-12-13';
const bundle = {
  version: 'v7',
  variants: [{ id: 'w1', durationDays: 120, stages: [{ key: 'germination', fromDay: 0, toDay: 14 }, { key: 'vegetative', fromDay: 15, toDay: 60 }], careTemplateId: 'ct1' }],
  // PLACEHOLDER-style test template: offsets only matter relative to the sow date.
  careTemplates: [
    {
      id: 'ct1',
      tasks: [
        { id: 't1', dayOffset: 21, kind: 'irrigate', avoidRain: false },
        { id: 't2', dayOffset: 35, kind: 'feed', avoidRain: false },
        { id: 't3', dayOffset: 40, kind: 'spray', avoidRain: true },
        { id: 't4', dayOffset: 45, kind: 'weed', avoidRain: false },
        { id: 't5', dayOffset: 60, kind: 'irrigate', avoidRain: false },
      ],
    },
  ],
  schemes: [],
} satisfies HomeBundle;
const doc = <T>(id: string, path: string, data: T): FsDoc<T> => ({ id, path, data });
const event = (id: string, severity: 1 | 2 | 3, to: string, farmers: string[]): FsDoc<RiskEvent> =>
  doc(id, `riskEvents/${id}`, {
    threat: 'heavy_rain',
    cells: ['c1'],
    from: '2026-12-14',
    to,
    severity,
    affectedFarmerIds: farmers,
    draft: { title: { en: `E${id}`, hi: `E${id}` }, steps: [] },
    status: 'sent',
  } as unknown as RiskEvent);

describe('buildHome', () => {
  const base = {
    farmerId: 'f1',
    language: 'en',
    plots: [doc('p1', 'farmers/f1/plots/p1', { h3Cell: 'c1', districtId: 'd1' }), doc('p2', 'farmers/f1/plots/p2', { h3Cell: 'c2', districtId: 'd1', name: 'North field', areaAcres: 2.5 })],
    plans: [
      doc('cp1', 'farmers/f1/cropPlans/cp1', { plotId: 'p2', cropId: 'wheat', variantId: 'w1', sowDate: '2026-11-13', status: 'active' as const }),
      doc('cp2', 'farmers/f1/cropPlans/cp2', { plotId: 'p1', cropId: 'wheat', variantId: 'gone', sowDate: '2026-12-01', status: 'active' as const }),
    ],
    cells: new Map([
      [
        'c2',
        {
          days: [{ date: '2026-12-12', tMaxC: 1, tMinC: 0, rainMm: 0, windKmh: 0 }, { date: TODAY, tMaxC: 20, tMinC: 8, rainMm: 0, windKmh: 4 }],
          hours: [
            { at: '2026-12-13T02:00:00.000Z', tempC: 15.6, windKph: 6.1, humidityPct: 72, rainMm: 0, symbol: 'partlycloudy' },
            { at: '2026-12-13T03:00:00.000Z', tempC: 17.2, windKph: 7.9, humidityPct: 66, rainMm: 0, symbol: 'cloudy' },
          ],
          flags: [],
        },
      ],
    ]),
    events: [event('a', 2, '2026-12-15', ['f1']), event('b', 3, '2026-12-14', ['f1']), event('c', 3, '2026-12-12', ['f1']), event('d', 3, '2026-12-20', ['f2'])],
    bundle,
    today: TODAY,
    now: NOW,
  };

  it('uses the first running crop’s plot for weather, the most severe open event, and skips unknown variants', () => {
    const h = buildHome({ ...base, doneKeys: new Map() });
    expect(homeDoc.safeParse(h).success).toBe(true);
    expect(h.weather).toEqual({
      cell: 'c2',
      days: [{ date: TODAY, tMaxC: 20, tMinC: 8, rainMm: 0, windKmh: 4 }],
      risk: true,
      now: { tempC: 17, windKph: 8, humidityPct: 66, rainChancePct: 0, sky: 'cloudy' },
    });
    expect(h.topAlert?.alertId).toBe('b');
    // Sown 13 Nov: irrigation day 21 (4 Dec) is past, so the next one is day 60.
    expect(h.crops).toEqual([
      {
        planId: 'cp1',
        plotId: 'p2',
        cropId: 'wheat',
        day: 30,
        totalDays: 120,
        stageKey: 'vegetative',
        plotName: 'North field',
        areaAcres: 2.5,
        variantId: 'w1',
        sowDate: '2026-11-13',
        nextTasks: [
          { kind: 'spray', dueOn: '2026-12-23' },
          { kind: 'fertiliser', dueOn: '2026-12-18' },
          { kind: 'irrigation', dueOn: '2027-01-12' },
        ],
        // Severe event on 14 Dec (−25) and the day-21 irrigation (4 Dec) not done (−8).
        health: { score: 67, band: 'watch', reasons: ['risk_severe', 'tasks_late'] },
      },
    ]);
    // No village on the profile, and the severe event: weather first.
    expect(h.suggestions?.map((s) => s.kind)).toEqual(['weather_prep', 'complete_profile']);
    expect(h.bundleVersion).toBe('v7');
    expect(h.priceNudge).toBeUndefined();
  });

  it('0 plans: a farmer with no plots yet', () => {
    const h = buildHome({ ...base, plots: [], plans: [], events: [] });
    expect(homeDoc.safeParse(h).success).toBe(true);
    expect(h.weather).toEqual({ cell: '', days: [], risk: false });
    expect(h.crops).toEqual([]);
  });
});

describe('D1 home 1.1', () => {
  const plot = (n: number) => doc(`p${n}`, `farmers/f1/plots/p${n}`, { h3Cell: 'c2', districtId: 'd1', name: `Field ${n} ${'x'.repeat(80)}`, areaAcres: n });
  const plan = (n: number) =>
    doc(`cp${n}`, `farmers/f1/cropPlans/cp${n}`, { plotId: `p${n}`, cropId: 'wheat', variantId: 'w1', sowDate: `2026-11-${String(n + 9).padStart(2, '0')}`, status: 'active' as const });
  const input = (n: number) => ({
    farmerId: 'f1',
    language: 'hi',
    plots: Array.from({ length: n }, (_, k) => plot(k + 1)),
    plans: Array.from({ length: n }, (_, k) => plan(k + 1)),
    cells: new Map(),
    events: [],
    bundle,
    today: TODAY,
    now: NOW,
  });

  it('1 plan: every new crop field, plot name cut to 60 characters, no weather.now without hours', () => {
    const h = buildHome(input(1));
    expect(homeDoc.safeParse(h).success).toBe(true);
    expect(h.weather.now).toBeUndefined();
    expect(h.crops).toHaveLength(1);
    expect(h.crops[0]).toMatchObject({ plotName: `Field 1 ${'x'.repeat(52)}`, areaAcres: 1, variantId: 'w1', sowDate: '2026-11-10' });
    expect(h.crops[0]!.nextTasks!.length).toBeLessThanOrEqual(3);
  });

  it('5 plans: validates against the 1.1 schema and stays under 40 KB', () => {
    const h = buildHome(input(5));
    const parsed = homeDoc.safeParse(h);
    expect(parsed.success).toBe(true);
    expect(h.crops).toHaveLength(5);
    expect(new TextEncoder().encode(JSON.stringify(h)).length).toBeLessThan(HOME_DOC_MAX_BYTES);
  });

  it('area is rounded to 2 decimals (plots store the exact polygon area)', () => {
    const h = buildHome({ ...input(1), plots: [doc('p1', 'farmers/f1/plots/p1', { h3Cell: 'c2', districtId: 'd1', areaAcres: 4.6188750590171335 })] });
    expect(h.crops[0]!.areaAcres).toBe(4.62);
  });

  it('a variant without a care template has no nextTasks', () => {
    const b = { ...bundle, variants: [{ ...bundle.variants[0]!, careTemplateId: undefined }] };
    const h = buildHome({ ...input(1), bundle: b });
    expect(h.crops[0]!.nextTasks).toBeUndefined();
  });
});

describe('nextTasksFor', () => {
  const tasks = bundle.careTemplates[0]!.tasks;
  it('next task of each kind from today, spray / fertiliser / irrigation first, at most 3', () => {
    expect(nextTasksFor(tasks, '2026-12-01', TODAY, [])).toEqual([
      { kind: 'spray', dueOn: '2027-01-10' },
      { kind: 'fertiliser', dueOn: '2027-01-05' },
      { kind: 'irrigation', dueOn: '2026-12-22' },
    ]);
  });
  it('moves a rain-sensitive task by a day when ≥ 5 mm rain is forecast on its day', () => {
    const out = nextTasksFor(tasks, '2026-12-01', TODAY, [{ date: '2027-01-10', rainMm: 8 }]);
    expect(out[0]).toEqual({ kind: 'spray', dueOn: '2027-01-11' });
  });
  it('a task due today counts; past tasks do not; unknown kinds are "other"', () => {
    expect(nextTasksFor([{ id: 'a', dayOffset: 12, kind: 'inspect', avoidRain: false }], '2026-12-01', TODAY, [])).toEqual([{ kind: 'other', dueOn: TODAY }]);
    expect(nextTasksFor([{ id: 'a', dayOffset: 5, kind: 'spray', avoidRain: false }], '2026-12-01', TODAY, [])).toEqual([]);
  });
});

describe('isActive', () => {
  it('needs a lastActiveAt within 30 days and no deletion', () => {
    expect(isActive({ language: 'hi', districtId: 'd', lastActiveAt: new Date(NOW.getTime() - 29 * 86_400_000) }, NOW)).toBe(true);
    expect(isActive({ language: 'hi', districtId: 'd', lastActiveAt: new Date(NOW.getTime() - 31 * 86_400_000) }, NOW)).toBe(false);
    expect(isActive({ language: 'hi', districtId: 'd' }, NOW)).toBe(false);
    expect(isActive({ language: 'hi', districtId: 'd', lastActiveAt: NOW, deletedAt: NOW }, NOW)).toBe(false);
  });
});

describe('priceNudge', () => {
  const db = (prices: { market: string; date: string; modal: number }[]) =>
    ({
      prepare: (sql: string) => ({
        bind: () => ({ all: async () => ({ results: sql.includes('mandi_map') ? [{ market: 'M' }] : prices }) }),
      }),
    }) as unknown as D1Database;

  it('compares the latest price with the same mandi a week before', async () => {
    const n = await priceNudge(db([{ market: 'M', date: '2026-12-12', modal: 1900 }, { market: 'M', date: '2026-12-08', modal: 1950 }, { market: 'M', date: '2026-12-04', modal: 2000 }]), 'd1', 'wheat', TODAY);
    expect(n).toEqual({ cropId: 'wheat', mandi: 'M', priceRsPerQtl: 1900, changePct: -5 });
  });

  it('is undefined without a week-old price or for an unknown crop', async () => {
    expect(await priceNudge(db([{ market: 'M', date: '2026-12-12', modal: 1900 }]), 'd1', 'wheat', TODAY)).toBeUndefined();
    expect(await priceNudge(db([]), 'd1', 'dragonfruit', TODAY)).toBeUndefined();
  });
});

describe('D6 home: health, earnings and suggestions', () => {
  const v = { id: 'w2', durationDays: 120, stages: [{ key: 'vegetative', fromDay: 0, toDay: 120 }], careTemplateId: 'ct1', costPerAcreRs: 15000, typicalYieldQtlPerAcre: 18 };
  const b6: HomeBundle = { ...bundle, variants: [...bundle.variants, v], schemes: [{ id: 'pmfby', kind: 'insurance', states: [], rabiDeadline: '2026-12-31' }] };
  const plot = doc('p1', 'farmers/f1/plots/p1', { h3Cell: 'c1', districtId: '126', areaAcres: 2 });
  const plan = (id: string, cropId = 'wheat') => doc(id, `farmers/f1/cropPlans/${id}`, { plotId: 'p1', cropId, variantId: 'w2', sowDate: '2026-11-13', status: 'active' as const });
  const forecast = (yearsUsed: number): PriceForecast => ({
    method: 'seasonal-naive-trend@1', granularity: 'month', basis: 'district', commodity: 'wheat', districtLgd: '126', asOf: '2026-11-30', lastPrice: 2000,
    bestPeriod: '2027-03', upChance: { '2027-03': 0.8 }, yearsUsed,
    points: ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'].map((period, i) => ({ period, mid: i === 3 ? 2300 : 2050, p10: 1900, p90: i === 3 ? 2450 : 2200 })),
  });
  const base6 = { farmerId: 'f1', language: 'hi', plots: [plot], plans: [plan('cp1')], cells: new Map(), events: [], bundle: b6, today: TODAY, now: NOW, farmer: { stateId: 'up', villageId: '12345' }, doneKeys: new Map<string, Set<string>>() };

  it('done tasks clear the late penalty; earnings from the projection; price and insurance suggestions', () => {
    const h = buildHome({ ...base6, doneKeys: new Map([['cp1', new Set(['t1'])]]), forecasts: new Map([['wheat', forecast(6)]]) });
    expect(homeDoc.parse(h)).toBeTruthy();
    expect(h.crops[0]!.health).toEqual({ score: 100, band: 'good', reasons: ['on_schedule'] });
    // 2 acres × 18 qtl × (0.8 | 1.15) × harvest-month (Mar) band 1,900–2,450.
    expect(h.crops[0]!.earnings).toEqual({ lowRs: 54720, highRs: 101430, confidence: 'medium' });
    expect(h.suggestions?.map((s) => s.kind)).toEqual(['insurance_deadline', 'price_rising']);
  });

  it('no price suggestion and a low-confidence estimate with under 3 years of prices', () => {
    const h = buildHome({ ...base6, forecasts: new Map([['wheat', forecast(2)]]) });
    expect(h.suggestions?.map((s) => s.kind)).not.toContain('price_rising');
    expect(h.crops[0]!.health!.reasons).toEqual(['tasks_late']);
  });

  it('no forecast at all: no earnings (no price), health still there', () => {
    const h = buildHome(base6);
    expect(h.crops[0]!.earnings).toBeUndefined();
    expect(h.crops[0]!.health!.score).toBe(92);
  });

  it('logs unknown (query failed): no late-task penalty', () => {
    const { doneKeys: _d, ...rest } = base6;
    expect(buildHome(rest).crops[0]!.health!.score).toBe(100);
  });

  it('10 crops + 6 suggestions with health and earnings stay under 40 KB', () => {
    const plans = Array.from({ length: 10 }, (_, i) => plan(`cp${i}`, ['wheat', 'mustard', 'chana', 'potato', 'onion'][i % 5]));
    const forecasts = new Map(['wheat', 'mustard', 'chana', 'potato', 'onion'].map((c) => [c, forecast(7)]));
    const h = buildHome({ ...base6, plans, forecasts, farmer: { stateId: 'up' } });
    expect(homeDoc.parse(h)).toBeTruthy();
    expect(h.suggestions).toHaveLength(6);
    expect(h.crops.every((c) => c.health && c.earnings)).toBe(true);
    expect(JSON.stringify(h).length).toBeLessThan(HOME_DOC_MAX_BYTES);
  });
});

describe('suggestion texts (apps/api/src/i18n/suggest.ts)', () => {
  it('every kind has title, body and action in en and hi, with the same placeholders', () => {
    const vars = (x: string) => [...x.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    for (const kind of SUGGESTION_KINDS) {
      for (const part of ['title', 'body', 'action'] as const) {
        const en = SUGGEST_TEXT.en![kind][part];
        const hi = SUGGEST_TEXT.hi![kind][part];
        expect(en.length && hi.length).toBeTruthy();
        expect(vars(hi)).toEqual(vars(en));
      }
    }
  });
  it('fills params, falls back to Hindi', () => {
    expect(suggestText('en', 'suggest.price_rising.body', { crop: 'Wheat', month: 'March', pct: 9 })).toBe('Wheat prices here usually rise by March (+9%).');
    expect(suggestText('bn', 'suggest.add_crop.title')).toBe('अपनी फ़सल जोड़ें');
  });
});
