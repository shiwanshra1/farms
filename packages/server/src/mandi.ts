/**
 * Mandi prices (B9, TRD §7.5/§10): Agmarknet rows from data.gov.in, and the Phase 1 trend
 * "forecast" (PRD §4 row 12): the same-month median of the last 3 years plus the direction of the
 * recent trend, shown as an expected range, never a promise. Pure functions, no I/O except
 * `fetchAgmarknet`.
 */

/** Today's prices (all markets reporting today; data.gov.in replaces it daily). */
export const AGMARKNET_CURRENT = '9ef84268-d588-465a-a308-a864a43d0070';
/** Variety-wise daily prices since 2001, sortable by Arrival_Date (used for the 3-year backfill). */
export const AGMARKNET_HISTORY = '35985678-0d79-46b4-9ed6-6f13308a1d24';

/**
 * Our crop id → Agmarknet commodity names. PROPOSED for the content bundle (console lane) so the
 * founder can edit it; tea is sold at auctions, not mandis, so it has none.
 */
export const CROP_COMMODITIES: Record<string, string[]> = {
  wheat: ['Wheat'],
  paddy: ['Paddy(Common)', 'Paddy(Dhan)(Common)', 'Paddy(Dhan)(Basmati)'],
  maize: ['Maize'],
  mustard: ['Mustard'],
  sugarcane: ['Sugarcane'],
  cotton: ['Cotton'],
  soybean: ['Soyabean'],
  chana: ['Bengal Gram(Gram)(Whole)'],
  arhar: ['Arhar (Tur/Red Gram)(Whole)'],
  moong: ['Green Gram (Moong)(Whole)'],
  bajra: ['Bajra(Pearl Millet/Cumbu)'],
  jowar: ['Jowar(Sorghum)'],
  groundnut: ['Groundnut'],
  potato: ['Potato'],
  onion: ['Onion'],
  tomato: ['Tomato'],
  ginger: ['Ginger(Green)', 'Ginger(Dry)'],
  tea: [],
  pineapple: ['Pineapple'],
  orange: ['Orange'],
};

/** Agmarknet state names for our state ids (the API filters by name). */
export const STATE_NAMES: Record<string, string> = {
  UP: 'Uttar Pradesh',
  HR: 'Haryana',
  MH: 'Maharashtra',
  PB: 'Punjab',
  GJ: 'Gujarat',
  WB: 'West Bengal',
  AS: 'Assam',
  BR: 'Bihar',
  MP: 'Madhya Pradesh',
  RJ: 'Rajasthan',
};

export interface MandiRow {
  date: string; // YYYY-MM-DD
  state: string;
  district: string;
  market: string;
  commodity: string;
  variety: string;
  min: number | null;
  max: number | null;
  modal: number;
}

/** "12/12/2026" → "2026-12-12"; null if not a real date. */
export function isoFromDmy(s: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};
/**
 * One name per market: data.gov.in began adding "APMC" in Nov 2025 ("Ballia" → "Ballia APMC",
 * "Nagpur" → "APMC Nagpur"), which would split a market's history in two.
 */
export const marketName = (s: string) => s.replace(/^\s*APMC\s+/i, '').replace(/\s+APMC\s*$/i, '').replace(/\s+/g, ' ').trim();

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

/**
 * One API record → a row, or null if it is unusable. The two datasets name fields differently
 * (`modal_price` vs `Modal_Price`) and send numbers as numbers or strings.
 */
export function parseAgmarknet(r: Record<string, unknown>): MandiRow | null {
  const g = (k: string) => r[k] ?? r[k.split('_').map((w) => w[0]!.toUpperCase() + w.slice(1)).join('_')];
  const date = isoFromDmy(str(g('arrival_date')));
  const modal = num(g('modal_price'));
  const row = {
    date,
    state: str(g('state')),
    district: str(g('district')),
    market: marketName(str(g('market'))),
    commodity: str(g('commodity')),
    variety: str(g('variety')),
    min: num(g('min_price')),
    max: num(g('max_price')),
    modal,
  };
  if (!row.date || !row.modal || !row.state || !row.district || !row.market || !row.commodity) return null;
  return row as MandiRow;
}

export interface AgmarknetQuery {
  resource: string;
  filters: Record<string, string>;
  limit?: number;
  offset?: number;
  sortDesc?: string;
}

