import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as data from '@anvaddya/content';
import { placesDistrictsRes, placesLocateRes, placesNearestRes, placesPinRes, placesStatesRes, placesSubDistrictsRes, placesVillagesRes } from '@anvaddya/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { buildPlaces, PART_BYTES, type ContentDistrict, type LgdRows } from '../src/places/build';
import { clearPlacesMemo, findPin, PLACES_META_KEY, PLACES_POLY_INDEX_KEY, placesGeoKey, placesPartKey, placesPolyKey, sliceDistrict, type PlacesStateHeader } from '../src/places/store';
import { geoLines, inRings, locLines, nearestVillages, round3, type DistrictPolygons, type PolygonIndex } from '../src/places/geo';
import { scrub } from '../src/lib/sentry';
import { clearPlacesRateLimit, PLACES_RATE_PER_MIN } from '../src/routes/places';

/** Two districts (Ballia in UP, Karnal in HR) plus one district with no villages. LGD-shaped rows. */
const rows: LgdRows = {
  states: [
    { state_code: '9', state_name: 'Uttar Pradesh', state_name_local: 'UTTAR PRADESH' },
    { state_code: '6', state_name: 'Haryana', state_name_local: 'हरियाणा' },
  ],
  districts: [
    { district_code: '146', district_name: 'Ballia', state_code: '9' },
    { district_code: '64', district_name: 'Karnal', state_code: '6' },
    { district_code: '65', district_name: 'Empty', state_code: '6' },
  ],
  subdistricts: [
    { subdistrict_code: '801', subdistrict_name: 'Ballia', district_code: '146' },
    { subdistrict_code: '802', subdistrict_name: 'Rasra', district_code: '146' },
    { subdistrict_code: '501', subdistrict_name: 'Gharaunda', district_code: '64' },
  ],
  villages: [
    { village_code: '1001', village_name: 'Haldi', village_name_local: 'हल्दी', village_status: 'Inhabitant', district_code: '146', subdistrict_code: '801' },
    { village_code: '1002', village_name: 'Bairia', village_name_local: 'बैरिया', village_status: 'Inhabitant', district_code: '146', subdistrict_code: '801' },
    { village_code: '1003', village_name: 'Nagra', village_name_local: 'नगरा', village_status: 'Inhabitant', district_code: '146', subdistrict_code: '802' },
    { village_code: '1004', village_name: 'Ujad', village_name_local: '', village_status: 'Un-Inhabitant', district_code: '146', subdistrict_code: '802' },
    { village_code: '2001', village_name: 'Gharaunda', village_name_local: 'घरौंडा', village_status: 'Inhabitant', district_code: '64', subdistrict_code: '501' },
    { village_code: '2002', village_name: '  ', village_name_local: '', village_status: 'Inhabitant', district_code: '64', subdistrict_code: '501' },
  ],
  pins: [
    { village_code: '1001', pincode: '277001' },
    { village_code: '1002', pincode: '277201' },
    { village_code: '1002', pincode: '277001' },
    { village_code: '1003', pincode: '221711' },
    { village_code: '2001', pincode: '132114' },
  ],
};

const content = data.districts as unknown as ContentDistrict[];
const built = () => buildPlaces(rows, 'lgd-2026-12-08', content, '2026-12-14T00:00:00Z');

function memoryKv(entries: [string, string][]): KVNamespace {
  const store = new Map(entries);
  const kv = {
    get: async (k: string, type?: string) => {
      const v = store.get(k);
      if (v === undefined) return null;
      return type === 'json' ? JSON.parse(v) : v;
    },
  };
  // The test double implements only what the code under test calls.
  return kv as unknown as KVNamespace;
}

const env = (entries = built().entries) => ({ KV: memoryKv(entries), FIREBASE_PROJECT_ID: 'demo' }) as unknown as Env;

async function get(path: string, e: Env = env(), headers: Record<string, string> = {}) {
  const res = await createApp().request(path, { headers }, e);
  return { status: res.status, headers: res.headers, body: res.status === 304 ? null : ((await res.json()) as unknown) };
}

beforeEach(() => {
  clearPlacesMemo();
  clearPlacesRateLimit();
});

