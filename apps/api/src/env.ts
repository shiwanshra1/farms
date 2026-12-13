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
  /** Secret: Resend API key (B11). Never in the app or the repo. */
  RESEND_API_KEY?: string;
  /** Founder's inbox for service requests (secret or local var; not committed). */
  REQUEST_EMAIL_TO?: string;
  /** Verified sender; `onboarding@resend.dev` delivers only to the Resend account owner. */
  REQUEST_EMAIL_FROM?: string;
  /** Console origin for the farmer link in emails. */
  CONSOLE_BASE_URL?: string;
  /** MET Norway asks every client to identify itself (B8). */
  MET_USER_AGENT?: string;
  /** 'true' once Meta approves the alert templates; until then alerts go to the team's call list. */
  WHATSAPP_TEMPLATES_ENABLED?: string;
  /** Secret: Meta app secret; checks X-Hub-Signature-256 on the webhook (B12). */
  WHATSAPP_APP_SECRET?: string;
  /** Secret: token Meta echoes when subscribing the webhook. */
  WHATSAPP_VERIFY_TOKEN?: string;
  /** Secret: Cloud API access token for replies and templates. */
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  /** The business number farmers message ("LOGIN 1234"), E.164. */
  WHATSAPP_BUSINESS_NUMBER?: string;
  /** Secret (B14): Sentry DSN; unset = no error reports. */
  SENTRY_DSN?: string;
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
