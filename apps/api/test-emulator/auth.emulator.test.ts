/**
 * B2 acceptance on the Firebase emulators (run by `pnpm test:rules`):
 * a new Google user becomes `farmer`; the founder becomes `admin` via the one-off script, and the
 * claim shows after a token refresh; admins assign staff roles.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeJwt } from 'jose';
import { Firestore, type FirebaseConfig } from '@anvaddya/server';
import type { Farmer, User } from '@anvaddya/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';

// This package is typed for Workers; reach Node's env and child_process without Node types.
type NodeProcess = { env: Record<string, string | undefined>; execPath: string };
const proc = (globalThis as unknown as { process: NodeProcess }).process;
const AUTH = proc.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const FIRESTORE = proc.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const PROJECT = proc.env.GCLOUD_PROJECT ?? 'demo-anvaddya-rules';

const cfg: FirebaseConfig = { projectId: PROJECT, authEmulatorHost: AUTH, firestoreEmulatorHost: FIRESTORE };
const fs = new Firestore(cfg);
const audit: unknown[][] = [];

function env(): Env {
  const store = new Map<string, string>();
  return {
    // Test doubles implement only what the routes call.
    KV: { get: async (k: string) => store.get(k) ?? null, put: async (k: string, v: string) => void store.set(k, v) } as unknown as KVNamespace,
    DB: {
      prepare: () => ({ bind: (...args: unknown[]) => ({ run: async () => void audit.push(args) }) }),
    } as unknown as D1Database,
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_AUTH_EMULATOR_HOST: AUTH,
    FIRESTORE_EMULATOR_HOST: FIRESTORE,
  };
}

const idt = `http://${AUTH}/identitytoolkit.googleapis.com/v1`;
interface Session { uid: string; idToken: string; refreshToken: string }

/** Signs in with Google on the Auth emulator (unsigned JSON id_token is accepted there). */
async function googleSignIn(email: string, name = 'Test Person'): Promise<Session> {
  const idToken = JSON.stringify({ sub: `g-${email}`, email, email_verified: true, name });
  const res = await fetch(`${idt}/accounts:signInWithIdp?key=demo-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      requestUri: 'http://localhost',
      postBody: `providerId=google.com&id_token=${encodeURIComponent(idToken)}`,
      returnSecureToken: true,
    }),
  });
  expect(res.ok).toBe(true);
  const b = (await res.json()) as { localId: string; idToken: string; refreshToken: string };
  return { uid: b.localId, idToken: b.idToken, refreshToken: b.refreshToken };
}

/** What the app does after claims change: get a fresh ID token. */
async function refresh(s: Session): Promise<Record<string, unknown>> {
  const res = await fetch(`http://${AUTH}/securetoken.googleapis.com/v1/token?key=demo-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: s.refreshToken }),
  });
  expect(res.ok).toBe(true);
  s.idToken = ((await res.json()) as { id_token: string }).id_token;
  return decodeJwt(s.idToken);
}

