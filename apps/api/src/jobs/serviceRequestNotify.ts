import { EmailError, sendEmail, type VerifiedUser } from '@anvaddya/server';
import { SERVICE_REQUESTS_PER_DAY, col, path, serviceRequest } from '@anvaddya/shared';
import { runMlMonitor } from './mlMonitor';
import type { Env } from '../env';
import { ApiError } from '../lib/errors';
import { firestore } from '../lib/firebase';
import { CONTENT_BUNDLE_KEY, fullBundle } from '../content/bundle';
import { serviceRequestEmail } from '../email/serviceRequestEmail';
import { istToday } from './mandiImport';

/** TRD §10: the daily job retries a failed email up to 5 attempts in all. */
export const MAX_EMAIL_ATTEMPTS = 5;
/** Daily retries per run: each costs ~4 subrequests (Workers Free: 50). */
export const RETRIES_PER_RUN = 10;
/** A pending request older than this was saved offline or its notify call was lost. */
export const PENDING_GRACE_MS = 15 * 60_000;

const fields = serviceRequest.pick({
  farmerId: true,
  zoneId: true,
  type: true,
  location: true,
  plotId: true,
  districtId: true,
  stateId: true,
  date: true,
  flexible: true,
  quantity: true,
  details: true,
  callPhone: true,
  refId: true,
  land: true,
  emailStatus: true,
  emailAttempts: true,
});

export interface NotifyResult {
  id: string;
  emailStatus: 'pending' | 'sent' | 'failed';
  emailAttempts: number;
  skipped?: 'already_sent' | 'max_attempts';
}

const dayKey = (farmerId: string) => `sr:day:${farmerId}:${istToday()}`;

async function place(env: Env, districtId?: string, stateId?: string): Promise<string> {
  const raw = await env.KV.get(CONTENT_BUNDLE_KEY);
  const parsed = raw ? fullBundle.safeParse(JSON.parse(raw)) : null;
  const d = parsed?.success ? parsed.data.districts.find((x) => x.id === districtId) : undefined;
  return [d?.name.en ?? districtId, stateId].filter(Boolean).join(', ');
}

/**
 * POST /service-requests/:id/notify and the daily retry: emails the founder about one request
 * (Resend) and records `emailStatus`. Idempotent: a sent request is skipped, and Resend gets an
 * idempotency key per attempt. `user` is set for the app's call (owner check + 5 a day).
 */
export async function notifyServiceRequest(
  env: Env,
  id: string,
  opts: { user?: VerifiedUser; fetchImpl?: typeof fetch } = {},
): Promise<NotifyResult> {
  if (!env.RESEND_API_KEY || !env.REQUEST_EMAIL_TO || !env.REQUEST_EMAIL_FROM) {
    throw new ApiError(503, 'email_not_configured', 'Email is not set up yet.');
  }
  const fs = firestore(env);
  const doc = await fs.get(path.serviceRequest(id));
  if (!doc) throw new ApiError(404, 'not_found', 'No such request.');
  const parsed = fields.safeParse(doc.data);
  if (!parsed.success) throw new ApiError(422, 'invalid_request', 'This request is incomplete.');
  const req = parsed.data;
  // A36: a field agent or zone manager may send one they raised for a farmer in their zone.
  const staffInZone = (u: VerifiedUser) => (u.role === 'agent' || u.role === 'zone_manager') && !!req.zoneId && (u.zones ?? []).includes(req.zoneId);
  if (opts.user && opts.user.role !== 'admin' && opts.user.farmerId !== req.farmerId && !staffInZone(opts.user)) {
    throw new ApiError(403, 'forbidden', 'You do not have access to this.');
  }
  if (req.emailStatus === 'sent')
    return { id, emailStatus: 'sent', emailAttempts: req.emailAttempts, skipped: 'already_sent' };
  if (req.emailAttempts >= MAX_EMAIL_ATTEMPTS)
    return {
      id,
      emailStatus: req.emailStatus,
      emailAttempts: req.emailAttempts,
      skipped: 'max_attempts',
    };

  // 5 requests per farmer per day (Resend free: 100 emails a day). Counted on the first attempt only.
  if (opts.user && req.emailAttempts === 0) {
    const key = dayKey(req.farmerId);
    const count = Number((await env.KV.get(key)) ?? '0');
    if (count >= SERVICE_REQUESTS_PER_DAY) {
      // Kept for the console, never emailed or retried.
      await fs.set(
        path.serviceRequest(id),
        { emailStatus: 'failed', emailAttempts: MAX_EMAIL_ATTEMPTS, updatedAt: new Date() },
        { merge: true },
      );
      throw new ApiError(
        429,
        'too_many_requests',
        'You have sent 5 requests today. Our team will call you; try again tomorrow.',
      );
    }
    await env.KV.put(key, String(count + 1), { expirationTtl: 2 * 86_400 });
  }

  const [farmer, plot, where] = await Promise.all([
    fs.get(path.farmer(req.farmerId)),
    req.plotId ? fs.get(path.plot(req.farmerId, req.plotId)) : Promise.resolve(null),
    place(env, req.districtId, req.stateId),
  ]);
  const f = farmer?.data ?? {};
  const p = plot?.data ?? null;
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  const msg = serviceRequestEmail({
    id,
    req,
    farmer: farmer ? { name: str(f.name), phone: str(f.phone), language: str(f.language) } : null,
    plot: p
      ? { name: str(p.name), areaAcres: typeof p.areaAcres === 'number' ? p.areaAcres : undefined }
      : null,
    place: where,
    consoleBaseUrl: env.CONSOLE_BASE_URL ?? 'http://localhost:3000',
    from: env.REQUEST_EMAIL_FROM,
    to: env.REQUEST_EMAIL_TO,
  });

  const attempts = req.emailAttempts + 1;
  let status: 'sent' | 'failed' = 'sent';
  try {
    await sendEmail(env.RESEND_API_KEY, msg, `sr-${id}-${attempts}`, opts.fetchImpl);
  } catch (e) {
    if (!(e instanceof EmailError) && !(e instanceof TypeError)) throw e;
    status = 'failed';
  }
  await fs.set(
    path.serviceRequest(id),
    { emailStatus: status, emailAttempts: attempts, updatedAt: new Date() },
    { merge: true },
  );
  return { id, emailStatus: status, emailAttempts: attempts };
}

