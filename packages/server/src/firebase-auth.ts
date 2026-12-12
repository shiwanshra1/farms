import { SignJWT, createRemoteJWKSet, importPKCS8, jwtVerify, type JWTPayload } from 'jose';
import type { AuthClaims } from '@anvaddya/shared';
import { getAccessToken, type ServiceAccount, type TokenCache } from './google';

const IDENTITY_TOOLKIT_AUD = 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';

/**
 * Mints a Firebase custom token. The app calls signInWithCustomToken() with it.
 * This is how WhatsApp login works on the free Spark plan.
 */
export async function createCustomToken(sa: ServiceAccount, uid: string, claims?: Partial<AuthClaims>): Promise<string> {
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

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

export interface VerifiedUser extends JWTPayload {
  uid: string;
  role?: AuthClaims['role'];
  farmerId?: string;
  zones?: string[];
  states?: string[];
  email?: string;
  phone_number?: string;
  firebase?: { sign_in_provider?: string };
}

/** Verifies a Firebase ID token sent as `Authorization: Bearer <token>`. */
export async function verifyIdToken(projectId: string, token: string): Promise<VerifiedUser> {
  const { payload } = await jwtVerify(token, JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    algorithms: ['RS256'],
  });
  if (!payload.sub) throw new Error('Token has no subject');
  return { ...(payload as VerifiedUser), uid: payload.sub };
}

/** Sets custom claims (role, farmerId, zones). The client must refresh its ID token after. */
export async function setCustomClaims(sa: ServiceAccount, uid: string, claims: AuthClaims, cache?: TokenCache): Promise<void> {
  const body = JSON.stringify(claims);
  if (body.length > 1000) throw new Error('Custom claims exceed 1,000 bytes; keep zone lists in users/{uid}');
  const token = await getAccessToken(sa, cache);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${sa.project_id}/accounts:update`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ localId: uid, customAttributes: body }),
  });
  if (!res.ok) throw new Error(`setCustomClaims failed: ${res.status} ${await res.text()}`);
}

/** Deletes a Firebase Auth user (used by the DPDP deletion job). */
export async function deleteAuthUser(sa: ServiceAccount, uid: string, cache?: TokenCache): Promise<void> {
  const token = await getAccessToken(sa, cache);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${sa.project_id}/accounts:delete`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ localId: uid }),
  });
  if (!res.ok && res.status !== 400) throw new Error(`deleteAuthUser failed: ${res.status} ${await res.text()}`);
}
