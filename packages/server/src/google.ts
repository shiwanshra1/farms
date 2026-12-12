import { SignJWT, importPKCS8 } from 'jose';

/**
 * Google service-account auth for Cloudflare Workers (no firebase-admin:
 * it needs Node APIs). Uses WebCrypto through `jose`.
 */
export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export function parseServiceAccount(json: string): ServiceAccount {
  const sa = JSON.parse(json) as Partial<ServiceAccount>;
  if (!sa.project_id || !sa.client_email || !sa.private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is missing project_id, client_email or private_key');
  }
  return sa as ServiceAccount;
}

const SCOPES = [
  'https://www.googleapis.com/auth/datastore',
  'https://www.googleapis.com/auth/identitytoolkit',
  'https://www.googleapis.com/auth/firebase.messaging',
  'https://www.googleapis.com/auth/cloud-platform',
].join(' ');

interface CachedToken {
  token: string;
  exp: number;
}

/** Minimal KV-like cache so the access token is reused across requests. */
export interface TokenCache {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

let memo: CachedToken | null = null;

export async function getAccessToken(sa: ServiceAccount, cache?: TokenCache): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (memo && memo.exp - 60 > now) return memo.token;
  const cacheKey = `google:token:${sa.client_email}`;
  const cached = await cache?.get(cacheKey);
  if (cached) {
    const parsed = JSON.parse(cached) as CachedToken;
    if (parsed.exp - 60 > now) {
      memo = parsed;
      return parsed.token;
    }
  }

  const key = await importPKCS8(sa.private_key, 'RS256');
  const assertion = await new SignJWT({ scope: SCOPES })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(sa.client_email)
    .setSubject(sa.client_email)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!res.ok) throw new Error(`Google token exchange failed: ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  memo = { token: body.access_token, exp: now + body.expires_in };
  await cache?.put(cacheKey, JSON.stringify(memo), { expirationTtl: Math.max(60, body.expires_in - 120) });
  return memo.token;
}
