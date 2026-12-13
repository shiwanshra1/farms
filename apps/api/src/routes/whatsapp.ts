import { Hono, type Context } from 'hono';
import {
  createCustomToken,
  LOGIN_RE,
  parseWebhook,
  randomCode,
  randomId,
  sendText,
  STOP_RE,
  unsignedCustomToken,
  verifySignature,
  verifyIdToken,
  waMeLink,
  InvalidTokenError,
  type Firestore,
} from '@anvaddya/server';
import {
  activePurposes,
  path,
  SCHEMA_VERSION,
  waStartReq,
  type AuthClaims,
  type ConsentRecord,
  type Farmer,
  type PhoneIndex,
  type User,
  type WaStartRes,
  type WaStatusRes,
} from '@anvaddya/shared';
import type { AppEnv, Env } from '../env';
import { ApiError } from '../lib/errors';
import { firebaseConfig, firestore } from '../lib/firebase';
import { validateJson } from '../lib/validate';
import { requireAuth } from '../middleware/auth';
import { pick } from '../i18n/risk';
import { WA_TEXT } from '../i18n/whatsapp';

/**
 * B12, TRD §6.2–6.3: WhatsApp reverse-OTP login and linking, and the Meta webhook.
 * The phone sits in the KV session for at most 10 minutes (TRD design); rate-limit keys hold
 * only a SHA-256 of the device id or phone, never the number itself.
 */
export const SESSION_TTL_S = 600;
export const STARTS_PER_DEVICE_HOUR = 5;
export const VERIFIES_PER_PHONE_DAY = 10;

interface Session {
  code: string;
  status: 'pending' | 'verified';
  expiresAt: string;
  phone?: string;
  /** Linking (§6.3): the signed-in account the phone joins. */
  linkUid?: string;
}

const sidKey = (sid: string) => `wa:sid:${sid}`;
const codeKey = (code: string) => `wa:code:${code}`;

async function sha(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Counts one use of `key` in its window; false once `max` is reached. */
async function underLimit(env: Env, key: string, max: number, ttlS: number): Promise<boolean> {
  const n = Number((await env.KV.get(key)) ?? '0');
  if (n >= max) return false;
  await env.KV.put(key, String(n + 1), { expirationTtl: ttlS });
  return true;
}

const hourOf = (d: Date) => d.toISOString().slice(0, 13);
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** Custom token: signed with the service account, or unsigned for the Auth emulator. */
async function customToken(env: Env, uid: string, claims?: Partial<AuthClaims>): Promise<string> {
  const cfg = firebaseConfig(env);
  if (cfg.sa) return createCustomToken(cfg.sa, uid, claims);
  if (cfg.authEmulatorHost) return unsignedCustomToken(env.FIREBASE_PROJECT_ID, uid, claims);
  throw new ApiError(503, 'auth_not_configured', 'Sign-in with WhatsApp is not set up yet.');
}

async function start(env: Env, deviceId: string, linkUid?: string): Promise<WaStartRes> {
  if (!env.WHATSAPP_BUSINESS_NUMBER) throw new ApiError(503, 'whatsapp_not_configured', 'WhatsApp sign-in is not set up yet.');
  const now = new Date();
  if (!(await underLimit(env, `rl:wa:dev:${await sha(deviceId)}:${hourOf(now)}`, STARTS_PER_DEVICE_HOUR, 3600))) {
    throw new ApiError(429, 'too_many_requests', 'Too many tries. Wait an hour and try again.');
  }
  // A code free among live sessions (10,000 codes; a few tries is plenty at our volume).
  let code = '';
  for (let i = 0; i < 8 && !code; i++) {
    const c4 = randomCode();
    if (!(await env.KV.get(codeKey(c4)))) code = c4;
  }
  if (!code) throw new ApiError(503, 'busy', 'Please try again in a minute.');
  const sid = randomId();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_S * 1000).toISOString();
  const session: Session = { code, status: 'pending', expiresAt, ...(linkUid ? { linkUid } : {}) };
  await env.KV.put(sidKey(sid), JSON.stringify(session), { expirationTtl: SESSION_TTL_S });
  await env.KV.put(codeKey(code), sid, { expirationTtl: SESSION_TTL_S });
  return { sid, code, waLink: waMeLink(env.WHATSAPP_BUSINESS_NUMBER, `LOGIN ${code}`), expiresAt };
}

