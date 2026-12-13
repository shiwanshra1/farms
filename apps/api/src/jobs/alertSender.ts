import { sendPush, type Firestore } from '@anvaddya/server';
import { SCHEMA_VERSION, path, type Farmer, type RiskEvent, type User } from '@anvaddya/shared';
import type { Env } from '../env';
import { firebaseConfig, firestore } from '../lib/firebase';
import { OPEN_APP, WHEN, fillText, pick } from '../i18n/risk';

/**
 * B8 alertSender (TRD §9): every 10 minutes, and once right after approval. Per farmer: 1 farmer
 * read, 1 alert create, 1 users query and a push per token (≤ 3), so FARMERS_PER_RUN keeps a run
 * under the free plan's 50 subrequests.
 */
export const FARMERS_PER_RUN = 6;
export const EVENTS_PER_RUN = 2;
const cursorKey = (eventId: string) => `alerts:cursor:${eventId}`;

export type PushFn = (msg: { token: string; title: string; body: string; data: Record<string, string> }) => Promise<boolean>;

export function defaultPush(env: Env): PushFn {
  const cfg = firebaseConfig(env);
  return async (msg) => {
    // No service account (local emulators): nothing to send through.
    if (!cfg.sa) return false;
    return sendPush(cfg.sa, msg, env.KV);
  };
}

export interface SendResult {
  eventId: string;
  alerts: number;
  pushes: number;
  needsCall: number;
  done: boolean;
}

/** The alert body (en, hi and the farmer's language): when, then the first step. Also used by home. */
export function riskAlertBody(e: Pick<RiskEvent, 'from' | 'to' | 'draft'>, lang: string): Record<string, string> {
  const body = { en: '', hi: '' } as Record<string, string>;
  for (const l of new Set(['en', 'hi', lang])) {
    const when = fillText(pick(WHEN, l), { from: e.from, to: e.to });
    const first = e.draft.steps[0] ? pick(e.draft.steps[0], l) : pick(OPEN_APP, l);
    body[l] = `${when}. ${first}`;
  }
  return body;
}

/** Sends the next batch of one approved event; marks it sent after the last farmer. */
export async function sendRiskEvent(env: Env, fs: Firestore, eventId: string, push: PushFn, farmersPerRun = FARMERS_PER_RUN): Promise<SendResult> {
  const ev = await fs.get<RiskEvent>(`riskEvents/${eventId}`);
  if (!ev || ev.data.status !== 'approved') return { eventId, alerts: 0, pushes: 0, needsCall: 0, done: true };
  const e = ev.data;
  const start = Number((await env.KV.get(cursorKey(eventId))) ?? 0);
  const batch = e.affectedFarmerIds.slice(start, start + farmersPerRun);
  const waOn = env.WHATSAPP_TEMPLATES_ENABLED === 'true';
  const res: SendResult = { eventId, alerts: 0, pushes: 0, needsCall: 0, done: false };
  const now = new Date();

  for (const farmerId of batch) {
    const farmer = (await fs.get<Pick<Farmer, 'language' | 'channels'>>(path.farmer(farmerId)))?.data;
    if (!farmer) continue;
    const lang = farmer.language ?? 'hi';
    const body = riskAlertBody(e, lang);
    // WhatsApp templates are off until Meta approves them: those farmers go on the team's call list.
    const needsCall = !waOn && farmer.channels.some((c) => c === 'whatsapp' || c === 'voice');
    const created = await fs.create(`${path.alerts(farmerId)}/${eventId}`, {
      kind: 'risk',
      title: e.draft.title,
      body,
      riskEventId: eventId,
      threat: e.threat,
      sentVia: ['app'],
      sentAt: now,
      ...(needsCall ? { needsCall: true } : {}),
      createdAt: now,
      updatedAt: now,
      schemaVersion: SCHEMA_VERSION,
    });
    if (!created) continue; // already sent by an earlier run
    res.alerts++;
    if (needsCall) res.needsCall++;
    const users = await fs.query<Pick<User, 'fcmTokens'>>('users', { where: [['farmerId', 'EQUAL', farmerId]], limit: 3 });
    const tokens = [...new Set(users.flatMap((u) => u.data.fcmTokens ?? []))].slice(-3);
    for (const token of tokens) {
      const okPush = await push({
        token,
        title: pick(e.draft.title, lang),
        body: body[lang] ?? body.hi!,
        data: { kind: 'risk', riskEventId: eventId, alertId: eventId },
      }).catch(() => false);
      if (okPush) res.pushes++;
    }
  }

  const next = start + batch.length;
  if (next >= e.affectedFarmerIds.length) {
    await fs.set(`riskEvents/${eventId}`, { status: 'sent', sentAt: now, updatedAt: now }, { merge: true });
    await env.KV.delete(cursorKey(eventId));
    res.done = true;
  } else {
    await env.KV.put(cursorKey(eventId), String(next));
  }
  return res;
}

/** Cron: approved events, oldest window first. */
export async function runAlertSender(env: Env, push: PushFn = defaultPush(env)): Promise<SendResult[]> {
  const started = new Date().toISOString();
  const fs = firestore(env);
  const out: SendResult[] = [];
  let ok = 1;
  try {
    const approved = await fs.query<RiskEvent>('riskEvents', { where: [['status', 'EQUAL', 'approved']], limit: EVENTS_PER_RUN });
    for (const ev of approved) out.push(await sendRiskEvent(env, fs, ev.id, push, Math.ceil(FARMERS_PER_RUN / approved.length)));
    return out;
  } catch (e) {
    ok = 0;
    throw e;
  } finally {
    await env.DB.prepare('INSERT OR REPLACE INTO job_runs (job, started_at, finished_at, ok, notes) VALUES (?, ?, ?, ?, ?)')
      .bind('alertSender', started, new Date().toISOString(), ok, JSON.stringify({ events: out.length, alerts: out.reduce((a, r) => a + r.alerts, 0) }))
      .run();
  }
}
