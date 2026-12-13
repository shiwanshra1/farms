import type { Env } from '../env';

/**
 * One audit_log row in D1 (TRD §12: every staff mutation). Ids, roles and counts only, never names,
 * phones, emails or coordinates. Best effort for jobs (`safe`), so a D1 hiccup never undoes work.
 */
export async function audit(env: Pick<Env, 'DB'>, actorUid: string, action: string, target: string, meta: Record<string, unknown> = {}): Promise<void> {
  await env.DB.prepare('INSERT INTO audit_log (id, actor_uid, action, target, at, meta) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), actorUid, action, target, new Date().toISOString(), JSON.stringify(meta))
    .run();
}

/** Same, but never throws (manual job triggers). */
export const auditSafe = (...a: Parameters<typeof audit>): Promise<void> => audit(...a).catch(() => undefined);
