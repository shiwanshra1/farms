import { median } from '@anvaddya/server';

/**
 * `mandi_series` (UX 1.1 §18.4): one row per (district, market, commodity), months as JSON
 * `[[ 'YYYY-MM', median, p10, p90, days ], ...]`, oldest first. `market = ''` is the district
 * median across its markets. Pure helpers shared by the daily roll-up and the backfill script.
 */
export type MonthEntry = [month: string, median: number, p10: number, p90: number, days: number];

/** Nearest-rank percentile of sorted numbers. */
export function percentile(sorted: number[], p: number): number {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i]!;
}

/** Stats for one month from its daily prices (one value per day: the median across varieties). */
export function monthEntry(month: string, daily: number[]): MonthEntry {
  const s = [...daily].sort((a, b) => a - b);
  return [month, median(s)!, percentile(s, 10), percentile(s, 90), s.length];
}

export interface PriceObs {
  district: string;
  market: string;
  commodity: string;
  date: string;
  modal: number;
}

export interface SeriesUpdate {
  district: string;
  market: string;
  commodity: string;
  months: MonthEntry[];
}

/**
 * Monthly entries per (district, market, commodity), plus the district level (market ''), from
 * daily observations. A day's value is the median of that day's rows (varieties, or markets for the
 * district level). Only `months` (YYYY-MM) are produced when given.
 */
export function rollUp(obs: PriceObs[], months?: Set<string>): SeriesUpdate[] {
  // key → month → date → modals
  const acc = new Map<string, Map<string, Map<string, number[]>>>();
  const add = (key: string, date: string, modal: number) => {
    const month = date.slice(0, 7);
    if (months && !months.has(month)) return;
    const m = acc.get(key) ?? acc.set(key, new Map()).get(key)!;
    const d = m.get(month) ?? m.set(month, new Map()).get(month)!;
    (d.get(date) ?? d.set(date, []).get(date)!).push(modal);
  };
  for (const o of obs) {
    add(`${o.district}\u0000${o.market}\u0000${o.commodity}`, o.date, o.modal);
    add(`${o.district}\u0000\u0000${o.commodity}`, o.date, o.modal);
  }
  const out: SeriesUpdate[] = [];
  for (const [key, byMonth] of acc) {
    const [district, market, commodity] = key.split('\u0000') as [string, string, string];
    const entries = [...byMonth]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, byDate]) => monthEntry(month, [...byDate.values()].map((xs) => median(xs)!)));
    out.push({ district, market, commodity, months: entries });
  }
  return out;
}

/** JS twin of the SQL merge: new months replace old ones, oldest first. */
export function mergeMonths(old: MonthEntry[], fresh: MonthEntry[]): MonthEntry[] {
  const m = new Map(old.map((e) => [e[0], e]));
  for (const e of fresh) m.set(e[0], e);
  return [...m.values()].sort((a, b) => a[0].localeCompare(b[0]));
}

/**
 * Upsert one series row, merging months inside D1 (no read first): months in the new JSON replace
 * the same months in the stored JSON. Binds: district, market, commodity, months JSON, updated.
 */
export const SERIES_UPSERT = `INSERT INTO mandi_series (district_lgd, market, commodity, months, updated) VALUES (?, ?, ?, ?, ?)
ON CONFLICT (district_lgd, market, commodity) DO UPDATE SET
  months = (
    SELECT json_group_array(json(v)) FROM (
      SELECT value AS v FROM json_each(mandi_series.months)
        WHERE json_extract(value, '$[0]') NOT IN (SELECT json_extract(e.value, '$[0]') FROM json_each(excluded.months) AS e)
      UNION ALL
      SELECT value AS v FROM json_each(excluded.months)
      ORDER BY 1
    )
  ),
  updated = excluded.updated`;

/** SQL text literal (single quotes doubled), for the backfill's .sql files. */
export const sqlText = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** One SERIES_UPSERT with values inlined, for `wrangler d1 execute --file`. */
export function seriesUpsertSql(u: SeriesUpdate, updated: string): string {
  const values = [u.district, u.market, u.commodity, JSON.stringify(u.months), updated].map(sqlText);
  let i = 0;
  return `${SERIES_UPSERT.replace(/\?/g, () => values[i++]!)};`;
}

/**
 * Backfill (UX 1.1 §8.3): splits series upserts into files of at most `rowsPerFile` rows, keeping
 * the order, and lists the "State|Commodity" pairs each file holds.
 */
export function planFiles(tasks: { state: string; commodity: string; series: SeriesUpdate[] }[], rowsPerFile: number): { pairs: string[]; series: SeriesUpdate[] }[] {
  const files: { pairs: string[]; series: SeriesUpdate[] }[] = [];
  let cur: { pairs: string[]; series: SeriesUpdate[] } = { pairs: [], series: [] };
  for (const t of tasks) {
    let rest = t.series;
    while (rest.length) {
      if (cur.series.length >= rowsPerFile) {
        files.push(cur);
        cur = { pairs: [], series: [] };
      }
      const room = rowsPerFile - cur.series.length;
      cur.series.push(...rest.slice(0, room));
      rest = rest.slice(room);
      const pair = `${t.state}|${t.commodity}`;
      if (!cur.pairs.includes(pair)) cur.pairs.push(pair);
    }
  }
  if (cur.series.length) files.push(cur);
  return files;
}
