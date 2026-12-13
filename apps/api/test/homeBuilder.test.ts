import { describe, expect, it } from 'vitest';
import type { FsDoc } from '@anvaddya/server';
import { homeDoc, type RiskEvent } from '@anvaddya/shared';
import { buildHome, isActive, priceNudge, type HomeBundle } from '../src/jobs/homeBuilder';

const NOW = new Date('2026-12-13T03:00:00Z');
const TODAY = '2026-12-13';
const bundle = {
  version: 'v7',
  variants: [{ id: 'w1', durationDays: 120, stages: [{ key: 'germination', fromDay: 0, toDay: 14 }, { key: 'vegetative', fromDay: 15, toDay: 60 }] }],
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
    plots: [doc('p1', 'farmers/f1/plots/p1', { h3Cell: 'c1', districtId: 'd1' }), doc('p2', 'farmers/f1/plots/p2', { h3Cell: 'c2', districtId: 'd1' })],
    plans: [
      doc('cp1', 'farmers/f1/cropPlans/cp1', { plotId: 'p2', cropId: 'wheat', variantId: 'w1', sowDate: '2026-11-13', status: 'active' as const }),
      doc('cp2', 'farmers/f1/cropPlans/cp2', { plotId: 'p1', cropId: 'wheat', variantId: 'gone', sowDate: '2026-12-01', status: 'active' as const }),
    ],
    cells: new Map([['c2', { days: [{ date: '2026-12-12', tMaxC: 1, tMinC: 0, rainMm: 0, windKmh: 0 }, { date: TODAY, tMaxC: 20, tMinC: 8, rainMm: 0, windKmh: 4 }], flags: [] }]]),
    events: [event('a', 2, '2026-12-15', ['f1']), event('b', 3, '2026-12-14', ['f1']), event('c', 3, '2026-12-12', ['f1']), event('d', 3, '2026-12-20', ['f2'])],
    bundle,
    today: TODAY,
    now: NOW,
  };

  it('uses the first running crop’s plot for weather, the most severe open event, and skips unknown variants', () => {
    const h = buildHome(base);
    expect(homeDoc.safeParse(h).success).toBe(true);
    expect(h.weather).toEqual({ cell: 'c2', days: [{ date: TODAY, tMaxC: 20, tMinC: 8, rainMm: 0, windKmh: 4 }], risk: true });
    expect(h.topAlert?.alertId).toBe('b');
    expect(h.crops).toEqual([{ planId: 'cp1', plotId: 'p2', cropId: 'wheat', day: 30, totalDays: 120, stageKey: 'vegetative' }]);
    expect(h.bundleVersion).toBe('v7');
    expect(h.priceNudge).toBeUndefined();
  });

  it('works for a farmer with no plots yet', () => {
    const h = buildHome({ ...base, plots: [], plans: [], events: [] });
    expect(h.weather).toEqual({ cell: '', days: [], risk: false });
    expect(h.crops).toEqual([]);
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
