import { beforeAll, describe, expect, it } from 'vitest';
import { Firestore, setCustomClaims, verifyIdToken, type FirebaseConfig } from '../src';

// This package is typed for Workers, so read Node's env without pulling in Node types.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const FIRESTORE = env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const AUTH = env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
// `firebase emulators:exec` sets GCLOUD_PROJECT; the Auth emulator signs tokens for that project.
const cfg: FirebaseConfig = {
  projectId: env.GCLOUD_PROJECT ?? 'demo-anvaddya-rules',
  firestoreEmulatorHost: FIRESTORE,
  authEmulatorHost: AUTH,
};
const fs = new Firestore(cfg);

beforeAll(async () => {
  await fetch(`http://${FIRESTORE}/emulator/v1/projects/${cfg.projectId}/databases/(default)/documents`, {
    method: 'DELETE',
  });
});

describe('Firestore REST client on the emulator', () => {
  it('writes, reads, merges and deletes a document', async () => {
    const at = new Date('2026-12-12T00:00:00Z');
    await fs.set('users/u1', { role: 'farmer', zones: ['z1'], lastLoginAt: at, n: 2, x: 1.5 });
    expect((await fs.get('users/u1'))?.data).toEqual({ role: 'farmer', zones: ['z1'], lastLoginAt: at, n: 2, x: 1.5 });

    await fs.set('users/u1', { role: 'admin' }, { merge: true });
    expect((await fs.get('users/u1'))?.data).toMatchObject({ role: 'admin', zones: ['z1'] });

    await fs.delete('users/u1');
    expect(await fs.get('users/u1')).toBeNull();
  });

  it('create() refuses to overwrite', async () => {
    expect(await fs.create('phoneIndex/+919000000001', { farmerId: 'f1' })).toBe(true);
    expect(await fs.create('phoneIndex/+919000000001', { farmerId: 'f2' })).toBe(false);
    expect((await fs.get('phoneIndex/+919000000001'))?.data).toEqual({ farmerId: 'f1' });
  });

  it('adds with an auto id and queries with filters, order and limit', async () => {
    for (const [zoneId, status] of [['z1', 'draft'], ['z1', 'approved'], ['z2', 'draft']] as const) {
      await fs.add('recommendations', { zoneId, status });
    }
    const rows = await fs.query<{ zoneId: string; status: string }>('recommendations', {
      where: [['zoneId', 'EQUAL', 'z1']],
      orderBy: [['status', 'ASCENDING']],
      limit: 5,
    });
    expect(rows.map((r) => r.data.status)).toEqual(['approved', 'draft']);
  });

  it('queries a subcollection under a parent and across a collection group', async () => {
    await fs.set('farmers/f1/plots/p1', { zoneId: 'z1' });
    await fs.set('farmers/f2/plots/p2', { zoneId: 'z2' });
    expect((await fs.query('plots', { parent: 'farmers/f1' })).map((d) => d.id)).toEqual(['p1']);
    const all = await fs.query('plots', { allDescendants: true, where: [['zoneId', 'IN', ['z1', 'z2']]] });
    expect(all.map((d) => d.path).sort()).toEqual(['farmers/f1/plots/p1', 'farmers/f2/plots/p2']);
  });
});

describe('Auth emulator', () => {
  it('verifies an emulator ID token and sets custom claims', async () => {
    const base = `http://${AUTH}/identitytoolkit.googleapis.com/v1`;
    const email = `t${Date.now()}@example.test`;
    const signUp = await fetch(`${base}/accounts:signUp?key=demo-key`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'emulator-only', returnSecureToken: true }),
    });
    expect(signUp.ok).toBe(true);
    const { localId } = (await signUp.json()) as { localId: string };

    await setCustomClaims(cfg, localId, { role: 'agent', zones: ['z1'] });

    const signIn = await fetch(`${base}/accounts:signInWithPassword?key=demo-key`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'emulator-only', returnSecureToken: true }),
    });
    const { idToken } = (await signIn.json()) as { idToken: string };
    const user = await verifyIdToken(cfg, idToken);
    expect(user).toMatchObject({ uid: localId, role: 'agent', zones: ['z1'] });
  });
});
