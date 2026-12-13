/**
 * B10 on the Firebase emulators (`pnpm test:rules`). AC: `home` holds weather, top alert, crop
 * cards and price nudge; 1,000 demo farmers are processed with cursors within free limits
 * (≤ 50 subrequests a run). Also: the rebuild route, the risk-approval patch and the
 * lastActiveAt stamp on sign-in.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { latLngToCell } from 'h3-js';
import { Firestore, setCustomClaims, type FirebaseConfig } from '@anvaddya/server';
import { homeDoc, type HomeDoc } from '@anvaddya/shared';
import * as data from '@anvaddya/content';
import { createApp } from '../src/app';
import { buildBundle, CONTENT_BUNDLE_KEY, type ContentFiles } from '../src/content/bundle';
import type { Env } from '../src/env';
import { BATCHES_PER_RUN, FARMERS_PER_BATCH, HOME_CURSOR_KEY, runHomeBuilder } from '../src/jobs/homeBuilder';
import { istToday } from '../src/jobs/mandiImport';

type NodeProcess = { env: Record<string, string | undefined>; cpuUsage: (prev?: { user: number; system: number }) => { user: number; system: number } };
const proc = (globalThis as unknown as { process: NodeProcess }).process;
const AUTH = proc.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const FIRESTORE = proc.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const PROJECT = proc.env.GCLOUD_PROJECT ?? 'demo-anvaddya-rules';
const cfg: FirebaseConfig = { projectId: PROJECT, authEmulatorHost: AUTH, firestoreEmulatorHost: FIRESTORE };
const fs = new Firestore(cfg);
const kv = new Map<string, string>();
const jobRuns: unknown[][] = [];

const TODAY = istToday();
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** D1 stand-in: the mandi map and two price rows a week apart for wheat in Ballia. */
function d1(): D1Database {
  const rows = (sql: string): unknown[] => {
    if (sql.startsWith('SELECT market FROM mandi_map')) return [{ market: 'Ballia' }];
    if (sql.startsWith('SELECT market, date, modal FROM mandi_prices')) {
      return [
        { market: 'Ballia', date: addDays(TODAY, -1), modal: 2600 },
        { market: 'Ballia', date: addDays(TODAY, -9), modal: 2500 },
      ];
    }
    return [];
  };
  // Test double: implements only what the code under test calls.
  return {
    prepare: (sql: string) => {
      const s = {
        bind: (...a: unknown[]) => ({
          all: async () => ({ results: rows(sql) }),
          run: async () => void (sql.includes('job_runs') && jobRuns.push(a)),
        }),
      };
      return s;
    },
  } as unknown as D1Database;
}

function env(): Env {
  return {
    KV: {
      get: async (k: string) => kv.get(k) ?? null,
      put: async (k: string, v: string) => void kv.set(k, v),
      delete: async (k: string) => void kv.delete(k),
    } as unknown as KVNamespace,
    DB: d1(),
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_AUTH_EMULATOR_HOST: AUTH,
    FIRESTORE_EMULATOR_HOST: FIRESTORE,
  };
}

/** Counts every outgoing request: the Worker's subrequests. */
const realFetch = globalThis.fetch;
let requests = 0;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  requests++;
  return realFetch(input, init);
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const idt = `http://${AUTH}/identitytoolkit.googleapis.com/v1`;
async function signIn(email: string, claims: Record<string, unknown>): Promise<{ token: string; uid: string }> {
  const idToken = JSON.stringify({ sub: `g-${email}`, email, email_verified: true });
  const res = await realFetch(`${idt}/accounts:signInWithIdp?key=demo-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ requestUri: 'http://localhost', postBody: `providerId=google.com&id_token=${encodeURIComponent(idToken)}`, returnSecureToken: true }),
  });
  const b = (await res.json()) as { localId: string; refreshToken: string };
  await setCustomClaims(cfg, b.localId, claims as Parameters<typeof setCustomClaims>[2]);
  const r = await realFetch(`http://${AUTH}/securetoken.googleapis.com/v1/token?key=demo-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: b.refreshToken }),
  });
  return { token: ((await r.json()) as { id_token: string }).id_token, uid: b.localId };
}

const CELL = latLngToCell(25.7581, 84.1498, 7);
const OTHER_CELL = latLngToCell(29.69, 76.99, 7);
const N = 1000;
const INACTIVE = 10;
const fid = (i: number) => `f_home_${String(i).padStart(6, '0')}`;
const F0 = fid(0);
let staff = '';
let farmer = { token: '', uid: '' };

