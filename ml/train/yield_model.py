"""M3: train the first yield model (M-YIELD) on district crop history and backtest it against the
rule-based baseline (docs/PHASE_2_SPEC.md §6.8 stages 3–5).

    ml/.venv/Scripts/python -I -X utf8 ml/train/yield_model.py            # train, report, export
    ml/.venv/Scripts/python -I -X utf8 ml/train/yield_model.py --trained-at 2026-12-19T00:00:00Z

Inputs (from `python ml/pipelines/build.py`, M1): ml/out/{cell_features,district_crop_stats,
outlook_history}.parquet, plus the content crops and variants. Deterministic: fixed seed, one thread.

Rows: one per district × crop × season × year with a yield and a content variant for the
district's region. Features: the shared feature row (ml/train/features.py), built only from what
was known before that year (district history uses earlier years). Target: quintal/acre.
Split by time: train ≤ 2011, validate 2012–2013 (early stopping), test 2014 (the latest year).
Baseline (yield-base@1 at district level): 5-year median of earlier years when there are ≥ 3,
else the content figure; range from those years (or ± 25 %), as baselines.ts does with a full
suitability score.

Outputs: ml/eval/reports/yield-lgbm@1.md (metrics vs baseline, by state, worst districts),
packages/content/data/ml/yield-lgbm-1.json (the model, NOT made active: that needs the report to
show a win and the founder's approval), ml/eval/parity/yield-lgbm-1.json (100 test rows with
LightGBM's own predictions, checked against the TS evaluator by packages/shared tests).
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median

import lightgbm as lgb
import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from export.trees_to_json import input_hist, model_file, walk  # noqa: E402
from train.features import CUM, FEATURES, T_HA_TO_QTL_ACRE, day_of_year, row  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'ml' / 'out'
CONTENT = ROOT / 'packages' / 'content' / 'data'
REPORTS = ROOT / 'ml' / 'eval' / 'reports'
PARITY = ROOT / 'ml' / 'eval' / 'parity'
VERSION = 'yield-lgbm@1'
FILE_STEM = 'yield-lgbm-1'
SEED = 20261219
TRAIN_TO, VALID = 2011, (2012, 2013)
QUANTILES = {'p10': 0.1, 'p50': 0.5, 'p90': 0.9}
# Spec limits (§6.8 stage 3): ≤ 300 trees, depth ≤ 6.
PARAMS = dict(learning_rate=0.05, max_depth=6, num_leaves=31, min_data_in_leaf=20, feature_fraction=0.9,
              bagging_fraction=0.9, bagging_freq=1, lambda_l2=1.0, seed=SEED, deterministic=True,
              num_threads=1, verbose=-1, use_missing=True, zero_as_missing=False)
MAX_TREES = 300


def md_after(md: str, days: int) -> str:
    d = (day_of_year(md) + days) % 365
    m = max(i for i in range(12) if CUM[i] <= d)
    return f'{m + 1:02d}-{d - CUM[m] + 1:02d}'


def district_profiles() -> dict[str, dict]:
    cells = pd.read_parquet(OUT / 'cell_features.parquet')
    cells = cells[cells.ring == 0]
    out = {}
    for lgd, g in cells.groupby('district_lgd'):
        clim = [json.loads(c) for c in g.climate_json.dropna()]
        def monthly(k):
            arrs = [c[k] for c in clim if isinstance(c.get(k), list) and len(c[k]) == 12]
            return [median(a[m] for a in arrs) for m in range(12)] if arrs else None
        tex = Counter(g.soil_texture.dropna())
        num = lambda col: float(g[col].median()) if g[col].notna().any() else None  # noqa: E731
        out[lgd] = {
            'state': str(g.state_lgd.mode().iloc[0]),
            'region': str(g.agro_region.mode().iloc[0]) if g.agro_region.notna().any() else None,
            'climate': {k: monthly(k) for k in ('rain_mm', 't_max', 't_min')},
            'soil_ph': num('soil_ph'), 'texture': tex.most_common(1)[0][0] if tex else None,
            'elev': num('elev_m'), 'slope': num('slope_deg'),
        }
    return out


def build_rows() -> pd.DataFrame:
    crops = {c['id']: c for c in json.loads((CONTENT / 'crops.json').read_text(encoding='utf8'))}
    variants = json.loads((CONTENT / 'variants.json').read_text(encoding='utf8'))
    prof = district_profiles()
    out_h = pd.read_parquet(OUT / 'outlook_history.parquet').set_index('month')
    stats = pd.read_parquet(OUT / 'district_crop_stats.parquet')
    stats = stats[stats.crop_id.notna() & stats.yield_t_ha.notna() & (stats.yield_t_ha > 0)]
    # One yield per district × crop × season × year (sources agree on the key; keep the first).
    stats = stats.sort_values(['district_lgd', 'crop_id', 'season', 'year', 'source']).drop_duplicates(['district_lgd', 'crop_id', 'season', 'year'])
    hist: dict[tuple, list[tuple[int, float]]] = defaultdict(list)
    for r in stats.itertuples():
        hist[(r.district_lgd, r.crop_id, r.season)].append((int(r.year), float(r.yield_t_ha)))

    rows = []
    for r in stats.itertuples():
        p = prof.get(r.district_lgd)
        crop = crops.get(r.crop_id)
        if not p or not p['region'] or not crop:
            continue
        cands = sorted((v for v in variants if v['cropId'] == r.crop_id and v['agroRegionId'] == p['region']), key=lambda v: v['id'])
        same = [v for v in cands if v['season'] == r.season]
        v = (same or (cands if r.season in ('whole_year', 'other') else []))[:1]
        if not v:
            continue
        v = v[0]
        sow = md_after(v['sowingWindow']['from'], 15)
        month = int(sow[:2])
        omonth = f"{int(r.year) + (0 if month >= 6 else 1)}-{month:02d}"
        o = out_h.loc[omonth].to_dict() if omonth in out_h.index else None
        prev = [(y, t) for y, t in hist[(r.district_lgd, r.crop_id, r.season)] if y < r.year]
        f = row(climate=p['climate'], soil_ph=p['soil_ph'], texture=p['texture'], elev=p['elev'], slope=p['slope'],
                water_need=crop['waterNeed'], duration=v['durationDays'], sow_md=sow, season=v['season'],
                content_yield=v['typicalYieldQtlPerAcre'], prev=prev, outlook=o)
        rows.append({**f, 'district': r.district_lgd, 'state': p['state'], 'crop': r.crop_id, 'src_season': r.season,
                     'year': int(r.year), 'y': float(r.yield_t_ha) * T_HA_TO_QTL_ACRE, **baseline(prev, v['typicalYieldQtlPerAcre'])})
    return pd.DataFrame(rows)


def md_table(d: pd.DataFrame) -> str:
    """A small markdown table (no extra dependency)."""
    cell = lambda v: f'{v:.2f}' if isinstance(v, float) else str(v)  # noqa: E731
    lines = ['| ' + ' | '.join(map(str, d.columns)) + ' |', '|' + '---|' * len(d.columns)]
    lines += ['| ' + ' | '.join(cell(v) for v in r) + ' |' for r in d.itertuples(index=False)]
    return '\n'.join(lines)


def quantile(sorted_xs: list[float], q: float) -> float:
    i = (len(sorted_xs) - 1) * q
    lo = int(np.floor(i))
    hi = int(np.ceil(i))
    return sorted_xs[lo] + (sorted_xs[hi] - sorted_xs[lo]) * (i - lo)


def baseline(prev: list[tuple[int, float]], content_yield: float) -> dict:
    """yield-base@1 with suitability 1 and no outlook factor (district level)."""
    h = sorted(t * T_HA_TO_QTL_ACRE for _, t in sorted(prev, reverse=True)[:5])
    if len(h) >= 3:
        b = quantile(h, 0.5)
        lo, hi = min(0.75, quantile(h, 0.1) / b), max(1.05, quantile(h, 0.9) / b)
    else:
        b, lo, hi = content_yield, 0.75, 1.25
    return {'base_p10': b * lo, 'base_p50': b, 'base_p90': b * hi}


def metrics(y, p10, p50, p90) -> dict:
    y, p10, p50, p90 = map(np.asarray, (y, p10, p50, p90))
    lo, hi = np.minimum(p10, p90), np.maximum(p10, p90)
    return {'n': int(len(y)), 'mae': float(np.mean(np.abs(y - p50))),
            'mape': float(np.mean(np.abs(y - p50) / np.maximum(y, 0.1))),
            'coverage_p10_p90': float(np.mean((y >= lo) & (y <= hi)))}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--trained-at', default=dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'))
    a = ap.parse_args()
    df = build_rows()
    test_year = int(df.year.max())
    tr, va, te = df[df.year <= TRAIN_TO], df[df.year.isin(VALID)], df[df.year == test_year]
    X = lambda d: d[FEATURES].astype('float64').to_numpy()  # noqa: E731  (None → NaN)
    boosters, best = {}, {}
    for name, alpha in QUANTILES.items():
        params = {**PARAMS, 'objective': 'quantile', 'alpha': alpha}
        dtr = lgb.Dataset(X(tr), label=tr.y, feature_name=FEATURES, free_raw_data=False)
        dva = lgb.Dataset(X(va), label=va.y, reference=dtr)
        b = lgb.train(params, dtr, MAX_TREES, valid_sets=[dva], callbacks=[lgb.early_stopping(30, verbose=False)])
        best[name] = b.best_iteration
        # Keep only the trees up to the best iteration in the exported model.
        b = lgb.train(params, dtr, max(1, b.best_iteration))
        boosters[name] = b
    # Calibrate the P10–P90 band on the validation years (conformalized quantile regression): widen
    # both ends by the residual that gives 80% coverage there. Exported as a one-leaf tree per end.
    vp = {k: b.predict(X(va)) for k, b in boosters.items()}
    scores = np.maximum(vp['p10'] - va.y.to_numpy(), va.y.to_numpy() - vp['p90'])
    n = len(scores)
    widen = float(np.quantile(scores, min(1.0, np.ceil((n + 1) * 0.8) / n), method='higher'))
    shift = {'p10': -widen, 'p50': 0.0, 'p90': widen}
    pred = {k: b.predict(X(te)) + shift[k] for k, b in boosters.items()}
    model_m = metrics(te.y, pred['p10'], pred['p50'], pred['p90'])
    base_m = metrics(te.y, te.base_p10, te.base_p50, te.base_p90)

    # By state and worst districts on the test year.
    te = te.assign(m_p50=pred['p50'], m_err=np.abs(te.y - pred['p50']), b_err=np.abs(te.y - te.base_p50))
    by_state = te.groupby('state').agg(n=('y', 'size'), model_mae=('m_err', 'mean'), baseline_mae=('b_err', 'mean')).reset_index()
    wins = int((by_state.model_mae < by_state.baseline_mae).sum())
    worst = te.groupby('district').agg(n=('y', 'size'), model_mae=('m_err', 'mean'), baseline_mae=('b_err', 'mean')).sort_values('model_mae', ascending=False).head(5).reset_index()
    # Gate: lower error overall and in most states, and a range at least as honest as the baseline's.
    beats = model_m['mae'] < base_m['mae'] and wins > len(by_state) / 2 and model_m['coverage_p10_p90'] >= base_m['coverage_p10_p90'] - 0.02

    # Export + parity (exported JSON walked with the TS rules vs LightGBM's own predict).
    data_version = 'm1:' + hashlib.sha256(pd.util.hash_pandas_object(df[FEATURES + ['y']], index=False).values.tobytes()).hexdigest()[:12]
    # > 1 MB, so Worker-only for now (§6.8 stage 5); M7 decides what the phone gets.
    mf = model_file(model='yield', version=VERSION, trained_at=a.trained_at, data_version=data_version, features=FEATURES, server_only=True,
                    metrics={'test_year': test_year, 'mae_qtl_acre': round(model_m['mae'], 4), 'coverage_p10_p90': round(model_m['coverage_p10_p90'], 4),
                             'baseline_mae_qtl_acre': round(base_m['mae'], 4), 'baseline_coverage_p10_p90': round(base_m['coverage_p10_p90'], 4),
                             'states_won': wins, 'states': int(len(by_state))},
                    outputs=boosters)
    for k, d in shift.items():
        if d:
            mf['outputs'][k].append([{'v': d}])
    mf['metrics']['band_widen_qtl_acre'] = round(widen, 4)
    # M8: the training inputs per feature, the reference for the weekly drift check.
    mf['inputHist'] = input_hist({f: [None if pd.isna(v) else float(v) for v in tr[f].astype('float64')] for f in FEATURES})
    sample = te.sample(n=min(100, len(te)), random_state=SEED)
    xs = [[None if pd.isna(v) else float(v) for v in r] for r in sample[FEATURES].astype('float64').to_numpy()]
    expected = {k: (boosters[k].predict(np.array([[np.nan if v is None else v for v in x] for x in xs], dtype='float64')) + shift[k]).tolist() for k in QUANTILES}
    worst_gap = max(abs(sum(walk(t, x) for t in mf['outputs'][k]) - expected[k][i]) for k in QUANTILES for i, x in enumerate(xs))
    if worst_gap > 1e-6:
        raise SystemExit(f'export does not match LightGBM: {worst_gap}')
    nodes = sum(len(t) for trees in mf['outputs'].values() for t in trees)

    (CONTENT / 'ml').mkdir(parents=True, exist_ok=True)
    model_path = CONTENT / 'ml' / f'{FILE_STEM}.json'
    model_path.write_text(json.dumps(mf, separators=(',', ':')), encoding='utf8')
    PARITY.mkdir(parents=True, exist_ok=True)
    (PARITY / f'{FILE_STEM}.json').write_text(json.dumps({'model': f'packages/content/data/ml/{FILE_STEM}.json', 'rows': xs,
                                                           'expected': [{k: round(expected[k][i], 10) for k in QUANTILES} for i in range(len(xs))]},
                                                          separators=(',', ':')), encoding='utf8')
    REPORTS.mkdir(parents=True, exist_ok=True)
    pct = lambda v: f'{v * 100:.1f}%'  # noqa: E731
    fmt = md_table
    report = f"""# {VERSION}: yield model backtest

