import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FEATURES, evaluate, loadModel } from '../src/ml';

/**
 * M3: the trained yield model as exported to content (ml/train/yield_model.py) runs in the TS
 * evaluator and matches LightGBM's own predictions on 100 test rows (ml/eval/parity).
 */
const model = JSON.parse(
  readFileSync(new URL('../../content/data/ml/yield-lgbm-1.json', import.meta.url), 'utf8'),
) as unknown;
const parity = JSON.parse(
  readFileSync(new URL('../../../ml/eval/parity/yield-lgbm-1.json', import.meta.url), 'utf8'),
) as {
  rows: (number | null)[][];
  expected: Record<'p10' | 'p50' | 'p90', number>[];
};

describe('M3 trained yield model', () => {
  it('loads, reads the shared feature row in order, and is marked server-only', () => {
    const m = loadModel(model)!;
    expect(m).not.toBeNull();
    expect(m.model).toBe('yield');
    expect(m.modelVersion).toBe('yield-lgbm@1');
    expect(m.features).toEqual([...FEATURES]);
    expect(m.serverOnly).toBe(true);
  });

  it('matches LightGBM within 1e-6 on 100 test rows', () => {
    const m = loadModel(model)!;
    expect(parity.rows).toHaveLength(100);
    let worst = 0;
    parity.rows.forEach((x, i) => {
      const out = evaluate(m, x);
      for (const k of ['p10', 'p50', 'p90'] as const)
        worst = Math.max(worst, Math.abs(out[k]! - parity.expected[i]![k]));
    });
    expect(worst).toBeLessThan(1e-6);
  });
});