/** Resolves a verified phone to an account (§6.2 step 4) and ends the session. */
async function finish(env: Env, sid: string, s: Session & { phone: string }): Promise<{ status: number; body: WaStatusRes }> {
  const fs = firestore(env);
  const now = new Date();
  const idx = (await fs.get<PhoneIndex>(path.phoneIndex(s.phone)))?.data;
  const done = async () => {
    await env.KV.delete(sidKey(sid));
    await env.KV.delete(codeKey(s.code));
  };

  if (s.linkUid) {
    if (idx?.uid && idx.uid !== s.linkUid) {
      await done();
      return { status: 409, body: { status: 'conflict' } };
    }
    await fs.set(path.phoneIndex(s.phone), { uid: s.linkUid, ...(idx?.farmerId ? { farmerId: idx.farmerId } : {}), createdAt: idx?.createdAt ?? now, updatedAt: now, schemaVersion: SCHEMA_VERSION });
    await done();
    return { status: 200, body: { status: 'verified', customToken: await customToken(env, s.linkUid), isNewUser: false } };
  }

  if (idx?.uid) {
    await done();
    return { status: 200, body: { status: 'verified', customToken: await customToken(env, idx.uid), isNewUser: false } };
  }
  // New login. A farmer an agent created with this phone (CSV import, F43) is attached to it.
  const uid = `wa_${randomId(10)}`;
  const farmerId = idx?.farmerId;
  if (farmerId) {
    const farmer = await fs.get<Pick<Farmer, 'authUid'>>(path.farmer(farmerId));
    if (farmer && !farmer.data.authUid) await fs.set(path.farmer(farmerId), { authUid: uid, updatedAt: now }, { merge: true });
  }
  await fs.set(path.phoneIndex(s.phone), { uid, ...(farmerId ? { farmerId } : {}), createdAt: idx?.createdAt ?? now, updatedAt: now, schemaVersion: SCHEMA_VERSION });
  await done();
  // Bootstrap then writes users/{uid} and sets these as real claims.
  const claims = farmerId ? { role: 'farmer' as const, farmerId } : undefined;
  return { status: 200, body: { status: 'verified', customToken: await customToken(env, uid, claims), isNewUser: true } };
}

async function status(c: Context<AppEnv>) {
  const sid = c.req.query('sid') ?? '';
  if (!/^[0-9a-f]{32}$/.test(sid)) throw new ApiError(400, 'invalid_sid', 'Start again.');
  const raw = await c.env.KV.get(sidKey(sid));
  const s = raw ? (JSON.parse(raw) as Session) : null;
  if (!s || Date.parse(s.expiresAt) < Date.now()) return c.json({ status: 'expired' } satisfies WaStatusRes);
  if (s.status !== 'verified' || !s.phone) return c.json({ status: 'pending' } satisfies WaStatusRes);
  const r = await finish(c.env, sid, s as Session & { phone: string });
  return c.json(r.body, r.status as 200);
}

export const waAuth = new Hono<AppEnv>()
  .post('/start', validateJson(waStartReq), async (c) => {
    // Linking from a signed-in app sends its ID token; an invalid one is refused, not ignored.
    const header = /^Bearer\s+(\S+)$/i.exec(c.req.header('authorization') ?? '')?.[1];
    const { deviceId } = c.get('body');
    if (!header) return c.json(await start(c.env, deviceId));
    try {
      return c.json(await start(c.env, deviceId, (await verifyIdToken(firebaseConfig(c.env), header)).uid));
    } catch (e) {
      if (e instanceof InvalidTokenError) throw new ApiError(401, 'invalid_token', 'Your session has expired. Sign in again.');
      throw e;
    }
  })
  .post('/link/start', requireAuth, validateJson(waStartReq), async (c) => c.json(await start(c.env, c.get('body').deviceId, c.get('user').uid)))
  .get('/status', status);

