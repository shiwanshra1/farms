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
import { isValidCell, getResolution } from 'h3-js';
import { path, weatherCellRes, type DaySummary } from '@anvaddya/shared';
import { fetchCellNow, refreshActiveCells, runWeatherScan } from '../jobs/weatherScan';
import { istToday } from '../jobs/mandiImport';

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

/** Per-farmer daily cap on on-demand fetches (one KV write per fetch). */
export const WEATHER_FETCH_DAILY = 10;

/**
 * GET /v1/weather/:cell (A20, PHASE_2_SPEC §4.2): the stored cell when it exists (1 Firestore
 * read), else one MET Norway fetch that writes the cell and adds it to the scan list. A cell is
 * public weather for an H3 area, not a farmer's location; nothing is logged.
 */
weather.get('/:cell', requireAuth, async (c) => {
  const cell = c.req.param('cell');
  if (!isValidCell(cell) || getResolution(cell) !== 7) throw new ApiError(400, 'bad_cell', 'Not an H3 resolution-7 cell.');
  const fs = firestore(c.env);
  const stored = await fs.get<{ days: DaySummary[]; fetchedAt: unknown }>(path.weatherCell(cell));
  if (stored?.data.days?.length) {
    const at = stored.data.fetchedAt;
    return c.json(weatherCellRes.parse({ cell, days: stored.data.days.filter((d) => d.date >= istToday()).slice(0, 10), fetchedAt: at instanceof Date ? at.toISOString() : String(at) }));
  }
  const key = `weather:fetch:${c.get('user').uid}:${istToday()}`;
  const used = Number((await c.env.KV.get(key)) ?? 0);
  if (used >= WEATHER_FETCH_DAILY) throw new ApiError(429, 'weather_limit', 'Too many weather requests today.');
  await c.env.KV.put(key, String(used + 1), { expirationTtl: 2 * 86_400 });
  const r = await fetchCellNow(c.env, cell);
  return c.json(weatherCellRes.parse({ cell, days: r.days.slice(0, 10), fetchedAt: r.fetchedAt.toISOString() }));
});
