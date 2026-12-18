import { getIdToken } from '@react-native-firebase/auth';
import { doc, getDoc, getDocFromCache } from '@react-native-firebase/firestore';
import { daySummary, path, weatherCellRes, type DaySummary, type HomeDoc } from '@anvaddya/shared';
import { z } from 'zod';
import { auth, firestore } from '@/lib/firebase';
import { fetchWithTimeout } from '@/lib/offline';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';
/** A cached cell younger than this is used without asking the server. */
export const CELL_FRESH_MS = 6 * 3600_000;

export interface PlotWeather {
  days: DaySummary[];
  /** home = the home doc's days (0 reads); cell = weatherCells doc; api = fetched now by the Worker. */
  source: 'home' | 'cell' | 'api';
  /** True when the server could not be reached and saved days are shown. */
  offline: boolean;
}

const cellDoc = z.object({ days: z.array(daySummary), fetchedAt: z.unknown().optional() });
type CellSnap = { days: DaySummary[]; fetchedAtMs: number | null } | null;

const millis = (v: unknown): number | null => {
  if (v && typeof v === 'object' && 'toMillis' in v && typeof (v as { toMillis: unknown }).toMillis === 'function') return (v as { toMillis: () => number }).toMillis();
  if (v instanceof Date) return v.getTime();
  return null;
};

function toSnap(data: unknown): CellSnap {
  const p = cellDoc.safeParse(data);
  return p.success ? { days: p.data.days, fetchedAtMs: millis(p.data.fetchedAt) } : null;
}

export interface WeatherDeps {
  fromCache(cell: string): Promise<CellSnap>;
  fromServer(cell: string): Promise<CellSnap>;
  fromApi(cell: string): Promise<DaySummary[]>;
  now(): number;
}

const defaultDeps: WeatherDeps = {
  fromCache: async (cell) => {
    const s = await getDocFromCache(doc(firestore(), path.weatherCell(cell))).catch(() => null);
    return s?.exists() ? toSnap(s.data()) : null;
  },
  fromServer: async (cell) => {
    const s = await getDoc(doc(firestore(), path.weatherCell(cell)));
    return s.exists() ? toSnap(s.data()) : null;
  },
  fromApi: async (cell) => {
    const user = auth().currentUser;
    if (!user) throw new Error('signed out');
    const res = await fetchWithTimeout(`${API}/v1/weather/${encodeURIComponent(cell)}`, { headers: { authorization: `Bearer ${await getIdToken(user)}` } });
    if (!res.ok) throw new Error(`weather ${res.status}`);
    return weatherCellRes.parse(await res.json()).days;
  },
  now: () => Date.now(),
};

const upcoming = (days: DaySummary[], today: string) => days.filter((d) => d.date >= today).slice(0, 10);

/**
 * A20 (PHASE_2_SPEC §4.2): the 10 days for a plot's H3 cell.
 * - Same cell as the home doc → its days: **0 reads**.
 * - Else `weatherCells/{cell}` from the phone's cache when fresh (0 billed reads), else the server
 *   (1 read); never scanned → the Worker fetches it (`GET /v1/weather/:cell`).
 * - Offline → the cached days with `offline: true`. No listeners.
 */
export async function loadPlotWeather(cell: string | undefined, home: Pick<HomeDoc, 'weather'> | null, today: string, deps: WeatherDeps = defaultDeps): Promise<PlotWeather> {
  if (home && (!cell || cell === home.weather.cell)) return { days: upcoming(home.weather.days, today), source: 'home', offline: false };
  if (!cell) return { days: [], source: 'home', offline: false };
  const cached = await deps.fromCache(cell);
  if (cached && cached.fetchedAtMs !== null && deps.now() - cached.fetchedAtMs < CELL_FRESH_MS && upcoming(cached.days, today).length)
    return { days: upcoming(cached.days, today), source: 'cell', offline: false };
  try {
    const server = await deps.fromServer(cell);
    if (server && upcoming(server.days, today).length) return { days: upcoming(server.days, today), source: 'cell', offline: false };
    return { days: upcoming(await deps.fromApi(cell), today), source: 'api', offline: false };
  } catch {
    return { days: cached ? upcoming(cached.days, today) : [], source: 'cell', offline: true };
  }
}
