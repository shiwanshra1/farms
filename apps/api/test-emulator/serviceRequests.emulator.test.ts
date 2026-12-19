/**
 * B11 on the Firebase emulators (`pnpm test:rules`): the owner's notify call emails once and
 * marks the request; a forced failure is marked and retried by the daily job; 5 a day.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Firestore, setCustomClaims, type FirebaseConfig } from '@anvaddya/server';
import * as data from '@anvaddya/content';
import { createApp } from '../src/app';
import { buildBundle, CONTENT_BUNDLE_KEY, type ContentFiles } from '../src/content/bundle';
import type { Env } from '../src/env';
import { MAX_EMAIL_ATTEMPTS, notifyServiceRequest, runDaily } from '../src/jobs/serviceRequestNotify';

type NodeProcess = { env: Record<string, string | undefined> };
const proc = (globalThis as unknown as { process: NodeProcess }).process;
const AUTH = proc.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const FIRESTORE = proc.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const PROJECT = proc.env.GCLOUD_PROJECT ?? 'demo-anvaddya-rules';
const cfg: FirebaseConfig = { projectId: PROJECT, authEmulatorHost: AUTH, firestoreEmulatorHost: FIRESTORE };
const fs = new Firestore(cfg);
const kv = new Map<string, string>();
const jobs: unknown[][] = [];

function env(): Env {
  return {
    // Test doubles implement only what the code under test calls.
    KV: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => void kv.set(k, v) } as unknown as KVNamespace,
    DB: { prepare: () => ({ bind: (...args: unknown[]) => ({ run: async () => void jobs.push(args) }) }) } as unknown as D1Database,
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_AUTH_EMULATOR_HOST: AUTH,
    FIRESTORE_EMULATOR_HOST: FIRESTORE,
    RESEND_API_KEY: 're_test',
    REQUEST_EMAIL_TO: 'founder@example.test',
    REQUEST_EMAIL_FROM: 'onboarding@resend.dev',
    CONSOLE_BASE_URL: 'https://console.example.test',
  };
}

/** Resend stand-in: records each email; fails while `down` is true. */
const sent: { body: { subject: string; text: string }; key: string | null }[] = [];
let down = false;
const resend = (async (_url: RequestInfo | URL, init?: RequestInit) => {
  if (down) return new Response('{"message":"unavailable"}', { status: 503 });
  sent.push({ body: JSON.parse(String(init?.body)), key: new Headers(init?.headers).get('idempotency-key') });
  return new Response(JSON.stringify({ id: `em_${sent.length}` }), { status: 200 });
}) as typeof fetch;

const idt = `http://${AUTH}/identitytoolkit.googleapis.com/v1`;
async function signIn(email: string, claims: Record<string, unknown>): Promise<string> {
  const idToken = JSON.stringify({ sub: `g-${email}`, email, email_verified: true });
  const res = await fetch(`${idt}/accounts:signInWithIdp?key=demo-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ requestUri: 'http://localhost', postBody: `providerId=google.com&id_token=${encodeURIComponent(idToken)}`, returnSecureToken: true }),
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

const FARMER = 'f_sr_test_000000001';
let n = 0;
async function newRequest(extra: Record<string, unknown> = {}): Promise<string> {
  const id = `sr_${++n}_${Date.now()}`;
  await fs.set(`serviceRequests/${id}`, {
    farmerId: FARMER, zoneId: 'z-ballia', type: 'labour', location: { lat: 25.75812, lng: 84.14988, accuracyM: 10 },
    plotId: 'p1', districtId: 'up-ballia', stateId: 'UP', flexible: true, callPhone: '+919800000001',
    status: 'sent', emailStatus: 'pending', emailAttempts: 0, createdAt: new Date(), updatedAt: new Date(), schemaVersion: 1, ...extra,
  });
  return id;
}
const read = async (id: string) => (await fs.get(`serviceRequests/${id}`))!.data;

let farmerTok = '';
let otherTok = '';
let bundleJson = '';
beforeAll(async () => {
  await fetch(`http://${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fs.set(`farmers/${FARMER}`, { farmerId: FARMER, zoneId: 'z-ballia', name: 'Ramesh', phone: '+919800000002', language: 'hi', stateId: 'UP', districtId: 'up-ballia' });
  await fs.set(`farmers/${FARMER}/plots/p1`, { name: 'Field 1', areaAcres: 1.65 });
  bundleJson = (await buildBundle(structuredClone({ ...data }) as unknown as ContentFiles, new Date('2026-12-12T00:00:00Z'))).json;
  farmerTok = await signIn('sr-farmer@example.test', { role: 'farmer', farmerId: FARMER });
  otherTok = await signIn('sr-other@example.test', { role: 'farmer', farmerId: 'f_someone_else_00001' });
});
beforeEach(() => {
  sent.length = 0;
  down = false;
  kv.clear();
  kv.set(CONTENT_BUNDLE_KEY, bundleJson);
});

