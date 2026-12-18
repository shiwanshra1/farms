"""Monthly ENSO (NOAA CPC ONI) and IOD (NOAA PSL DMI) history -> outlook_history rows."""
from __future__ import annotations

import re

import pandas as pd

from common import RAW, fetch, log

SEASON_CENTRE = {'DJF': 1, 'JFM': 2, 'FMA': 3, 'MAM': 4, 'AMJ': 5, 'MJJ': 6, 'JJA': 7, 'JAS': 8, 'ASO': 9, 'SON': 10, 'OND': 11, 'NDJ': 12}


def parse_oni(text: str) -> dict[str, float]:
    out = {}
    for line in text.splitlines()[1:]:
        parts = line.split()
        if len(parts) >= 4 and parts[0] in SEASON_CENTRE:
            out[f'{int(parts[1]):04d}-{SEASON_CENTRE[parts[0]]:02d}'] = float(parts[3])
    return out


def parse_dmi(text: str) -> dict[str, float]:
    out = {}
    for line in text.splitlines():
        parts = line.split()
        if len(parts) == 13 and re.fullmatch(r'\d{4}', parts[0]):
            for m, v in enumerate(parts[1:], start=1):
                x = float(v)
                if x > -99:  # -9999 / -99.99 mark missing months
                    out[f'{parts[0]}-{m:02d}'] = x
    return out


def phase(oni: float | None) -> str | None:
    if oni is None or pd.isna(oni):
        return None
    return 'el_nino' if oni >= 0.5 else 'la_nina' if oni <= -0.5 else 'neutral'


def build() -> pd.DataFrame:
    # Monthly files: re-downloaded when the month changes (the cache name carries the month).
    month = pd.Timestamp.today().strftime('%Y-%m')
    oni = parse_oni(fetch('https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt', RAW / 'outlook' / f'oni-{month}.txt').read_text())
    dmi = parse_dmi(fetch('https://psl.noaa.gov/gcos_wgsp/Timeseries/Data/dmi.had.long.data', RAW / 'outlook' / f'dmi-{month}.txt').read_text())
    months = sorted(m for m in set(oni) | set(dmi) if m >= '1950-01')
    df = pd.DataFrame({'month': months})
    df['oni'] = df['month'].map(oni)
    df['iod'] = df['month'].map(dmi)
    df['enso_phase'] = df['oni'].map(phase)
    df['source'] = 'noaa-cpc-oni;noaa-psl-dmi-had'
    log(f'outlook_history: {len(df)} months, {df.month.iloc[0]} to {df.month.iloc[-1]}')
    return df
