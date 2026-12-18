"""M1: build the feature store for the pilot districts.

    ml/.venv/Scripts/python ml/pipelines/build.py [--wave 1] [--only cells,crops,outlook]

Writes ml/out/{cell_features,district_crop_stats,outlook_history}.parquet and prints row counts and missing-value
rates. Resumable and idempotent: every download is cached under ml/data/raw/, so a rerun repeats no requests and
gives the same tables. Load them into D1 with ml/export/to_d1.py.
"""
from __future__ import annotations

import argparse
import datetime as dt
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
import cells as cells_mod  # noqa: E402
import checks  # noqa: E402
import climate  # noqa: E402
import crop_stats  # noqa: E402
import outlook  # noqa: E402
import rasters  # noqa: E402
from common import OUT, log, pilots  # noqa: E402

SOURCES = 'soilgrids-2.0;nasa-power-clim;cop-dem-glo90;esa-worldcover-2021-v200'


def build_cells(pils) -> pd.DataFrame:
    df, (idx, lng, lat) = cells_mod.build_cells(pils)
    n = len(df)
    # Group points by district so each raster request covers one district box.
    dist_codes, groups_cell = np.unique(df['district_lgd'], return_inverse=True)
    groups = groups_cell[idx]

    lc = rasters.worldcover(lng, lat, groups)
    for col, classes in rasters.WC_CLASSES.items():
        has = ~np.isnan(lc)
        share = np.where(has, np.isin(lc, classes).astype(float), np.nan)
        df[col] = np.round(rasters.by_cell(share, idx, n, how='mean') * 100, 1)

    soil = rasters.soil(lng, lat, groups)
    farmland = np.isin(lc, (40, 30, 20))  # cropland, grassland, shrubland
    for col, v in soil.items():
        on_farm = rasters.by_cell(v, idx, n, mask=farmland)
        anywhere = rasters.by_cell(v, idx, n)
        df[col] = np.round(np.where(np.isnan(on_farm), anywhere, on_farm), 2)
    pts = np.bincount(idx[~np.isnan(soil['soil_ph'])], minlength=n)
    df['soil_points'] = pts
    df['soil_texture'] = [rasters.texture_class(s, si, c) for s, si, c in zip(df.soil_sand_pct, df.soil_silt_pct, df.soil_clay_pct)]

    elev, slope = rasters.dem(lng, lat)
    df['elev_m'] = np.round(rasters.by_cell(elev, idx, n, how='mean'), 1)
    df['slope_deg'] = np.round(rasters.by_cell(slope, idx, n, how='mean'), 2)

    js, rain, tmean = climate.for_cells(df['lat'].to_numpy(), df['lng'].to_numpy())
    df['climate_json'] = js
    df['rain_mm_year'] = rain
    df['t_mean_c'] = tmean
    df['sources'] = SOURCES
    df['built_at'] = dt.date.today().isoformat()
    cols = ['cell', 'district_lgd', 'state_lgd', 'ring', 'agro_region', 'soil_ph', 'soil_soc_gkg', 'soil_n_gkg', 'soil_clay_pct',
            'soil_sand_pct', 'soil_silt_pct', 'soil_cec', 'soil_texture', 'soil_points', 'elev_m', 'slope_deg', 'cropland_pct',
            'built_pct', 'tree_pct', 'water_pct', 'rain_mm_year', 't_mean_c', 'climate_json', 'sources', 'built_at']
    return df[cols]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--wave', type=int, default=1)
    ap.add_argument('--only', default='cells,crops,outlook')
    a = ap.parse_args()
    only = set(a.only.split(','))
    pils = pilots(a.wave)
    OUT.mkdir(parents=True, exist_ok=True)
    tables = {}
    if 'cells' in only:
        tables['cell_features'] = build_cells(pils)
    if 'crops' in only:
        tables['district_crop_stats'] = crop_stats.build(pils)
    if 'outlook' in only:
        tables['outlook_history'] = outlook.build()
    for name, df in tables.items():
        checks.check(name, df)
        df.to_parquet(OUT / f'{name}.parquet', index=False)
        log(f'wrote ml/out/{name}.parquet ({len(df)} rows)')


if __name__ == '__main__':
    main()
