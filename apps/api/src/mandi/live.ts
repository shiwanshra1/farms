import { AGMARKNET_CURRENT, addDaysIso, fetchAgmarknet } from '@anvaddya/server';
import type { Env } from '../env';
import { istToday, newCursor, save } from '../jobs/mandiImport';
import { AGMARK_DISTRICTS, type AgmarkDistrictMap } from './districtMap';
import { d1Remaining } from '../lib/d1Budget';
import { isPilotDataDistrict, PILOT_DATA_DISTRICTS } from '../pilot';

/**
 * Live top-up (weather-style): when a farmer opens a district whose stored prices are older than
 * yesterday, ask data.gov.in for that district once and save the rows into the same tables the
 * daily import fills. The routes then answer from D1 exactly as before. Any failure is silent: the
 * answer is then what it would have been without the top-up.
 *
 * Pilot data districts only (D14); outside them, or once today's D1 write budget is used, it skips.
 * Cost per call: 1 D1 read (+ 1 KV read when stale). A fetch happens at most once per district per
 * day (every 2 h while data.gov.in fails): 1 KV write, 1 data.gov.in call, ≤ 1,000 D1 row writes.
 */
export const MANDI_LIVE = {
  kvPrefix: 'mandi:live:',
  timeoutMs: 8000,
  limit: 1000,
  /** Agmarknet name pairs tried per district (a district can have two spellings). */
  maxPairs: 2,
  okTtlSeconds: 36 * 3600,
  retryTtlSeconds: 2 * 3600,
} as const;

export type TopUpResult = 'fresh' | 'skipped' | 'waiting' | 'saved' | 'empty' | 'failed';

/** Agmarknet "State" and "District" names for an LGD district code (map entries and manual fixes). */
export function agmarkNamesFor(districtLgd: string, m: AgmarkDistrictMap = AGMARK_DISTRICTS): [string, string][] {
  const keys = [
    ...Object.entries(m.map)
      .filter(([, v]) => v[1] === districtLgd)
      .map(([k]) => k),
    ...Object.entries(m.overrides)
      .filter(([, v]) => v === districtLgd)
      .map(([k]) => k),
  ];
  return [...new Set(keys)].slice(0, MANDI_LIVE.maxPairs).map((k) => k.split('|') as [string, string]);
}

export async function topUpDistrict(
  env: Env,
  districtLgd: string,
  opts: { today?: string; fetchImpl?: typeof fetch; map?: AgmarkDistrictMap; allow?: ReadonlySet<string> } = {},
): Promise<TopUpResult> {
  try {
    const allow = opts.allow ?? PILOT_DATA_DISTRICTS;
    if (!isPilotDataDistrict(districtLgd, allow)) return 'skipped';
    const key = env.DATA_GOV_IN_API_KEY;
    const map = opts.map ?? AGMARK_DISTRICTS;
    const names = agmarkNamesFor(districtLgd, map);
    if (!key || !names.length) return 'skipped';
    const today = opts.today ?? istToday();
    const latest = await env.DB.prepare('SELECT MAX(date) AS d FROM mandi_prices WHERE district_lgd = ?').bind(districtLgd).first<{ d: string | null }>();
    if (latest?.d && latest.d >= addDaysIso(today, -1)) return 'fresh';
    const guard = `${MANDI_LIVE.kvPrefix}${today}:${districtLgd}`;
    if (await env.KV.get(guard)) return 'waiting';
    if ((await d1Remaining(env, today)) === 0) return 'skipped';

    const base = opts.fetchImpl ?? fetch;
    const timed = ((input: RequestInfo | URL, init?: RequestInit) =>
      base(input, { ...init, signal: AbortSignal.timeout(MANDI_LIVE.timeoutMs) })) as typeof fetch;
    let ok = false;
    let rows = 0;
    for (const [state, district] of names) {
      try {
        const res = await fetchAgmarknet(key, { resource: AGMARKNET_CURRENT, filters: { 'state.keyword': state, district }, limit: MANDI_LIVE.limit }, timed);
        ok = true;
        if (res.rows.length) {
          await save(env, res.rows, newCursor(today), map, allow);
          rows += res.rows.length;
        }
      } catch {
        // Try the other spelling; the guard below decides when to try again.
      }
    }
    await env.KV.put(guard, ok ? 'ok' : 'retry', { expirationTtl: ok ? MANDI_LIVE.okTtlSeconds : MANDI_LIVE.retryTtlSeconds });
    return !ok ? 'failed' : rows ? 'saved' : 'empty';
  } catch {
    return 'failed';
  }
}
