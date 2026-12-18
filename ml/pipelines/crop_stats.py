"""District crop history from data.gov.in APY (crop production) for the pilot districts -> district_crop_stats.

Fetches each pilot state's rows once (resumable: one cached JSON page per 1,000 rows, a pause between calls,
the key never printed), matches district names to LGD codes, maps crop names to content crop ids.
ICRISAT DLD rows join the same table (source `icrisat-dld`) once the founder downloads them.
"""
from __future__ import annotations

import json
import re

import pandas as pd

from common import RAW, Pilot, data_gov_key, fetch, log

RESOURCE = '35be999b-0208-4354-b557-f6ca9a5355de'
STATE_NAME = {'UP': 'Uttar Pradesh', 'HR': 'Haryana', 'MH': 'Maharashtra', 'BR': 'Bihar', 'MP': 'Madhya Pradesh', 'RJ': 'Rajasthan'}

# Pilot names that APY spells differently (normalised: upper case, letters only).
DISTRICT_ALIASES = {
    'GURUGRAM': ['GURGAON'],
    'NARMADAPURAM': ['HOSHANGABAD'],
    'BARABANKI': ['BARABANKI'],
    'GAUTAMBUDDHANAGAR': ['GAUTAMBUDDHANAGAR', 'GBNAGAR'],
    'GANGANAGAR': ['GANGANAGAR', 'SRIGANGANAGAR'],
    'HAPUR': ['HAPUR'],  # carved from Ghaziabad in 2011: APY may have no rows
    'SARAN': ['SARAN', 'CHHAPRA'],
    'BHOJPUR': ['BHOJPUR', 'ARA'],
}

# APY crop names (normalised) -> content crop ids. Crops we do not model keep crop_id NULL.
CROP_IDS = {
    'WHEAT': 'wheat', 'RICE': 'paddy', 'MAIZE': 'maize', 'RAPESEEDMUSTARD': 'mustard', 'SUGARCANE': 'sugarcane',
    'COTTONLINT': 'cotton', 'SOYABEAN': 'soybean', 'GRAM': 'chana', 'ARHARTUR': 'arhar', 'MOONGGREENGRAM': 'moong',
    'BAJRA': 'bajra', 'JOWAR': 'jowar', 'GROUNDNUT': 'groundnut', 'POTATO': 'potato', 'ONION': 'onion', 'TOMATO': 'tomato',
    'GINGER': 'ginger', 'BANANA': 'banana', 'GRAPES': 'grapes', 'POMEGRANATE': 'pomegranate', 'ORANGE': 'orange',
    'PINEAPPLE': 'pineapple', 'DRYGINGER': 'ginger',
}
# Production units APY uses that are not tonnes.
UNITS = {'COTTONLINT': 'bales', 'KAPASCOTTON': 'bales', 'JUTE': 'bales', 'MESTA': 'bales', 'COCONUT': 'nuts'}

MAX_YIELD_T_HA = 150

SEASONS = {'KHARIF': 'kharif', 'RABI': 'rabi', 'SUMMER': 'zaid', 'WHOLEYEAR': 'whole_year', 'AUTUMN': 'other', 'WINTER': 'other'}


def norm(s: str) -> str:
    return re.sub(r'[^A-Z]', '', str(s).upper())


def state_rows(state: str) -> list[dict]:
    key = data_gov_key()
    if not key:
        raise SystemExit('DATA_GOV_IN_API_KEY is not set (ml/.env or apps/api/.dev.vars).')
    rows: list[dict] = []
    offset = 0
    while True:
        url = (f'https://api.data.gov.in/resource/{RESOURCE}?api-key={key}&format=json&limit=1000&offset={offset}'
               f'&filters[state_name]={STATE_NAME[state].replace(" ", "%20")}')
        f = fetch(url, RAW / 'datagov-apy' / state / f'{offset:06d}.json', pause=1.0)
        recs = json.loads(f.read_text(encoding='utf8')).get('records', [])
        rows += recs
        if len(recs) < 1000:
            return rows
        offset += 1000


def build(pils: list[Pilot]) -> pd.DataFrame:
    frames = []
    for state in sorted({p.state for p in pils}):
        df = pd.DataFrame(state_rows(state))
        log(f'  apy {state}: {len(df)} rows')
        if df.empty:
            continue
        df['dn'] = df['district_name'].map(norm)
        for p in (x for x in pils if x.state == state):
            names = DISTRICT_ALIASES.get(norm(p.name), [norm(p.name)])
            sub = df[df.dn.isin(names)].copy()
            if sub.empty:
                log(f'  apy: no rows for {p.name} ({p.district_lgd})')
                continue
            sub['district_lgd'] = p.district_lgd
            frames.append(sub)
    if not frames:
        raise SystemExit('No APY rows matched any pilot district.')
    df = pd.concat(frames, ignore_index=True)
    # Drop the source's subtotal rows ("Total foodgrain", "Oilseeds total"): they would double-count.
    df = df[~df['crop'].str.contains('total', case=False, na=False)]
    cn = df['crop'].map(norm)
    out = pd.DataFrame({
        'district_lgd': df['district_lgd'],
        'crop_src': df['crop'].str.strip(),
        'crop_id': cn.map(CROP_IDS),
        'year': pd.to_numeric(df['crop_year'], errors='coerce').astype('Int64'),
        'season': df['season'].map(norm).map(SEASONS).fillna('other'),
        'area_ha': pd.to_numeric(df['area_'], errors='coerce'),
        'production_t': pd.to_numeric(df['production_'], errors='coerce'),
        'unit': cn.map(UNITS).fillna('t'),
        'source': 'datagov-apy',
    })
    out = out.dropna(subset=['year'])
    # Two "other" seasons (autumn, winter) can share a key: add them up.
    out = out.groupby(['district_lgd', 'crop_src', 'year', 'season', 'source'], as_index=False).agg(
        crop_id=('crop_id', 'first'), area_ha=('area_ha', lambda s: s.sum(min_count=1)),
        production_t=('production_t', lambda s: s.sum(min_count=1)), unit=('unit', 'first'))
    ok = (out.area_ha > 0) & out.production_t.notna() & (out.unit == 't')
    out['yield_t_ha'] = (out.production_t / out.area_ha).where(ok).round(3)
    # The source has typing errors (e.g. 2,150 t/ha of onion): keep area and production as reported, but no
    # crop yields more than ~150 t/ha (sugarcane tops out near 120), so such a yield is left blank.
    bad = out.yield_t_ha > MAX_YIELD_T_HA
    if bad.any():
        log(f'  apy: {int(bad.sum())} implausible yields (> {MAX_YIELD_T_HA} t/ha) left blank')
        out.loc[bad, 'yield_t_ha'] = None
    matched = out.district_lgd.nunique()
    log(f'district_crop_stats: {len(out)} rows, {matched}/{len(pils)} pilot districts, years {out.year.min()}-{out.year.max()}, '
        f'{out.crop_id.notna().mean():.0%} of rows map to a content crop')
    return out[['district_lgd', 'crop_src', 'crop_id', 'year', 'season', 'area_ha', 'production_t', 'unit', 'yield_t_ha', 'source']]
