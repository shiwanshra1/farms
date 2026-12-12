import type { VerifiedUser } from '@anvaddya/server';

/** Worker bindings, vars and secrets (TRD §5). Later steps add the WhatsApp, Resend and other keys. */
export interface Env {
  KV: KVNamespace;
  DB: D1Database;
  FIREBASE_PROJECT_ID: string;
  /** Secret. */
  FIREBASE_CLIENT_EMAIL?: string;
  /** Secret (PEM; `\n` escapes are accepted). */
  FIREBASE_PRIVATE_KEY?: string;
  FIREBASE_WEB_API_KEY?: string;
  /** Secret: data.gov.in key for the Agmarknet mandi prices (B9). */
  DATA_GOV_IN_API_KEY?: string;
  /** Comma-separated console origins for CORS. */
  ALLOWED_ORIGINS?: string;
  /** Local development only (`.dev.vars`): loopback host:port of the emulators. */
  FIREBASE_AUTH_EMULATOR_HOST?: string;
  FIRESTORE_EMULATOR_HOST?: string;
}

export interface AppEnv {
  Bindings: Env;
  Variables: { user: VerifiedUser };
}
