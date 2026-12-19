/**
 * B18 marketplace on the Firebase emulators (run by `pnpm test:rules`) with a real SQLite D1: the
 * catalogue never returns a seller's name, phone, id or exact place; the cascade rings village →
 * k1 → k2 → k4 → team; the first accept wins and only then is the contact written.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { cellToLatLng, gridDisk, latLngToCell } from 'h3-js';
import { Firestore, setCustomClaims, type FirebaseConfig } from '@anvaddya/server';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { runOrderDispatch } from '../src/jobs/orderDispatch';
import type { PushFn } from '../src/jobs/alertSender';

type NodeProcess = { env: Record<string, string | undefined> };
const proc = (globalThis as unknown as { process: NodeProcess }).process;
const AUTH = proc.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const FIRESTORE = proc.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const PROJECT = proc.env.GCLOUD_PROJECT ?? 'demo-anvaddya-rules';
const cfg: FirebaseConfig = { projectId: PROJECT, authEmulatorHost: AUTH, firestoreEmulatorHost: FIRESTORE };
const fs = new Firestore(cfg);
const AT = '2026-12-12T00:00:00.000Z';

interface Sqlite {
  exec(sql: string): void;
  prepare(sql: string): { run(...a: unknown[]): unknown; get(...a: unknown[]): unknown; all(...a: unknown[]): unknown[] };
}
type NodeFs = { readdirSync(p: URL): string[]; readFileSync(p: URL, enc: 'utf8'): string };
let DB: D1Database & { raw: Sqlite };
async function d1(): Promise<D1Database & { raw: Sqlite }> {
  const { DatabaseSync } = (await import('node:sqlite' as string)) as { DatabaseSync: new (p: string) => Sqlite };
  const nfs = (await import('node:fs' as string)) as NodeFs;
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of nfs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) db.exec(nfs.readFileSync(new URL(f, dir), 'utf8'));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    run: async () => ({ success: true, meta: { changes: Number((db.prepare(sql).run(...args) as { changes?: number }).changes ?? 0) } }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ success: true, results: db.prepare(sql).all(...args) }),
  });
  // The double implements only what the code under test calls.
  return { raw: db, prepare: (sql: string) => stmt(sql) } as unknown as D1Database & { raw: Sqlite };
}

const kv = new Map<string, string>();
function env(): Env {
  return {
    KV: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => void kv.set(k, v) } as unknown as KVNamespace,
    DB,
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_AUTH_EMULATOR_HOST: AUTH,
    FIRESTORE_EMULATOR_HOST: FIRESTORE,
  } as unknown as Env;
}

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
const uidOf = (t: string) => (JSON.parse(atob(t.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { user_id: string }).user_id;
async function call(method: string, url: string, token: string, body?: unknown) {
  const res = await createApp().request(url, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }, env());
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

// The buyer sits in cell B; sellers at ring 0 (village V, far cell), 1, 2 and 4.
const B = latLngToCell(25.76, 84.15, 7);
const ringCell = (k: number) => gridDisk(B, k).find((c) => !gridDisk(B, k - 1).includes(c))!;
const FAR = latLngToCell(28.6, 77.2, 7);
const SELLERS: Record<string, { cell: string; village: string; villageId: string }> = {
  f_v: { cell: FAR, village: 'Rampur', villageId: '111111' },
  f_k1: { cell: ringCell(1), village: 'Sonpur', villageId: '222221' },
  f_k2: { cell: ringCell(2), village: 'Hasanpur', villageId: '222222' },
  f_k4: { cell: ringCell(4), village: 'Belthara', villageId: '222224' },
};
const tok: Record<string, string> = {};
const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const later = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);
const listing = { category: 'produce', itemKey: 'tomato', quantity: 50, unit: 'kg', priceRsPerUnit: 20, availableFrom: today, availableTo: later, delivery: 'pickup', radiusKm: 10 };

beforeAll(async () => {
  DB = await d1();
  await fetch(`http://${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  for (const [fid, s] of Object.entries(SELLERS)) {
    tok[fid] = await signIn(`${fid}@example.test`, { role: 'farmer', farmerId: fid });
    const [lat, lng] = cellToLatLng(s.cell);
    await fs.set(`farmers/${fid}`, { name: `${fid} Kumar`, phone: '+919811111111', villageName: s.village, villageId: s.villageId, districtId: 'up-ballia', stateId: 'UP', createdAt: AT, updatedAt: AT, schemaVersion: 1 });
    await fs.set(`farmers/${fid}/plots/p1`, { name: 'North', centroid: { lat, lng }, h3Cell: s.cell, createdAt: AT, updatedAt: AT, schemaVersion: 1 });
    await fs.set(`users/${uidOf(tok[fid]!)}`, { role: 'farmer', farmerId: fid, fcmTokens: [`tok-${fid}`], createdAt: AT, updatedAt: AT, schemaVersion: 1 });
  }
  tok.buyer = await signIn('buyer@example.test', { role: 'buyer' });
  await fs.set(`users/${uidOf(tok.buyer)}`, { role: 'buyer', fcmTokens: ['tok-buyer'], createdAt: AT, updatedAt: AT, schemaVersion: 1 });
});

const ids: Record<string, string> = {};
describe('B18 marketplace', () => {
  it('sellers list from their field; the D1 mirror keeps no seller id, name or phone', async () => {
    expect((await call('POST', '/v1/listings', tok.buyer!, listing)).status).toBe(403);
    expect((await call('POST', '/v1/listings', tok.f_v!, { ...listing, availableTo: '2020-01-01' })).status).toBe(400);
    for (const fid of Object.keys(SELLERS)) {
      const r = await call('POST', '/v1/listings', tok[fid]!, listing);
      expect(r.status).toBe(201);
      ids[fid] = r.body.id as string;
    }
    const doc = await fs.get<Record<string, unknown>>(`listings/${ids.f_k1}`);
    expect(doc?.data).toMatchObject({ sellerFarmerId: 'f_k1', villageName: 'Sonpur', h3Cell: SELLERS.f_k1!.cell, status: 'active' });
    expect(doc?.data).not.toHaveProperty('centroid');
    const row = DB.raw.prepare('SELECT * FROM listings WHERE id = ?').get(ids.f_k1) as Record<string, unknown>;
    expect(JSON.stringify(row)).not.toMatch(/f_k1|Kumar|\+91/);
    // The seller pauses one: it leaves the catalogue.
    expect((await call('PATCH', `/v1/listings/${ids.f_k4}`, tok.f_k1!, { status: 'paused' })).status).toBe(403);
  });

  it('catalogue: nearby active items with village and ring only — never phone, name, seller or coordinates', async () => {
    expect((await call('GET', '/v1/market/catalogue?cell=nope', tok.buyer!)).status).toBe(400);
    const r = await call('GET', `/v1/market/catalogue?cell=${B}`, tok.buyer!);
    expect(r.status).toBe(200);
    const items = r.body.items as Record<string, unknown>[];
    expect(items.map((i) => [i.village, i.ring])).toEqual([['Sonpur', 1], ['Hasanpur', 2], ['Belthara', 4]]);
    const text = JSON.stringify(r.body);
    expect(text).not.toMatch(/\+91|Kumar|f_k|sellerFarmerId|phone|"name"|lat|lng|centroid|h3Cell|cell"/);
    for (const i of items) expect(Object.keys(i).sort()).toEqual(['availableFrom', 'availableTo', 'category', 'delivery', 'id', 'itemKey', 'organic', 'priceRsPerUnit', 'quantity', 'ring', 'unit', 'village']);
  });

  it('cascade: village → k1 → k2 → k4 → team, one round per 30 minutes', async () => {
    await fs.set('orders/oc1', { buyerUid: uidOf(tok.buyer!), buyerVillageId: '111111', buyerCell: B, items: [{ itemKey: 'tomato', qty: 5, unit: 'kg' }], status: 'placed', round: 0, offeredTo: [], createdAt: AT, updatedAt: AT, schemaVersion: 1 });
    const pushed: string[] = [];
    const push: PushFn = async (m) => (pushed.push(m.token), true);
    let now = new Date();
    const step = async () => {
      const r = await runOrderDispatch(env(), { push, now, budget: 15 });
      now = new Date(now.getTime() + 31 * 60_000);
      return r.results.find((x) => x.orderId === 'oc1');
    };
    expect(await step()).toMatchObject({ action: 'rang', round: 0, offered: ['f_v'] });
    expect((await runOrderDispatch(env(), { push, now: new Date(now.getTime() - 20 * 60_000), budget: 15 })).results.find((x) => x.orderId === 'oc1')).toBeUndefined();
    expect(await step()).toMatchObject({ action: 'rang', round: 1, offered: ['f_k1'] });
    expect(await step()).toMatchObject({ action: 'rang', round: 2, offered: ['f_k2'] });
    expect(await step()).toMatchObject({ action: 'rang', round: 3, offered: ['f_k4'] });
    expect(await step()).toMatchObject({ action: 'team' });
    expect(pushed).toEqual(['tok-f_v', 'tok-f_k1', 'tok-f_k2', 'tok-f_k4', 'tok-buyer']);
    expect((await fs.get<Record<string, unknown>>('orders/oc1'))?.data).toMatchObject({ status: 'team', offeredTo: ['f_v', 'f_k1', 'f_k2', 'f_k4'] });
  });

  it('order: rung sellers race to accept, the first wins; contact only then; seller steps forward; buyer rates', async () => {
    const o = await call('POST', '/v1/orders', tok.buyer!, { items: [{ listingId: ids.f_k1, qty: 10 }], buyerCell: B, buyerVillageId: '222221', buyerName: 'Asha Devi', buyerPhone: '+919800000002' });
    expect(o.status).toBe(201);
    const id = o.body.id as string;
    expect(o.body).toMatchObject({ status: 'placed', offered: 1 });
    expect((await fs.get<Record<string, unknown>>(`orders/${id}`))?.data).toMatchObject({ totalRs: 200, offeredTo: ['f_k1'] });
    expect(await fs.get(`orders/${id}/private/contact`)).toBeNull();
    // Widen once so two sellers are rung, then both accept at the same moment.
    await runOrderDispatch(env(), { push: async () => true, now: new Date(Date.now() + 31 * 60_000), budget: 15 });
    expect((await fs.get<{ offeredTo: string[] }>(`orders/${id}`))?.data.offeredTo).toEqual(['f_k1', 'f_k2']);
    expect((await call('POST', `/v1/orders/${id}/accept`, tok.f_k4!, {})).status).toBe(403);
    const [a, b] = await Promise.all([call('POST', `/v1/orders/${id}/accept`, tok.f_k1!, { pickupNote: 'Near the temple' }), call('POST', `/v1/orders/${id}/accept`, tok.f_k2!, {})]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const winner = a.status === 200 ? 'f_k1' : 'f_k2';
    const ord = (await fs.get<Record<string, unknown>>(`orders/${id}`))?.data;
    expect(ord).toMatchObject({ status: 'accepted', sellerFarmerId: winner });
    expect(JSON.stringify(ord)).not.toMatch(/\+91|Asha/);
    expect((await fs.get<Record<string, unknown>>(`orders/${id}/private/contact`))?.data).toMatchObject({ buyerName: 'Asha', buyerPhone: '+919800000002', sellerName: `${winner}`, sellerPhone: '+919811111111' });
    const seller = tok[winner]!;
    expect((await call('POST', `/v1/orders/${id}/status`, seller, { status: 'handed_over' })).status).toBe(409);
    expect((await call('POST', `/v1/orders/${id}/status`, tok.buyer!, { status: 'cancelled' })).status).toBe(409);
    for (const s of ['ready', 'handed_over', 'paid']) expect((await call('POST', `/v1/orders/${id}/status`, seller, { status: s })).body).toEqual({ status: s });
    expect((await call('POST', `/v1/orders/${id}/status`, tok.buyer!, { status: 'rated', rating: 5 })).body).toEqual({ status: 'rated' });
  });

  it('buyer may cancel before anyone accepts; ordering a paused listing is refused', async () => {
    const o = await call('POST', '/v1/orders', tok.buyer!, { items: [{ listingId: ids.f_k2, qty: 1 }], buyerCell: B, buyerName: 'Asha', buyerPhone: '+919800000002' });
    expect((await call('POST', `/v1/orders/${o.body.id as string}/status`, tok.f_k2!, { status: 'cancelled' })).status).toBe(403);
    expect((await call('POST', `/v1/orders/${o.body.id as string}/status`, tok.buyer!, { status: 'cancelled' })).body).toEqual({ status: 'cancelled' });
    expect((await call('PATCH', `/v1/listings/${ids.f_k2}`, tok.f_k2!, { status: 'paused' })).body).toMatchObject({ status: 'paused' });
    expect((await call('POST', '/v1/orders', tok.buyer!, { items: [{ listingId: ids.f_k2, qty: 1 }], buyerCell: B, buyerName: 'Asha', buyerPhone: '+919800000002' })).status).toBe(409);
    expect(((await call('GET', `/v1/market/catalogue?cell=${B}`, tok.buyer!)).body.items as { village: string }[]).map((i) => i.village)).toEqual(['Sonpur', 'Belthara']);
  });
});
