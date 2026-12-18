"""Python mirror of packages/shared/src/ml/features.ts (the feature row trained models read).

The names, order and units must match the TS `FEATURES` exactly (ml/tests checks the list against
the TS source). Training data has no plot answers, so soil_type, irrigated, water_capacity and
flood_prone are None in training rows: LightGBM never splits on an all-missing column.
"""
from __future__ import annotations

import re
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[2]
TS_FEATURES = ROOT / 'packages' / 'shared' / 'src' / 'ml' / 'features.ts'

FEATURES = [
    'season_rain_mm', 'season_tmax_c', 'season_tmin_c', 'soil_ph', 'soil_texture', 'soil_type',
    'elevation_m', 'slope_deg', 'irrigated', 'water_capacity', 'water_need', 'flood_prone',
    'duration_days', 'sow_month', 'season', 'content_yield_qtl_acre', 'district_yield_med5_t_ha',
    'district_yield_last_t_ha', 'district_years', 'oni', 'enso', 'iod',
]
TEXTURES = ['sand', 'loamy_sand', 'sandy_loam', 'loam', 'silt_loam', 'silt', 'sandy_clay_loam', 'clay_loam',
            'silty_clay_loam', 'sandy_clay', 'silty_clay', 'clay', 'other']
LEVEL = {'low': 0, 'medium': 1, 'high': 2}
SEASON = {'zaid': 0, 'kharif': 1, 'rabi': 2}
T_HA_TO_QTL_ACRE = 10 / 2.4710538
IOD_THRESHOLD = 0.4  # apps/api/src/ml/features.ts (PLACEHOLDER — founder to verify)
CUM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]


def ts_features() -> list[str]:
    """The FEATURES list as written in the TS source."""
    src = TS_FEATURES.read_text(encoding='utf8')
    block = src[src.index('export const FEATURES = ['):src.index('] as const;')]
    return re.findall(r"'([a-z0-9_]+)'", block)


def day_of_year(md: str) -> int:
    m, d = (int(x) for x in md.split('-'))
    return CUM[m - 1] + min(d, 28 if m == 2 else 31) - 1


def month_of_day(day: int) -> int:
    d = day % 365
    m = 0
    while m < 11 and CUM[m + 1] <= d:
        m += 1
    return m


def growing_months(sow_md: str, duration: int) -> list[int]:
    """0-based months of the growing period, as growingMonths() in baselines.ts."""
    s = day_of_year(sow_md)
    out: list[int] = []
    for d in range(s, s + duration + 1, 15):
        m = month_of_day(d)
        if m not in out:
            out.append(m)
    last = month_of_day(s + duration)
    if last not in out:
        out.append(last)
    return out


def med5(prev: list[tuple[int, float]]) -> tuple[float | None, float | None, int]:
    """(median of the last 5 years, last year's yield, number of years) from (year, t/ha) before this year."""
    hist = sorted(prev, reverse=True)
    last5 = [y for _, y in hist[:5]]
    return (median(last5) if last5 else None, hist[0][1] if hist else None, len(hist))


def row(*, climate: dict | None, soil_ph, texture, elev, slope, water_need: str, duration: int, sow_md: str,
        season: str, content_yield: float, prev: list[tuple[int, float]], outlook: dict | None) -> dict:
    months = growing_months(sow_md, duration)
    pick = lambda k: [climate[k][m] for m in months] if climate and isinstance(climate.get(k), list) and len(climate[k]) == 12 else None  # noqa: E731
    rain, tmax, tmin = pick('rain_mm'), pick('t_max'), pick('t_min')
    m5, last, years = med5(prev)
    return {
        'season_rain_mm': sum(rain) if rain else None,
        'season_tmax_c': sum(tmax) / len(tmax) if tmax else None,
        'season_tmin_c': sum(tmin) / len(tmin) if tmin else None,
        'soil_ph': soil_ph,
        'soil_texture': TEXTURES.index(texture) if texture in TEXTURES else None,
        'soil_type': None,
        'elevation_m': elev,
        'slope_deg': slope,
        'irrigated': None,
        'water_capacity': None,
        'water_need': LEVEL[water_need],
        'flood_prone': None,
        'duration_days': duration,
        'sow_month': int(sow_md[:2]),
        'season': SEASON[season],
        'content_yield_qtl_acre': content_yield,
        'district_yield_med5_t_ha': m5,
        'district_yield_last_t_ha': last,
        'district_years': years,
        'oni': outlook.get('oni') if outlook else None,
        'enso': ({'el_nino': 1, 'la_nina': -1}.get(outlook.get('enso_phase'), 0)) if outlook else None,
        'iod': (None if outlook.get('iod') is None else 1 if outlook['iod'] >= IOD_THRESHOLD else -1 if outlook['iod'] <= -IOD_THRESHOLD else 0) if outlook else None,
    }