describe('D2 places build', () => {
  it('keeps inhabited, named villages; joins PINs, Hindi names, content regions; meta last', () => {
    const b = built();
    expect(b.meta.counts).toEqual({ states: 2, districts: 3, subDistricts: 3, villages: 4, pins: 3 });
    expect(b.entries.at(-1)![0]).toBe(PLACES_META_KEY);
    const header = JSON.parse(b.entries.find(([k]) => k === 'places:v1:state:9')![1]) as PlacesStateHeader;
    expect(header.state).toEqual({ lgd: '9', code: 'UP', name: { en: 'Uttar Pradesh', hi: 'उत्तर प्रदेश' } });
    expect(header.districts[0]).toMatchObject({ lgd: '146', name: { en: 'Ballia', hi: 'बलिया' }, agroRegionId: 'middle-gangetic-up' });
    const part = b.entries.find(([k]) => k === placesPartKey('9', 0))![1];
    // Sorted by name; the lowest PIN wins for a village with two.
    expect(sliceDistrict(part, '146')).toEqual([
      ['1002', 'Bairia', 'बैरिया', '801', '277001'],
      ['1001', 'Haldi', 'हल्दी', '801', '277001'],
      ['1003', 'Nagra', 'नगरा', '802', '221711'],
    ]);
    expect(findPin(b.entries.find(([k]) => k === 'places:v1:pins')![1], '132114')).toEqual(['6', '64']);
    expect(b.warnings.join('\n')).toMatch(/1 villages skipped/);
    expect(b.warnings.join('\n')).toMatch(/mh-nagpur matched no LGD district/);
  });

  it('splits a big state into parts of whole districts under the part size', () => {
    const many: LgdRows = {
      ...rows,
      districts: Array.from({ length: 6 }, (_, i) => ({ district_code: String(300 + i), district_name: `D${i}`, state_code: '9' })),
      villages: Array.from({ length: 6 * 9000 }, (_, i) => ({
        village_code: String(100000 + i),
        village_name: `Village number ${i}`,
        village_name_local: 'गाँव',
        village_status: 'Inhabitant',
        district_code: String(300 + (i % 6)),
        subdistrict_code: '1',
      })),
    };
    const b = buildPlaces(many, 'v', [], 'now');
    const parts = b.entries.filter(([k]) => k.startsWith('places:v1:vil:9:'));
    expect(parts.length).toBeGreaterThan(1);
    for (const [, v] of parts) expect(new TextEncoder().encode(v).length).toBeLessThanOrEqual(PART_BYTES);
    const header = JSON.parse(b.entries.find(([k]) => k === 'places:v1:state:9')![1]) as PlacesStateHeader;
    for (const d of header.districts) {
      expect(sliceDistrict(parts[header.parts[d.lgd]!]![1], d.lgd)).toHaveLength(9000);
    }
  });

  it('the line helpers find the first, a middle and the last line, and miss cleanly', () => {
    const text = '1\t[]\n12\t[["5","A","","1",null]]\n123\t[]';
    expect(sliceDistrict(text, '1')).toEqual([]);
    expect(sliceDistrict(text, '12')).toHaveLength(1);
    expect(sliceDistrict(text, '123')).toEqual([]);
    expect(sliceDistrict(text, '2')).toBeNull();
    expect(findPin('110001,7,1\n277001,9,146', '277001')).toEqual(['9', '146']);
    expect(findPin('110001,7,1\n277001,9,146', '110001')).toEqual(['7', '1']);
    expect(findPin('110001,7,1', '277000')).toBeNull();
  });
});