beforeAll(async () => {
  await realFetch(`http://${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await realFetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  kv.set(CONTENT_BUNDLE_KEY, (await buildBundle(structuredClone({ ...data }) as unknown as ContentFiles, new Date('2026-12-12T00:00:00Z'))).json);

  // 1,000 demo farmers: the last INACTIVE were last seen 40 days ago. Each has a plot; even ones
  // grow wheat. Seeded with the same commit the builder uses (≤ 500 writes each).
  const now = new Date();
  const writes: { path: string; data: Record<string, unknown> }[] = [];
  for (let i = 0; i < N; i++) {
    const f = fid(i);
    const seen = i >= N - INACTIVE ? new Date(now.getTime() - 40 * 86_400_000) : new Date(now.getTime() - 86_400_000);
    writes.push({ path: `farmers/${f}`, data: { language: i % 3 ? 'hi' : 'en', channels: ['app'], districtId: 'ballia', lastActiveAt: seen, name: 'Demo', schemaVersion: 1 } });
    writes.push({ path: `farmers/${f}/plots/p1`, data: { name: 'Field 1', h3Cell: i % 4 === 3 ? OTHER_CELL : CELL, districtId: 'ballia', areaAcres: 1 } });
    if (i % 2 === 0) {
      writes.push({ path: `farmers/${f}/cropPlans/cp1`, data: { plotId: 'p1', cropId: 'wheat', variantId: 'wheat-up-east-rabi', sowDate: addDays(TODAY, -30), status: 'active' } });
    }
  }
  for (let i = 0; i < writes.length; i += 500) await fs.commit(writes.slice(i, i + 500));
  // A non-farmer doc sorting just after the last farmer must not be read as one of theirs.
  await fs.set('farmersArchive/x', { note: 'not a farmer' });

  const days = Array.from({ length: 11 }, (_, i) => ({ date: addDays(TODAY, i - 1), tMaxC: 24, tMinC: 9, rainMm: i === 3 ? 70 : 0, windKmh: 8, symbol: 'cloudy' }));
  await fs.set(`weatherCells/${CELL}`, { days, flags: [{ date: addDays(TODAY, 2), threat: 'heavy_rain', severity: 'danger' }] });
  await fs.set(`riskEvents/${CELL}_heavy_rain_${addDays(TODAY, 2)}`, {
    threat: 'heavy_rain',
    cells: [CELL],
    from: addDays(TODAY, 2),
    to: addDays(TODAY, 2),
    severity: 3,
    affectedFarmerIds: [F0],
    draft: { title: { en: 'Heavy rain', hi: 'भारी बारिश' }, steps: [{ en: 'Clear the drains.', hi: 'नालियाँ साफ़ करें।' }] },
    status: 'sent',
  });
  staff = (await signIn('home-staff@example.test', { role: 'zone_manager', zones: ['z-ballia'] })).token;
  farmer = await signIn('home-farmer@example.test', { role: 'farmer', farmerId: F0 });
});

describe('B10 homeBuilder', () => {
  it('processes 1,000 farmers with a cursor, each run within 50 subrequests', async () => {
    const e = env();
    const runs: { requests: number; cpuMs: number; written: number }[] = [];
    let done = false;
    for (let run = 0; run < 20 && !done; run++) {
      requests = 0;
      const cpu = proc.cpuUsage();
      const r = await runHomeBuilder(e, { start: run === 0 });
      const used = proc.cpuUsage(cpu);
      runs.push({ requests, cpuMs: (used.user + used.system) / 1000, written: r.written });
      done = r.done;
      if (!done) expect(kv.get(HOME_CURSOR_KEY)).toBeTruthy();
    }
    expect(done).toBe(true);
    expect(kv.has(HOME_CURSOR_KEY)).toBe(false);
    expect(runs).toHaveLength(Math.ceil((N + 1) / (FARMERS_PER_BATCH * BATCHES_PER_RUN)));
    for (const r of runs) expect(r.requests).toBeLessThanOrEqual(50);
    expect(runs.reduce((n, r) => n + r.written, 0)).toBe(N - INACTIVE);
    // Set HOME_RUNS_OUT to save the measured budget per run (step notes).
    if (proc.env.HOME_RUNS_OUT) (await import('node:fs')).writeFileSync(proc.env.HOME_RUNS_OUT, JSON.stringify(runs));

    // With no pass open, a continuing run does nothing.
    requests = 0;
    expect(await runHomeBuilder(e)).toEqual({ scanned: 0, written: 0, done: true });
    expect(requests).toBe(0);

    const homes = await fs.listIds('home', 300);
    expect(homes).toHaveLength(N - INACTIVE);
    expect(homes).not.toContain(fid(N - 1));
  });

  it('holds weather, top alert, crop cards and price nudge', async () => {
    const h = (await fs.get<HomeDoc>(`home/${F0}`))!.data;
    expect(homeDoc.safeParse(h).success).toBe(true);
    expect(h.weather.cell).toBe(CELL);
    expect(h.weather.days).toHaveLength(10);
    expect(h.weather.days[0]!.date).toBe(TODAY);
    expect(h.weather.risk).toBe(true);
    expect(h.topAlert).toMatchObject({ kind: 'risk', threat: 'heavy_rain', title: { en: 'Heavy rain' } });
    expect(h.topAlert!.body.en).toContain('Clear the drains.');
    expect(h.crops).toHaveLength(1);
    expect(h.crops[0]).toMatchObject({ planId: 'cp1', plotId: 'p1', cropId: 'wheat', day: 30, totalDays: expect.any(Number), stageKey: expect.any(String) });
    // D6: every crop card carries a health score (0–100, a band and its reasons).
    expect(h.crops[0]!.health).toMatchObject({ score: expect.any(Number), band: expect.stringMatching(/^(good|watch|act)$/) });
    expect(h.priceNudge).toEqual({ cropId: 'wheat', mandi: 'Ballia', priceRsPerQtl: 2600, changePct: 4 });

    // A farmer in another cell with no crop: no weather yet, no alert, no crops, no nudge.
    const other = (await fs.get<HomeDoc>(`home/${fid(3)}`))!.data;
    expect(other.weather).toEqual({ cell: OTHER_CELL, days: [], risk: false });
    expect(other.topAlert).toBeUndefined();
    expect(other.crops).toEqual([]);
    expect(other.priceNudge).toBeUndefined();
  });
});

describe('POST /v1/home/rebuild/:farmerId', () => {
  const app = createApp();
  const post = (token: string, id: string) => app.request(`/v1/home/rebuild/${id}`, { method: 'POST', headers: { authorization: `Bearer ${token}` } }, env());

  it('lets staff rebuild any farmer; a farmer only their own, at most once a minute', async () => {
    await fs.set(`farmers/${fid(1)}/cropPlans/cp9`, { plotId: 'p1', cropId: 'wheat', variantId: 'wheat-up-east-rabi', sowDate: addDays(TODAY, -5), status: 'active' });
    const s = await post(staff, fid(1));
    expect(s.status).toBe(200);
    expect(await s.json()).toEqual({ farmerId: fid(1), status: 'rebuilt' });
    expect((await fs.get<HomeDoc>(`home/${fid(1)}`))!.data.crops.map((c) => c.planId)).toEqual(['cp9']);

    expect((await post(farmer.token, fid(1))).status).toBe(403);
    expect(await (await post(farmer.token, F0)).json()).toEqual({ farmerId: F0, status: 'fresh' });
    expect((await post(staff, 'f_nobody')).status).toBe(404);
  });

  it('puts an approved risk on the affected homes at once', async () => {
    const id = `${CELL}_cold_wave_${addDays(TODAY, 4)}`;
    await fs.set(`riskEvents/${id}`, {
      threat: 'cold_wave',
      cells: [CELL],
      from: addDays(TODAY, 4),
      to: addDays(TODAY, 5),
      severity: 2,
      affectedFarmerIds: [fid(2), fid(N - 1)],
      draft: { title: { en: 'Cold wave', hi: 'शीत लहर' }, steps: [] },
      status: 'draft',
    });
    const res = await app.request(`/v1/risk/${id}/approve`, { method: 'POST', headers: { authorization: `Bearer ${staff}`, 'content-type': 'application/json' }, body: '{}' }, env());
    expect(res.status).toBe(200);
    expect((await fs.get<HomeDoc>(`home/${fid(2)}`))!.data.topAlert).toMatchObject({ alertId: id, threat: 'cold_wave' });
    // The inactive farmer has no home: nothing partial is created.
    expect(await fs.get(`home/${fid(N - 1)}`)).toBeNull();
  });
});

describe('lastActiveAt on sign-in', () => {
  it('stamps the farmer on the first sign-in of the day only', async () => {
    const app = createApp();
    const yesterday = new Date(Date.now() - 2 * 86_400_000);
    await fs.set(`users/${farmer.uid}`, { role: 'farmer', farmerId: F0, displayName: 'T', providers: ['google'], lastLoginAt: yesterday, createdAt: yesterday, updatedAt: yesterday, schemaVersion: 1 });
    await fs.set(`farmers/${F0}`, { lastActiveAt: yesterday }, { merge: true });
    const boot = () => app.request('/v1/auth/bootstrap', { method: 'POST', headers: { authorization: `Bearer ${farmer.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ language: 'en' }) }, env());
    expect((await boot()).status).toBe(200);
    const first = (await fs.get<{ lastActiveAt: Date }>(`farmers/${F0}`))!.data.lastActiveAt;
    expect(first.getTime()).toBeGreaterThan(yesterday.getTime());
    await new Promise((r) => setTimeout(r, 20));
    expect((await boot()).status).toBe(200);
    expect((await fs.get<{ lastActiveAt: Date }>(`farmers/${F0}`))!.data.lastActiveAt.getTime()).toBe(first.getTime());
  });
});
