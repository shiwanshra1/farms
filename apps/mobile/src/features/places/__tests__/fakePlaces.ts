import { SAMPLE_PLACES } from './samplePlaces';

/**
 * A stand-in for the D2 `/v1/places/*` routes in tests, answering from the sample places.
 * `install()` replaces global fetch; `offline()` makes every request fail like no network.
 */
const VERSION = 'sample-1';
let down = false;
export const placesCalls: string[] = [];

function answer(path: string, etag: string | null): { status: number; body?: unknown } {
  if (etag === `"${VERSION}"`) return { status: 304 };
  const url = new URL(`http://x${path}`);
  const all = SAMPLE_PLACES;
  if (url.pathname === '/states') return { status: 200, body: { version: VERSION, states: all.map((f) => f.state) } };
  if (url.pathname === '/districts') {
    const f = all.find((x) => x.state.lgd === url.searchParams.get('state'));
    return f ? { status: 200, body: { version: VERSION, districts: f.districts } } : { status: 404 };
  }
  const district = url.searchParams.get('district');
  const file = all.find((x) => x.districts.some((d) => d.lgd === district));
  if (url.pathname === '/subdistricts') {
    return file ? { status: 200, body: { version: VERSION, subDistricts: file.subDistricts.filter((s) => s[1] === district) } } : { status: 404 };
  }
  if (url.pathname === '/villages') {
    return file && district
      ? { status: 200, body: { version: VERSION, stateLgd: file.state.lgd, districtLgd: district, villages: file.villages[district] ?? [] } }
      : district && /^99\d+$/.test(district)
        ? { status: 200, body: { version: VERSION, stateLgd: '9', districtLgd: district, villages: [] } } // filler districts for cache tests
        : { status: 404 };
  }
  // D3: any point near Ballia (25.7–25.8 N, 84.1–84.2 E) → Ballia district, its first two villages.
  if (url.pathname === '/nearest') {
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    if (lat < 25.7 || lat > 25.8 || lng < 84.1 || lng > 84.2) return { status: 404 };
    const f = all.find((x) => x.villages['9101']);
    const vs = (f?.villages['9101'] ?? []).slice(0, 2);
    return { status: 200, body: { stateLgd: '9', districtLgd: '9101', villages: vs.map((v, i) => ({ lgd: v[0], name: v[1], distanceKm: i + 0.4 })) } };
  }
  const pin = /^\/pin\/(\d{6})$/.exec(url.pathname)?.[1];
  if (pin) {
    for (const f of all) {
      for (const [d, list] of Object.entries(f.villages)) {
        const villages = list.filter((v) => v[4] === pin);
        if (villages.length) return { status: 200, body: { pin, stateLgd: f.state.lgd, districtLgd: d, villages } };
      }
    }
  }
  return { status: 404 };
}

export function installFakePlaces(): void {
  down = false;
  placesCalls.length = 0;
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const path = url.slice(url.indexOf('/v1/places') + '/v1/places'.length);
    placesCalls.push(path);
    if (down) throw new TypeError('Network request failed');
    const etag = (init?.headers as Record<string, string> | undefined)?.['if-none-match'] ?? null;
    const r = answer(path, etag);
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: { get: (h: string) => (h.toLowerCase() === 'etag' ? `"${VERSION}"` : null) },
      json: async () => r.body,
    } as unknown as Response;
  }) as typeof fetch;
}

export function setPlacesOffline(isDown: boolean): void {
  down = isDown;
}
