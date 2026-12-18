/**
 * B8 on the Firebase emulators (`pnpm test:rules`). AC: a seeded heavy-rain forecast creates one
 * event per threat per cell listing the affected farmers; approving it delivers a push and an
 * `alerts` doc; runs stay within 50 subrequests. Google's token and FCM endpoints are intercepted.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { latLngToCell } from 'h3-js';
import { Firestore, setCustomClaims, type FirebaseConfig } from '@anvaddya/server';
import * as data from '@anvaddya/content';
import { createApp } from '../src/app';
import { buildBundle, CONTENT_BUNDLE_KEY, type ContentFiles } from '../src/content/bundle';
import type { Env } from '../src/env';
import { ACTIVE_CELLS_KEY, runWeatherScan } from '../src/jobs/weatherScan';
import { runAlertSender } from '../src/jobs/alertSender';
import { istToday } from '../src/jobs/mandiImport';

type NodeProcess = { env: Record<string, string | undefined> };
const proc = (globalThis as unknown as { process: NodeProcess }).process;
const AUTH = proc.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const FIRESTORE = proc.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const PROJECT = proc.env.GCLOUD_PROJECT ?? 'demo-anvaddya-rules';
const cfg: FirebaseConfig = {
  projectId: PROJECT,
  authEmulatorHost: AUTH,
  firestoreEmulatorHost: FIRESTORE,
};
const fs = new Firestore(cfg);
const kv = new Map<string, string>();
const d1: unknown[][] = [];

// A throwaway key so the real FCM path (JWT → OAuth token → FCM v1) runs against intercepted endpoints.
let privatePem = '';
async function makeKey(): Promise<string> {
  const k = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', k.privateKey));
  const b64 = btoa(String.fromCharCode(...der)).replace(/(.{64})/g, '$1\n');
  return `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----\n`;
}

function env(): Env {
  return {
    // Test doubles implement only what the code under test calls.
    KV: {
      get: async (k: string) => kv.get(k) ?? null,
      put: async (k: string, v: string) => void kv.set(k, v),
      delete: async (k: string) => void kv.delete(k),
    } as unknown as KVNamespace,
    DB: {
      prepare: () => {
        // `first` and `meta` answer the D1 write budget (P0): nothing written today.
        const s = {
          bind: (...a: unknown[]) => ({
            ...s,
            args: a,
            run: async () => (d1.push(a), { meta: {} }),
            first: async () => null,
          }),
        };
        return s;
      },
      batch: async (stmts: { args: unknown[] }[]) => stmts.map((s) => (d1.push(s.args), { meta: {} })),
    } as unknown as D1Database,
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_AUTH_EMULATOR_HOST: AUTH,
    FIRESTORE_EMULATOR_HOST: FIRESTORE,
    FIREBASE_CLIENT_EMAIL: 'test@demo.iam.gserviceaccount.com',
    FIREBASE_PRIVATE_KEY: privatePem,
    MET_USER_AGENT: 'AnvaddyaTest/1.0',
  };
}

/** Counts every outgoing request (the Worker's subrequests) and stands in for Google and FCM. */
const realFetch = globalThis.fetch;
let requests = 0;
const pushes: { token: string; title: string; body: string; data: Record<string, string> }[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  requests++;
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith('https://oauth2.googleapis.com/token'))
    return new Response(JSON.stringify({ access_token: 'ya29.test', expires_in: 3600 }), {
      status: 200,
    });
  if (url.startsWith('https://fcm.googleapis.com/')) {
    pushes.push(
      (
        JSON.parse(String(init?.body)) as {
          message: (typeof pushes)[number] & { notification: { title: string; body: string } };
        }
      ).message as never,
    );
    return new Response('{"name":"projects/x/messages/1"}', { status: 200 });
  }
  return realFetch(input, init);
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const TODAY = istToday();
const addDays = (d: string, n: number) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** MET stand-in: 70 mm on day +1, dry otherwise; 9 days. */
let metCalls = 0;
const met = (async () => {
  metCalls++;
  const timeseries = Array.from({ length: 9 }, (_, i) => ({
    time: `${addDays(TODAY, i)}T06:00:00Z`,
    data: {
      instant: { details: { air_temperature: 24, wind_speed: 3 } },
      next_6_hours: {
        summary: { symbol_code: i === 1 ? 'heavyrain' : 'cloudy' },
        details: { precipitation_amount: i === 1 ? 70 : 0.4 },
      },
    },
  }));
  return new Response(JSON.stringify({ properties: { timeseries } }), {
    status: 200,
    headers: {
      expires: new Date(Date.now() + 3600_000).toUTCString(),
      'last-modified': new Date().toUTCString(),
    },
  });
}) as unknown as typeof fetch;

