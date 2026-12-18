"""H3 res-7 cells for the pilot districts plus one neighbour ring, with sample points per cell.

A cell belongs to the district its centre falls in. Ring cells take the district their centre falls in when we
have that state's outlines, else the pilot district next to them. Sample points are the centres of the cell's
res-9 children (49 points, ~0.1 km² each). The H3 maths runs in Node (h3cells.mjs, h3-js like the Worker):
the compiled Python h3 package can be blocked by Windows application control.
"""
from __future__ import annotations

import json
import subprocess

import numpy as np
import pandas as pd

from common import OUT, ROOT, Pilot, district_outlines, log


def build_cells(pils: list[Pilot]) -> tuple[pd.DataFrame, tuple[np.ndarray, np.ndarray, np.ndarray]]:
    """(cells with district_lgd, state_lgd, ring, agro_region, lat, lng; (cell_index, lng, lat) of sample points)."""
    outlines = district_outlines()
    missing = [p for p in pils if p.district_lgd not in outlines]
    if missing:
        raise SystemExit('No outline for: ' + ', '.join(f'{p.name} ({p.district_lgd})' for p in missing)
                         + '. Run `pnpm --filter @anvaddya/api places:osm` with the zone files in apps/api/.cache/osm/.')
    work = OUT / 'work'
    work.mkdir(parents=True, exist_ok=True)
    src, dst = work / 'h3-in.json', work / 'h3-out.json'
    src.write_text(json.dumps({'pilots': [{'district_lgd': p.district_lgd, 'state_lgd': p.state_lgd} for p in pils],
                               'outlines': outlines}), encoding='utf8')
    r = subprocess.run(['node', str(ROOT / 'ml' / 'pipelines' / 'h3cells.mjs'), str(src), str(dst)],
                       cwd=ROOT, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(f'h3cells.mjs failed:\n{r.stderr}')
    out = json.loads(dst.read_text(encoding='utf8'))
    df = pd.DataFrame(out['cells'])
    by_lgd = {p.district_lgd: p for p in pils}
    region_by_state: dict[str, str | None] = {}
    for p in pils:
        region_by_state.setdefault(p.state_lgd, p.agro_region)
    df['agro_region'] = [by_lgd[d].agro_region if d in by_lgd else region_by_state.get(s) for d, s in zip(df['district_lgd'], df['state_lgd'])]
    pts = out['points']
    log(f'cells: {len(df)} ({int((df.ring == 0).sum())} inside {len(pils)} pilot districts, {int((df.ring == 1).sum())} ring); '
        f'{len(pts["lat"])} sample points')
    return df, (np.asarray(pts['cell_index']), np.asarray(pts['lng']), np.asarray(pts['lat']))
