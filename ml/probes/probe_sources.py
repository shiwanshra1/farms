"""D9: probe each free data source once, at pilot district centres, and save small samples.

    python -I ml/probes/probe_sources.py [--only name,name]

Standard library only. Reads DATA_GOV_IN_API_KEY from the environment, ml/.env or apps/api/.dev.vars;
the key is never printed or saved (URLs in output and samples show api-key=***).
Samples go to ml/samples/<source>.<ext>, each cut to <= 200 KB. A summary prints as a table and is
written to ml/samples/probe-summary.json.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / 'ml' / 'samples'
MAX_SAMPLE = 200_000
UA = 'AnvaddyaFarms-data-probe/1.0'

# One farmland point per launch state, ~10-20 km from the district centre (from the places locator).
# SoilGrids has no values inside cities, so a district centre can return nulls: the M1 pipeline samples
# several farmland points per H3 cell, never the centre alone.
PILOTS = {
    'Ballia (UP)': (25.875, 84.156),
    'Karnal (HR)': (29.79, 76.99),
    'Nagpur (MH)': (21.00, 79.30),
    'Indore (MP)': (22.82, 75.86),
    'Kota (RJ)': (25.08, 75.83),
}


def data_gov_key() -> str | None:
    if os.environ.get('DATA_GOV_IN_API_KEY'):
        return os.environ['DATA_GOV_IN_API_KEY']
    for f in (ROOT / 'ml' / '.env', ROOT / 'apps' / 'api' / '.dev.vars'):
        try:
            m = re.search(r'^DATA_GOV_IN_API_KEY\s*=\s*"?([^"\r\n]+)"?', f.read_text(encoding='utf8'), re.M)
        except OSError:
            continue
        if m:
            return m.group(1).strip()
    return None


KEY = data_gov_key()


def redact(s: str) -> str:
    s = re.sub(r'api-key=[^&\s"]+', 'api-key=***', s)
    return s.replace(KEY, '***') if KEY else s


def get(url: str, *, head: bool = False, rng: str | None = None, timeout: int = 60) -> tuple[int, dict, bytes]:
    req = urllib.request.Request(url, method='HEAD' if head else 'GET', headers={'User-Agent': UA})
    if rng:
        req.add_header('Range', rng)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, dict(r.headers), (b'' if head else r.read())
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers or {}), e.read() if not head else b''


def save(name: str, body: bytes | str) -> str:
    data = body.encode('utf8') if isinstance(body, str) else body
    data = redact(data.decode('utf8', 'replace')).encode('utf8')[:MAX_SAMPLE]
    p = SAMPLES / name
    p.write_bytes(data)
    return f'ml/samples/{name} ({len(data) // 1024 or 1} KB)'


def soilgrids() -> dict:
    out = {}
    for name, (lat, lng) in PILOTS.items():
        url = (f'https://rest.isric.org/soilgrids/v2.0/properties/query?lon={lng}&lat={lat}'
               '&property=phh2o&property=soc&property=clay&property=sand&property=nitrogen&property=cec'
               '&depth=0-5cm&depth=5-15cm&value=mean')
        st, _, body = get(url)
        ok = False
        if st == 200:
            j = json.loads(body)
            layers = {l['name']: l['depths'][0]['values']['mean'] for l in j['properties']['layers']}
            ok = all(v is not None for v in layers.values())
            out[name] = layers
            if name.startswith('Ballia'):
                sample = save('soilgrids-ballia.json', json.dumps(j, indent=1))
        else:
            out[name] = f'HTTP {st}'
        time.sleep(6)  # fair use: ISRIC asks for at most 5 calls a minute
    covered = sum(isinstance(v, dict) and all(x is not None for x in v.values()) for v in out.values())
    return {'status': 'usable' if covered == len(PILOTS) else 'check', 'coverage': f'{covered}/{len(PILOTS)} pilot centres', 'values': out, 'sample': locals().get('sample')}


def power() -> dict:
    out = {}
    for name, (lat, lng) in PILOTS.items():
        url = ('https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=T2M,T2M_MAX,T2M_MIN,PRECTOTCORR,RH2M,ALLSKY_SFC_SW_DWN'
               f'&community=AG&longitude={lng}&latitude={lat}&format=JSON')
        st, _, body = get(url, timeout=120)
        if st == 200:
            j = json.loads(body)
            p = j['properties']['parameter']
            out[name] = {'T2M_ANN': p['T2M']['ANN'], 'RAIN_mm_day_ANN': p['PRECTOTCORR']['ANN'], 'JUL_rain_mm_day': p['PRECTOTCORR']['JUL']}
            if name.startswith('Ballia'):
                sample = save('power-climatology-ballia.json', json.dumps(j, indent=1))
        else:
            out[name] = f'HTTP {st}'
        time.sleep(1)
    covered = sum(isinstance(v, dict) for v in out.values())
    return {'status': 'usable' if covered == len(PILOTS) else 'check', 'coverage': f'{covered}/{len(PILOTS)} pilot centres', 'values': out, 'sample': locals().get('sample')}


def cop_dem() -> dict:
    out = {}
    for name, (lat, lng) in PILOTS.items():
        la, lo = int(lat), int(lng)
        tile = f'Copernicus_DSM_COG_30_N{la:02d}_00_E{lo:03d}_00_DEM'
        url = f'https://copernicus-dem-90m.s3.amazonaws.com/{tile}/{tile}.tif'
        st, h, _ = get(url, head=True)
        out[name] = f'{tile}: HTTP {st}, {int(h.get("Content-Length", 0)) // 1024} KB' if st == 200 else f'{tile}: HTTP {st}'
    st, _, body = get('https://copernicus-dem-90m.s3.amazonaws.com/readme.html')
    if st == 200:
        sample = save('copernicus-dem-readme.html', body)
    covered = sum('HTTP 200' in v for v in out.values())
    return {'status': 'usable' if covered == len(PILOTS) else 'check', 'coverage': f'{covered}/{len(PILOTS)} tiles (90 m COG on AWS open data)', 'values': out, 'sample': locals().get('sample')}


def worldcover() -> dict:
    out = {}
    for name, (lat, lng) in PILOTS.items():
        la, lo = (int(lat) // 3) * 3, (int(lng) // 3) * 3
        tile = f'ESA_WorldCover_10m_2021_v200_N{la:02d}E{lo:03d}_Map.tif'
        st, h, _ = get(f'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/{tile}', head=True)
        out[name] = f'{tile}: HTTP {st}, {int(h.get("Content-Length", 0)) // 1048576} MB' if st == 200 else f'{tile}: HTTP {st}'
    covered = sum('HTTP 200' in v for v in out.values())
    return {'status': 'usable' if covered == len(PILOTS) else 'check', 'coverage': f'{covered}/{len(PILOTS)} tiles', 'values': out}


def chirps() -> dict:
    url = 'https://data.chc.ucsb.edu/products/CHIRPS/v2.0/global_monthly/tifs/'
    st, _, body = get(url)
    files = re.findall(r'href="(chirps-v2\.0\.\d{4}\.\d{2}\.tif\.gz)"', body.decode('utf8', 'replace'))
    sample = save('chirps-monthly-index.txt', '\n'.join(files[:24] + ['...'] + files[-12:])) if files else None
    return {'status': 'usable' if files else 'check', 'coverage': f'{len(files)} monthly global files, {files[0][12:19] if files else "?"} to {files[-1][12:19] if files else "?"}', 'sample': sample, 'http': st}


def oni() -> dict:
    st, _, body = get('https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt')
    lines = body.decode('utf8', 'replace').strip().splitlines()
    sample = save('noaa-oni.txt', body) if st == 200 else None
    return {'status': 'usable' if st == 200 and len(lines) > 800 else 'check', 'coverage': f'{len(lines) - 1} seasons, last: {lines[-1].split() if lines else "?"}', 'sample': sample}


def iod() -> dict:
    st, _, body = get('https://psl.noaa.gov/gcos_wgsp/Timeseries/Data/dmi.had.long.data')
    rows = [l for l in body.decode('utf8', 'replace').splitlines() if re.match(r'^\s*\d{4}\s', l)]
    sample = save('noaa-psl-dmi-iod.txt', body) if st == 200 else None
    return {'status': 'usable' if st == 200 and rows else 'check', 'coverage': f'{len(rows)} years, {rows[0].split()[0] if rows else "?"} to {rows[-1].split()[0] if rows else "?"}', 'sample': sample}


def datagov(resource: str, label: str, filters: str = '') -> dict:
    if not KEY:
        return {'status': 'needs founder action', 'coverage': 'DATA_GOV_IN_API_KEY missing in ml/.env or apps/api/.dev.vars'}
    url = f'https://api.data.gov.in/resource/{resource}?api-key={KEY}&format=json&limit=5{filters}'
    st, _, body = get(url)
    if st != 200:
        return {'status': 'check', 'coverage': f'HTTP {st}'}
    j = json.loads(body)
    fields = [f.get('id') or f.get('name') for f in j.get('field', [])]
    sample = save(f'datagov-{label}.json', json.dumps({k: j.get(k) for k in ('title', 'org', 'updated_date', 'total', 'count', 'field', 'records')}, indent=1, ensure_ascii=False))
    return {'status': 'usable' if j.get('total') else 'check', 'coverage': f'{j.get("total")} rows; updated {j.get("updated_date")}; fields {fields}', 'sample': sample}


def faostat() -> dict:
    # The FAOSTAT web API now needs a token (HTTP 401); the bulk CSV downloads stay open.
    url = 'https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_All_Data_(Normalized).zip'
    st, h, _ = get(url, head=True)
    mb = int(h.get('Content-Length', 0)) // 1048576
    return {'status': 'usable' if st == 200 else 'check', 'coverage': f'bulk crops/livestock zip HTTP {st}, {mb} MB, updated {h.get("Last-Modified")} (national, not district)'}


def datagov_years(resource: str, label: str, filters: str, year_field: str) -> dict:
    """Which years a data.gov.in table has for one pilot district (newest first where the API sorts)."""
    if not KEY:
        return {'status': 'needs founder action', 'coverage': 'no key'}
    years: set[str] = set()
    total = None
    for offset in range(0, 5000, 1000):
        st, _, body = get(f'https://api.data.gov.in/resource/{resource}?api-key={KEY}&format=json&limit=1000&offset={offset}{filters}', timeout=120)
        if st != 200:
            return {'status': 'check', 'coverage': f'HTTP {st}'}
        j = json.loads(body)
        total = j.get('total')
        recs = j.get('records', [])
        years |= {str(r.get(year_field)) for r in recs}
        if len(recs) < 1000:
            break
        time.sleep(1)
    ys = sorted(y for y in years if y and y != 'None')
    save(f'datagov-{label}-years.json', json.dumps({'filters': filters, 'total': total, 'years': ys}, indent=1))
    return {'status': 'usable' if ys else 'check', 'coverage': f'{total} rows for the filter; years {ys[0] if ys else "?"} to {ys[-1] if ys else "?"} ({len(ys)} years)'}


PROBES = {
    'soilgrids': soilgrids,
    'power': power,
    'cop_dem': cop_dem,
    'worldcover': worldcover,
    'chirps': chirps,
    'oni': oni,
    'iod': iod,
    'datagov_crop_apy': lambda: datagov('35be999b-0208-4354-b557-f6ca9a5355de', 'crop-production'),
    'datagov_district_rain': lambda: datagov('6c05cd1b-ed59-40c2-bc31-e314f39c6971', 'district-rainfall'),
    'faostat': faostat,
    'datagov_crop_apy_ballia': lambda: datagov_years('35be999b-0208-4354-b557-f6ca9a5355de', 'crop-production-ballia', '&filters[district_name]=BALLIA', 'crop_year'),
    'datagov_rain_ballia': lambda: datagov_years('6c05cd1b-ed59-40c2-bc31-e314f39c6971', 'district-rainfall-ballia', '&filters[District]=Ballia', 'Year'),
}

if __name__ == '__main__':
    SAMPLES.mkdir(parents=True, exist_ok=True)
    only = None
    if '--only' in sys.argv:
        only = set(sys.argv[sys.argv.index('--only') + 1].split(','))
    results = {}
    for name, fn in PROBES.items():
        if only and name not in only:
            continue
        try:
            results[name] = fn()
        except Exception as e:  # a probe failing is a finding, not a crash
            results[name] = {'status': 'check', 'coverage': redact(f'{type(e).__name__}: {e}')}
        r = results[name]
        print(f'{name:24} {r["status"]:22} {redact(str(r.get("coverage")))[:160]}')
    prev = {}
    summary = SAMPLES / 'probe-summary.json'
    if summary.exists():
        prev = json.loads(summary.read_text(encoding='utf8'))
    prev.update(results)
    summary.write_text(redact(json.dumps(prev, indent=1, ensure_ascii=False)) + '\n', encoding='utf8')