const idt = `http://${AUTH}/identitytoolkit.googleapis.com/v1`;
async function signIn(
  email: string,
  claims: Record<string, unknown>,
): Promise<{ token: string; uid: string }> {
  const idToken = JSON.stringify({ sub: `g-${email}`, email, email_verified: true });
  const res = await fetch(`${idt}/accounts:signInWithIdp?key=demo-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      requestUri: 'http://localhost',
      postBody: `providerId=google.com&id_token=${encodeURIComponent(idToken)}`,
      returnSecureToken: true,
    }),
  });
  const b = (await res.json()) as { localId: string; refreshToken: string };
  await setCustomClaims(cfg, b.localId, claims as Parameters<typeof setCustomClaims>[2]);
  const r = await fetch(`http://${AUTH}/securetoken.googleapis.com/v1/token?key=demo-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: b.refreshToken }),
  });
  return { token: ((await r.json()) as { id_token: string }).id_token, uid: b.localId };
}

const CELL = latLngToCell(25.7581, 84.1498, 7);
const OTHER_CELL = latLngToCell(29.69, 76.99, 7);
const F1 = 'f_risk_test_0000001';
const F2 = 'f_risk_test_0000002';
const F3 = 'f_risk_test_0000003';
let staff = '';
let farmer = { token: '', uid: '' };

