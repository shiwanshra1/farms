import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { latLngToCell } from 'h3-js';
import * as data from '@anvaddya/content';
import { JWKS_CACHE_KEY } from '@anvaddya/server';
import { weatherCellRes } from '@anvaddya/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { buildBundle, CONTENT_BUNDLE_KEY, type ContentFiles } from '../src/content/bundle';
import { ACTIVE_CELLS_KEY } from '../src/jobs/weatherScan';
import { WEATHER_FETCH_DAILY } from '../src/routes/risk';

const PROJECT = 'demo-anvaddya-test';
const CELL = latLngToCell(25.76, 84.15, 7);
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: JWK;
let bundleJson: string;

beforeAll(async () => {
  keys = await generateKeyPair('RS256', { extractable: true });
  jwk = { ...(await exportJWK(keys.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  bundleJson = (await buildBundle(structuredClone({ ...data }) as unknown as ContentFiles, new Date('2026-12-12T10:00:00Z'))).json;
});
afterEach(() => vi.unstubAllGlobals());

async function auth() {
  const now = Math.floor(Date.now() / 1000);
  const tok = await new SignJWT({})
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(`https://securetoken.google.com/${PROJECT}`)
    .setAudience(PROJECT)
    .setSubject('u-1')
    .setIssuedAt(now - 10)
    .setExpirationTime(now + 3600)
    .sign(keys.privateKey);
  return { headers: { authorization: `Bearer ${tok}` } };
}

const kv = (env: Env) => (env.KV as unknown as { store: Map<string, string> }).store;

function makeEnv() {
  const store = new Map<string, string>([
    [JWKS_CACHE_KEY, JSON.stringify({ keys: [jwk] })],
    [CONTENT_BUNDLE_KEY, bundleJson],
  ]);
  const KV = { store, get: async (k: string) => store.get(k) ?? null, put: async (k: string, v: string) => void store.set(k, v) };
  return { KV: KV as unknown as KVNamespace, DB: {} as D1Database, FIREBASE_PROJECT_ID: PROJECT, FIRESTORE_EMULATOR_HOST: '127.0.0.1:65534' } satisfies Env;
}

/** Firestore emulator + MET Norway stand-in: the cell doc is missing until written. */
function fakeNet() {
  const docs = new Map<string, unknown>();
  const met: string[] = [];
  const t = new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 13) + ':00:00Z';
  vi.stubGlobal('fetch', (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('https://api.met.no/')) {
      met.push(url);
      const entry = { time: t, data: { instant: { details: { air_temperature: 20, wind_speed: 3 } }, next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 80 } } } };
      return new Response(JSON.stringify({ properties: { timeseries: [entry] } }), { headers: { expires: new Date(Date.now() + 3600_000).toUTCString() } });
    }
    const docPath = url.split('/documents/')[1]!.split('?')[0]!;
    if (init?.method === 'PATCH') {
      docs.set(docPath, JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ name: `projects/${PROJECT}/databases/(default)/documents/${docPath}` }));
    }
    const doc = docs.get(docPath);
    return doc ? new Response(JSON.stringify({ name: `projects/${PROJECT}/databases/(default)/documents/${docPath}`, ...(doc as object) })) : new Response('{}', { status: 404 });
  }) as typeof fetch);
  return { docs, met };
}

describe('GET /v1/weather/:cell (A20)', () => {
  const app = createApp();

  it('needs sign-in and a resolution-7 cell', async () => {
    const env = makeEnv();
    expect((await app.request(`/v1/weather/${CELL}`, {}, env)).status).toBe(401);
    expect((await app.request('/v1/weather/not-a-cell', await auth(), env)).status).toBe(400);
    expect((await app.request(`/v1/weather/${latLngToCell(25.76, 84.15, 5)}`, await auth(), env)).status).toBe(400);
  });

  it('fetches a never-scanned cell once, stores it, adds it to the scan list, then serves the stored doc', async () => {
    const env = makeEnv();
    const net = fakeNet();
    const res = await app.request(`/v1/weather/${CELL}`, await auth(), env);
    expect(res.status).toBe(200);
    const body = weatherCellRes.parse(await res.json());
    expect(body.cell).toBe(CELL);
    expect(body.days[0]).toMatchObject({ rainMm: 80 });
    expect(net.met).toHaveLength(1);
    expect(net.docs.has(`weatherCells/${CELL}`)).toBe(true);
    expect(JSON.parse(kv(env).get(ACTIVE_CELLS_KEY)!)).toEqual([expect.objectContaining({ cell: CELL })]);
    // Second call: answered from Firestore, no new MET request.
    expect((await app.request(`/v1/weather/${CELL}`, await auth(), env)).status).toBe(200);
    expect(net.met).toHaveLength(1);
  });

  it(`stops after ${WEATHER_FETCH_DAILY} fetches a day per farmer`, async () => {
    const env = makeEnv();
    fakeNet();
    for (const [k] of kv(env)) if (k.startsWith('weather:fetch:')) kv(env).delete(k);
    const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    kv(env).set(`weather:fetch:u-1:${today}`, String(WEATHER_FETCH_DAILY));
    expect((await app.request(`/v1/weather/${CELL}`, await auth(), env)).status).toBe(429);
  });
});
