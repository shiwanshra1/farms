import { beforeEach, describe, expect, it } from 'vitest';
import * as data from '@anvaddya/content';
import { placesDistrictsRes, placesPinRes, placesStatesRes, placesSubDistrictsRes, placesVillagesRes } from '@anvaddya/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { buildPlaces, PART_BYTES, type ContentDistrict, type LgdRows } from '../src/places/build';
import { clearPlacesMemo, findPin, PLACES_META_KEY, placesPartKey, sliceDistrict, type PlacesStateHeader } from '../src/places/store';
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
