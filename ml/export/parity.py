"""Parity fixture for the TS evaluator (docs/PHASE_2_SPEC.md §6.8 stage 5, step M5).

    python ml/export/parity.py [out.json] [--rows 1000] [--trees 30] [--depth 4]

Builds a seeded random tree-ensemble model in our JSON format (three outputs, one with a sigmoid
transform via a second file section), 1,000 feature rows with ~10% missing values, and the
predictions of this independent pure-Python walker. packages/shared/test/evaluateParity.test.ts
runs the same rows through evaluate.ts and must match within 1e-6. M3 adds the same check for
LightGBM's own predictions against the exported JSON.
"""
from __future__ import annotations

import argparse
import json
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT = ROOT / 'packages' / 'shared' / 'test' / 'fixtures' / 'ml-parity.json'
FEATURES = ['rain_jun', 'rain_jul', 'tmax_may', 'tmin_jan', 'soil_ph', 'soil_clay', 'elev_m', 'yield_med5']
RANGES = [(0, 400), (0, 500), (25, 48), (-2, 18), (4.5, 9.0), (5, 60), (0, 2500), (0, 8)]


def make_tree(rng: random.Random, depth: int) -> list[dict]:
    """Breadth-first node list; children always after their parent, as evaluate.ts checks."""
    nodes: list[dict] = [{}]
    queue = [(0, 0)]
    while queue:
        i, d = queue.pop(0)
        if d >= depth or (d > 1 and rng.random() < 0.2):
            nodes[i] = {'v': round(rng.uniform(-0.5, 0.5), 6)}
            continue
        f = rng.randrange(len(FEATURES))
        lo, hi = RANGES[f]
        l, r = len(nodes), len(nodes) + 1
        nodes += [{}, {}]
        nodes[i] = {'f': f, 't': round(rng.uniform(lo, hi), 4), 'l': l, 'r': r}
        if rng.random() < 0.3:
            nodes[i]['m'] = 1  # missing goes right (LightGBM default_left = false)
        queue += [(l, d + 1), (r, d + 1)]
    return nodes


def walk(tree: list[dict], x: list[float | None]) -> float:
    n = tree[0]
    while 'v' not in n:
        v = x[n['f']]
        if v is None:
            n = tree[n['r'] if n.get('m') == 1 else n['l']]
        else:
            n = tree[n['r'] if v > n['t'] else n['l']]
    return n['v']


def predict(model: dict, x: list[float | None]) -> dict[str, float]:
    out = {}
    for name, trees in model['outputs'].items():
        s = model['baseScore']
        for t in trees:
            s += walk(t, x)
        out[name] = 1 / (1 + math.exp(-s)) if model['transform'] == 'sigmoid' else s
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('out', nargs='?', type=Path, default=DEFAULT_OUT)
    ap.add_argument('--rows', type=int, default=1000)
    ap.add_argument('--trees', type=int, default=20)
    ap.add_argument('--depth', type=int, default=4)
    a = ap.parse_args()
    rng = random.Random(20261219)
    meta = {'trainedAt': '2026-12-19T00:00:00.000Z', 'dataVersion': 'parity-fixture', 'features': FEATURES, 'metrics': {}, 'serverOnly': False}
    yield_model = {'kind': 'trees', 'model': 'yield', 'modelVersion': 'parity-yield@1', **meta, 'baseScore': 1.25, 'transform': 'identity',
                   'outputs': {q: [make_tree(rng, a.depth) for _ in range(a.trees)] for q in ('p10', 'p50', 'p90')}}
    risk_model = {'kind': 'trees', 'model': 'risk', 'modelVersion': 'parity-risk@1', **meta, 'baseScore': -1.0, 'transform': 'sigmoid',
                  'outputs': {'flood': [make_tree(rng, a.depth) for _ in range(a.trees)]}}
    rows = []
    for _ in range(a.rows):
        rows.append([None if rng.random() < 0.1 else round(rng.uniform(lo, hi), 4) for lo, hi in RANGES])
    # 9 decimals keeps the file small and is far inside the 1e-6 tolerance.
    expected = [{k: round(v, 9) for k, v in {**predict(yield_model, x), **predict(risk_model, x)}.items()} for x in rows]
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps({'models': [yield_model, risk_model], 'rows': rows, 'expected': expected}, separators=(',', ':')), encoding='utf8')
    print(f'wrote {a.out} ({a.out.stat().st_size // 1024} KiB, {len(rows)} rows)')


if __name__ == '__main__':
    main()