beforeAll(async () => {
  privatePem = await makeKey();
  await fetch(`http://${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {
    method: 'DELETE',
  });
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  kv.set(
    CONTENT_BUNDLE_KEY,
    (
      await buildBundle(
        structuredClone({ ...data }) as unknown as ContentFiles,
        new Date('2026-12-12T00:00:00Z'),
      )
    ).json,
  );
  const now = new Date();
  for (const [f, lang, channels, cell] of [
    [F1, 'en', ['app'], CELL],
    [F2, 'hi', ['app', 'voice'], CELL],
    [F3, 'hi', ['app'], OTHER_CELL],
  ] as const) {
    await fs.set(`farmers/${f}`, {
      language: lang,
      channels: [...channels],
      name: 'Test',
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
    await fs.set(`farmers/${f}/plots/p1`, { name: 'Field 1', h3Cell: cell, areaAcres: 1 });
  }
  // F1 grows wheat in its vegetative stage (the heavy-rain playbook covers it).
  await fs.set(`farmers/${F1}/cropPlans/cp1`, {
    plotId: 'p1',
    cropId: 'wheat',
    variantId: 'wheat-up-east-rabi',
    sowDate: addDays(TODAY, -30),
    status: 'active',
  });
  staff = (await signIn('risk-staff@example.test', { role: 'zone_manager', zones: ['z-ballia'] }))
    .token;
  farmer = await signIn('risk-farmer@example.test', { role: 'farmer', farmerId: F1 });
  await fs.set(`users/${farmer.uid}`, {
    role: 'farmer',
    farmerId: F1,
    displayName: 'T',
    providers: ['google'],
    createdAt: now,
    updatedAt: now,
    schemaVersion: 1,
  });
});

describe('B8 weather scan → risk event → approval → alerts', () => {
  it('the app registers its push token (newest 3 kept)', async () => {
    const call = (token: string) =>
      createApp().request(
        '/v1/auth/push-token',
        {
          method: 'POST',
          headers: { authorization: `Bearer ${farmer.token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ token }),
        },
        env(),
      );
    for (const t of [
      'tok-a-0000000000000000000',
      'tok-b-0000000000000000000',
      'tok-c-0000000000000000000',
      'tok-d-0000000000000000000',
      'tok-b-0000000000000000000',
    ])
      expect((await call(t)).status).toBe(200);
    expect((await fs.get<{ fcmTokens: string[] }>(`users/${farmer.uid}`))!.data.fcmTokens).toEqual([
      'tok-c-0000000000000000000',
      'tok-d-0000000000000000000',
      'tok-b-0000000000000000000',
    ]);
    expect((await call('short')).status).toBe(400);
  });

  it('a heavy-rain forecast makes one event per threat per cell, listing the farmers in it, within 50 subrequests', async () => {
    requests = 0;
    metCalls = 0;
    const r = await runWeatherScan(env(), { fetchImpl: met });
    expect(JSON.parse(kv.get(ACTIVE_CELLS_KEY)!).map((c: { cell: string }) => c.cell)).toEqual(
      [CELL, OTHER_CELL].sort(),
    );
    expect(r).toMatchObject({ scanned: 2, failed: 0 });
    expect(requests + metCalls).toBeLessThanOrEqual(50);

    const events = await fs.query<{
      threat: string;
      cells: string[];
      affectedFarmerIds: string[];
      severity: number;
      from: string;
      to: string;
      status: string;
      draft: { title: { en: string }; steps: unknown[] };
    }>('riskEvents');
    const here = events.filter((e) => e.data.cells.includes(CELL));
    expect(here.map((e) => e.data.threat)).toEqual(['heavy_rain']);
    expect(here[0]!.data).toMatchObject({
      affectedFarmerIds: [F1, F2],
      from: addDays(TODAY, 1),
      to: addDays(TODAY, 1),
      status: 'draft',
      severity: 2,
    });
    expect(here[0]!.data.draft.title.en).toBe('Heavy rain expected');
    expect(here[0]!.data.draft.steps.length).toBeGreaterThan(0);
    // The other cell is flagged too, as its own event with its own farmer.
    expect(
      events.filter((e) => e.data.cells.includes(OTHER_CELL)).map((e) => e.data.affectedFarmerIds),
    ).toEqual([[F3]]);
    // weatherCells written; D1 keeps today's forecast per cell.
    expect(
      (await fs.get<{ days: unknown[]; flags: unknown[] }>(`weatherCells/${CELL}`))!.data.flags,
    ).toHaveLength(1);
    expect(d1.some((row) => row[0] === CELL && row[1] === TODAY)).toBe(true);

    // A second run: forecasts not expired → no MET calls; a forced refetch merges into the same draft.
    metCalls = 0;
    expect(await runWeatherScan(env(), { fetchImpl: met })).toMatchObject({
      scanned: 0,
      skipped: 2,
    });
    expect(metCalls).toBe(0);
    for (const k of [...kv.keys()]) if (k.startsWith('weather:meta:')) kv.delete(k);
    await runWeatherScan(env(), { fetchImpl: met });
    expect((await fs.query('riskEvents')).length).toBe(2);
  });

  it('only staff approve; approving delivers the alert doc and a push, within 50 subrequests', async () => {
    const [ev] = (await fs.query<{ cells: string[] }>('riskEvents')).filter((e) =>
      e.data.cells.includes(CELL),
    );
    const approve = (tok: string, body: unknown = {}) =>
      createApp().request(
        `/v1/risk/${ev!.id}/approve`,
        {
          method: 'POST',
          headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
        env(),
      );
    expect((await approve(farmer.token)).status).toBe(403);

    requests = 0;
    pushes.length = 0;
    const res = await approve(staff);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ev!.id, status: 'sent', alerts: 2, pushes: 3 });
    expect(requests).toBeLessThanOrEqual(50);

    const a1 = (await fs.get<Record<string, unknown>>(`farmers/${F1}/alerts/${ev!.id}`))!.data;
    expect(a1).toMatchObject({
      kind: 'risk',
      riskEventId: ev!.id,
      threat: 'heavy_rain',
      sentVia: ['app'],
      title: { en: 'Heavy rain expected' },
    });
    expect(a1.needsCall).toBeUndefined();
    // F2 asked for voice calls; WhatsApp templates are off, so the team calls.
    expect(
      (await fs.get<Record<string, unknown>>(`farmers/${F2}/alerts/${ev!.id}`))!.data.needsCall,
    ).toBe(true);
    // Pushes to F1's three tokens, in English.
    expect(pushes.map((p) => p.token).sort()).toEqual([
      'tok-b-0000000000000000000',
      'tok-c-0000000000000000000',
      'tok-d-0000000000000000000',
    ]);
    expect(pushes[0]).toMatchObject({
      notification: { title: 'Heavy rain expected' },
      data: { kind: 'risk', riskEventId: ev!.id },
    });
    expect((await fs.get<{ status: string }>(`riskEvents/${ev!.id}`))!.data.status).toBe('sent');
    expect(d1.some((row) => row[2] === 'risk_approve')).toBe(true);

    // Sent once only: a second approval is refused and the sender finds nothing.
    expect((await approve(staff)).status).toBe(409);
    expect(await runAlertSender(env())).toEqual([]);
  });

  it('a false alarm closes the draft without alerts, and the cell is not re-drafted while it is open', async () => {
    const [ev] = (await fs.query<{ cells: string[] }>('riskEvents')).filter((e) =>
      e.data.cells.includes(OTHER_CELL),
    );
    const res = await createApp().request(
      `/v1/risk/${ev!.id}/approve`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${staff}`, 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'false_alarm' }),
      },
      env(),
    );
    expect(await res.json()).toMatchObject({ status: 'false_alarm', alerts: 0 });
    expect(await fs.get(`farmers/${F3}/alerts/${ev!.id}`)).toBeNull();
    for (const k of [...kv.keys()]) if (k.startsWith('weather:meta:')) kv.delete(k);
    await runWeatherScan(env(), { fetchImpl: met });
    expect((await fs.query('riskEvents')).length).toBe(2);
  });
});
