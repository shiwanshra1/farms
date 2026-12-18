"""Write the M1 tables as D1 SQL files of <= 90k rows (INSERT OR REPLACE, so a reload is idempotent).

    ml/.venv/Scripts/python ml/export/to_d1.py
    cd apps/api && pnpm exec wrangler d1 execute DB --local --file ../../ml/out/d1/<file>.sql
    (--remote only with the founder's OK: each row counts against D1's 100k free writes a day)
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'pipelines'))
from checks import check  # noqa: E402
from common import OUT, log  # noqa: E402

MAX_ROWS = 90_000
# D1 counts every index entry as a row written (each table here has its key index plus one more), and the
# free plan allows 100,000 a day. cell_features is split so one day's load stays well under that.
PART_ROWS = {'cell_features': 12_000}
WRITES_PER_ROW = {'outlook_history': 2, 'district_crop_stats': 3, 'cell_features': 3}
PER_STATEMENT = 200
MAX_STATEMENT_BYTES = 90_000
TABLES = ['outlook_history', 'district_crop_stats', 'cell_features']


def sql_value(v) -> str:
    if v is None or v is pd.NA or (isinstance(v, (float, np.floating)) and math.isnan(v)):
        return 'NULL'
    if isinstance(v, (bool, np.bool_)):
        return '1' if v else '0'
    if isinstance(v, (int, np.integer)):
        return str(int(v))
    if isinstance(v, (float, np.floating)):
        return repr(float(v))
    return "'" + str(v).replace("'", "''") + "'"


def statements(table: str, df: pd.DataFrame) -> list[str]:
    """INSERT statements of at most PER_STATEMENT rows and MAX_STATEMENT_BYTES (D1 refuses statements over 100 KB)."""
    head = f'INSERT OR REPLACE INTO {table} ({", ".join(df.columns)}) VALUES\n'
    out, batch, size = [], [], len(head)
    for r in df.astype(object).itertuples(index=False, name=None):
        row = '(' + ', '.join(sql_value(v) for v in r) + ')'
        if batch and (len(batch) >= PER_STATEMENT or size + len(row.encode('utf8')) + 2 > MAX_STATEMENT_BYTES):
            out.append(head + ',\n'.join(batch) + ';')
            batch, size = [], len(head)
        batch.append(row)
        size += len(row.encode('utf8')) + 2
    if batch:
        out.append(head + ',\n'.join(batch) + ';')
    return out


def write(table: str, df: pd.DataFrame, dest: Path) -> list[Path]:
    files = []
    size = min(MAX_ROWS, PART_ROWS.get(table, MAX_ROWS))
    for part, start in enumerate(range(0, len(df), size)):
        chunk = df.iloc[start:start + size]
        f = dest / f'{table}.{part:02d}.sql'
        f.write_text(f'-- {table}: rows {start + 1}-{start + len(chunk)} of {len(df)} (M1, ml/export/to_d1.py)\n'
                     f'-- estimated-writes: {len(chunk) * WRITES_PER_ROW.get(table, 3)}\n'
                     + '\n'.join(statements(table, chunk)) + '\n', encoding='utf8')
        files.append(f)
    return files


def main() -> None:
    dest = OUT / 'd1'
    dest.mkdir(parents=True, exist_ok=True)
    for old in dest.glob('*.sql'):
        old.unlink()
    total = 0
    for t in TABLES:
        p = OUT / f'{t}.parquet'
        if not p.exists():
            log(f'skip {t}: no {p.name} (run build.py)')
            continue
        df = pd.read_parquet(p)
        check(t, df)
        for f in write(t, df, dest):
            log(f'wrote {f.relative_to(OUT.parent.parent)}')
        total += len(df)
    log(f'{total} rows in all; D1 free plan allows 100,000 row writes a day')


if __name__ == '__main__':
    main()