describe('D2 /v1/places routes', () => {
  it('states, districts, sub-districts and villages match the shared schemas', async () => {
    const s = await get('/v1/places/states');
    expect(s.status).toBe(200);
    expect(placesStatesRes.parse(s.body).states.map((x) => x.code)).toEqual(['HR', 'UP']);
    const d = await get('/v1/places/districts?state=6');
    expect(placesDistrictsRes.parse(d.body).districts.map((x) => x.name.en)).toEqual(['Karnal', 'Empty']);
    const sub = await get('/v1/places/subdistricts?district=146');
    expect(placesSubDistrictsRes.parse(sub.body).subDistricts.map((x) => x[2])).toEqual(['Ballia', 'Rasra']);
    const v = await get('/v1/places/villages?district=146');
    const vil = placesVillagesRes.parse(v.body);
    expect([vil.stateLgd, vil.districtLgd, vil.villages.map((x) => x[1])]).toEqual(['9', '146', ['Bairia', 'Haldi', 'Nagra']]);
    const empty = await get('/v1/places/villages?district=65');
    expect(placesVillagesRes.parse(empty.body).villages).toEqual([]);
  });

  it('PIN 277001 → Ballia and its villages with that PIN', async () => {
    const r = await get('/v1/places/pin/277001');
    expect(r.status).toBe(200);
    const pin = placesPinRes.parse(r.body);
    expect([pin.stateLgd, pin.districtLgd, pin.villages.map((v) => v[1])]).toEqual(['9', '146', ['Bairia', 'Haldi']]);
    expect((await get('/v1/places/pin/999999')).status).toBe(404);
    expect((await get('/v1/places/pin/12ab')).status).toBe(400);
  });

  it('ETag is the data version; a matching If-None-Match gets 304; cacheable for a day', async () => {
    const r = await get('/v1/places/states');
    expect(r.headers.get('etag')).toBe('"lgd-2026-12-08"');
    expect(r.headers.get('cache-control')).toBe('public, max-age=86400');
    const again = await get('/v1/places/villages?district=146', env(), { 'if-none-match': 'W/"lgd-2026-12-08"' });
    expect(again.status).toBe(304);
  });

  it('bad or unknown codes, and no data loaded yet', async () => {
    expect((await get('/v1/places/districts?state=UP')).status).toBe(400);
    expect((await get('/v1/places/districts?state=99')).status).toBe(404);
    expect((await get('/v1/places/villages?district=7777')).status).toBe(404);
    expect((await get('/v1/places/villages')).status).toBe(400);
    const none = await get('/v1/places/states', env([]));
    expect([none.status, (none.body as { error: { code: string } }).error.code]).toEqual([503, 'places_unavailable']);
  });

  it(`rate limit: ${PLACES_RATE_PER_MIN} requests a minute per IP, then 429`, async () => {
    const e = env();
    const ip = { 'cf-connecting-ip': '203.0.113.9' };
    for (let i = 0; i < PLACES_RATE_PER_MIN; i++) expect((await get('/v1/places/states', e, ip)).status).toBe(200);
    expect((await get('/v1/places/states', e, ip)).status).toBe(429);
    expect((await get('/v1/places/states', e, { 'cf-connecting-ip': '203.0.113.10' })).status).toBe(200);
  });
});