export interface DailyResult {
  tried: number;
  sent: number;
  failed: number;
}

/** `daily` (TRD §10, 02:30 IST), email part: retry failed and stale pending requests. */
export async function retryServiceRequestEmails(
  env: Env,
  opts: { fetchImpl?: typeof fetch; now?: Date } = {},
): Promise<DailyResult> {
  const fs = firestore(env);
  const now = (opts.now ?? new Date()).getTime();
  const [failed, pending] = await Promise.all([
    fs.query(col.serviceRequests, {
      where: [['emailStatus', 'EQUAL', 'failed']],
      limit: 3 * RETRIES_PER_RUN,
    }),
    fs.query(col.serviceRequests, {
      where: [['emailStatus', 'EQUAL', 'pending']],
      limit: 3 * RETRIES_PER_RUN,
    }),
  ]);
  const due = [
    ...failed.filter((d) => Number(d.data.emailAttempts ?? 0) < MAX_EMAIL_ATTEMPTS),
    ...pending.filter((d) => {
      const at = d.data.updatedAt ?? d.data.createdAt;
      return at instanceof Date && now - at.getTime() > PENDING_GRACE_MS;
    }),
  ].slice(0, RETRIES_PER_RUN);
  const out: DailyResult = { tried: 0, sent: 0, failed: 0 };
  for (const d of due) {
    out.tried++;
    try {
      const r = await notifyServiceRequest(env, d.id, { fetchImpl: opts.fetchImpl });
      if (r.emailStatus === 'sent') out.sent++;
      else out.failed++;
    } catch {
      out.failed++;
    }
  }
  return out;
}

/** The `daily` cron. Retention checks arrive with their own step; this run records its result. */
export async function runDaily(
  env: Env,
  opts: { fetchImpl?: typeof fetch; now?: Date } = {},
): Promise<{ emails: DailyResult }> {
  const started = new Date().toISOString();
  let emails: DailyResult = { tried: 0, sent: 0, failed: 0 };
  let ok = 1;
  try {
    emails = await retryServiceRequestEmails(env, opts);
    if (emails.failed) ok = 0;
  } catch {
    ok = 0;
  }
  // M8: weekly model monitoring (drift, outcomes); its failure never stops the daily job.
  const ml: unknown = await runMlMonitor(env, { now: opts.now }).catch((e: unknown) => ({
    error: e instanceof Error ? e.message.slice(0, 120) : 'failed',
  }));
  await env.DB.prepare(
    'INSERT OR REPLACE INTO job_runs (job, started_at, finished_at, ok, notes) VALUES (?, ?, ?, ?, ?)',
  )
    .bind('daily', started, new Date().toISOString(), ok, JSON.stringify({ emails, ml }))
    .run();
  return { emails };
}
