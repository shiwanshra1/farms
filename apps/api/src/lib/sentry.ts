import type { Env } from '../env';
import { redactApiKey } from '@anvaddya/server';

/**
 * B14: error reports to Sentry without an SDK (Workers Free bundle stays small). Sends only the error
 * type, a scrubbed message and where it happened: no request bodies, headers, tokens, names, phones,
 * emails or coordinates (AGENTS.md, TRD §12). Does nothing without SENTRY_DSN.
 */
export interface SentryDsn {
  url: string;
  key: string;
}

export function parseDsn(dsn: string | undefined): SentryDsn | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const project = u.pathname.replace(/^\//, '');
    if (!u.username || !/^\d+$/.test(project)) return null;
    return { url: `${u.protocol}//${u.host}/api/${project}/envelope/`, key: u.username };
  } catch {
    return null;
  }
}

const PHONE = /\+?\d[\d\s-]{8,}\d/g;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;
const COORD = /-?\d{1,3}\.\d{3,}/g;
const TOKEN = /\b[A-Za-z0-9_-]{24,}\b/g;

/** Strips anything that could be personal data or a secret from a message. */
export function scrub(text: string): string {
  return redactApiKey(text).replace(EMAIL, '[email]').replace(PHONE, '[number]').replace(COORD, '[coord]').replace(TOKEN, '[id]').slice(0, 200);
}

export function errorEvent(err: unknown, where: string, release = 'api@0.1.0'): Record<string, unknown> {
  const type = err instanceof Error ? err.name : typeof err;
  const message = err instanceof Error ? scrub(err.message) : '';
  return {
    event_id: crypto.randomUUID().replace(/-/g, ''),
    timestamp: Date.now() / 1000,
    platform: 'javascript',
    level: 'error',
    release,
    tags: { where },
    exception: { values: [{ type, value: message }] },
  };
}

export async function reportError(env: Pick<Env, 'SENTRY_DSN'>, err: unknown, where: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const dsn = parseDsn(env.SENTRY_DSN);
  if (!dsn) return;
  const event = errorEvent(err, where);
  const body = `${JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString() })}\n${JSON.stringify({ type: 'event' })}\n${JSON.stringify(event)}`;
  try {
    await fetchImpl(dsn.url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-sentry-envelope', 'x-sentry-auth': `Sentry sentry_version=7, sentry_key=${dsn.key}, sentry_client=anvaddya-worker/0.1` },
      body,
    });
  } catch {
    // Reporting must never break the request or the job.
  }
}