**Verdict: {'the trained model beats the baseline' if beats else 'the baseline stays: the trained model does not beat it'}** on the test year {test_year}
(MAE {model_m['mae']:.2f} vs {base_m['mae']:.2f} qtl/acre; better in {wins} of {len(by_state)} states; P10–P90 coverage
{pct(model_m['coverage_p10_p90'])} vs {pct(base_m['coverage_p10_p90'])}). The gate: lower MAE overall and in most states, and coverage no more
than 2 points below the baseline's.
Going live also needs the founder's approval on the console ML page (K1); until then `active.json` stays as it is.

- Data: {len(df):,} district × crop × season × years ({df.district.nunique()} districts, {df.crop.nunique()} crops, {df.year.min()}–{test_year}); data version `{data_version}`.
- Split by time: train ≤ {TRAIN_TO} ({len(tr):,} rows), validate {VALID[0]}–{VALID[1]} ({len(va):,}), test {test_year} ({len(te):,}).
- Model: LightGBM quantile regression for P10/P50/P90; ≤ {MAX_TREES} trees, depth ≤ 6; trees kept (early stopping on validation): {best}. {nodes:,} nodes, {model_path.stat().st_size / 1024:.0f} KiB.
- Range calibration: the P10–P90 band is widened by {widen:.2f} qtl/acre at each end, the residual that gives 80% coverage on the validation years (conformalized quantile regression); it is a one-leaf tree in the exported file.
- Baseline: yield-base@1 at district level (5-year median of earlier years when ≥ 3, else the content figure).
- Export check: the JSON model walked with the TS evaluator's rules matches LightGBM within {worst_gap:.1e} on {len(xs)} test rows.
- Trained {a.trained_at} with seed {SEED}, one thread (`ml/.venv/Scripts/python -I -X utf8 ml/train/yield_model.py`).

