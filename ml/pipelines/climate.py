"""NASA POWER monthly climatology per 0.5° grid point (cached JSON per point, ~1 call a second)."""
from __future__ import annotations

import json

import numpy as np

from common import RAW, fetch, log

PARAMS = {'PRECTOTCORR': 'rain_mm', 'T2M': 't_mean', 'T2M_MAX': 't_max', 'T2M_MIN': 't_min', 'RH2M': 'rh', 'ALLSKY_SFC_SW_DWN': 'solar'}
MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]


def grid_point(lat: float, lng: float) -> tuple[float, float]:
    """Centre of the 0.5° POWER grid box holding a point."""
    return (np.floor(lat * 2) / 2 + 0.25, np.floor(lng * 2) / 2 + 0.25)


def point(lat: float, lng: float) -> dict:
    url = ('https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=' + ','.join(PARAMS)
           + f'&community=AG&longitude={lng:.2f}&latitude={lat:.2f}&format=JSON')
    f = fetch(url, RAW / 'power' / f'{lat:.2f}_{lng:.2f}.json', pause=1.0)
    p = json.loads(f.read_text(encoding='utf8'))['properties']['parameter']
    out = {}
    for src, name in PARAMS.items():
        vals = [p[src][m] for m in MONTHS]
        vals = [None if v is None or v <= -999 else v for v in vals]
        if src == 'PRECTOTCORR':  # mm/day -> mm/month
            vals = [None if v is None else round(v * d, 1) for v, d in zip(vals, DAYS)]
        else:
            vals = [None if v is None else round(v, 2) for v in vals]
        out[name] = vals
    return out


def for_cells(lats: np.ndarray, lngs: np.ndarray) -> tuple[list[str], np.ndarray, np.ndarray]:
    """(climate_json per cell, rain_mm_year, t_mean_c)."""
    keys = [grid_point(a, b) for a, b in zip(lats, lngs)]
    uniq = sorted(set(keys))
    log(f'  power: {len(uniq)} grid points')
    clim = {k: point(*k) for k in uniq}
    js, rain, tmean = [], np.full(len(keys), np.nan), np.full(len(keys), np.nan)
    for i, k in enumerate(keys):
        c = clim[k]
        js.append(json.dumps(c, separators=(',', ':')))
        if all(v is not None for v in c['rain_mm']):
            rain[i] = round(sum(c['rain_mm']), 1)
        if all(v is not None for v in c['t_mean']):
            tmean[i] = round(sum(c['t_mean']) / 12, 2)
    return js, rain, tmean