async function api(method: string, url: string, s: Session, body: unknown = {}) {
  const res = await createApp().request(
    url,
    { method, headers: { authorization: `Bearer ${s.idToken}`, 'content-type': 'application/json' }, ...(method === 'GET' ? {} : { body: JSON.stringify(body) }) },
    env(),
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function runMakeAdmin(email: string): Promise<{ status: number | null; out: string }> {
  const { spawnSync } = (await import('node:child_process' as string)) as {
    spawnSync: (cmd: string, args: string[], o: object) => { status: number | null; stdout: string; stderr: string };
  };
  const { createRequire } = (await import('node:module' as string)) as { createRequire: (u: string) => { resolve: (s: string) => string } };
  const tsx = createRequire(import.meta.url).resolve('tsx/cli');
  const script = new URL('../scripts/make-admin.ts', import.meta.url);
  const r = spawnSync(proc.execPath, [tsx, decodeURIComponent(script.pathname.replace(/^\/(\w:)/, '$1')), '--email', email, '--project', PROJECT], {
    env: { ...proc.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FIRESTORE },
    encoding: 'utf8',
  });
  return { status: r.status, out: r.stdout + r.stderr };
}

beforeAll(async () => {
  await fetch(`http://${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
});

describe('POST /v1/auth/bootstrap', () => {
  it('a new Google user becomes a farmer, and the claim shows after a refresh', async () => {
    const s = await googleSignIn('new.farmer@example.test', 'New Farmer');
    const r = await api('POST', '/v1/auth/bootstrap', s, { language: 'hi' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ uid: s.uid, role: 'farmer', claimsChanged: true });
    const farmerId = r.body.farmerId as string;
    expect(farmerId).toMatch(/^f_[0-9a-f]{20}$/);

    expect(await refresh(s)).toMatchObject({ role: 'farmer', farmerId });
    expect((await fs.get<User>(`users/${s.uid}`))?.data).toMatchObject({ role: 'farmer', farmerId, providers: ['google'] });
    expect((await fs.get(`emailIndex/new.farmer@example.test`))?.data).toMatchObject({ uid: s.uid });

    // Signing in again changes nothing.
    const again = await api('POST', '/v1/auth/bootstrap', s);
    expect(again.body).toMatchObject({ role: 'farmer', farmerId, claimsChanged: false });
  });

  it('A16: Notify me is saved on users/{uid} and survives the next sign-in', async () => {
    const s = await googleSignIn('notify.me@example.test');
    await api('POST', '/v1/auth/bootstrap', s);
    expect((await api('POST', '/v1/auth/notify-me', s, { feature: 'crop_doctor', on: true })).body).toEqual({ notifyMe: ['crop_doctor'] });
    expect((await api('POST', '/v1/auth/notify-me', s, { feature: 'drone_booking', on: true })).body).toEqual({ notifyMe: ['crop_doctor', 'drone_booking'] });
    expect((await api('POST', '/v1/auth/notify-me', s, { feature: 'drone_booking', on: false })).body).toEqual({ notifyMe: ['crop_doctor'] });
    expect((await api('POST', '/v1/auth/notify-me', s, { feature: 'Not A Key!', on: true })).status).toBe(400);
    await api('POST', '/v1/auth/bootstrap', s);
    expect((await fs.get<{ notifyMe: string[] }>(`users/${s.uid}`))?.data.notifyMe).toEqual(['crop_doctor']);
  });

  it('attaches a farmer an agent created with the same email', async () => {
    await fs.set('farmers/f-agent-made', { farmerId: 'f-agent-made', name: 'Agent Made', email: 'made.by.agent@example.test', zoneId: 'z1' });
    const s = await googleSignIn('Made.By.Agent@example.test');
    const r = await api('POST', '/v1/auth/bootstrap', s);
    expect(r.body).toMatchObject({ role: 'farmer', farmerId: 'f-agent-made' });
    expect((await fs.get<Farmer>('farmers/f-agent-made'))?.data.authUid).toBe(s.uid);
  });

  it('never takes over a farmer that already has a login', async () => {
    await fs.set('farmers/f-taken', { farmerId: 'f-taken', email: 'taken@example.test', authUid: 'someone-else' });
    const s = await googleSignIn('taken@example.test');
    const r = await api('POST', '/v1/auth/bootstrap', s);
    expect(r.body.farmerId).not.toBe('f-taken');
    expect((await fs.get<Farmer>('farmers/f-taken'))?.data.authUid).toBe('someone-else');
  });

  it('rejects a request without a token', async () => {
    const res = await createApp().request('/v1/auth/bootstrap', { method: 'POST', body: '{}' }, env());
    expect(res.status).toBe(401);
  });
});

describe('founder becomes admin; admin assigns staff roles', () => {
  it('make-admin script + POST /v1/admin/staff/:uid/role', async () => {
    const founder = await googleSignIn('founder@example.test', 'Founder');
    await api('POST', '/v1/auth/bootstrap', founder);

    const run = await runMakeAdmin('founder@example.test');
    expect(run.status, run.out).toBe(0);
    expect(run.out).toContain('admin');

    // Before refreshing, the old token still says farmer: admin routes refuse it.
    const helper = await googleSignIn('helper@example.test', 'Helper');
    await api('POST', '/v1/auth/bootstrap', helper);
    expect((await api('POST', `/v1/admin/staff/${helper.uid}/role`, founder, { role: 'agent', zones: ['z1'] })).status).toBe(403);

    // After a refresh the founder is admin.
    expect(await refresh(founder)).toMatchObject({ role: 'admin' });
    expect((await fs.get<User>(`users/${founder.uid}`))?.data).toMatchObject({ role: 'admin' });
    expect((await fs.get<User>(`users/${founder.uid}`))?.data.farmerId).toBeUndefined();

    // A returning admin keeps the role through bootstrap.
    expect((await api('POST', '/v1/auth/bootstrap', founder)).body).toMatchObject({ role: 'admin', farmerId: null });

    // Validation and safety checks.
    expect((await api('POST', `/v1/admin/staff/${helper.uid}/role`, founder, { role: 'agent' })).status).toBe(400);
    expect((await api('POST', `/v1/admin/staff/${founder.uid}/role`, founder, { role: 'agent', zones: ['z1'] })).status).toBe(409);
    expect((await api('POST', '/v1/admin/staff/nobody/role', founder, { role: 'agent', zones: ['z1'] })).status).toBe(404);

    const set = await api('POST', `/v1/admin/staff/${helper.uid}/role`, founder, { role: 'agent', zones: ['z2', 'z1'] });
    expect(set).toMatchObject({ status: 200, body: { uid: helper.uid, role: 'agent', zones: ['z1', 'z2'] } });
    expect(audit.at(-1)).toEqual([expect.any(String), founder.uid, 'set_role', helper.uid, expect.any(String), expect.stringContaining('agent')]);

    expect(await refresh(helper)).toMatchObject({ role: 'agent', zones: ['z1', 'z2'] });
    expect((await fs.get<User>(`users/${helper.uid}`))?.data).toMatchObject({ role: 'agent', zones: ['z1', 'z2'] });
    // An agent is staff, not admin.
    expect((await api('POST', `/v1/admin/staff/${founder.uid}/role`, helper, { role: 'farmer' })).status).toBe(403);
  });

  it('the script refuses an email that never signed in', async () => {
    const run = await runMakeAdmin('ghost@example.test');
    expect(run.status).not.toBe(0);
    expect(run.out).toContain('No account with that email');
  });
});

describe('A39 buyer and farm worker sign-up', () => {
  it('a new login signs up as a buyer or worker; an existing login keeps its role', async () => {
    const buyer = await googleSignIn('a39-buyer@example.test', 'Asha Buyer');
    const b = await api('POST', '/v1/auth/bootstrap', buyer, { language: 'hi', as: 'buyer' });
    expect(b.body).toMatchObject({ role: 'buyer', farmerId: null });
    expect((await refresh(buyer)).role).toBe('buyer');
    // Signing in again "as a farmer" never changes an existing role.
    expect((await api('POST', '/v1/auth/bootstrap', buyer, { as: 'farmer' })).body).toMatchObject({ role: 'buyer', farmerId: null });

    const worker = await googleSignIn('a39-worker@example.test', 'Ravi Worker');
    expect((await api('POST', '/v1/auth/bootstrap', worker, { as: 'worker' })).body).toMatchObject({ role: 'partner', farmerId: null });
    const claims = await refresh(worker);
    expect(claims.role).toBe('partner');
    expect(claims.partnerId).toBeUndefined();

    const farmer = await googleSignIn('a39-farmer@example.test');
    const f = await api('POST', '/v1/auth/bootstrap', farmer, {});
    expect(f.body.role).toBe('farmer');
    expect(typeof f.body.farmerId).toBe('string');
  });

  it('a buyer downloads and deletes their own data; a farmer cannot use these routes', async () => {
    const buyer = await googleSignIn('a39-erase@example.test', 'Meena Buyer');
    await api('POST', '/v1/auth/bootstrap', buyer, { as: 'buyer' });
    await refresh(buyer);
    const now = new Date().toISOString();
    await fs.set(`buyerProfiles/${buyer.uid}`, { name: 'Meena', phone: '+919800000012', villageName: 'Rampur', districtId: 'up-ballia', stateId: 'UP', cell: '873da1b2bffffff', consent: { noticeVersion: 'v1', at: now, language: 'hi' }, createdAt: now, updatedAt: now, schemaVersion: 1 });
    const exp = await api('GET', '/v1/me/export', buyer);
    expect(exp.status).toBe(200);
    expect(exp.body.buyerProfile).toMatchObject({ name: 'Meena', phone: '+919800000012' });
    expect(JSON.stringify(exp.body)).not.toContain('fcmTokens');
    expect((await api('POST', '/v1/me/erase', buyer, { confirm: 'yes' })).status).toBe(400);
    const er = await api('POST', '/v1/me/erase', buyer, { confirm: 'DELETE' });
    expect(er.status).toBe(200);
    expect(await fs.get(`buyerProfiles/${buyer.uid}`)).toBeNull();
    expect(await fs.get(`users/${buyer.uid}`)).toBeNull();

    const farmer = await googleSignIn('a39-farmer2@example.test');
    await api('POST', '/v1/auth/bootstrap', farmer, {});
    await refresh(farmer);
    expect((await api('GET', '/v1/me/export', farmer)).status).toBe(409);
  });
});

describe('0.3.1 roles after login: one person can be farmer, buyer and farm worker', () => {
  it('a new login waits for a choice, joins roles, and switches between them', async () => {
    const s = await googleSignIn('r031-new@example.test', 'Sita');
    const b = await api('POST', '/v1/auth/bootstrap', s, { language: 'hi', askRoles: true });
    expect(b.body).toMatchObject({ role: 'farmer', roles: [], farmerId: null });
    expect((await refresh(s)).farmerId).toBeUndefined();

    const j = await api('POST', '/v1/auth/roles', s, { add: ['buyer', 'farmer'], active: 'buyer' });
    expect(j.status).toBe(200);
    expect(j.body).toMatchObject({ role: 'buyer', roles: ['farmer', 'buyer'] });
    const farmerId = j.body.farmerId as string;
    expect(farmerId).toMatch(/^f_/);
    expect(await refresh(s)).toMatchObject({ role: 'buyer', farmerId });

    const sw = await api('POST', '/v1/auth/roles', s, { active: 'farmer' });
    expect(sw.body).toMatchObject({ role: 'farmer', roles: ['farmer', 'buyer'], farmerId });
    expect((await refresh(s)).role).toBe('farmer');
    // The next sign-in keeps the roles and the one in use.
    expect((await api('POST', '/v1/auth/bootstrap', s, { askRoles: true })).body).toMatchObject({ role: 'farmer', roles: ['farmer', 'buyer'], farmerId });
    // A buyer who also farms erases through the farmer's own privacy flow.
    await api('POST', '/v1/auth/roles', s, { active: 'buyer' });
    await refresh(s);
    expect((await api('POST', '/v1/me/erase', s, { confirm: 'DELETE' })).status).toBe(409);
  });

  it('a pure buyer gets no farm; a worker keeps their partnerId while using another role', async () => {
    const s = await googleSignIn('r031-buyer@example.test');
    await api('POST', '/v1/auth/bootstrap', s, { askRoles: true });
    expect((await api('POST', '/v1/auth/roles', s, { add: ['buyer'], active: 'buyer' })).body).toMatchObject({ role: 'buyer', roles: ['buyer'], farmerId: null });

    await fs.set(`users/${s.uid}`, { partnerId: 'p_r031' }, { merge: true });
    expect((await api('POST', '/v1/auth/roles', s, { add: ['worker'], active: 'worker' })).body).toMatchObject({ role: 'partner', roles: ['buyer', 'partner'], farmerId: null });
    expect(await refresh(s)).toMatchObject({ role: 'partner', partnerId: 'p_r031' });
    await api('POST', '/v1/auth/roles', s, { active: 'buyer' });
    expect((await refresh(s)).partnerId).toBeUndefined();
    expect((await fs.get<User>(`users/${s.uid}`))?.data).toMatchObject({ partnerId: 'p_r031', role: 'buyer' });
    await api('POST', '/v1/auth/roles', s, { active: 'worker' });
    expect((await refresh(s)).partnerId).toBe('p_r031');
  });

  it('logins from before keep their role; old apps and team logins behave as before', async () => {
    const old = await googleSignIn('r031-old@example.test');
    const f = await api('POST', '/v1/auth/bootstrap', old, {});
    expect(f.body).toMatchObject({ role: 'farmer', roles: ['farmer'] });
    expect(typeof f.body.farmerId).toBe('string');
    const legacyBuyer = await googleSignIn('r031-oldbuyer@example.test');
    expect((await api('POST', '/v1/auth/bootstrap', legacyBuyer, { as: 'buyer' })).body).toMatchObject({ role: 'buyer', roles: ['buyer'] });

    await fs.set(`users/${old.uid}`, { role: 'agent', zones: ['z1'] }, { merge: true });
    expect((await api('POST', '/v1/auth/roles', old, { active: 'buyer' })).status).toBe(409);
    expect((await api('POST', '/v1/auth/roles', old, { active: 'admin' })).status).toBe(400);
  });
});
