import {
  SignJWT,
  createLocalJWKSet,
  decodeJwt,
  decodeProtectedHeader,
  errors,
  importPKCS8,
  jwtVerify,
  type JSONWebKeySet,
  type JWTPayload,
} from 'jose';
import type { AuthClaims } from '@anvaddya/shared';
import type { ServiceAccount } from './google';
import { bearer, emulatorHost, identityToolkitBase, type FirebaseConfig } from './config';

const IDENTITY_TOOLKIT_AUD =
  'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';

/**
 * Mints a Firebase custom token. The app calls signInWithCustomToken() with it.
 * This is how WhatsApp login works on the free Spark plan.
 */
export async function createCustomToken(
  sa: ServiceAccount,
  uid: string,
  claims?: Partial<AuthClaims>,
): Promise<string> {
  if (uid.length > 128) throw new Error('uid too long');
  const key = await importPKCS8(sa.private_key, 'RS256');
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ uid, ...(claims ? { claims } : {}) })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(sa.client_email)
    .setSubject(sa.client_email)
    .setAudience(IDENTITY_TOOLKIT_AUD)
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
}

/**
 * The Auth emulator accepts unsigned custom tokens (alg "none"); used only when no service
 * account is configured and the emulator host is set (local dev and tests).
 */
export function unsignedCustomToken(projectId: string, uid: string, claims?: Partial<AuthClaims>): string {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const now = Math.floor(Date.now() / 1000);
  const body = { aud: IDENTITY_TOOLKIT_AUD, iat: now, exp: now + 3600, iss: `firebase-auth-emulator@${projectId}.iam.gserviceaccount.com`, sub: `firebase-auth-emulator@${projectId}.iam.gserviceaccount.com`, uid, ...(claims ? { claims } : {}) };
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64(body)}.`;
}

export interface VerifiedUser extends JWTPayload {
  uid: string;
  role?: AuthClaims['role'];
  farmerId?: string;
  partnerId?: string;
  zones?: string[];
  email?: string;
  phone_number?: string;
  firebase?: { sign_in_provider?: string; identities?: Record<string, unknown> };
}

/** Thrown for any token problem; the API maps it to 401. */
export class InvalidTokenError extends Error {
  override name = 'InvalidTokenError';
}

export const SECURETOKEN_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
export const JWKS_CACHE_KEY = 'jwks:securetoken';
const JWKS_TTL_S = 3600;

async function signingKeys(cfg: FirebaseConfig, refresh: boolean): Promise<JSONWebKeySet> {
  if (!refresh) {
    const cached = await cfg.cache?.get(JWKS_CACHE_KEY);
    if (cached) return JSON.parse(cached) as JSONWebKeySet;
  }
  const res = await fetch(SECURETOKEN_JWKS_URL);
  if (!res.ok) throw new Error(`Could not fetch Firebase signing keys: ${res.status}`);
  const jwks = (await res.json()) as JSONWebKeySet;
  await cfg.cache?.put(JWKS_CACHE_KEY, JSON.stringify(jwks), { expirationTtl: JWKS_TTL_S });
  return jwks;
}

function asUser(payload: JWTPayload): VerifiedUser {
  if (!payload.sub) throw new InvalidTokenError('Token has no subject');
  return { ...(payload as VerifiedUser), uid: payload.sub };
}

/**
 * Verifies a Firebase ID token (`Authorization: Bearer <token>`). Signing keys come from KV
 * (`jwks:securetoken`, 1 h) and are refetched once if Google rotated them.
 * With the Auth emulator configured, accepts the emulator's unsigned tokens instead.
 */
export async function verifyIdToken(cfg: FirebaseConfig, token: string): Promise<VerifiedUser> {
  const issuer = `https://securetoken.google.com/${cfg.projectId}`;

  if (emulatorHost(cfg.authEmulatorHost, 'FIREBASE_AUTH_EMULATOR_HOST')) {
    let payload: JWTPayload;
    try {
      if (decodeProtectedHeader(token).alg !== 'none') throw new Error('not an emulator token');
      payload = decodeJwt(token);
    } catch {
      throw new InvalidTokenError('Malformed token');
    }
    const now = Math.floor(Date.now() / 1000);
    if (payload.iss !== issuer || payload.aud !== cfg.projectId) {
      throw new InvalidTokenError('Token is for another project');
    }
    if (typeof payload.exp !== 'number' || payload.exp < now) {
      throw new InvalidTokenError('Token expired');
    }
    return asUser(payload);
  }

  const verify = async (refresh: boolean) =>
    jwtVerify(token, createLocalJWKSet(await signingKeys(cfg, refresh)), {
      issuer,
      audience: cfg.projectId,
      algorithms: ['RS256'],
    });
  try {
    try {
      return asUser((await verify(false)).payload);
    } catch (err) {
      if (err instanceof errors.JWKSNoMatchingKey) return asUser((await verify(true)).payload);
      throw err;
    }
  } catch (err) {
    if (err instanceof InvalidTokenError) throw err;
    if (err instanceof errors.JOSEError) throw new InvalidTokenError(err.code);
    throw err;
  }
}

async function identityToolkit(cfg: FirebaseConfig, op: string, body: unknown): Promise<Response> {
  const token = await bearer(cfg, cfg.authEmulatorHost);
  return fetch(`${identityToolkitBase(cfg)}/projects/${cfg.projectId}/accounts:${op}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** Sets custom claims (role, farmerId, zones). The client must refresh its ID token after. */
export async function setCustomClaims(cfg: FirebaseConfig, uid: string, claims: AuthClaims): Promise<void> {
  const body = JSON.stringify(claims);
  if (body.length > 1000) throw new Error('Custom claims exceed 1,000 bytes; keep zone lists in users/{uid}');
  const res = await identityToolkit(cfg, 'update', { localId: uid, customAttributes: body });
  if (!res.ok) throw new Error(`setCustomClaims failed: ${res.status} ${await res.text()}`);
}

/** Deletes a Firebase Auth user (used by the DPDP deletion job). */
export async function deleteAuthUser(cfg: FirebaseConfig, uid: string): Promise<void> {
  const res = await identityToolkit(cfg, 'delete', { localId: uid });
  if (!res.ok && res.status !== 400) throw new Error(`deleteAuthUser failed: ${res.status} ${await res.text()}`);
}

export interface AuthAccount {
  localId: string;
  email?: string;
  displayName?: string;
  customAttributes?: string;
}

/** Looks up a Firebase Auth account by email (for the one-off make-admin script). */
export async function lookupUserByEmail(cfg: FirebaseConfig, email: string): Promise<AuthAccount | null> {
  const res = await identityToolkit(cfg, 'lookup', { email: [email.trim().toLowerCase()] });
  if (!res.ok) throw new Error(`lookupUserByEmail failed: ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { users?: AuthAccount[] };
  return body.users?.[0] ?? null;
}
