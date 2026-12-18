"""Load the M1 SQL files into D1 within the daily write budget, and record what they wrote.

    ml/.venv/Scripts/python ml/export/load_d1.py ml/out/d1/outlook_history.00.sql ml/out/d1/district_crop_stats.00.sql [--remote]

Before loading it reads today's `d1_writes` (IST day, the same counter the Worker's jobs use) and refuses
if the files' estimated writes would pass D1_DAILY_WRITE_BUDGET (60,000 of D1's free 100,000). After each
file it adds the rows D1 reports as written (or the estimate) to `d1_writes`, so the jobs leave room.
Without --remote it loads the local dev database. --remote changes production: only with the founder's OK.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
API = ROOT / 'apps' / 'api'
BUDGET = 60_000  # packages/shared/src/pilot.ts D1_DAILY_WRITE_BUDGET


def wrangler(args: list[str], remote: bool) -> list:
    cmd = ['pnpm', 'exec', 'wrangler', 'd1', 'execute', 'DB', '--remote' if remote else '--local', '--json', *args]
    env = {**os.environ, 'CI': 'true', 'WRANGLER_HIDE_BANNER': 'true'}
    r = subprocess.run(cmd, cwd=API, capture_output=True, text=True, encoding='utf8', env=env, shell=sys.platform == 'win32')
    out = r.stdout.strip()
    if r.returncode:
        raise SystemExit(f'wrangler failed ({r.returncode}): {(r.stderr or out)[-800:]}')
    i = out.find('[')
    return json.loads(out[i:]) if i >= 0 else []


def ist_today() -> str:
    return (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)).date().isoformat()


def used_today(remote: bool, today: str) -> int:
    res = wrangler(['--command', f"SELECT rows FROM d1_writes WHERE date = '{today}'"], remote)
    rows = res[0].get('results', []) if res else []
    return int(rows[0]['rows']) if rows else 0


def estimate(f: Path) -> int:
    m = re.search(r'^-- estimated-writes: (\d+)', f.read_text(encoding='utf8')[:400], re.M)
    if not m:
        raise SystemExit(f'{f.name}: no estimated-writes header (re-run to_d1.py)')
    return int(m.group(1))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('files', nargs='+', type=Path)
    ap.add_argument('--remote', action='store_true')
    a = ap.parse_args()
    today = ist_today()
    used = used_today(a.remote, today)
    need = sum(estimate(f) for f in a.files)
    where = 'production' if a.remote else 'local'
    print(f'{where} d1_writes {today}: {used:,} used; these files need ~{need:,}; budget {BUDGET:,}')
    if used + need > BUDGET:
        raise SystemExit('Over the daily budget: load fewer files today.')
    for f in a.files:
        res = wrangler(['--file', str(f.resolve())], a.remote)
        written = sum(int((r.get('meta') or {}).get('rows_written') or 0) for r in res) or estimate(f)
        wrangler(['--command', f"INSERT INTO d1_writes (date, rows) VALUES ('{today}', {written + 1}) "
                  'ON CONFLICT (date) DO UPDATE SET rows = rows + excluded.rows'], a.remote)
        print(f'loaded {f.name}: {written:,} rows written (recorded in d1_writes)')


if __name__ == '__main__':
    main()