describe('POST /v1/service-requests/:id/notify', () => {
  it('only the owner; unknown id is 404', async () => {
    const id = await newRequest();
    const call = (tok: string, rid = id) => createApp().request(`/v1/service-requests/${rid}/notify`, { method: 'POST', headers: { authorization: `Bearer ${tok}` } }, env());
    expect((await call(otherTok)).status).toBe(403);
    expect((await call(farmerTok, 'sr_missing_000')).status).toBe(404);
    expect((await read(id)).emailStatus).toBe('pending');
  });

  it('A36: a field agent in the farmer’s zone may send one they raised; an agent of another zone may not', async () => {
    const id = await newRequest();
    const agent = { uid: 'u-agent', role: 'agent', zones: ['z-ballia'] } as never;
    const other = { uid: 'u-agent2', role: 'agent', zones: ['z-karnal'] } as never;
    await expect(notifyServiceRequest(env(), id, { user: other, fetchImpl: resend })).rejects.toMatchObject({ status: 403 });
    expect(await notifyServiceRequest(env(), id, { user: agent, fetchImpl: resend })).toMatchObject({ emailStatus: 'sent' });
  });

  it('emails the founder once with the map and console links, then marks it sent (idempotent)', async () => {
    const id = await newRequest();
    const r = await notifyServiceRequest(env(), id, { user: { uid: 'u', role: 'farmer', farmerId: FARMER } as never, fetchImpl: resend });
    expect(r).toEqual({ id, emailStatus: 'sent', emailAttempts: 1 });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body.subject).toBe('[Anvaddya] Labour request — Ballia — Ramesh');
    expect(sent[0]!.body.text).toContain('https://www.google.com/maps/search/?api=1&query=25.75812,84.14988');
    expect(sent[0]!.body.text).toContain(`https://console.example.test/farmers/detail?id=${FARMER}`);
    expect(sent[0]!.body.text).toContain('Field 1 · 1.65 acre');
    expect(sent[0]!.key).toBe(`sr-${id}-1`);
    expect(await read(id)).toMatchObject({ emailStatus: 'sent', emailAttempts: 1 });
    // Again: nothing sent.
    const again = await notifyServiceRequest(env(), id, { user: { uid: 'u', role: 'farmer', farmerId: FARMER } as never, fetchImpl: resend });
    expect(again.skipped).toBe('already_sent');
    expect(sent).toHaveLength(1);
  });

  it('a forced failure is marked failed, then the daily job retries and marks it sent', async () => {
    const id = await newRequest();
    down = true;
    const r = await notifyServiceRequest(env(), id, { user: { uid: 'u', role: 'farmer', farmerId: FARMER } as never, fetchImpl: resend });
    expect(r).toEqual({ id, emailStatus: 'failed', emailAttempts: 1 });
    expect(await read(id)).toMatchObject({ emailStatus: 'failed', emailAttempts: 1 });

    down = false;
    jobs.length = 0;
    const d = await runDaily(env(), { fetchImpl: resend });
    expect(d.emails.sent).toBeGreaterThanOrEqual(1);
    expect(await read(id)).toMatchObject({ emailStatus: 'sent', emailAttempts: 2 });
    expect(sent.map((s) => s.key)).toContain(`sr-${id}-2`);
    expect(jobs[0]![0]).toBe('daily');
  });

  it('the daily job also sends stale pending requests and stops after 5 attempts', async () => {
    const stale = await newRequest({ updatedAt: new Date(Date.now() - 60 * 60_000) });
    const fresh = await newRequest();
    const spent = await newRequest({ emailStatus: 'failed', emailAttempts: MAX_EMAIL_ATTEMPTS });
    await runDaily(env(), { fetchImpl: resend });
    expect((await read(stale)).emailStatus).toBe('sent');
    expect((await read(fresh)).emailStatus).toBe('pending');
    expect(await read(spent)).toMatchObject({ emailStatus: 'failed', emailAttempts: MAX_EMAIL_ATTEMPTS });
  });

  it('5 requests a day per farmer; the 6th is kept but not emailed', async () => {
    const user = { uid: 'u', role: 'farmer', farmerId: FARMER } as never;
    for (let i = 0; i < 5; i++) await notifyServiceRequest(env(), await newRequest(), { user, fetchImpl: resend });
    expect(sent).toHaveLength(5);
    const sixth = await newRequest();
    await expect(notifyServiceRequest(env(), sixth, { user, fetchImpl: resend })).rejects.toMatchObject({ status: 429 });
    expect(sent).toHaveLength(5);
    expect(await read(sixth)).toMatchObject({ emailStatus: 'failed', emailAttempts: MAX_EMAIL_ATTEMPTS });
  });
});
