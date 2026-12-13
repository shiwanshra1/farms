import { describe, expect, it } from 'vitest';
import { monthEntry, planFiles, rollUp, seriesUpsertSql, type SeriesUpdate } from '../src/mandi/series';

interface Sqlite {
  exec(sql: string): void;
  prepare(sql: string): { all(...a: unknown[]): unknown[] };
}
type NodeSqlite = { DatabaseSync: new (path: string) => Sqlite };
type NodeFs = { readdirSync(p: URL): string[]; readFileSync(p: URL, enc: 'utf8'): string };

async function db(): Promise<Sqlite> {
  const { DatabaseSync } = (await import('node:sqlite' as string)) as NodeSqlite;
  const fs = (await import('node:fs' as string)) as NodeFs;
  const d = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) d.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
  return d;
}

describe('mandi_series maths (UX 1.1 §18.4)', () => {
  it('month stats: median, p10, p90 and days', () => {
    expect(monthEntry('2026-11', [10, 20, 30, 40, 50, 60, 70, 80, 90, 100])).toEqual(['2026-11', 55, 10, 90, 10]);
  });

  it('roll-up: a day is the median of its rows; the district level spans markets', () => {
    const ups = rollUp([
      { district: '126', market: 'A', commodity: 'Wheat', date: '2026-11-01', modal: 100 },
      { district: '126', market: 'A', commodity: 'Wheat', date: '2026-11-01', modal: 200 },
      { district: '126', market: 'B', commodity: 'Wheat', date: '2026-11-01', modal: 400 },
      { district: '126', market: 'A', commodity: 'Wheat', date: '2026-12-02', modal: 300 },
    ]);
    const get = (m: string) => ups.find((u) => u.market === m)!.months;
    expect(get('A')).toEqual([['2026-11', 150, 150, 150, 1], ['2026-12', 300, 300, 300, 1]]);
    expect(get('')).toEqual([['2026-11', 200, 200, 200, 1], ['2026-12', 300, 300, 300, 1]]);
    expect(rollUp([{ district: '1', market: 'A', commodity: 'X', date: '2026-11-01', modal: 1 }], new Set(['2026-12']))).toEqual([]);
  });
});

describe('backfill files (UX 1.1 §8.3)', () => {
  const s = (i: number): SeriesUpdate => ({ district: '126', market: `M${i}`, commodity: "Gram (O'Brien)", months: [['2025-01', i, i, i, 1]] });

  it('files hold at most rowsPerFile rows, in order, and list their pairs', () => {
    const tasks = [
      { state: 'Uttar Pradesh', commodity: 'Wheat', series: Array.from({ length: 5 }, (_, i) => s(i)) },
      { state: 'Haryana', commodity: 'Wheat', series: Array.from({ length: 4 }, (_, i) => s(10 + i)) },
    ];
    const files = planFiles(tasks, 4);
    expect(files.map((f) => f.series.length)).toEqual([4, 4, 1]);
    expect(files.map((f) => f.pairs)).toEqual([['Uttar Pradesh|Wheat'], ['Uttar Pradesh|Wheat', 'Haryana|Wheat'], ['Haryana|Wheat']]);
    expect(files.flatMap((f) => f.series.map((x) => x.market))).toEqual(tasks.flatMap((t) => t.series.map((x) => x.market)));
  });

  it('the generated SQL runs on SQLite, quotes names and merges with what the daily job wrote', async () => {
    const d = await db();
    d.exec(seriesUpsertSql({ district: '126', market: 'Ballia', commodity: "Gram (O'Brien)", months: [['2026-12', 9, 9, 9, 1]] }, '2026-12-14'));
    d.exec(seriesUpsertSql({ district: '126', market: 'Ballia', commodity: "Gram (O'Brien)", months: [['2025-01', 1, 1, 1, 1], ['2026-11', 2, 2, 2, 2]] }, '2026-12-14'));
    const rows = d.prepare('SELECT commodity, months FROM mandi_series').all() as { commodity: string; months: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.commodity).toBe("Gram (O'Brien)");
    expect(JSON.parse(rows[0]!.months).map((m: unknown[]) => m[0])).toEqual(['2025-01', '2026-11', '2026-12']);
  });
});
