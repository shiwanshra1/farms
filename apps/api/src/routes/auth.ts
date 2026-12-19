import { Hono } from 'hono';
import { z } from 'zod';
import { setCustomClaims } from '@anvaddya/server';
import {
  SCHEMA_VERSION,
  bootstrapReq,
  col,
  isPersona,
  personaOf,
  rolesReq,
  path,
  user as userSchema,
  type BootstrapRes,
  type Farmer,
  type Persona,
  type User,
} from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { firebaseConfig, firestore } from '../lib/firebase';
import { newFarmerId, normalizeClaims, sameClaims } from '../lib/claims';
import { validateJson } from '../lib/validate';
import { ApiError } from '../lib/errors';
import { requireAuth } from '../middleware/auth';

const PROVIDER: Record<string, User['providers'][number]> = { 'google.com': 'google', custom: 'whatsapp' };

/**
 * POST /v1/auth/bootstrap (TRD §6.1). Called after every sign-in. Creates or refreshes
 * users/{uid} and emailIndex, attaches a farmer an agent created with the same email, and sets
 * claims. A brand-new login becomes a `farmer` with a fresh farmerId (the profile itself is
 * written by onboarding, which the rules allow once the claim is there).
 * Cost: 1–2 reads (users, farmers-by-email when no farmer yet), 2–3 writes (+1 a day: lastActiveAt).
 */
/** The IST calendar day of a moment, or '' when unknown. */
const istDay = (v: unknown): string => {
  const ms = v instanceof Date ? v.getTime() : typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(ms) ? new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10) : '';
};

