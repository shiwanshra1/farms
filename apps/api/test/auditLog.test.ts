import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { JWKS_CACHE_KEY } from '@anvaddya/server';
import { auditListRes, type Role } from '@anvaddya/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';

const PROJECT = 'demo-anvaddya-test';
interface Sqlite {
  exec(sql: string): void;
  prepare(sql: string): { run(...a: unknown[]): unknown; get(...a: unknown[]): unknown; all(...a: unknown[]): unknown[] };
}
type NodeSqlite = { DatabaseSync: new (path: string) => Sqlite };
type NodeFs = { readdirSync(p: URL): string[]; readFileSync(p: URL, enc: 'utf8'): string };

/** D1 double on Node's SQLite with the real migrations (as in mandi.test.ts). */
async function d1(): Promise<D1Database & { raw: Sqlite }> {
  const { DatabaseSync } = (await import('node:sqlite' as string)) as NodeSqlite;
  const fs = (await import('node:fs' as string)) as NodeFs;
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    run: async () => ({ success: true, meta: db.prepare(sql).run(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ success: true, results: db.prepare(sql).all(...args) }),
  });
  return { raw: db, prepare: (sql: string) => stmt(sql) } as unknown as D1Database & { raw: Sqlite };
}

let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: JWK;
beforeAll(async () => {
  keys = await generateKeyPair('RS256', { extractable: true });
  jwk = { ...(await exportJWK(keys.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
});
const token = async (role: Role) => {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role, ...(role === 'zone_manager' ? { zones: ['z1'] } : {}) })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(`https://securetoken.google.com/${PROJECT}`)
    .setAudience(PROJECT)
    .setSubject(`u-${role}`)
    .setIssuedAt(now - 10)
    .setExpirationTime(now + 3600)
    .sign(keys.privateKey);
};
async function makeEnv() {
  const store = new Map<string, string>([[JWKS_CACHE_KEY, JSON.stringify({ keys: [jwk] })]]);
  const KV = { get: async (k: string, type?: string) => (store.has(k) ? (type === 'json' ? JSON.parse(store.get(k)!) : store.get(k)!) : null), put: async (k: string, v: string) => void store.set(k, v) };
  const DB = await d1();
  const ins = DB.raw.prepare('INSERT INTO audit_log (id, actor_uid, action, target, at, meta) VALUES (?, ?, ?, ?, ?, ?)');
  for (let i = 0; i < 60; i++) {
    const at = new Date(Date.UTC(2026, 11, 19, 8, 0, i % 55)).toISOString();
    ins.run(`id-${String(i).padStart(2, '0')}`, 'u-admin', i % 3 === 0 ? 'privacy_export' : 'set_role', `t${i}`, at, i === 1 ? 'not json' : JSON.stringify({ n: i }));
  }
  return { KV: KV as unknown as KVNamespace, DB, FIREBASE_PROJECT_ID: PROJECT } satisfies Env;
}

describe('K2 GET /v1/admin/audit', () => {
  it('admin only; newest first, 50 a page with a cursor; action prefix filter', async () => {
    const app = createApp();
    const env = await makeEnv();
    expect((await app.request('/v1/admin/audit', {}, env)).status).toBe(401);
    expect((await app.request('/v1/admin/audit', { headers: { authorization: `Bearer ${await token('zone_manager')}` } }, env)).status).toBe(403);
    const auth = { headers: { authorization: `Bearer ${await token('admin')}` } };
    const first = auditListRes.parse(await (await app.request('/v1/admin/audit', auth, env)).json());
    expect(first.rows).toHaveLength(50);
    expect(first.rows.map((r) => r.at)).toEqual([...first.rows.map((r) => r.at)].sort().reverse());
    expect(first.next).toMatch(/\|id-/);
    const second = auditListRes.parse(await (await app.request(`/v1/admin/audit?before=${encodeURIComponent(first.next!)}`, auth, env)).json());
    expect(second.rows).toHaveLength(10);
    expect(second.next).toBeNull();
    expect(new Set([...first.rows, ...second.rows].map((r) => r.id)).size).toBe(60);
    expect(second.rows.concat(first.rows).find((r) => r.id === 'id-01')!.meta).toEqual({});
    const exports = auditListRes.parse(await (await app.request('/v1/admin/audit?action=privacy_', auth, env)).json());
    expect(exports.rows).toHaveLength(20);
    expect(exports.rows.every((r) => r.action === 'privacy_export')).toBe(true);
    expect((await app.request('/v1/admin/audit?action=DROP%20TABLE', auth, env)).status).toBe(400);
    expect((await app.request('/v1/admin/audit?before=yesterday', auth, env)).status).toBe(400);
  });
});
