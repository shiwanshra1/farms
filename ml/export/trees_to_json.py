"""LightGBM booster → our JSON tree format (packages/shared/src/ml/types.ts `modelFile`, kind 'trees').

Each tree becomes a breadth-first node list (children after parents, as the TS evaluator checks).
Splits: `x <= threshold` left. Missing values follow LightGBM: missing_type 'NaN' uses default_left;
'None' (no missing seen in training) treats a missing value as 0.0, so it goes where 0 would.
Categorical splits and zero_as_missing are refused (we never train with them).
"""
from __future__ import annotations

from collections import deque


def tree_nodes(structure: dict) -> list[dict]:
    nodes: list[dict] = []
    queue: deque[tuple[dict, int]] = deque([(structure, 0)])
    nodes.append({})
    while queue:
        n, i = queue.popleft()
        if 'leaf_value' in n:
            nodes[i] = {'v': float(n['leaf_value'])}
            continue
        if n.get('decision_type') != '<=':
            raise ValueError(f"unsupported split {n.get('decision_type')}")
        mt = n.get('missing_type', 'None')
        t = float(n['threshold'])
        if mt == 'NaN':
            missing_right = not n.get('default_left', True)
        elif mt == 'None':
            missing_right = not (0.0 <= t)
        else:
            raise ValueError(f'unsupported missing_type {mt}')
        l, r = len(nodes), len(nodes) + 1
        nodes += [{}, {}]
        node = {'f': int(n['split_feature']), 't': t, 'l': l, 'r': r}
        if missing_right:
            node['m'] = 1
        nodes[i] = node
        queue.append((n['left_child'], l))
        queue.append((n['right_child'], r))
    return nodes


def booster_trees(booster) -> list[list[dict]]:
    dump = booster.dump_model()
    return [tree_nodes(t['tree_structure']) for t in dump['tree_info']]


def model_file(*, model: str, version: str, trained_at: str, data_version: str, features: list[str],
               metrics: dict, outputs: dict, server_only: bool = False) -> dict:
    """outputs: {name: booster}. Leaves already include LightGBM's starting value, so baseScore is 0."""
    return {
        'kind': 'trees', 'model': model, 'modelVersion': version, 'trainedAt': trained_at,
        'dataVersion': data_version, 'features': features, 'metrics': metrics, 'serverOnly': server_only,
        'baseScore': 0, 'transform': 'identity',
        'outputs': {k: booster_trees(b) for k, b in outputs.items()},
    }


def walk(nodes: list[dict], x: list[float | None]) -> float:
    """Reference walker with the TS evaluator's rules (for the export check)."""
    n = nodes[0]
    while 'v' not in n:
        v = x[n['f']]
        if v is None or v != v:
            n = nodes[n['r'] if n.get('m') == 1 else n['l']]
        else:
            n = nodes[n['r'] if v > n['t'] else n['l']]
    return n['v']


def input_hist(columns: dict[str, list[float | None]], bins: int = 10) -> dict[str, dict]:
    """Training reference for drift (M8), per feature: decile edges and counts, binned exactly as
    packages/shared/src/ml/drift.ts `binIndex` does (below the first edge 0; edges[i-1] <= v <
    edges[i] → i; at or above the last edge len(edges); missing len(edges) + 1)."""
    import numpy as np

    out: dict[str, dict] = {}
    for name, values in columns.items():
        arr = np.array([np.nan if v is None else float(v) for v in values], dtype='float64')
        present = arr[~np.isnan(arr)]
        if not len(present):
            continue
        qs = np.quantile(present, [i / bins for i in range(1, bins)])
        edges = sorted({round(float(q), 4) for q in qs})
        counts = [0] * (len(edges) + 2)
        for v in arr:
            counts[len(edges) + 1 if np.isnan(v) else int(np.searchsorted(edges, v, side='right'))] += 1
        out[name] = {'edges': edges, 'counts': counts}
    return out


def bin_index(edges: list[float], v: float | None) -> int:
    """Python twin of the TS `binIndex` (tests)."""
    import bisect
    import math

    if v is None or (isinstance(v, float) and math.isnan(v)):
        return len(edges) + 1
    return bisect.bisect_right(edges, v)

