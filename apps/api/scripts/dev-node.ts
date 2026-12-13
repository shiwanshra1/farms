/**
 * Runs the Worker app in Node on port 8787, for machines where `wrangler dev` cannot start
 * (workerd blocked by Windows Application Control). Emulators only: it refuses to start unless
 * both emulator hosts are loopback, so it can never touch production data.
 *
 *   pnpm emulators            # in another terminal
 *   pnpm --filter @anvaddya/api dev:node
 *
 * KV is in memory (the content bundle is built from packages/content at start); D1 is node:sqlite
 * in memory with every migration applied.
 */
import { createServer } from 'node:http';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { CONTENT_BUNDLE_KEY, CONTENT_VERSION_KEY } from '../src/content/bundle';
import { buildFromPackage } from './content';

const PORT = Number(process.env.PORT ?? 8787);

function devVars(): Record<string, string> {
  const file = new URL('../.dev.vars', import.meta.url);
  const out: Record<string, string> = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    const [, key, value] = m ?? [];
    if (key && value) out[key] = value;
  }
  return out;
}

const vars = { ...devVars(), ...process.env } as Record<string, string | undefined>;
const loopback = (h?: string) => !!h && /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(h);
const authHost = vars.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const fsHost = vars.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
if (!loopback(authHost) || !loopback(fsHost)) {
  process.stderr.write('dev:node runs against the Firebase emulators only (loopback hosts).\n');
  process.exit(1);
}

function kv(): KVNamespace {
  const store = new Map<string, string>();
  const ns = {
    get: async (k: string) => store.get(k) ?? null,
    put: async (k: string, v: string) => void store.set(k, v),
    delete: async (k: string) => void store.delete(k),
  };
  return ns as unknown as KVNamespace; // the routes use get/put/delete only
}

function d1(): D1Database {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new URL(f, dir), 'utf8'));
  }
  const stmt = (sql: string, args: SQLInputValue[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a as SQLInputValue[]),
    run: async () => ({ success: true, meta: db.prepare(sql).run(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ success: true, results: db.prepare(sql).all(...args) }),
  });
  type Stmt = ReturnType<typeof stmt>;
  return {
    prepare: (sql: string) => stmt(sql),
    batch: async (list: Stmt[]) => Promise.all(list.map((s) => s.run())),
  } as unknown as D1Database; // prepare/bind/run/first/all/batch only
}

const env: Env = {
  KV: kv(),
  DB: d1(),
  FIREBASE_PROJECT_ID: vars.FIREBASE_PROJECT_ID ?? 'anvaddya-farms',
  FIREBASE_AUTH_EMULATOR_HOST: authHost,
  FIRESTORE_EMULATOR_HOST: fsHost,
  ALLOWED_ORIGINS: vars.ALLOWED_ORIGINS ?? 'http://localhost:3000',
  DATA_GOV_IN_API_KEY: vars.DATA_GOV_IN_API_KEY,
  RESEND_API_KEY: vars.RESEND_API_KEY,
  REQUEST_EMAIL_TO: vars.REQUEST_EMAIL_TO,
  REQUEST_EMAIL_FROM: vars.REQUEST_EMAIL_FROM,
  CONSOLE_BASE_URL: vars.CONSOLE_BASE_URL ?? 'http://localhost:3000',
  MET_USER_AGENT: vars.MET_USER_AGENT ?? 'AnvaddyaFarms/1.0 (+https://anvaddya.in)',
  WHATSAPP_TEMPLATES_ENABLED: vars.WHATSAPP_TEMPLATES_ENABLED ?? 'false',
  // A15: WhatsApp login locally. Without Meta keys, a test secret lets a signed webhook POST stand in for Meta.
  WHATSAPP_APP_SECRET: vars.WHATSAPP_APP_SECRET,
  WHATSAPP_VERIFY_TOKEN: vars.WHATSAPP_VERIFY_TOKEN,
  WHATSAPP_TOKEN: vars.WHATSAPP_TOKEN,
  WHATSAPP_PHONE_NUMBER_ID: vars.WHATSAPP_PHONE_NUMBER_ID,
  WHATSAPP_BUSINESS_NUMBER: vars.WHATSAPP_BUSINESS_NUMBER,
  // A local service account (git-ignored .dev.vars) lets alert pushes reach a real phone; absent, pushes are skipped.
  FIREBASE_CLIENT_EMAIL: vars.FIREBASE_CLIENT_EMAIL,
  FIREBASE_PRIVATE_KEY: vars.FIREBASE_PRIVATE_KEY,
};

const app = createApp();

// Same as `content:publish`, into the in-memory KV.
const { bundle, json } = await buildFromPackage();
await env.KV.put(CONTENT_BUNDLE_KEY, json);
await env.KV.put(CONTENT_VERSION_KEY, bundle.version);

createServer(async (req, res) => {
  try {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const request = new Request(`http://${req.headers.host ?? `localhost:${PORT}`}${req.url ?? '/'}`, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });
    const response = await app.fetch(request, env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
    process.stdout.write(`${req.method} ${req.url} ${response.status}\n`);
  } catch (e) {
    res.writeHead(500).end();
    process.stderr.write(`dev:node error: ${e instanceof Error ? e.message : String(e)}\n`);
  }
}).listen(PORT, '0.0.0.0', () => {
  process.stdout.write(`API (Node) on http://localhost:${PORT} → project ${env.FIREBASE_PROJECT_ID}, emulators ${authHost} / ${fsHost}\n`);
});
