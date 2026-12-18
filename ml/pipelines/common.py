"""Shared helpers for the M1 pipelines: paths, a cached and resumable fetcher, pilot districts, outlines."""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ML = ROOT / 'ml'
RAW = ML / 'data' / 'raw'
OUT = ML / 'out'
CONTENT = ROOT / 'packages' / 'content' / 'data'
API_CACHE = ROOT / 'apps' / 'api' / '.cache'
UA = 'AnvaddyaFarms-ml-pipeline/1.0'

# LGD state codes of the launch states (same codes as places:v1:distpoly:<stateLgd>).
STATE_LGD = {'UP': '9', 'HR': '6', 'MH': '27', 'BR': '10', 'MP': '23', 'RJ': '8', 'PB': '3', 'GJ': '24'}


def data_gov_key() -> str | None:
    if os.environ.get('DATA_GOV_IN_API_KEY'):
        return os.environ['DATA_GOV_IN_API_KEY']
    for f in (ML / '.env', ROOT / 'apps' / 'api' / '.dev.vars'):
        try:
            m = re.search(r'^DATA_GOV_IN_API_KEY\s*=\s*"?([^"\r\n]+)"?', f.read_text(encoding='utf8'), re.M)
        except OSError:
            continue
        if m:
            return m.group(1).strip()
    return None


def redact(s: str) -> str:
    s = re.sub(r'api-key=[^&\s"]+', 'api-key=***', s)
    k = data_gov_key()
    return s.replace(k, '***') if k else s


def log(msg: str) -> None:
    print(redact(msg), flush=True)


def fetch(url: str, dest: Path, *, pause: float = 0.0, tries: int = 4, timeout: int = 180) -> Path:
    """Download once to `dest` (resumable across runs: an existing file is reused). Retries with backoff."""
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + '.part')
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=timeout) as r, open(tmp, 'wb') as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            tmp.replace(dest)
            if pause:
                time.sleep(pause)
            return dest
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403, 404):
                raise RuntimeError(redact(f'HTTP {e.code} for {url}')) from None
            wait = 5 * (attempt + 1)
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            wait = 5 * (attempt + 1)
        log(f'  retry {attempt + 1}/{tries} in {wait}s: {url[:120]}')
        time.sleep(wait)
    raise RuntimeError(redact(f'gave up on {url}'))


@dataclass(frozen=True)
class Pilot:
    name: str
    state: str          # UP, HR, ...
    state_lgd: str
    district_lgd: str
    agro_region: str | None


def pilots(wave: int = 1) -> list[Pilot]:
    """Pilot districts of a wave, with the content region the app would use (district entry, else state default)."""
    regions = json.loads((CONTENT / 'pilotRegions.json').read_text(encoding='utf8'))
    districts = json.loads((CONTENT / 'districts.json').read_text(encoding='utf8'))
    by_state = json.loads((CONTENT / 'stateDefaultRegion.json').read_text(encoding='utf8'))['byState']
    by_lgd = {d.get('lgdCode'): d['agroRegionId'] for d in districts if d.get('lgdCode')}
    out = []
    for p in regions:
        if p['wave'] != wave:
            continue
        lgd = str(p['districtLgd'])
        out.append(Pilot(p['name'], p['stateId'], STATE_LGD[p['stateId']], lgd, by_lgd.get(lgd) or by_state.get(p['stateId'])))
    return out


def district_outlines() -> dict[str, dict]:
    """District outlines from the places:osm output: {districtLgd: {state_lgd, bbox, rings}}.

    `rings` are flat [lng, lat, lng, lat, ...] lists, tested with the even-odd rule like the Worker's inRings.
    """
    batch = json.loads((API_CACHE / 'places' / 'osm-batch.json').read_text(encoding='utf8'))
    out: dict[str, dict] = {}
    for item in batch:
        if not re.fullmatch(r'places:v1:distpoly:\d+', item['key']):
            continue
        v = json.loads(item['value'])
        for d in v['districts']:
            out[str(d['lgd'])] = {'state_lgd': str(v['stateLgd']), 'bbox': d['bbox'], 'rings': d['rings']}
    return out


def in_rings(rings: list[list[float]], lng: float, lat: float) -> bool:
    inside = False
    for r in rings:
        j = len(r) - 2
        for i in range(0, len(r), 2):
            xi, yi, xj, yj = r[i], r[i + 1], r[j], r[j + 1]
            if (yi > lat) != (yj > lat) and lng < (xj - xi) * (lat - yi) / (yj - yi) + xi:
                inside = not inside
            j = i
    return inside