export const auth = new Hono<AppEnv>().post('/bootstrap', requireAuth, validateJson(bootstrapReq), async (c) => {
  const token = c.get('user');
  const fs = firestore(c.env);
  const now = new Date().toISOString();
  const email = token.email?.trim().toLowerCase();

  const existing = (await fs.get<User>(path.user(token.uid)))?.data;
  // A39: a brand-new login may sign up as a buyer or a farm worker; existing roles never change here.
  const { as: signUpAs, askRoles } = c.get('body');
  const role = existing?.role ?? (signUpAs === 'buyer' ? 'buyer' : signUpAs === 'worker' ? 'partner' : 'farmer');
  let farmerId = existing?.farmerId ?? (role === 'farmer' ? token.farmerId : undefined);

  // An agent may have created this farmer before they ever signed in (F43).
  if (!farmerId && role === 'farmer' && email && token.email_verified === true) {
    const [match] = await fs.query<Farmer>(col.farmers, { where: [['email', 'EQUAL', email]], limit: 1 });
    if (match && !match.data.authUid) {
      await fs.set(path.farmer(match.id), { authUid: token.uid, updatedAt: now }, { merge: true });
      farmerId = match.id;
    }
  }
  // 0.3.1: every role this person holds. A brand-new login has not chosen yet (the app asks after
  // consent), unless an older app sent its sign-up choice or an agent already made their farm.
  // Logins from before keep their one role. The farmerId comes once they join as a farmer.
  const roles: Persona[] =
    existing?.roles ?? (existing ? legacyRoles(existing.role, existing.farmerId ?? farmerId) : signUpAs ? [personaOf(signUpAs)] : farmerId || !askRoles ? ['farmer'] : []);
  if (!farmerId && role === 'farmer' && roles.includes('farmer')) farmerId = newFarmerId();
  const partnerId = existing?.partnerId ?? token.partnerId;

  // The sign-in method plus any linked identity (A15: a WhatsApp user who links Google).
  const linked = [token.firebase?.sign_in_provider ?? '', ...Object.keys(token.firebase?.identities ?? {})];
  const fresh = linked.map((p) => PROVIDER[p]).filter((p): p is User['providers'][number] => !!p);
  const providers = [...new Set([...(existing?.providers ?? []), ...fresh])];
  const doc = userSchema.parse({
    role,
    roles,
    ...(partnerId ? { partnerId } : {}),
    ...(existing?.zones ? { zones: existing.zones } : {}),
    ...(farmerId ? { farmerId } : {}),
    displayName: (existing?.displayName ?? (typeof token.name === 'string' ? token.name : '')).slice(0, 80),
    providers,
    lastLoginAt: now,
    ...(existing?.fcmTokens ? { fcmTokens: existing.fcmTokens } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
  });
  // notifyMe (A16) is not in the shared user schema yet (proposed); keep it across sign-ins.
  const notifyMe = (existing as (User & { notifyMe?: unknown }) | undefined)?.notifyMe;
  await fs.set(path.user(token.uid), { ...doc, ...(Array.isArray(notifyMe) ? { notifyMe } : {}) });
  // B10: the daily home pass covers farmers active in the last 30 days. Stamped on the first
  // sign-in of each IST day (at most one write a day); a profile not written yet is left alone.
  if (farmerId && (role === 'farmer' || role === 'partner') && istDay(existing?.lastLoginAt) !== istDay(now)) {
    await fs
      .commit([{ path: path.farmer(farmerId), data: { lastActiveAt: new Date(now) }, mask: ['lastActiveAt'], mustExist: true }])
      .catch(() => undefined);
  }
  if (email) {
    await fs.set(path.emailIndex(email), { uid: token.uid, updatedAt: now, createdAt: now, schemaVersion: SCHEMA_VERSION });
  }

  // A29: a verified partner keeps their partnerId claim across sign-ins.
  const want = normalizeClaims({ role, ...(farmerId ? { farmerId } : {}), ...(existing?.zones ? { zones: existing.zones } : {}), ...(role === 'partner' && partnerId ? { partnerId } : {}) });
  const claimsChanged = !sameClaims(token, want);
  if (claimsChanged) await setCustomClaims(firebaseConfig(c.env), token.uid, want);

  return c.json({ uid: token.uid, role, roles, farmerId: farmerId ?? null, claimsChanged } satisfies BootstrapRes);
});

/** The roles of a login from before 0.3.1: its one role, plus farmer for a partner who farms. */
function legacyRoles(role: string, farmerId: string | undefined): Persona[] {
  if (!isPersona(role)) return [];
  return role === 'partner' && farmerId ? ['farmer', 'partner'] : [role];
}

/**
 * POST /v1/auth/roles (founder, 19 Dec): join more roles (farmer, buyer, farm worker) and choose
 * the one in use. Login stays plain Google; the app asks after consent and from Me → My roles.
 * Joining as a farmer gives a farmerId; a verified worker keeps their partnerId. Staff logins are
 * refused (their role is set in the console). Cost: 1 read, 1 write, + claims when they change.
 */
auth.post('/roles', requireAuth, validateJson(rolesReq), async (c) => {
  const token = c.get('user');
  const { add, active } = c.get('body');
  const fs = firestore(c.env);
  const existing = (await fs.get<User>(path.user(token.uid)))?.data;
  if (!existing) throw new ApiError(409, 'no_user', 'Sign in first.');
  if (!isPersona(existing.role)) throw new ApiError(409, 'staff_login', 'Team logins change roles in the console.');
  const have = existing.roles ?? legacyRoles(existing.role, existing.farmerId);
  const roles = [...new Set<Persona>([...have, ...add.map(personaOf), personaOf(active)])].sort(
    (a, b) => ['farmer', 'buyer', 'partner'].indexOf(a) - ['farmer', 'buyer', 'partner'].indexOf(b),
  );
  const role = personaOf(active);
  const farmerId = existing.farmerId ?? (roles.includes('farmer') ? newFarmerId() : undefined);
  const partnerId = existing.partnerId ?? token.partnerId;
  const now = new Date().toISOString();
  await fs.set(path.user(token.uid), { role, roles, ...(farmerId ? { farmerId } : {}), ...(partnerId ? { partnerId } : {}), updatedAt: now }, { merge: true });
  const want = normalizeClaims({ role, ...(farmerId ? { farmerId } : {}), ...(role === 'partner' && partnerId ? { partnerId } : {}) });
  const claimsChanged = !sameClaims(token, want);
  if (claimsChanged) await setCustomClaims(firebaseConfig(c.env), token.uid, want);
  return c.json({ uid: token.uid, role, roles, farmerId: farmerId ?? null, claimsChanged } satisfies BootstrapRes);
});

/** PROPOSED for packages/shared/src/api.ts (founder-gated): the app's FCM token (B8). */
export const pushTokenReq = z.object({ token: z.string().min(20).max(4096) });

/**
 * POST /v1/auth/push-token: keeps the newest 3 FCM tokens on users/{uid} (TRD §11), which the
 * app cannot write itself. Cost: 1 read, 1 write (none when the token is already last).
 */
auth.post('/push-token', requireAuth, validateJson(pushTokenReq), async (c) => {
  const uid = c.get('user').uid;
  const { token } = c.get('body');
  const fs = firestore(c.env);
  const existing = (await fs.get<User>(path.user(uid)))?.data;
  if (!existing) throw new ApiError(409, 'no_user', 'Sign in first.');
  const list = existing.fcmTokens ?? [];
  if (list[list.length - 1] === token) return c.json({ tokens: list.length });
  const fcmTokens = [...list.filter((t) => t !== token), token].slice(-3);
  await fs.set(path.user(uid), { fcmTokens, updatedAt: new Date() }, { merge: true });
  return c.json({ tokens: fcmTokens.length });
});

/** PROPOSED for packages/shared (founder-gated): a Coming soon feature key, e.g. `crop_doctor`. */
export const notifyMeReq = z.object({ feature: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/), on: z.boolean() });
export const NOTIFY_ME_MAX = 40;

/**
 * POST /v1/auth/notify-me: the Coming soon screen's Notify me switch (PRD §4A), saved as
 * users/{uid}.notifyMe[] (the app cannot write users/{uid}). Cost: 1 read, 1 write (none if unchanged).
 */
auth.post('/notify-me', requireAuth, validateJson(notifyMeReq), async (c) => {
  const uid = c.get('user').uid;
  const { feature, on } = c.get('body');
  const fs = firestore(c.env);
  const existing = (await fs.get<User & { notifyMe?: string[] }>(path.user(uid)))?.data;
  if (!existing) throw new ApiError(409, 'no_user', 'Sign in first.');
  const list = Array.isArray(existing.notifyMe) ? existing.notifyMe.filter((f) => typeof f === 'string') : [];
  const next = on ? [...new Set([...list, feature])].slice(-NOTIFY_ME_MAX) : list.filter((f) => f !== feature);
  if (next.length !== list.length || next.some((f, i) => f !== list[i])) {
    await fs.set(path.user(uid), { notifyMe: next, updatedAt: new Date() }, { merge: true });
  }
  return c.json({ notifyMe: next });
});
