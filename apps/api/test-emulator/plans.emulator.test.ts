/**
 * B5 plan routes on the Firebase emulators (run by `pnpm test:rules`): a farmer asks for a plan,
 * the engine stores a draft with its version, staff re-run it, and a zone manager approves it.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import * as data from '@anvaddya/content';
import { Firestore, setCustomClaims, type FirebaseConfig } from '@anvaddya/server';
import { engineInputFromSnapshot, recommend, type Recommendation } from '@anvaddya/shared';
import { createApp } from '../src/app';
import {
  buildBundle,
  CONTENT_BUNDLE_KEY,
  fullBundle,
  type ContentFiles,
} from '../src/content/bundle';
import { ENGINE_VERSION } from '@anvaddya/server';
import type { Env } from '../src/env';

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
const audit: unknown[][] = [];

function env(): Env {
  return {
    // Test doubles implement only what the routes call.
    KV: {
      get: async (k: string) => kv.get(k) ?? null,
      put: async (k: string, v: string) => void kv.set(k, v),
    } as unknown as KVNamespace,
    DB: {
      prepare: () => ({
        bind: (...args: unknown[]) => ({ run: async () => void audit.push(args) }),
      }),
    } as unknown as D1Database,
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_AUTH_EMULATOR_HOST: AUTH,
    FIRESTORE_EMULATOR_HOST: FIRESTORE,
  };
}

const idt = `http://${AUTH}/identitytoolkit.googleapis.com/v1`;
/** Signs in on the Auth emulator with the given claims and returns a fresh ID token. */
async function signIn(email: string, claims: Record<string, unknown>): Promise<string> {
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
  return ((await r.json()) as { id_token: string }).id_token;
}