/** STOP: a new consent record without `whatsapp_alerts` (records are append-only) and the channel off. */
async function stopAlerts(fs: Firestore, phone: string): Promise<string | null> {
  const idx = (await fs.get<PhoneIndex>(path.phoneIndex(phone)))?.data;
  const farmerId = idx?.farmerId ?? (idx?.uid ? (await fs.get<Pick<User, 'farmerId'>>(path.user(idx.uid)))?.data.farmerId : undefined);
  if (!farmerId) return null;
  const farmer = (await fs.get<Pick<Farmer, 'channels' | 'language'>>(path.farmer(farmerId)))?.data;
  const now = new Date();
  const [latest] = await fs.query<ConsentRecord>('consents', { parent: path.farmer(farmerId), orderBy: [['createdAt', 'DESCENDING']], limit: 1 });
  const active = activePurposes(latest?.data);
  if (latest && active.includes('whatsapp_alerts')) {
    await fs.set(`${path.consents(farmerId)}/${randomId(10)}`, {
      noticeVersion: latest.data.noticeVersion,
      purposes: active.filter((p) => p !== 'whatsapp_alerts'),
      language: latest.data.language,
      method: 'whatsapp',
      at: now,
      createdAt: now,
      updatedAt: now,
      schemaVersion: SCHEMA_VERSION,
    });
  }
  if (farmer?.channels?.includes('whatsapp')) {
    await fs.commit([{ path: path.farmer(farmerId), data: { channels: farmer.channels.filter((ch) => ch !== 'whatsapp'), updatedAt: now }, mask: ['channels', 'updatedAt'], mustExist: true }]);
  }
  return farmer?.language ?? 'hi';
}

export const whatsapp = new Hono<AppEnv>()
  // Meta's subscription check.
  .get('/webhook', (c) => {
    const q = c.req.query();
    if (q['hub.mode'] === 'subscribe' && c.env.WHATSAPP_VERIFY_TOKEN && q['hub.verify_token'] === c.env.WHATSAPP_VERIFY_TOKEN) {
      return c.text(q['hub.challenge'] ?? '');
    }
    throw new ApiError(403, 'forbidden', 'Bad verify token.');
  })
  .post('/webhook', async (c) => {
    const env = c.env;
    const raw = await c.req.text();
    if (!env.WHATSAPP_APP_SECRET || !(await verifySignature(env.WHATSAPP_APP_SECRET, raw, c.req.header('x-hub-signature-256') ?? null))) {
      throw new ApiError(401, 'bad_signature', 'Signature check failed.');
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return c.json({ ok: true });
    }
    const replyCfg = env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID ? { token: env.WHATSAPP_TOKEN, phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID } : null;
    const reply = async (to: string, text: string) => {
      if (replyCfg) await sendText(replyCfg, to, text).catch(() => false);
    };
    const now = new Date();
    for (const m of parseWebhook(body).slice(0, 10)) {
      const phone = `+${m.from.replace(/\D/g, '')}`;
      const login = LOGIN_RE.exec(m.text);
      if (login) {
        const code = login[1]!;
        const sid = await env.KV.get(codeKey(code));
        const raw2 = sid ? await env.KV.get(sidKey(sid)) : null;
        const s = raw2 ? (JSON.parse(raw2) as Session) : null;
        if (!sid || !s || s.status !== 'pending' || Date.parse(s.expiresAt) < now.getTime()) {
          await reply(phone, pick(WA_TEXT.badCode, 'hi'));
          continue;
        }
        if (!(await underLimit(env, `rl:wa:ph:${await sha(phone)}:${dayOf(now)}`, VERIFIES_PER_PHONE_DAY, 2 * 86_400))) {
          await reply(phone, pick(WA_TEXT.tooMany, 'hi'));
          continue;
        }
        const left = Math.max(60, Math.floor((Date.parse(s.expiresAt) - now.getTime()) / 1000));
        await env.KV.put(sidKey(sid), JSON.stringify({ ...s, status: 'verified', phone } satisfies Session), { expirationTtl: left });
        await reply(phone, pick(WA_TEXT.verified, 'hi'));
      } else if (STOP_RE.test(m.text)) {
        const lang = await stopAlerts(firestore(env), phone);
        await reply(phone, pick(WA_TEXT.stopped, lang ?? 'hi'));
      }
    }
    // Always 200 after a good signature, or Meta retries the delivery.
    return c.json({ ok: true });
  });
