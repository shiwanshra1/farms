import { getAccessToken, type ServiceAccount, type TokenCache } from './google';

/**
 * How the Worker reaches Firebase. In production it uses the service account; for local
 * development and tests it can point at the emulators instead (loopback hosts only, so a
 * stray env var can never make production trust unsigned emulator tokens).
 */
export interface FirebaseConfig {
  projectId: string;
  /** Required unless both emulators are set. */
  sa?: ServiceAccount;
  /** KV-backed cache for the Google access token and the ID-token signing keys. */
  cache?: TokenCache;
  /** e.g. `127.0.0.1:9099` */
  authEmulatorHost?: string;
  /** e.g. `127.0.0.1:8080` */
  firestoreEmulatorHost?: string;
}

const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\]):\d{2,5}$/;

/** Returns the host when it is a loopback emulator address; throws on anything else. */
export function emulatorHost(host: string | undefined, name: string): string | undefined {
  if (!host) return undefined;
  if (!LOOPBACK.test(host)) throw new Error(`${name} must be a loopback host:port, got "${host}"`);
  return host;
}

/** Access token for REST calls: `owner` on the emulators, a service-account token otherwise. */
export async function bearer(cfg: FirebaseConfig, emulator: string | undefined): Promise<string> {
  if (emulator) return 'owner';
  if (!cfg.sa) throw new Error('Firebase service account is not configured');
  return getAccessToken(cfg.sa, cfg.cache);
}

export function identityToolkitBase(cfg: FirebaseConfig): string {
  const host = emulatorHost(cfg.authEmulatorHost, 'FIREBASE_AUTH_EMULATOR_HOST');
  return host
    ? `http://${host}/identitytoolkit.googleapis.com/v1`
    : 'https://identitytoolkit.googleapis.com/v1';
}

export function firestoreBase(cfg: FirebaseConfig): string {
  const host = emulatorHost(cfg.firestoreEmulatorHost, 'FIRESTORE_EMULATOR_HOST');
  return host ? `http://${host}/v1` : 'https://firestore.googleapis.com/v1';
}
