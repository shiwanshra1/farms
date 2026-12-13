import { Hono, type Context } from 'hono';
import { lgdCode, type PlacesDistrictsRes, type PlacesPinRes, type PlacesStatesRes, type PlacesSubDistrictsRes, type PlacesVillagesRes } from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { PlacesStore } from '../places/store';

/** Requests per minute per IP. Counted in this isolate's memory: a KV counter would spend a KV write per request (1k/day free). */
export const PLACES_RATE_PER_MIN = 120;
const hits = new Map<string, { minute: number; n: number }>();

function rateLimit(c: Context<AppEnv>, now: number) {
  const ip = c.req.header('cf-connecting-ip') ?? 'local';
  const minute = Math.floor(now / 60_000);
  const h = hits.get(ip);
  if (!h || h.minute !== minute) {
    if (hits.size > 5_000) hits.clear();
    hits.set(ip, { minute, n: 1 });
    return;
  }
  if (++h.n > PLACES_RATE_PER_MIN) throw new ApiError(429, 'rate_limited', 'Too many requests. Try again in a minute.');
}

/** For tests. */
export function clearPlacesRateLimit(): void {
  hits.clear();
}

const code = (v: string | undefined, what: string) => {
  const ok = lgdCode.safeParse(v);
  if (!ok.success) throw new ApiError(400, 'invalid_request', `${what} must be an LGD code.`);
  return ok.data;
};

/**
 * Pan-India places (UX 1.1 §6.3), public and the same for everyone, so no auth. Each response
 * carries `ETag: "<data version>"` and may be cached for a day; a phone with the version gets a 304
 * for 1 KV read (0 when this isolate has it in memory). Village and PIN lookups read 2–3 KV values.
 * No personal data: nothing is logged.
 */
/** Rate limit, data version and ETag for one request; a 304 when the phone already has this version. */
async function open(c: Context<AppEnv>): Promise<{ store: PlacesStore; version: string } | Response> {
  rateLimit(c, Date.now());
  const store = new PlacesStore(c.env.KV);
  const meta = await store.meta();
  if (!meta) throw new ApiError(503, 'places_unavailable', 'Places have not been loaded yet.');
  const etag = `"${meta.version}"`;
  c.header('ETag', etag);
  c.header('Cache-Control', 'public, max-age=86400');
  const sent = c.req.header('if-none-match');
  if (sent && sent.split(',').some((t) => t.trim().replace(/^W\//, '') === etag)) return c.body(null, 304);
  return { store, version: meta.version };
}

export const places = new Hono<AppEnv>()
  .get('/states', async (c) => {
    const o = await open(c);
    if (o instanceof Response) return o;
    const states = await o.store.states();
    if (!states) throw new ApiError(503, 'places_unavailable', 'Places have not been loaded yet.');
    return c.json({ version: o.version, states } satisfies PlacesStatesRes);
  })
  .get('/districts', async (c) => {
    const o = await open(c);
    if (o instanceof Response) return o;
    const state = code(c.req.query('state'), 'state');
    const districts = ((await o.store.allDistricts()) ?? []).filter((d) => d.stateLgd === state);
    if (!districts.length) throw new ApiError(404, 'not_found', 'No such state.');
    return c.json({ version: o.version, districts } satisfies PlacesDistrictsRes);
  })
  .get('/subdistricts', async (c) => {
    const o = await open(c);
    if (o instanceof Response) return o;
    const district = await o.store.district(code(c.req.query('district'), 'district'));
    if (!district) throw new ApiError(404, 'not_found', 'No such district.');
    const header = await o.store.stateHeader(district.stateLgd);
    const subDistricts = (header?.subDistricts ?? []).filter((x) => x[1] === district.lgd);
    return c.json({ version: o.version, subDistricts } satisfies PlacesSubDistrictsRes);
  })
  .get('/villages', async (c) => {
    const o = await open(c);
    if (o instanceof Response) return o;
    const district = await o.store.district(code(c.req.query('district'), 'district'));
    if (!district) throw new ApiError(404, 'not_found', 'No such district.');
    const villages = (await o.store.villages(district.stateLgd, district.lgd)) ?? [];
    return c.json({ version: o.version, districtLgd: district.lgd, stateLgd: district.stateLgd, villages } satisfies PlacesVillagesRes);
  })
  .get('/pin/:pin', async (c) => {
    const pin = c.req.param('pin');
    if (!/^\d{6}$/.test(pin)) throw new ApiError(400, 'invalid_request', 'A PIN code has 6 digits.');
    const o = await open(c);
    if (o instanceof Response) return o;
    const at = await o.store.pin(pin);
    if (!at) throw new ApiError(404, 'not_found', 'No village has this PIN code.');
    const [stateLgd, districtLgd] = at;
    const villages = ((await o.store.villages(stateLgd, districtLgd)) ?? []).filter((v) => v[4] === pin);
    return c.json({ pin, stateLgd, districtLgd, villages } satisfies PlacesPinRes);
  });
