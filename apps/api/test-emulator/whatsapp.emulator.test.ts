/**
 * B12 on the Firebase emulators (`pnpm test:rules`): WhatsApp reverse-OTP login end to end,
 * attaching an agent-created farmer by phone, STOP withdrawing WhatsApp alerts, link conflict.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeJwt } from 'jose';
import { Firestore, unsignedCustomToken, type FirebaseConfig } from '@anvaddya/server';
import { createApp } from '../src/app';
import type { Env } from '../src/env';

type NodeProcess = { env: Record<string, string | undefined> };
const proc = (globalThis as unknown as { process: NodeProcess }).process;
const AUTH = proc.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const FIRESTORE = proc.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const PROJECT = proc.env.GCLOUD_PROJECT ?? 'demo-anvaddya-rules';
const cfg: FirebaseConfig = { projectId: PROJECT, authEmulatorHost: AUTH, firestoreEmulatorHost: FIRESTORE };
const fs = new Firestore(cfg);
const idt = `http://${AUTH}/identitytoolkit.googleapis.com/v1`;
const SECRET = 'app-secret-test';
const kv = new Map<string, string>();

function env(): Env {
  return {
    // Test doubles implement only what the code under test calls.
    KV: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => void kv.set(k, v), delete: async (k: string) => void kv.delete(k) } as unknown as KVNamespace,
    DB: {} as D1Database,
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_AUTH_EMULATOR_HOST: AUTH,
    FIRESTORE_EMULATOR_HOST: FIRESTORE,
    WHATSAPP_APP_SECRET: SECRET,
    WHATSAPP_BUSINESS_NUMBER: '+911234567890',
  };
}

async function hmac(raw: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `sha256=${[...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}
async function inbound(from: string, text: string) {
  const raw = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '1' }, messages: [{ from, id: `wamid.${Math.random()}`, timestamp: '1', type: 'text', text: { body: text } }] } }] }] });
  return createApp().request('/v1/whatsapp/webhook', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': await hmac(raw) } }, env());
}
async function start(bearer?: string) {
  const res = await createApp().request(
    '/v1/auth/wa/start',
    { method: 'POST', body: JSON.stringify({ deviceId: `device-${Math.random()}` }), headers: { 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) } },
    env(),
  );
  return (await res.json()) as { sid: string; code: string };
}
const status = async (sid: string) => {
  const res = await createApp().request(`/v1/auth/wa/status?sid=${sid}`, {}, env());
  return { http: res.status, body: (await res.json()) as { status: string; customToken?: string; isNewUser?: boolean } };
};
async function signInCustom(token: string) {
  const res = await fetch(`${idt}/accounts:signInWithCustomToken?key=demo-key`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, returnSecureToken: true }) });
  const { idToken } = (await res.json()) as { idToken: string };
  return { idToken, localId: String(decodeJwt(idToken).user_id) };
}

const AGENT_FARMER = 'f_wa_agent_created_01';
const PHONE = '+919811111111';

beforeAll(async () => {
  await fetch(`http://${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  const now = new Date();
  await fs.set(`farmers/${AGENT_FARMER}`, { farmerId: AGENT_FARMER, name: 'Sita', phone: PHONE, language: 'hi', channels: ['app', 'whatsapp'], stateId: 'UP', districtId: 'up-ballia' });
  await fs.set(`phoneIndex/${PHONE}`, { farmerId: AGENT_FARMER, createdAt: now, updatedAt: now, schemaVersion: 1 });
  await fs.set(`farmers/${AGENT_FARMER}/consents/c1`, { noticeVersion: 'v1', purposes: ['core', 'whatsapp_alerts'], language: 'hi', method: 'agent_verbal', at: now, createdAt: now, updatedAt: now, schemaVersion: 1 });
});

describe('WhatsApp login (TRD §6.2)', () => {
  let uid = '';

  it('LOGIN <code> verifies within 5 s and attaches the agent-created farmer', async () => {
    const t0 = Date.now();
    const s = await start();
    expect((await status(s.sid)).body.status).toBe('pending');
    expect((await inbound(PHONE.slice(1), `LOGIN ${s.code}`)).status).toBe(200);
    const r = await status(s.sid);
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(r.body).toMatchObject({ status: 'verified', isNewUser: true });
    const signed = await signInCustom(r.body.customToken!);
    uid = signed.localId;
    expect(decodeJwt(signed.idToken)).toMatchObject({ farmerId: AGENT_FARMER, role: 'farmer' });
    expect((await fs.get(`farmers/${AGENT_FARMER}`))!.data.authUid).toBe(uid);
    expect((await fs.get(`phoneIndex/${PHONE}`))!.data).toMatchObject({ uid, farmerId: AGENT_FARMER });
    // The session is gone: polling again says expired.
    expect((await status(s.sid)).body.status).toBe('expired');
  });

  it('the same phone signs in to the same account next time; a wrong code changes nothing', async () => {
    const s = await start();
    await inbound(PHONE.slice(1), 'LOGIN 99999');
    expect((await status(s.sid)).body.status).toBe('pending');
    await inbound(PHONE.slice(1), `LOGIN ${s.code}`);
    const r = await status(s.sid);
    expect(r.body).toMatchObject({ status: 'verified', isNewUser: false });
    expect((await signInCustom(r.body.customToken!)).localId).toBe(uid);
  });

  it('STOP withdraws WhatsApp alerts with a new consent record and turns the channel off', async () => {
    expect((await inbound(PHONE.slice(1), 'STOP')).status).toBe(200);
    const records = await fs.query<{ purposes: string[]; method: string }>('consents', { parent: `farmers/${AGENT_FARMER}`, orderBy: [['createdAt', 'DESCENDING']], limit: 1 });
    expect(records[0]!.data).toMatchObject({ purposes: ['core'], method: 'whatsapp' });
    expect((await fs.get(`farmers/${AGENT_FARMER}`))!.data.channels).toEqual(['app']);
  });

  it('linking a phone that belongs to another account is a 409 conflict', async () => {
    const b = await signInCustom(unsignedCustomToken(PROJECT, 'g-linker', { role: 'farmer', farmerId: 'f_other_000000001' }));
    const s = await start(b.idToken);
    await inbound(PHONE.slice(1), `LOGIN ${s.code}`);
    const r = await status(s.sid);
    expect(r).toEqual({ http: 409, body: { status: 'conflict' } });
  });

  it('A15: a WhatsApp user who links Google keeps one uid with both logins', async () => {
    const s = await start();
    await inbound('919822222222', `LOGIN ${s.code}`);
    const wa = await signInCustom((await status(s.sid)).body.customToken!);
    const boot = async (idToken: string) =>
      (await createApp().request('/v1/auth/bootstrap', { method: 'POST', headers: { authorization: `Bearer ${idToken}`, 'content-type': 'application/json' }, body: '{}' }, env())).json() as Promise<{ uid: string }>;
    expect((await boot(wa.idToken)).uid).toBe(wa.localId);
    // linkWithCredential: signInWithIdp with the current user's idToken links Google to it.
    const google = JSON.stringify({ sub: 'g-wa-linker', email: 'wa.linker@demo.test', email_verified: true });
    const res = await fetch(`${idt}/accounts:signInWithIdp?key=demo-key`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken: wa.idToken, requestUri: 'http://localhost', postBody: `providerId=google.com&id_token=${encodeURIComponent(google)}`, returnSecureToken: true }),
    });
    const linked = (await res.json()) as { localId: string; idToken: string };
    expect(linked.localId).toBe(wa.localId);
    expect((await boot(linked.idToken)).uid).toBe(wa.localId);
    expect((await fs.get<{ providers: string[] }>(`users/${wa.localId}`))!.data.providers.sort()).toEqual(['google', 'whatsapp']);
  });
});
