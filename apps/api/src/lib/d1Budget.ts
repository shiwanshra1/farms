import { D1_DAILY_WRITE_BUDGET } from '@anvaddya/shared';
import type { Env } from '../env';

/**
 * D1 write budget (decision D14). D1 Free stops all writes for the day at 100,000 rows written
 * (indexes count), which happened on 17 Dec 2026. Our jobs count the rows D1 reports as written
 * (`meta.rows_written`) in `d1_writes` and stop for the day at D1_DAILY_WRITE_BUDGET, leaving the
 * rest for farmer-facing writes. Cost: 1 D1 read to check, 1 row write to record.
 */
export const istDate = (now = Date.now()) => new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);

export async function d1WritesToday(env: Env, today = istDate()): Promise<number> {
  const r = await env.DB.prepare('SELECT rows FROM d1_writes WHERE date = ?').bind(today).first<{ rows: number }>();
  return r?.rows ?? 0;
}

/** Rows our jobs may still write today (0 = stop). */
export async function d1Remaining(env: Env, today = istDate(), budget = D1_DAILY_WRITE_BUDGET): Promise<number> {
  return Math.max(0, budget - (await d1WritesToday(env, today)));
}

/** Rows written according to D1's own result metadata. */
export function rowsWritten(results: readonly { meta?: { rows_written?: number; changes?: number } }[] | { meta?: { rows_written?: number; changes?: number } }): number {
  const list = Array.isArray(results) ? results : [results];
  return list.reduce((n, r) => n + Number(r.meta?.rows_written ?? r.meta?.changes ?? 0), 0);
}

/** Adds to today's count (one row write, itself counted). */
export async function recordD1Writes(env: Env, rows: number, today = istDate()): Promise<void> {
  if (rows <= 0) return;
  await env.DB.prepare('INSERT INTO d1_writes (date, rows) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET rows = rows + excluded.rows')
    .bind(today, rows + 1)
    .run();
}
