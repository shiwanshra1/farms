/**
 * B19 land on the Firebase emulators (run by `pnpm test:rules`) with a real SQLite D1: a listing is
 * pending until staff verify it; the public route returns only public fields with the pin away from
 * the field; interest → owner accepts → contact (and boundary) for that interest only.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { cellToLatLng, latLngToCell } from 'h3-js';
import { Firestore, setCustomClaims, type FirebaseConfig } from '@anvaddya/server';
import { createApp } from '../src/app';
import type { Env } from '../src/env';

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

const B = [{ lat: 25.7601, lng: 84.1502 }, { lat: 25.7621, lng: 84.1502 }, { lat: 25.7621, lng: 84.1522 }, { lat: 25.7601, lng: 84.1522 }];
const C = { lat: 25.7611, lng: 84.1512 };
const tok: Record<string, string> = {};
const listing = (p: Record<string, unknown> = {}) => ({
  ownerFarmerId: 'f_land', kind: 'sell', boundary: B, centroid: C, h3Cell: latLngToCell(C.lat, C.lng, 7), areaAcres: 2, villageName: 'Rampur', districtId: 'up-ballia', stateId: 'UP',
  priceRs: 1500000, priceUnit: 'per_acre', waterSources: ['tubewell'], roadAccess: true, soilType: 'loamy', landRecordNo: 'KH-77/2', ownerNameOnRecord: 'Ram Kumar Singh', ownerDeclaration: 'owner',
  status: 'pending_verification', createdAt: AT, updatedAt: AT, schemaVersion: 1, ...p,
});

beforeAll(async () => {
  DB = await d1();
  await fetch(`http://${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  tok.owner = await signIn('land.owner@example.test', { role: 'farmer', farmerId: 'f_land' });
  tok.buyer = await signIn('land.buyer@example.test', { role: 'farmer', farmerId: 'f_buy' });
  tok.zm = await signIn('land.zm@example.test', { role: 'zone_manager', zones: ['z1'] });
  tok.agent = await signIn('land.agent@example.test', { role: 'agent', zones: ['z1'] });
  await fs.set('farmers/f_land', { name: 'Ram Kumar', phone: '+919811111111', villageName: 'Rampur', districtId: 'up-ballia', stateId: 'UP', createdAt: AT, updatedAt: AT, schemaVersion: 1 });
  await fs.set(`users/${uidOf(tok.owner)}`, { role: 'farmer', farmerId: 'f_land', fcmTokens: ['tok-owner'], createdAt: AT, updatedAt: AT, schemaVersion: 1 });
  await fs.set(`users/${uidOf(tok.buyer)}`, { role: 'farmer', farmerId: 'f_buy', fcmTokens: ['tok-buyer'], createdAt: AT, updatedAt: AT, schemaVersion: 1 });
  await fs.set('landListings/L1', listing());
});

describe('B19 land listings and interests', () => {
  it('pending is not public; an agent cannot verify; a zone manager verifies and it goes public with public fields only', async () => {
    expect(((await call('GET', '/v1/land?district=up-ballia', tok.buyer!)).body.items as unknown[]).length).toBe(0);
    expect((await call('POST', '/v1/admin/land/L1/verify', tok.agent!, { status: 'verified' })).status).toBe(403);
    expect((await call('POST', '/v1/admin/land/L1/verify', tok.zm!, { status: 'verified', note: 'Checked on Bhulekh' })).body).toEqual({ status: 'verified' });
    expect((await fs.get<Record<string, unknown>>('landListings/L1'))?.data).toMatchObject({ status: 'verified', verifyNote: 'Checked on Bhulekh' });
    const r = await call('GET', '/v1/land?district=up-ballia', tok.buyer!);
    const items = r.body.items as Record<string, unknown>[];
    expect(items).toHaveLength(1);
    expect(Object.keys(items[0]!).sort()).toEqual(['areaAcres', 'districtId', 'id', 'kind', 'pin', 'priceRs', 'priceUnit', 'roadAccess', 'soilType', 'stateId', 'verified', 'villageName', 'waterSources']);
    expect(JSON.stringify(r.body)).not.toMatch(/Kumar|KH-77|f_land|boundary|centroid|h3Cell|\+91/);
    // The pin is the cell centre (no places data here), not the field's own centroid.
    const pin = items[0]!.pin as { lat: number; lng: number };
    const [clat, clng] = cellToLatLng(latLngToCell(C.lat, C.lng, 7));
    expect(pin).toEqual({ lat: Math.round(clat * 1000) / 1000, lng: Math.round(clng * 1000) / 1000 });
    expect(pin).not.toEqual(C);
    expect(((await call('GET', '/v1/land?district=up-ballia&kind=lease_out', tok.buyer!)).body.items as unknown[]).length).toBe(0);
    const row = DB.raw.prepare('SELECT * FROM land_listings').get() as Record<string, unknown>;
    expect(JSON.stringify(row)).not.toMatch(/Kumar|KH-77|f_land/);
  });

  it('interest → owner accepts → the contact with the exact boundary, for that interest only', async () => {
    expect((await call('POST', '/v1/land/L1/interest', tok.owner!, { kind: 'buy', name: 'Ram', phone: '+919811111111' })).status).toBe(400);
    const i = await call('POST', '/v1/land/L1/interest', tok.buyer!, { kind: 'buy', message: 'Can I see it Sunday?', name: 'Asha Devi', phone: '+919800000002' });
    expect(i.status).toBe(201);
    const id = i.body.id as string;
    expect((await call('POST', '/v1/land/L1/interest', tok.buyer!, { kind: 'buy', name: 'Asha', phone: '+919800000002' })).status).toBe(409);
    const doc = (await fs.get<Record<string, unknown>>(`landInterests/${id}`))?.data;
    expect(doc).toMatchObject({ listingId: 'L1', ownerFarmerId: 'f_land', kind: 'buy', status: 'sent' });
    expect(JSON.stringify(doc)).not.toMatch(/Asha|\+91/);
    expect(await fs.get(`landInterests/${id}/private/contact`)).toBeNull();
    expect((await call('POST', `/v1/land/interests/${id}/answer`, tok.buyer!, { accept: true })).status).toBe(403);
    expect((await call('POST', `/v1/land/interests/${id}/answer`, tok.owner!, { accept: true })).body).toEqual({ status: 'accepted' });
    expect((await fs.get<Record<string, unknown>>(`landInterests/${id}/private/contact`))?.data).toMatchObject({ ownerName: 'Ram', ownerPhone: '+919811111111', interestedName: 'Asha', interestedPhone: '+919800000002', boundary: B });
    expect((await call('POST', `/v1/land/interests/${id}/answer`, tok.owner!, { accept: false })).status).toBe(409);
  });

  it('declined: no contact; the owner withdraws and it leaves the public list; rejected never shows', async () => {
    await fs.set('landListings/L2', listing({ status: 'verified' }));
    const i = await call('POST', '/v1/land/L2/interest', tok.buyer!, { kind: 'buy', name: 'Asha', phone: '+919800000002' });
    expect((await call('POST', `/v1/land/interests/${i.body.id as string}/answer`, tok.owner!, { accept: false })).body).toEqual({ status: 'declined' });
    expect(await fs.get(`landInterests/${i.body.id as string}/private/contact`)).toBeNull();
    expect((await call('POST', '/v1/land/L1/withdraw', tok.buyer!)).status).toBe(403);
    expect((await call('POST', '/v1/land/L1/withdraw', tok.owner!)).body).toEqual({ status: 'withdrawn' });
    expect(((await call('GET', '/v1/land?district=up-ballia', tok.buyer!)).body.items as unknown[]).length).toBe(0);
    await fs.set('landListings/L3', listing());
    expect((await call('POST', '/v1/admin/land/L3/verify', tok.zm!, { status: 'rejected', note: 'Record does not match' })).body).toEqual({ status: 'rejected' });
    expect(((await call('GET', '/v1/land?district=up-ballia', tok.buyer!)).body.items as unknown[]).length).toBe(0);
    expect((await call('POST', '/v1/land/L3/interest', tok.buyer!, { kind: 'buy', name: 'Asha', phone: '+919800000002' })).status).toBe(404);
  });
});
