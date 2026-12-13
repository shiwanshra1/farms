import { Hono } from 'hono';
import { z } from 'zod';
import type { RiskEvent } from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { firestore } from '../lib/firebase';
import { validateJson } from '../lib/validate';
import { requireAdmin, requireAuth, requireStaff } from '../middleware/auth';
import { patchHomesWithRisk } from '../jobs/homeBuilder';
import { defaultPush, runAlertSender, sendRiskEvent } from '../jobs/alertSender';
import { audit, auditSafe } from '../lib/audit';
import { refreshActiveCells, runWeatherScan } from '../jobs/weatherScan';

/**
 * B8 risk routes (TRD §9). PROPOSED for packages/shared/src/api.ts (founder-gated; C6 needs it):
 * the request and response schemas below.
 */
export const riskDecisionReq = z.object({
  /** Default approve. A false alarm closes the draft without sending. */
  decision: z.enum(['approve', 'false_alarm']).default('approve'),
});
export const riskDecisionRes = z.object({
  id: z.string(),
  status: z.enum(['approved', 'sent', 'false_alarm']),
  alerts: z.number().int(),
  pushes: z.number().int(),
});
export type RiskDecisionRes = z.infer<typeof riskDecisionRes>;

export const risk = new Hono<AppEnv>();

/** Staff approve (or mark a false alarm). Approving sends the first batch at once; the cron sends the rest. */
risk.post('/:id/approve', requireAuth, requireStaff, validateJson(riskDecisionReq), async (c) => {
  const id = c.req.param('id');
  const { decision } = c.get('body');
  const actor = c.get('user');
  const fs = firestore(c.env);
  const ev = await fs.get<RiskEvent>(`riskEvents/${id}`);
  if (!ev) throw new ApiError(404, 'not_found', 'No such risk event.');
  if (ev.data.status !== 'draft') throw new ApiError(409, 'not_draft', `This event is already ${ev.data.status}.`);
  const now = new Date();
  const status = decision === 'approve' ? 'approved' : 'false_alarm';
  await fs.set(`riskEvents/${id}`, { status, approvedBy: actor.uid, decidedAt: now, updatedAt: now }, { merge: true });
  // Audit trail in D1: ids only, no personal data.
  await audit(c.env, actor.uid, `risk_${decision}`, id, { farmers: ev.data.affectedFarmerIds.length });
  if (decision === 'false_alarm') return c.json({ id, status, alerts: 0, pushes: 0 } satisfies RiskDecisionRes);
  // B10: the event goes on the affected farmers' homes at once. Never fails the approval.
  await patchHomesWithRisk(fs, id).catch(() => 0);
  const sent = await sendRiskEvent(c.env, fs, id, defaultPush(c.env));
  return c.json({ id, status: sent.done ? 'sent' : 'approved', alerts: sent.alerts, pushes: sent.pushes } satisfies RiskDecisionRes);
});

/** Admin: run the jobs now (local development and checks). */
risk.post('/send', requireAuth, requireAdmin, async (c) => {
  await auditSafe(c.env, c.get('user').uid, 'run_alert_sender', 'job');
  return c.json(await runAlertSender(c.env));
});

export const weather = new Hono<AppEnv>();
weather.post('/scan', requireAuth, requireAdmin, async (c) => {
  await auditSafe(c.env, c.get('user').uid, 'run_weather_scan', 'job');
  return c.json(await runWeatherScan(c.env));
});
weather.post('/cells/refresh', requireAuth, requireAdmin, async (c) => {
  await auditSafe(c.env, c.get('user').uid, 'refresh_cells', 'job');
  return c.json(await refreshActiveCells(c.env));
});