async function api(url: string, token: string, body: unknown = {}) {
  const res = await createApp().request(
    url,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
    env(),
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const FARMER = 'f_plan_test_000000001';
let farmerTok = '';
let agentTok = '';
let managerTok = '';
let otherManagerTok = '';

beforeAll(async () => {
  await fetch(`http://${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {
    method: 'DELETE',
  });
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  const files = structuredClone({
    crops: data.crops,
    variants: data.variants,
    careTemplates: data.careTemplates,
    playbooks: data.playbooks,
    riskCalendar: data.riskCalendar,
    schemes: data.schemes,
    agroRegions: data.agroRegions,
    districts: data.districts,
    thresholds: data.thresholds,
    districtSoil: data.districtSoil,
    mandiPlaceholders: data.mandiPlaceholders,
  }) as ContentFiles;
  kv.set(CONTENT_BUNDLE_KEY, (await buildBundle(files, new Date('2027-06-01T00:00:00Z'))).json);

  await fs.set(`farmers/${FARMER}`, {
    farmerId: FARMER,
    zoneId: 'z-ballia',
    language: 'hi',
    stateId: 'UP',
    districtId: 'up-ballia',
  });
  await fs.set(`farmers/${FARMER}/plots/p1`, {
    agroRegionId: 'middle-gangetic-up',
    districtId: 'up-ballia',
    soilType: 'alluvial',
    waterSources: ['rainfed'],
    floodProne: true,
  });
  await fs.set(`farmers/${FARMER}/plots/p-bare`, {
    agroRegionId: 'middle-gangetic-up',
    districtId: 'up-ballia',
  });
  farmerTok = await signIn('plan.farmer@example.test', { role: 'farmer', farmerId: FARMER });
  agentTok = await signIn('plan.agent@example.test', { role: 'agent', zones: ['z-ballia'] });
  managerTok = await signIn('plan.zm@example.test', { role: 'zone_manager', zones: ['z-ballia'] });
  otherManagerTok = await signIn('plan.zm2@example.test', {
    role: 'zone_manager',
    zones: ['z-other'],
  });
});

describe('B5 plan routes', () => {
  let planId = '';

  it('a farmer asks for a plan: a draft with the engine version is stored', async () => {
    const r = await api('/v1/plans/request', farmerTok, {
      plotId: 'p1',
      targetSowDate: '2027-07-01',
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'draft', engineVersion: ENGINE_VERSION });
    planId = r.body.id as string;
    const doc = (await fs.get<Recommendation>(`recommendations/${planId}`))!.data;
    expect(doc).toMatchObject({
      farmerId: FARMER,
      plotId: 'p1',
      zoneId: 'z-ballia',
      status: 'draft',
      engineVersion: ENGINE_VERSION,
    });
    expect(doc.ranked.length).toBeGreaterThan(0);
    // M7: the inputs are stored, and the phone replays them to the same ranking.
    expect(doc.engineInputs).toMatchObject({
      targetSowDate: '2027-07-01',
      plot: { districtId: expect.any(String) },
    });
    const content = fullBundle.parse(JSON.parse(kv.get(CONTENT_BUNDLE_KEY)!));
    const replay = recommend(
      engineInputFromSnapshot(doc.engineInputs!, {
        crops: content.crops,
        variants: content.variants,
        riskCalendar: content.riskCalendar,
        medianRsPerQtl: Object.fromEntries(
          Object.entries(content.mandis.medianRsPerQtlByCrop).filter(
            (e): e is [string, number] => typeof e[1] === 'number',
          ),
        ),
      }),
    );
    expect(replay.ranked).toEqual(doc.ranked);
    expect(replay.mix).toEqual(doc.mix);
    // Rainfed: nothing that needs a lot of water is offered.
    for (const r2 of doc.ranked)
      if (r2.verdict !== 'avoid') expect(r2.reasons).toContain('water_ok');
  });

  it("B16: a plot's harvested plans count as its last crops; other plots' history does not", async () => {
    await fs.set(`farmers/${FARMER}/plots/p2`, {
      agroRegionId: 'middle-gangetic-up',
      districtId: 'up-ballia',
      soilType: 'alluvial',
      waterSources: ['tubewell'],
    });
    await fs.set(`farmers/${FARMER}/cropPlans/cp-harvested`, {
      plotId: 'p2',
      cropId: 'wheat',
      variantId: 'wheat-up-east-rabi',
      sowDate: '2026-11-10',
      areaAcres: 1,
      status: 'harvested',
    });
    await fs.set(`farmers/${FARMER}/cropPlans/cp-active`, {
      plotId: 'p2',
      cropId: 'mustard',
      variantId: 'mustard-x',
      sowDate: '2026-11-12',
      areaAcres: 1,
      status: 'active',
    });
    await fs.set(`farmers/${FARMER}/history/p1_kharif_2026`, {
      plotId: 'p1',
      cropId: 'paddy',
      season: 'kharif',
      year: 2026,
      problems: [],
    });
    const r = await api('/v1/plans/request', farmerTok, { plotId: 'p2', targetSowDate: '2027-06-20' });
    expect(r.status).toBe(201);
    const doc = (await fs.get<Recommendation>(`recommendations/${r.body.id as string}`))!.data;
    expect(doc.engineInputs!.history).toEqual([{ cropId: 'wheat', season: 'rabi', year: 2026, problems: [] }]);
  });

  it("a farmer cannot ask for another farmer's plot, and a plot without soil and water is refused", async () => {
    // A farmer's farmerId comes from the token; one in the body is ignored.
    const r = await api('/v1/plans/request', farmerTok, {
      plotId: 'p1',
      farmerId: 'f_someone_else_000001',
    });
    expect(
      (await fs.get<Recommendation>(`recommendations/${r.body.id as string}`))!.data.farmerId,
    ).toBe(FARMER);
    expect((await api('/v1/plans/request', farmerTok, { plotId: 'p-bare' })).status).toBe(409);
    expect((await api('/v1/plans/request', farmerTok, { plotId: 'nope' })).status).toBe(404);
  });

  it('staff in the zone re-run it; a farmer cannot', async () => {
    expect((await api(`/v1/plans/${planId}/run`, farmerTok)).status).toBe(403);
    const r = await api(`/v1/plans/${planId}/run`, agentTok);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'draft', engineVersion: ENGINE_VERSION });
  });

  it('only a zone manager of that zone (or an admin) approves; then it cannot be re-run', async () => {
    expect((await api(`/v1/plans/${planId}/approve`, agentTok)).status).toBe(403);
    expect((await api(`/v1/plans/${planId}/approve`, otherManagerTok)).status).toBe(403);
    expect(
      (
        await api(`/v1/plans/${planId}/approve`, managerTok, {
          mix: [{ variantId: 'made-up', share: 1 }],
        })
      ).status,
    ).toBe(400);

    const r = await api(`/v1/plans/${planId}/approve`, managerTok, { note: 'Checked.' });
    expect(r.status).toBe(200);
    // No service account on the emulators: nothing is pushed.
    expect(r.body).toMatchObject({ status: 'approved', pushed: 0 });
    const doc = (await fs.get<Recommendation>(`recommendations/${planId}`))!.data;
    expect(doc).toMatchObject({ status: 'approved', note: 'Checked.' });
    expect(doc.approvedBy).toBeTruthy();
    expect(audit.some((a) => a[2] === 'approve_plan' && a[3] === planId)).toBe(true);

    expect((await api(`/v1/plans/${planId}/approve`, managerTok)).status).toBe(409);
    expect((await api(`/v1/plans/${planId}/run`, agentTok)).status).toBe(409);
  });
});
