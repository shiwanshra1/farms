import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { JWKS_CACHE_KEY, SECURETOKEN_JWKS_URL } from '@anvaddya/server';
import { setRoleReq, type Role } from '@anvaddya/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { validateJson } from '../src/lib/validate';
import { requireAdmin, requireAuth, requireStaff } from '../src/middleware/auth';

const PROJECT = 'demo-anvaddya-test';
const ORIGIN = 'http://localhost:3000';

/** In-memory stand-in for the KV binding (only get/put are used). */
function memoryKv(): KVNamespace & { store: Map<string, string> } {
  const store = new Map<string, string>();
  const kv = {
    store,
    get: async (k: string) => store.get(k) ?? null,
    put: async (k: string, v: string) => void store.set(k, v),
  };
  // The test double implements only what the code under test calls.
  return kv as unknown as KVNamespace & { store: Map<string, string> };
}

type KeyPair = Awaited<ReturnType<typeof generateKeyPair>>;
let keys: KeyPair;
let otherKeys: KeyPair;
let publicJwk: JWK;

async function token(
  opts: { sub?: string; role?: Role; kid?: string; aud?: string; exp?: number; key?: KeyPair } = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT(opts.role ? { role: opts.role } : {})
    .setProtectedHeader({ alg: 'RS256', kid: opts.kid ?? 'k1' })
    .setIssuer(`https://securetoken.google.com/${PROJECT}`)
    .setAudience(opts.aud ?? PROJECT)
    .setSubject(opts.sub ?? 'u-1')
    .setIssuedAt(now - 10)
    .setExpirationTime(opts.exp ?? now + 3600)
    .sign((opts.key ?? keys).privateKey);
}

function makeEnv(extra: Partial<Env> = {}): Env {
  const KV = memoryKv();
  KV.store.set(JWKS_CACHE_KEY, JSON.stringify({ keys: [publicJwk] }));
  return {
    KV,
    // No route in B1 touches D1.
    DB: {} as D1Database,
    FIREBASE_PROJECT_ID: PROJECT,
    ALLOWED_ORIGINS: ORIGIN,
    ...extra,
  };
}

/** The real app plus a few probe routes that use the B1 middleware. */
function appWithProbes() {
  const app = createApp();
  app.get('/v1/_probe/me', requireAuth, (c) => c.json({ uid: c.get('user').uid }));
  app.get('/v1/_probe/staff', requireAuth, requireStaff, (c) => c.json({ ok: true }));
  app.get('/v1/_probe/admin', requireAuth, requireAdmin, (c) => c.json({ ok: true }));
  app.post('/v1/_probe/role', requireAuth, requireAdmin, validateJson(setRoleReq), (c) =>
    c.json({ role: c.get('body').role }),
  );
  return app;
}

async function call(path: string, init: RequestInit & { env?: Env } = {}) {
  const { env = makeEnv(), ...req } = init;
  const res = await appWithProbes().request(path, req, env);
  const body = (await res.json()) as Record<string, unknown>;
  return { status: res.status, body, headers: res.headers };
}
const bearer = (t: string) => ({ headers: { authorization: `Bearer ${t}` } });

beforeAll(async () => {
  keys = await generateKeyPair('RS256', { extractable: true });
  otherKeys = await generateKeyPair('RS256', { extractable: true });
  publicJwk = { ...(await exportJWK(keys.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
});
afterEach(() => vi.unstubAllGlobals());

describe('GET /v1/health', () => {
  it('answers without auth', async () => {
    const r = await call('/v1/health');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, service: 'anvaddya-api' });
  });
  it('unknown routes use the error shape', async () => {
    const r = await call('/v1/nope');
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ error: { code: 'not_found', message: expect.any(String) } });
  });
});

