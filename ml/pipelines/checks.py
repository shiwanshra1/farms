"""Data checks: row counts, missing %, value ranges, duplicate keys and a personal-data column scan.
A bad table fails loudly (SystemExit) before anything is written."""
from __future__ import annotations

import re

import pandas as pd

from common import log

KEYS = {
    'cell_features': ['cell'],
    'district_crop_stats': ['district_lgd', 'crop_src', 'year', 'season', 'source'],
    'outlook_history': ['month'],
}
RANGES = {
    'soil_ph': (3, 11), 'soil_clay_pct': (0, 100), 'soil_sand_pct': (0, 100), 'soil_silt_pct': (0, 100),
    'soil_soc_gkg': (0, 600), 'soil_n_gkg': (0, 60), 'soil_cec': (0, 150), 'elev_m': (-50, 9000), 'slope_deg': (0, 90),
    'cropland_pct': (0, 100), 'built_pct': (0, 100), 'tree_pct': (0, 100), 'water_pct': (0, 100),
    'rain_mm_year': (0, 12000), 't_mean_c': (-30, 45), 'oni': (-4, 4), 'iod': (-3, 3), 'yield_t_ha': (0, 150),
    'year': (1950, 2100), 'ring': (0, 1),
}
# Columns that would mean personal data or exact plot coordinates crept in.
PERSONAL = re.compile(r'phone|email|name|uid|user|farmer|plot|^lat|^lng|^lon|latitude|longitude|address|aadhaar|wa_id')
ALLOWED = {'crop_src'}  # source crop name (e.g. "Wheat"), not a person


def personal_columns(cols) -> list[str]:
    return [c for c in cols if c not in ALLOWED and PERSONAL.search(c)]


def check(name: str, df: pd.DataFrame) -> None:
    bad = personal_columns(df.columns)
    if bad:
        raise SystemExit(f'{name}: personal-data columns {bad}')
    if df.empty:
        raise SystemExit(f'{name}: no rows')
    dup = df.duplicated(KEYS[name]).sum()
    if dup:
        raise SystemExit(f'{name}: {dup} duplicate keys')
    for col, (lo, hi) in RANGES.items():
        if col in df:
            v = pd.to_numeric(df[col], errors='coerce')
            out = ((v < lo) | (v > hi)).sum()
            if out:
                raise SystemExit(f'{name}.{col}: {out} values outside {lo}..{hi}')
    miss = df.isna().mean().sort_values(ascending=False)
    miss = ', '.join(f'{c} {p:.1%}' for c, p in miss.items() if p > 0) or 'none'
    log(f'{name}: {len(df)} rows; missing: {miss}')