## Test year {test_year}

| | MAE (qtl/acre) | MAPE | P10–P90 coverage (target 80%) |
|---|---|---|---|
| Trained ({VERSION}) | {model_m['mae']:.2f} | {pct(model_m['mape'])} | {pct(model_m['coverage_p10_p90'])} |
| Baseline (yield-base@1) | {base_m['mae']:.2f} | {pct(base_m['mape'])} | {pct(base_m['coverage_p10_p90'])} |

## By state (LGD code)

{fmt(by_state)}

## Worst districts (trained model)

{fmt(worst)}

## Limits

- District averages, not farms: a farm's soil, water and care move its yield a lot; the plan engine still applies the farm's own answers through suitability.
- Outlook features use the ENSO/IOD values at sowing time; in use the plan sees the latest values before sowing.
- The test year has data for {len(by_state)} states only (LGD 9 Uttar Pradesh, 10 Bihar reach {test_year}; Madhya Pradesh ends 2013, Haryana 2012, Rajasthan 2010), so "most states" means those.
- {len(df):,} of the district yield rows have a content variant for the district's region and season; the others (crops or seasons the content does not cover there) are left out, as the plan engine could not offer them.
- Years end in {test_year} (data.gov.in APY). Newer years (ICRISAT DLD, founder sign-up) will make the test closer to today.
"""
    (REPORTS / f'{VERSION}.md').write_text(report, encoding='utf8')
    print(f"rows {len(df)} | test {test_year}: model MAE {model_m['mae']:.2f} cov {pct(model_m['coverage_p10_p90'])} | "
          f"baseline MAE {base_m['mae']:.2f} cov {pct(base_m['coverage_p10_p90'])} | states won {wins}/{len(by_state)} | "
          f"trees {best} | nodes {nodes} | parity {worst_gap:.1e} | beats={beats}")


if __name__ == '__main__':
    main()
