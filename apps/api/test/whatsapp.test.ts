import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { sendRiskEvent, type WaFn } from '../src/jobs/alertSender';
import { STARTS_PER_DEVICE_HOUR } from '../src/routes/whatsapp';

function memoryKv() {
  const store = new Map<string, string>();
  // The test double implements only what the code under test calls.
  return { store, get: async (k: string) => store.get(k) ?? null, put: async (k: string, v: string) => void store.set(k, v), delete: async (k: string) => void store.delete(k) } as unknown as KVNamespace & { store: Map<string, string> };
}
const makeEnv = (extra: Partial<Env> = {}): Env => ({ KV: memoryKv(), DB: {} as D1Database, FIREBASE_PROJECT_ID: 'demo', WHATSAPP_BUSINESS_NUMBER: '+911234567890', WHATSAPP_APP_SECRET: 's3cret', ...extra });

async function sign(secret: string, raw: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `sha256=${[...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

describe('WhatsApp webhook and login start (B12)', () => {
  it('rejects a bad or missing signature with 401', async () => {
    const raw = JSON.stringify({ entry: [] });
    const app = createApp();
    const bad = await app.request('/v1/whatsapp/webhook', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': await sign('wrong', raw) } }, makeEnv());
    expect(bad.status).toBe(401);
    expect((await app.request('/v1/whatsapp/webhook', { method: 'POST', body: raw }, makeEnv())).status).toBe(401);
    const ok = await app.request('/v1/whatsapp/webhook', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': await sign('s3cret', raw) } }, makeEnv());
    expect(ok.status).toBe(200);
  });

  it('answers Meta’s subscription check only with the verify token', async () => {
    const env = makeEnv({ WHATSAPP_VERIFY_TOKEN: 'vt' });
    const good = await createApp().request('/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=42', {}, env);
    expect(await good.text()).toBe('42');
    expect((await createApp().request('/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=no&hub.challenge=42', {}, env)).status).toBe(403);
  });

  it('start returns a 4-digit code and wa.me link, and limits starts per device per hour', async () => {
    const env = makeEnv();
    const start = () => createApp().request('/v1/auth/wa/start', { method: 'POST', body: JSON.stringify({ deviceId: 'device-123' }), headers: { 'content-type': 'application/json' } }, env);
    const first = (await (await start()).json()) as { code: string; waLink: string; sid: string };
    expect(first.code).toMatch(/^\d{4}$/);
    expect(first.waLink).toBe(`https://wa.me/911234567890?text=LOGIN%20${first.code}`);
    for (let i = 1; i < STARTS_PER_DEVICE_HOUR; i++) expect((await start()).status).toBe(200);
    expect((await start()).status).toBe(429);
    // No phone or device id in plain text in KV keys.
    expect([...(env.KV as unknown as { store: Map<string, string> }).store.keys()].join(' ')).not.toContain('device-123');
  });
});

/** A Firestore stand-in for one event and one farmer. */
function fakeFs(farmer: Record<string, unknown>, consent: Record<string, unknown> | null) {
  const writes: string[] = [];
  const fs = {
    get: async (p: string) =>
      p.startsWith('riskEvents/')
        ? { id: 'e1', data: { status: 'approved', from: '2026-12-14', to: '2026-12-15', threat: 'heavy_rain', affectedFarmerIds: ['f1'], draft: { title: { en: 'Heavy rain', hi: 'भारी बारिश' }, steps: [] } } }
        : { id: 'f1', data: farmer },
    create: async (p: string) => (writes.push(p), true),
    set: async (p: string) => void writes.push(p),
    query: async (col: string) => (col === 'consents' ? (consent ? [{ id: 'c1', data: consent }] : []) : []),
  };
  return { fs: fs as never, writes };
}

describe('alertSender WhatsApp templates (B12)', () => {
  const optedIn = { purposes: ['core', 'whatsapp_alerts'], noticeVersion: 'v1' };
  const farmer = { language: 'hi', channels: ['app', 'whatsapp'], phone: '+919800000001' };

  it('with the flag off, never sends a paid template, even to an opted-in farmer', async () => {
    let calls = 0;
    const wa: WaFn = async () => (calls++, true);
    const { fs } = fakeFs(farmer, optedIn);
    const env = makeEnv({ WHATSAPP_TEMPLATES_ENABLED: 'false' });
    const r = await sendRiskEvent(env, fs, 'e1', async () => false, 6, wa);
    expect(calls).toBe(0);
    expect(r).toMatchObject({ alerts: 1, whatsapp: 0, needsCall: 1 });
  });

  it('with the flag on, sends only to farmers who opted in', async () => {
    let calls = 0;
    const wa: WaFn = async () => (calls++, true);
    const env = makeEnv({ WHATSAPP_TEMPLATES_ENABLED: 'true' });
    expect(await sendRiskEvent(env, fakeFs(farmer, { purposes: ['core'], noticeVersion: 'v1' }).fs, 'e1', async () => false, 6, wa)).toMatchObject({ whatsapp: 0, needsCall: 1 });
    expect(calls).toBe(0);
    expect(await sendRiskEvent(env, fakeFs(farmer, optedIn).fs, 'e1', async () => false, 6, wa)).toMatchObject({ whatsapp: 1, needsCall: 0 });
    expect(calls).toBe(1);
  });
});