describe('D3 /v1/places/nearest (GPS → village)', () => {
  // Square outlines: Ballia 84.0–84.5 E × 25.6–26.0 N (with a hole), Karnal 76.8–77.2 × 29.5–29.9.
  const sq = (a: number, b: number, c: number, d: number) => [a, b, c, b, c, d, a, d, a, b];
  const polyUP: DistrictPolygons = { stateLgd: '9', bbox: [84, 25.6, 84.5, 26], districts: [{ lgd: '146', bbox: [84, 25.6, 84.5, 26], rings: [sq(84, 25.6, 84.5, 26), sq(84.4, 25.9, 84.45, 25.95)] }] };
  const polyHR: DistrictPolygons = { stateLgd: '6', bbox: [76.8, 29.5, 77.2, 29.9], districts: [{ lgd: '64', bbox: [76.8, 29.5, 77.2, 29.9], rings: [sq(76.8, 29.5, 77.2, 29.9)] }] };
  const index: PolygonIndex = [
    { stateLgd: '9', bbox: polyUP.bbox },
    { stateLgd: '6', bbox: polyHR.bbox },
  ];
  const d3 = () =>
    env([
      ...built().entries,
      [PLACES_POLY_INDEX_KEY, JSON.stringify(index)],
      [placesPolyKey('9'), JSON.stringify(polyUP)],
      [placesPolyKey('6'), JSON.stringify(polyHR)],
      [placesGeoKey('146'), geoLines([['1001', 25.76, 84.15], ['1002', 25.82, 84.3], ['1003', 25.7, 84.02], ['9999', 25.761, 84.151]])],
      [placesGeoKey('64'), geoLines([['2001', 29.69, 76.97]])],
    ]);

  it.each([
    ['in Ballia near Haldi', 25.7612, 84.1499, '146', 'Haldi'],
    ['in Ballia near Bairia', 25.83, 84.31, '146', 'Bairia'],
    ['in Ballia near Nagra', 25.71, 84.03, '146', 'Nagra'],
    ['in Karnal', 29.7, 76.95, '64', 'Gharaunda'],
    ['in Karnal, far corner', 29.51, 77.19, '64', 'Gharaunda'],
  ])('%s → the right district and nearest village first', async (_label, lat, lng, district, first) => {
    const r = await get(`/v1/places/nearest?lat=${lat}&lng=${lng}`, d3());
    expect(r.status).toBe(200);
    const body = placesNearestRes.parse(r.body);
    expect(body.districtLgd).toBe(district);
    expect(body.villages[0]!.name).toBe(first);
  });

  it('villages without an LGD row are left out; distances in km, nearest first; sub-district of the nearest', async () => {
    const r = placesNearestRes.parse((await get('/v1/places/nearest?lat=25.7612&lng=84.1499', d3())).body);
    expect(r.villages.map((v) => v.lgd)).toEqual(['1001', '1003', '1002']);
    expect(r.villages[0]!.distanceKm).toBeLessThan(0.5);
    expect(r.subDistrictLgd).toBe('801');
  });

  it('a hole, a point outside our outlines, outside India, and bad input', async () => {
    expect((await get('/v1/places/nearest?lat=25.92&lng=84.42', d3())).status).toBe(404);
    expect((await get('/v1/places/nearest?lat=19.07&lng=72.87', d3())).status).toBe(404);
    expect((await get('/v1/places/nearest?lat=51.5&lng=-0.12', d3())).status).toBe(400);
    expect((await get('/v1/places/nearest?lat=abc&lng=84', d3())).status).toBe(400);
    clearPlacesMemo();
    expect((await get('/v1/places/nearest?lat=25.76&lng=84.15')).status).toBe(503);
  });

  it('never logs the point; the Sentry scrubber removes coordinates', async () => {
    const spies = (['log', 'info', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    await get('/v1/places/nearest?lat=25.761234&lng=84.149912', d3());
    await get('/v1/places/nearest?lat=19.071234&lng=72.871234', d3());
    for (const s of spies) {
      expect(JSON.stringify(s.mock.calls)).not.toMatch(/25\.76|84\.14|19\.07|72\.87/);
      s.mockRestore();
    }
    expect(scrub('nearest failed at 25.761234,84.149912')).not.toMatch(/25\.76|84\.14/);
  });

  it('round3 and point-in-ring basics', () => {
    expect(round3(25.76149)).toBe(25.761);
    expect(inRings([sq(0, 0, 1, 1)], 0.5, 0.5)).toBe(true);
    expect(inRings([sq(0, 0, 1, 1), sq(0.2, 0.2, 0.8, 0.8)], 0.5, 0.5)).toBe(false);
    expect(nearestVillages('a,0,0\nb,0,1\nbad', 0, 0.9, 5).map((x) => x.lgd)).toEqual(['b', 'a']);
  });
});

describe('D8 /v1/places/locate (where the map flies)', () => {
  const ballia: [number, number, number, number] = [84, 25.6, 84.5, 26];
  // OSM matched Haldi (1001) and Nagra (1003); Bairia (1002) and Ujad (1004) have no point.
  const matched = new Map<string, [number, number]>([
    ['1001', [25.76, 84.15]],
    ['1003', [25.7, 84.02]],
  ]);
  const subOf = new Map([['1001', '801'], ['1002', '801'], ['1003', '802'], ['1004', '802']]);
  const geo146 = [geoLines([...matched].map(([l, [a, b]]) => [l, a, b])), locLines(ballia, subOf, matched, ['801', '802', '803'])].join('\n');
  const polyHR: DistrictPolygons = { stateLgd: '6', bbox: [76.8, 29.5, 77.2, 29.9], districts: [{ lgd: '64', bbox: [76.8, 29.5, 77.2, 29.9], rings: [] }] };

  let reads = 0;
  const d8 = () => {
    const kv = memoryKv([
      ...built().entries,
      [placesGeoKey('146'), geo146],
      [placesGeoKey('64'), geoLines([['2001', 29.69, 76.97]]) + '\n' + locLines([76.8, 29.5, 77.2, 29.9], new Map([['2001', '501']]), new Map([['2001', [29.69, 76.97]]]), ['501'])],
      [PLACES_POLY_INDEX_KEY, JSON.stringify([{ stateLgd: '9', bbox: ballia }, { stateLgd: '6', bbox: polyHR.bbox }])],
      [placesPolyKey('6'), JSON.stringify(polyHR)],
    ]);
    const get0 = kv.get.bind(kv);
    (kv as { get: unknown }).get = (k: string, t?: string) => {
      reads += 1;
      return get0(k, t as 'text');
    };
    return { KV: kv, FIREBASE_PROJECT_ID: 'demo' } as unknown as Env;
  };
  const locate = async (q: string, e = d8()) => {
    const r = await get(`/v1/places/locate?${q}`, e);
    return { status: r.status, body: r.status === 200 ? placesLocateRes.parse(r.body) : null };
  };

  it('a village with an OSM point flies there, exact, at village zoom', async () => {
    expect((await locate('kind=village&lgd=1001&district=146&sub=801')).body).toEqual({ lat: 25.76, lng: 84.15, approx: false, zoom: 15 });
  });

  it('every village of the fixture district gets a position, exact or approx', async () => {
    const { villages } = placesVillagesRes.parse((await get('/v1/places/villages?district=146')).body);
    expect(villages.length).toBeGreaterThan(1);
    const e = d8();
    for (const v of villages) {
      const r = await locate(`kind=village&lgd=${v[0]}&district=146&sub=${v[3]}`, e);
      expect(r.status).toBe(200);
      expect(r.body!.approx).toBe(!matched.has(v[0]));
    }
    // Bairia shares sub-district 801 with Haldi only: its stand-in is Haldi's point, at sub-district zoom.
    expect((await locate('kind=village&lgd=1002&district=146&sub=801', e)).body).toEqual({ lat: 25.76, lng: 84.15, approx: true, zoom: 12 });
  });

  it('sub-district, district and state', async () => {
    const e = d8();
    expect((await locate('kind=subdistrict&lgd=802&district=146', e)).body).toEqual({ lat: 25.7, lng: 84.02, approx: false, zoom: 12 });
    // A sub-district with no matched village stands in with the district centre.
    expect((await locate('kind=subdistrict&lgd=803&district=146', e)).body).toEqual({ lat: 25.8, lng: 84.25, approx: true, zoom: 12 });
    expect((await locate('kind=district&lgd=146', e)).body).toEqual({ lat: 25.8, lng: 84.25, bbox: ballia, approx: false, zoom: 11 });
    expect((await locate('kind=state&lgd=6', e)).body).toEqual({ lat: 29.7, lng: 77, bbox: [76.8, 29.5, 77.2, 29.9], approx: false, zoom: 7 });
  });

  it('no geo text: the district centre from the state outlines; unknown places 404; bad input 400', async () => {
    const e = d8();
    expect((await locate('kind=district&lgd=64&state=6', e)).body!.zoom).toBe(11);
    expect((await locate('kind=village&lgd=7777&district=65&state=6', e)).status).toBe(404);
    expect((await locate('kind=state&lgd=99', e)).status).toBe(404);
    expect((await locate('kind=village&lgd=1001', e)).status).toBe(400);
    expect((await locate('kind=farm&lgd=1001&district=146', e)).status).toBe(400);
  });

  it('one KV read per call once the data version is in memory', async () => {
    const e = d8();
    await locate('kind=district&lgd=146', e);
    reads = 0;
    await locate('kind=district&lgd=64', e);
    expect(reads).toBe(1);
    reads = 0;
    await locate('kind=village&lgd=1003&district=146&sub=802', e);
    expect(reads).toBe(0);
  });

  it('never logs a position; nearest still skips the D8 lines', async () => {
    const spies = (['log', 'info', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    await locate('kind=village&lgd=1001&district=146&sub=801');
    await locate('kind=village&lgd=7777&district=65');
    for (const sp of spies) {
      expect(JSON.stringify(sp.mock.calls)).not.toMatch(/25\.76|84\.15|84\.25/);
      sp.mockRestore();
    }
    expect(nearestVillages(geo146, 25.8, 84.25, 10).map((n) => n.lgd).sort()).toEqual(['1001', '1003']);
  });
});

