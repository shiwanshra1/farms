/**
 * B17 bookings on the Firebase emulators (run by `pnpm test:rules`): the first partner to accept
 * wins even when two accept at the same moment (updateTime precondition), and broadcast rings only
 * available, verified partners in range.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { latLngToCell } from 'h3-js';
import { encodeFields, Firestore, PreconditionFailed, setCustomClaims, type FirebaseConfig } from '@anvaddya/server';
import { createApp } from '../src/app';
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

async function post(url: string, token: string) {
  const res = await createApp().request(url, { method: 'POST', headers: { authorization: `Bearer ${token}` } }, env());
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const CELL = latLngToCell(25.76, 84.15, 7);
const AT = new Date('2026-12-19T00:00:00Z');
const partnerDoc = (uid: string, over: Record<string, unknown> = {}) => ({
  uid, name: `${uid} Kumar`, phone: '+919811111111', skills: ['labour'], machines: [], serviceCells: [CELL], radiusKm: 5,
  status: 'active', available: true, jobsDone: 0, feesDueRs: 0, createdAt: AT, updatedAt: AT, schemaVersion: 1, ...over,
});
const bookingDoc = (over: Record<string, unknown> = {}) => ({
  farmerId: 'f_book_1', service: 'labour', location: { lat: 25.76, lng: 84.15 }, h3Cell: CELL, workType: 'weeding',
  date: '2026-12-20', slot: 'morning', callPhone: '+919822222222', status: 'requested', broadcastRound: 0,
  offeredTo: [], createdAt: AT, updatedAt: AT, schemaVersion: 1, ...over,
});

const tok: Record<string, string> = {};
const uidOf = async (t: string) => (JSON.parse(atob(t.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { user_id: string }).user_id;

beforeAll(async () => {
  await fetch(`http://${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  for (const p of ['pa', 'pb', 'pc']) tok[p] = await signIn(`${p}.partner@example.test`, { role: 'partner' });
  tok.farmer = await signIn('book.farmer@example.test', { role: 'farmer', farmerId: 'f_book_1' });
  tok.other = await signIn('book.other@example.test', { role: 'farmer', farmerId: 'f_book_2' });
  await fs.set('partners/pa', partnerDoc(await uidOf(tok.pa!)));
  await fs.set('partners/pb', partnerDoc(await uidOf(tok.pb!)));
  await fs.set('partners/pc', partnerDoc(await uidOf(tok.pc!), { available: false }));
  await fs.set('partners/pfar', partnerDoc('u-far', { serviceCells: [latLngToCell(28.6, 77.2, 7)] }));
});

describe('B17 bookings', () => {
  it('broadcast: only the owner; rings available verified partners in range, once', async () => {
    await fs.set('bookings/bk1', bookingDoc());
    expect((await post('/v1/bookings/bk1/broadcast', tok.other!)).status).toBe(403);
    const r = await post('/v1/bookings/bk1/broadcast', tok.farmer!);
    expect(r).toMatchObject({ status: 200, body: { status: 'requested', round: 0, offered: 2 } });
    const b = (await fs.get<Record<string, unknown>>('bookings/bk1'))!.data;
    expect([...(b.offeredTo as string[])].sort()).toEqual(['pa', 'pb']);
    expect(b.roundEndsAt).toBeTruthy();
    // A second call does not ring again.
    expect((await post('/v1/bookings/bk1/broadcast', tok.farmer!)).body).toMatchObject({ round: 0 });
    expect((await fs.get<Record<string, unknown>>('bookings/bk1'))!.data.offeredTo).toHaveLength(2);
  });

  it('first accept wins when two partners accept at once; a partner not rung cannot accept', async () => {
    await fs.set('bookings/bk2', bookingDoc({ offeredTo: ['pa', 'pb'] }));
    expect((await post('/v1/bookings/bk2/accept', tok.pc!)).status).toBe(403);
    const [a, b] = await Promise.all([post('/v1/bookings/bk2/accept', tok.pa!), post('/v1/bookings/bk2/accept', tok.pb!)]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body).toMatchObject({ error: { code: 'taken' } });
    const winner = a.status === 200 ? 'pa' : 'pb';
    const doc = (await fs.get<Record<string, unknown>>('bookings/bk2'))!.data;
    // The farmer sees the first name only.
    expect(doc).toMatchObject({ status: 'assigned', partnerId: winner, partnerName: await uidOf(tok[winner]!), partnerPhone: '+919811111111' });
    // Late accept after it is assigned.
    expect((await post('/v1/bookings/bk2/accept', a.status === 409 ? tok.pa! : tok.pb!)).status).toBe(409);
  });

  it('a write with a stale updateTime fails with PreconditionFailed (what makes the race safe)', async () => {
    await fs.set('bookings/bk4', bookingDoc());
    const read = (await fs.get('bookings/bk4'))!;
    expect(read.updateTime).toBeTruthy();
    await fs.commit([{ path: 'bookings/bk4', data: { status: 'assigned' }, mask: ['status'], updateTime: read.updateTime! }]);
    await expect(
      fs.commit([{ path: 'bookings/bk4', data: { status: 'cancelled' }, mask: ['status'], updateTime: read.updateTime! }]),
    ).rejects.toBeInstanceOf(PreconditionFailed);
    expect((await fs.get<Record<string, unknown>>('bookings/bk4'))!.data.status).toBe('assigned');
  });

  it('a farmer cannot accept a job', async () => {
    await fs.set('bookings/bk3', bookingDoc({ offeredTo: ['pa'] }));
    expect((await post('/v1/bookings/bk3/accept', tok.farmer!)).status).toBe(403);
  });

  it('A27 full flow with a test partner, every write as that user through the rules', async () => {
    const docs = `http://${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents`;
    const asUser = async (token: string, method: 'POST' | 'PATCH', url: string, data: Record<string, unknown>) => {
      const mask = method === 'PATCH' ? `?${Object.keys(data).map((k) => `updateMask.fieldPaths=${k}`).join('&')}&currentDocument.exists=true` : '';
      const res = await fetch(`${docs}/${url}${mask}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ fields: encodeFields(data) }) });
      return res.status;
    };
    await fs.set('farmers/f_book_1', { farmerId: 'f_book_1', zoneId: 'zone-1', createdAt: AT, updatedAt: AT, schemaVersion: 1 });
    const pd = await signIn('pd.partner@example.test', { role: 'partner', partnerId: 'pd' });
    await fs.set('partners/pd', partnerDoc(await uidOf(pd)));
    // 1. The farmer books (rules: requested, round 0, nobody rung, own zone).
    const created = bookingDoc({ zoneId: 'zone-1', estimate: { minRs: 1200, maxRs: 1500, feeRs: 75 } });
    expect(await asUser(tok.farmer!, 'POST', 'bookings?documentId=flow1', { ...created, status: 'assigned' })).toBe(403);
    expect(await asUser(tok.farmer!, 'POST', 'bookings?documentId=flow1', created)).toBe(200);
    // 2. Broadcast rings the partners in range (pa, pb, pd); 3. pd accepts first.
    const rung = await post('/v1/bookings/flow1/broadcast', tok.farmer!);
    expect(rung.body).toMatchObject({ round: 0, offered: 3 });
    expect((await post('/v1/bookings/flow1/accept', pd)).status).toBe(200);
    expect((await post('/v1/bookings/flow1/accept', tok.pa!)).body).toMatchObject({ error: { code: 'taken' } });
    // 4. The partner moves it forward only; the farmer cannot skip ahead.
    expect(await asUser(tok.farmer!, 'PATCH', 'bookings/flow1', { status: 'done', updatedAt: new Date() })).toBe(403);
    for (const status of ['on_the_way', 'started']) expect(await asUser(pd, 'PATCH', 'bookings/flow1', { status, updatedAt: new Date() })).toBe(200);
    expect(await asUser(pd, 'PATCH', 'bookings/flow1', { status: 'assigned', updatedAt: new Date() })).toBe(403);
    // Work started: the farmer can no longer cancel.
    expect(await asUser(tok.farmer!, 'PATCH', 'bookings/flow1', { status: 'cancelled', cancelReason: 'late', updatedAt: new Date() })).toBe(403);
    expect(await asUser(pd, 'PATCH', 'bookings/flow1', { status: 'done', priceRs: 1400, updatedAt: new Date() })).toBe(200);
    // 5. The farmer rates.
    expect(await asUser(tok.farmer!, 'PATCH', 'bookings/flow1', { status: 'rated', farmerRating: 5, ratingChips: ['on_time'], updatedAt: new Date() })).toBe(200);
    const end = (await fs.get<Record<string, unknown>>('bookings/flow1'))!.data;
    expect(end).toMatchObject({ status: 'rated', partnerId: 'pd', priceRs: 1400, farmerRating: 5 });
    // A partner who was rung but lost cannot read the farmer's booking.
    const read = await fetch(`${docs}/bookings/flow1`, { headers: { authorization: `Bearer ${tok.pa!}` } });
    expect(read.status).toBe(403);
  });

  it('A29 C17 verify sets the partner claims (keeping farmerId), pause takes them off the rota; staff only', async () => {
    const pv = await signIn('pv.partner@example.test', { role: 'farmer', farmerId: 'f-pv' });
    const uid = await uidOf(pv);
    await fs.set(`users/${uid}`, { role: 'farmer', farmerId: 'f-pv', displayName: '', providers: ['google'], createdAt: AT, updatedAt: AT, schemaVersion: 1 });
    await fs.set(`partners/${uid}`, partnerDoc(uid, { uid, status: 'pending', available: false }));
    const admin = await signIn('pv.admin@example.test', { role: 'admin' });
    const status = async (token: string, body: unknown) => {
      const res = await createApp().request(`/v1/admin/partners/${uid}/status`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }, env());
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    };
    expect((await status(pv, { status: 'active' })).status).toBe(403);
    expect((await status(admin, { status: 'verified' })).status).toBe(400);
    expect((await status(admin, { status: 'active' })).body).toEqual({ id: uid, status: 'active', claims: true });
    const look = await fetch(`${idt}/accounts:lookup?key=demo-key`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: pv }) });
    const attrs = JSON.parse(((await look.json()) as { users: { customAttributes: string }[] }).users[0]!.customAttributes) as Record<string, unknown>;
    expect(attrs).toEqual({ role: 'partner', partnerId: uid, farmerId: 'f-pv' });
    expect((await fs.get<Record<string, unknown>>(`users/${uid}`))?.data.role).toBe('partner');
    expect((await fs.get<Record<string, unknown>>(`partners/${uid}`))?.data.status).toBe('active');
    expect((await status(admin, { status: 'suspended' })).body).toMatchObject({ status: 'suspended' });
    expect((await fs.get<Record<string, unknown>>(`partners/${uid}`))?.data).toMatchObject({ status: 'suspended', available: false });
  });

  it('A28 partner: apply → verified → offers without phone → accept → forward-only status → done writes the ledger; earnings match it', async () => {
    const pe = await signIn('pe.partner@example.test', { role: 'farmer' });
    const uid = await uidOf(pe);
    const apply = async (token: string, body: unknown) => {
      const res = await createApp().request('/v1/partners/apply', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }, env());
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    };
    expect((await apply(pe, { name: 'Ravi', skills: [] })).status).toBe(400);
    const a = await apply(pe, { name: 'Ravi Kumar', phone: '+919833333333', skills: ['labour'], centre: { lat: 25.76, lng: 84.15 }, radiusKm: 5, upiId: 'ravi.k@okaxis' });
    expect(a.body).toEqual({ partnerId: uid, status: 'pending', cells: 37 });
    // Not verified yet: no jobs.
    const pendingTok = await signIn('pe.partner@example.test', { role: 'partner', partnerId: uid });
    const get = async (token: string) => {
      const res = await createApp().request('/v1/bookings/offers', { headers: { authorization: `Bearer ${token}` } }, env());
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    };
    expect((await get(pendingTok)).status).toBe(403);
    // Staff verify (C17): active and available.
    await fs.commit([{ path: `partners/${uid}`, data: { status: 'active', available: true }, mask: ['status', 'available'] }]);
    await fs.set('rateCards/zone-1_labour_worker_day', { zoneId: 'zone-1', service: 'labour', unit: 'worker_day', priceRs: { min: 400, max: 500 }, fee: { kind: 'pct', value: 5 }, createdAt: AT, updatedAt: AT, schemaVersion: 1 });
    await fs.set('bookings/job1', bookingDoc({ zoneId: 'zone-1', date: '2099-01-02', estimate: { minRs: 1200, maxRs: 1500, feeRs: 75 } }));
    expect((await post('/v1/bookings/job1/broadcast', tok.farmer!)).body).toMatchObject({ round: 0 });
    const offers = (await get(pendingTok)).body.offers as Record<string, unknown>[];
    const job = offers.find((o) => o.id === 'job1')!;
    expect(job).toMatchObject({ service: 'labour', workType: 'weeding', distanceKm: 0, estimate: { maxRs: 1500 } });
    expect(JSON.stringify(job)).not.toMatch(/callPhone|\+9198|lat/);
    // Accept, then forward only.
    expect((await post('/v1/bookings/job1/accept', pendingTok)).status).toBe(200);
    // A30: the farmer can pay this partner by UPI.
    expect((await fs.get<Record<string, unknown>>('bookings/job1'))?.data.partnerUpi).toBe('ravi.k@okaxis');
    const move = async (body: unknown) => {
      const res = await createApp().request('/v1/bookings/job1/status', { method: 'POST', headers: { authorization: `Bearer ${pendingTok}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }, env());
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    };
    expect((await move({ status: 'started' })).status).toBe(200);
    expect((await move({ status: 'on_the_way' })).status).toBe(409);
    expect((await move({ status: 'done' })).body).toMatchObject({ error: { code: 'price_needed' } });
    expect((await move({ status: 'done', priceRs: 1400 })).body).toMatchObject({ status: 'done', priceRs: 1400, feeRs: 70 });
    const ledger = (await fs.get<Record<string, unknown>>('ledger/bk_job1'))!.data;
    expect(ledger).toMatchObject({ partyKind: 'partner', partyId: uid, source: 'booking', sourceId: 'job1', grossRs: 1400, feeRs: 70, status: 'due' });
    expect((await fs.get<Record<string, unknown>>(`partners/${uid}`))!.data).toMatchObject({ jobsDone: 1, feesDueRs: 70 });
    // Another partner cannot move it; it cannot be done twice.
    expect((await post('/v1/bookings/job1/accept', tok.pa!)).status).toBe(409);
    expect((await move({ status: 'done', priceRs: 1 })).status).toBe(409);
    expect((await move({ status: 'paid' })).status).toBe(200);
    // Earnings from the partner's bookings equal the ledger for them.
    const { partnerEarnings, ledgerTotals } = await import('@anvaddya/shared');
    const mine = await fs.query<Record<string, unknown>>('bookings', { where: [['partnerId', 'EQUAL', uid]] });
    const entries = await fs.query<Record<string, unknown>>('ledger', { where: [['partyId', 'EQUAL', uid]] });
    expect(partnerEarnings(mine.map((d) => d.data) as never)).toEqual(ledgerTotals(entries.map((d) => d.data) as never));
    expect(ledgerTotals(entries.map((d) => d.data) as never)).toEqual({ jobs: 1, grossRs: 1400, feeRs: 70, netRs: 1330 });
  });
});
