import type { AdminMlRes } from '@anvaddya/shared';
import { describe, expect, it } from 'vitest';
import {
  driftRows,
  metricPairs,
  modelCards,
  outcomeRows,
  usageTotals,
  verdict,
} from '../src/features/ml/view';
import { consoleEn } from '../src/i18n/en';
import { consoleHi } from '../src/i18n/hi';

const m1 = {
  test_year: 2014,
  mae_qtl_acre: 5.2975,
  coverage_p10_p90: 0.6308,
  baseline_mae_qtl_acre: 5.8334,
  baseline_coverage_p10_p90: 0.5692,
  states_won: 2,
  states: 2,
};
const entry = (v: string, trainedAt: string, metrics: Record<string, number>) => ({
  model: 'yield' as const,
  modelVersion: v,
  trainedAt,
  dataVersion: 'm1:x',
  serverOnly: true,
  metrics,
  nodes: 35107,
  bytes: 1_260_000,
});

const res: AdminMlRes = {
  registry: [
    entry('yield-lgbm@1', '2026-12-18T00:00:00Z', m1),
    entry('yield-lgbm@2', '2026-12-19T00:00:00Z', { ...m1, mae_qtl_acre: 6.1 }),
  ],
  active: { yield: 'yield-lgbm@1' },
  baselines: { suitability: 'suit-base@1', yield: 'yield-base@1' },
  served: ['suitability', 'yield'],
  data: { cellFeatures: null, districtCropStats: null, outlookHistory: null },
  usage: [
    {
      date: '2026-12-19',
      model: 'yield',
      modelVersion: 'yield-lgbm@1',
      predictions: 10,
      baselineUsed: 1,
      missingInputs: 25,
    },
    {
      date: '2026-12-18',
      model: 'yield',
      modelVersion: 'yield-lgbm@1',
      predictions: 10,
      baselineUsed: 0,
      missingInputs: 15,
    },
  ],
  outlook: null,
  outlookAuto: null,
};

describe('K1 ML and data page', () => {
  it('shows each served model with its baseline, what is live and each version newest first', () => {
    const [suit, yld] = modelCards(res);
    expect(suit).toMatchObject({
      model: 'suitability',
      baseline: 'suit-base@1',
      active: null,
      versions: [],
    });
    expect(yld!.active).toBe('yield-lgbm@1');
    expect(yld!.versions.map((v) => [v.entry.modelVersion, v.live, v.verdict])).toEqual([
      ['yield-lgbm@2', false, 'not_better'],
      ['yield-lgbm@1', true, 'beats'],
    ]);
  });

  it('uses the training gate: lower error, most states, coverage at most 2 points worse', () => {
    expect(verdict(m1)).toBe('beats');
    expect(verdict({ ...m1, coverage_p10_p90: 0.54 })).toBe('not_better');
    expect(verdict({ ...m1, states_won: 1 })).toBe('not_better');
    expect(verdict({ mae_qtl_acre: 1 })).toBe('unknown');
  });

  it('sums the last 7 days of use and formats metrics against the baseline', () => {
    expect(usageTotals(res)).toEqual([
      {
        model: 'yield',
        modelVersion: 'yield-lgbm@1',
        predictions: 20,
        baselineUsed: 1,
        missingPerPrediction: 2,
      },
    ]);
    expect(metricPairs(m1)).toEqual([
      { key: 'mae', model: '5.30', baseline: '5.83' },
      { key: 'coverage', model: '63%', baseline: '57%' },
      { key: 'states', model: '2 / 2' },
      { key: 'testYear', model: '2014' },
    ]);
  });

  it('M8: drift flagged first; coverage of predicted ranges against the 80% target', () => {
    const withMonitor: AdminMlRes = {
      ...res,
      drift: {
        computedAt: '2026-12-24',
        models: {
          suitability: { modelVersion: 's@1', rows: 90, flagged: false, top: [] },
          yield: {
            modelVersion: 'yield-lgbm@1',
            rows: 120,
            flagged: true,
            top: [{ feature: 'season_rain_mm', psi: 0.41 }],
          },
        },
      },
      outcomes: [
        {
          model: 'yield',
          modelVersion: 'yield-lgbm@1',
          harvests: 20,
          coverage: 0.75,
          meanAbsError: 2.1,
          feedback: { yes: 4, partly: 1, no: 1 },
        },
        {
          model: 'price',
          modelVersion: 'price-base@1',
          harvests: 10,
          coverage: 0.4,
          meanAbsError: 310,
          feedback: { yes: 0, partly: 0, no: 0 },
        },
      ],
    };
    expect(driftRows(withMonitor).map((d) => [d.model, d.flagged])).toEqual([
      ['yield', true],
      ['suitability', false],
    ]);
    expect(
      outcomeRows(withMonitor).map((o) => [o.model, o.coveragePct, o.onTarget, o.feedbackTotal]),
    ).toEqual([
      ['yield', 75, true, 6],
      ['price', 40, false, 0],
    ]);
    expect(outcomeRows(res)).toEqual([]);
  });

  it('has every ML page string in Hindi', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === 'string' ? [p + k] : keys(v as object, `${p}${k}.`),
      );
    expect(keys(consoleHi.mlPage)).toEqual(keys(consoleEn.mlPage));
    expect(consoleHi.nav.ml).toBeTruthy();
  });
});