/** D0: hides a data.gov.in key in any text (their key travels in the URL as `api-key=`). */
export function redactApiKey(text: string, key?: string): string {
  let out = text.replace(/(api-key=)[^&\s"']+/gi, '$1[redacted]');
  if (key) out = out.split(key).join('[redacted]');
  return out;
}

/** One page from api.data.gov.in. The key goes in the query string (their API has no header). */
export async function fetchAgmarknet(
  apiKey: string,
  q: AgmarknetQuery,
  fetchImpl: typeof fetch = fetch,
): Promise<{ rows: MandiRow[]; total: number; count: number }> {
  const u = new URL(`https://api.data.gov.in/resource/${q.resource}`);
  u.searchParams.set('api-key', apiKey);
  u.searchParams.set('format', 'json');
  u.searchParams.set('limit', String(q.limit ?? 500));
  u.searchParams.set('offset', String(q.offset ?? 0));
  for (const [k, v] of Object.entries(q.filters)) u.searchParams.set(`filters[${k}]`, v);
  if (q.sortDesc) u.searchParams.set(`sort[${q.sortDesc}]`, 'desc');
  let res: Response;
  try {
    res = await fetchImpl(u.toString(), { headers: { accept: 'application/json' } });
  } catch (e) {
    // A network error may quote the URL, which holds the key.
    // eslint-disable-next-line preserve-caught-error -- the original error may quote the URL, which holds the key
    throw new Error(redactApiKey(`data.gov.in network error: ${e instanceof Error ? e.message : String(e)}`, apiKey));
  }
  if (!res.ok) throw new Error(`data.gov.in ${res.status}`);
  const body = (await res.json()) as { status?: string; total?: unknown; records?: unknown };
  if (body.status !== 'ok' || !Array.isArray(body.records)) throw new Error('data.gov.in bad response');
  const records = body.records as Record<string, unknown>[];
  const rows = records.map(parseAgmarknet).filter((r): r is MandiRow => r !== null);
  return { rows, total: Number(body.total) || 0, count: records.length };
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
}

/** "2026-12-13" minus n months, as "YYYY-MM". */
export function monthMinus(isoDate: string, n: number): string {
  const y = Number(isoDate.slice(0, 4));
  const m = Number(isoDate.slice(5, 7)) - 1 - n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${String(mm + 1).padStart(2, '0')}`;
}

export function addDaysIso(isoDate: string, n: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export interface PricePoint {
  date: string;
  modal: number;
}
export interface MandiTrend {
  /** The last 36 months including this one, oldest first; months without data are left out. */
  series: { month: string; median: number; days: number }[];
  /** Same calendar month in each of the last 3 years: their medians' median and range. */
  expected: { month: string; median: number; low: number; high: number; years: number } | null;
  /** Last 14 days' median against the 14 before (±3% is flat). */
  direction: 'up' | 'down' | 'flat' | null;
  changePct: number | null;
}

export const TREND = { months: 36, recentDays: 14, flatPct: 3 } as const;

/**
 * `points` are daily prices; `months` (UX 1.1 §8) are monthly medians kept after daily rows are
 * pruned, used for any month the daily points do not cover.
 */
export function mandiTrend(points: PricePoint[], today: string, months: { month: string; median: number; days: number }[] = []): MandiTrend {
  const from = monthMinus(today, TREND.months);
  const byMonth = new Map<string, number[]>();
  for (const p of points) {
    const month = p.date.slice(0, 7);
    if (month < from || p.date > today) continue;
    byMonth.set(month, [...(byMonth.get(month) ?? []), p.modal]);
  }
  const fromDaily = [...byMonth.keys()].map((month) => ({ month, median: median(byMonth.get(month)!)!, days: byMonth.get(month)!.length }));
  const kept = months.filter((m) => m.month >= from && m.month <= today.slice(0, 7) && !byMonth.has(m.month));
  const all = [...fromDaily, ...kept].sort((a, b) => a.month.localeCompare(b.month));

  const series = all.filter((s) => s.month > from);
  const thisMonth = today.slice(0, 7);
  const same = [1, 2, 3].map((y) => all.find((s) => s.month === monthMinus(today, 12 * y))).filter((s) => !!s);
  const meds = same.map((s) => s!.median);
  const expected = meds.length
    ? { month: thisMonth, median: median(meds)!, low: Math.min(...meds), high: Math.max(...meds), years: meds.length }
    : null;

  const window = (fromDays: number, toDays: number) =>
    points
      .filter((p) => p.date > addDaysIso(today, -fromDays) && p.date <= addDaysIso(today, -toDays))
      .map((p) => p.modal);
  const recent = median(window(TREND.recentDays, 0));
  const before = median(window(2 * TREND.recentDays, TREND.recentDays));
  let direction: MandiTrend['direction'] = null;
  let changePct: number | null = null;
  if (recent !== null && before !== null) {
    changePct = Math.round(((recent - before) / before) * 1000) / 10;
    direction = changePct > TREND.flatPct ? 'up' : changePct < -TREND.flatPct ? 'down' : 'flat';
  }
  return { series, expected, direction, changePct };
}