describe('auth (401)', () => {
  it('rejects a request with no token', async () => {
    const r = await call('/v1/_probe/me');
    expect(r.status).toBe(401);
    expect(r.body).toMatchObject({ error: { code: 'unauthenticated' } });
  });
  it.each([
    ['garbage', async () => 'not.a.jwt'],
    ['another project', async () => token({ aud: 'someone-else' })],
    ['an expired token', async () => token({ exp: Math.floor(Date.now() / 1000) - 60 })],
    ['a forged signature', async () => token({ key: otherKeys })],
  ])('rejects %s', async (_label, make) => {
    const r = await call('/v1/_probe/me', bearer(await make()));
    expect(r.status).toBe(401);
    expect(r.body).toMatchObject({ error: { code: 'invalid_token' } });
  });
  it('accepts a valid token and exposes the uid', async () => {
    const r = await call('/v1/_probe/me', bearer(await token({ sub: 'u-42' })));
    expect(r).toMatchObject({ status: 200, body: { uid: 'u-42' } });
  });
  it('uses the signing keys cached in KV without fetching', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect((await call('/v1/_probe/me', bearer(await token()))).status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it('refetches the keys once when Google rotates them, and caches the new set', async () => {
    const rotated = { ...(await exportJWK(otherKeys.publicKey)), kid: 'k2', alg: 'RS256', use: 'sig' };
    const fetchSpy = vi.fn(async (url: string) => {
      expect(url).toBe(SECURETOKEN_JWKS_URL);
      return new Response(JSON.stringify({ keys: [rotated] }));
    });
    vi.stubGlobal('fetch', fetchSpy);
    const env = makeEnv();
    const r = await call('/v1/_probe/me', { ...bearer(await token({ kid: 'k2', key: otherKeys })), env });
    expect(r.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect((env.KV as unknown as { store: Map<string, string> }).store.get(JWKS_CACHE_KEY)).toContain('"k2"');
  });
});

describe('roles (403)', () => {
  it('a farmer cannot use a staff route', async () => {
    const r = await call('/v1/_probe/staff', bearer(await token({ role: 'farmer' })));
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ error: { code: 'forbidden' } });
  });
  it('a token without a role cannot use a staff route', async () => {
    expect((await call('/v1/_probe/staff', bearer(await token()))).status).toBe(403);
  });
  it('an agent can use a staff route but not an admin route', async () => {
    const t = await token({ role: 'agent' });
    expect((await call('/v1/_probe/staff', bearer(t))).status).toBe(200);
    expect((await call('/v1/_probe/admin', bearer(t))).status).toBe(403);
  });
  it('an admin can use an admin route', async () => {
    expect((await call('/v1/_probe/admin', bearer(await token({ role: 'admin' })))).status).toBe(200);
  });
});

describe('validation (400)', () => {
  const post = async (body: string) =>
    call('/v1/_probe/role', {
      method: 'POST',
      headers: { authorization: `Bearer ${await token({ role: 'admin' })}`, 'content-type': 'application/json' },
      body,
    });
  it('rejects a body that does not match the shared schema', async () => {
    const r = await post(JSON.stringify({ role: 'superuser' }));
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ error: { code: 'invalid_request' } });
  });
  it('rejects a body that is not JSON', async () => {
    expect((await post('{oops')).body).toMatchObject({ error: { code: 'invalid_json' } });
  });
  it('passes a valid body through', async () => {
    expect((await post(JSON.stringify({ role: 'agent', zones: ['zone-1'] }))).body).toEqual({ role: 'agent' });
  });
});

describe('CORS', () => {
  it('allows the console origin only', async () => {
    const ok = await call('/v1/health', { headers: { origin: ORIGIN } });
    expect(ok.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    const other = await call('/v1/health', { headers: { origin: 'https://evil.example' } });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('Auth emulator tokens', () => {
  const unsigned = (aud = PROJECT) => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
      iss: `https://securetoken.google.com/${aud}`,
      aud,
      sub: 'u-emu',
      role: 'admin',
      iat: now,
      exp: now + 3600,
    })}.`;
  };
  it('are accepted only when the emulator is configured', async () => {
    const env = makeEnv({ FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' });
    expect((await call('/v1/_probe/admin', { ...bearer(unsigned()), env })).status).toBe(200);
    expect((await call('/v1/_probe/admin', bearer(unsigned()))).status).toBe(401);
  });
  it('still check the project', async () => {
    const env = makeEnv({ FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' });
    expect((await call('/v1/_probe/me', { ...bearer(unsigned('other')), env })).status).toBe(401);
  });
  it('a non-loopback emulator host is refused, never trusted', async () => {
    const env = makeEnv({ FIREBASE_AUTH_EMULATOR_HOST: 'evil.example:9099' });
    const r = await call('/v1/_probe/admin', { ...bearer(unsigned()), env });
    expect(r.status).toBe(500);
  });
});

describe('B2 routes: checks before any Firebase call', () => {
  const post = async (url: string, t: string | null, body: unknown) =>
    call(url, {
      method: 'POST',
      headers: { ...(t ? { authorization: `Bearer ${t}` } : {}), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  it('bootstrap needs a signed-in user', async () => {
    expect((await post('/v1/auth/bootstrap', null, {})).status).toBe(401);
  });
  it('bootstrap validates the language', async () => {
    expect((await post('/v1/auth/bootstrap', await token(), { language: 'xx' })).status).toBe(400);
  });
  it('only admins can set roles', async () => {
    const r = await post('/v1/admin/staff/u-2/role', await token({ role: 'zone_manager' }), { role: 'agent', zones: ['z'] });
    expect(r.status).toBe(403);
  });
  it('agents and zone managers need a zone', async () => {
    const r = await post('/v1/admin/staff/u-2/role', await token({ role: 'admin' }), { role: 'zone_manager' });
    expect(r).toMatchObject({ status: 400, body: { error: { code: 'zones_required' } } });
  });
  it('an admin cannot demote themselves', async () => {
    const r = await post('/v1/admin/staff/u-1/role', await token({ sub: 'u-1', role: 'admin' }), { role: 'farmer' });
    expect(r).toMatchObject({ status: 409, body: { error: { code: 'self_demotion' } } });
  });
});
