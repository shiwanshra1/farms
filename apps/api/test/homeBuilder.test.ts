import { describe, expect, it } from 'vitest';
import type { FsDoc } from '@anvaddya/server';
import { HOME_DOC_MAX_BYTES, homeDoc, type RiskEvent } from '@anvaddya/shared';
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
    const h = buildHome(base);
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
      },
    ]);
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
