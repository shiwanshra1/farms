import { Hono } from 'hono';
import { setCustomClaims } from '@anvaddya/server';
import {
  AUDIT_PAGE_SIZE,
  D1_DAILY_WRITE_BUDGET,
  SCHEMA_VERSION,
  adminHealthRes,
  path,
  setRoleReq,
  type AdminHealthRes,
  type User,
} from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { firebaseConfig, firestore } from '../lib/firebase';
import { normalizeClaims } from '../lib/claims';
import { validateJson } from '../lib/validate';
import { audit } from '../lib/audit';
import { d1WritesToday } from '../lib/d1Budget';
import { PILOT_DATA_DISTRICTS } from '../pilot';
import { requireAdmin, requireAuth, requireStaff } from '../middleware/auth';
import { z } from 'zod';
import { eraseFarmer, exportFarmer } from '../privacy/farmerData';
import { CONTENT_VERSION_KEY } from '../content/bundle';
import { istToday, MANDI_CURSOR_KEY, type MandiCursor } from '../jobs/mandiImport';
import { FORECAST_CACHE } from '../mandi/forecastData';
import { PLACES_META_KEY, PLACES_POLY_INDEX_KEY } from '../places/store';
import { addDaysIso } from '@anvaddya/server';
import { ML_DRIFT_KEY } from '../ml/models';

/**
 * POST /v1/admin/staff/:uid/role (TRD §6.4): sets role + zones claims and mirrors them in
 * users/{uid}. Agents and zone managers need at least one zone. The user signs in again or
 * refreshes their ID token to see the change. Cost: 1 read, 1 write, 1 D1 audit row.
 */
export const admin = new Hono<AppEnv>().post(
  '/staff/:uid/role',
  requireAuth,
  requireAdmin,
  validateJson(setRoleReq),
  async (c) => {
    const uid = c.req.param('uid');
    const actor = c.get('user');
    const { role, zones } = c.get('body');

    if ((role === 'agent' || role === 'zone_manager') && !zones?.length) {
      throw new ApiError(400, 'zones_required', 'Agents and zone managers need at least one zone.');
    }
    if (uid === actor.uid && role !== 'admin') {
      throw new ApiError(409, 'self_demotion', 'You cannot remove your own admin role.');
    }

    const fs = firestore(c.env);
    const existing = (await fs.get<User>(path.user(uid)))?.data;
    if (!existing) throw new ApiError(404, 'user_not_found', 'This person has not signed in yet.');

    const keepZones = role === 'agent' || role === 'zone_manager' ? zones : undefined;
    const farmerId = role === 'farmer' ? existing.farmerId : undefined;
    const claims = normalizeClaims({
      role,
      ...(keepZones ? { zones: keepZones } : {}),
      ...(farmerId ? { farmerId } : {}),
    });
    await setCustomClaims(firebaseConfig(c.env), uid, claims);

    const now = new Date().toISOString();
    const { zones: _oldZones, ...rest } = existing;
    await fs.set(path.user(uid), {
      ...rest,
      role,
      ...(claims.zones ? { zones: claims.zones } : {}),
      updatedAt: now,
      schemaVersion: SCHEMA_VERSION,
    });

    // Audit trail in D1: uids and roles only, no personal data.
    await audit(c.env, actor.uid, 'set_role', uid, claims);

    return c.json({ uid, ...claims });
  },
);

/**
 * PROPOSED for packages/shared/src/api.ts (founder-gated): the console's own Firestore writes
 * (onboarding a farmer, changing a request's status, editing content) are logged here (TRD §12).
 * Ids and short codes only: the meta values must be ids, numbers or booleans, never free text.
 */
export const auditReq = z.object({
  action: z.string().regex(/^[a-z][a-z0-9_]{2,39}$/),
  target: z.string().regex(/^[A-Za-z0-9_/-]{1,120}$/),
  meta: z
    .record(
      z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/),
      z.union([z.string().regex(/^[A-Za-z0-9_.:-]{0,64}$/), z.number(), z.boolean(), z.null()]),
    )
    .refine((m) => Object.keys(m).length <= 10, 'At most 10 meta keys.')
    .optional(),
});

/** POST /v1/admin/audit: staff only; 1 D1 row. */
admin.post('/audit', requireAuth, requireStaff, validateJson(auditReq), async (c) => {
  const body = c.get('body');
  await audit(c.env, c.get('user').uid, `console_${body.action}`, body.target, body.meta ?? {});
  return c.json({ ok: true }, 201);
});

const farmerIdParam = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

/**
 * GET /v1/admin/privacy/:farmerId/export (PRD §6.6 access, C23): everything we hold about one
 * farmer as JSON. Admin only; 1 audit row (ids only). Reads: 1 + subcollection sizes + requests.
 */
admin.get('/privacy/:farmerId/export', requireAuth, requireAdmin, async (c) => {
  const farmerId = farmerIdParam.safeParse(c.req.param('farmerId'));
  if (!farmerId.success) throw new ApiError(400, 'bad_farmer', 'Unknown farmer id.');
  const data = await exportFarmer(firestore(c.env), farmerId.data);
  if (!data.farmer) throw new ApiError(404, 'farmer_not_found', 'No such farmer.');
  await audit(c.env, c.get('user').uid, 'privacy_export', farmerId.data);
  return c.json(data);
});

/**
 * POST /v1/admin/privacy/:farmerId/erase (PRD §6.6 erasure, C23): deletes the farmer's data and
 * login. Needs `{ "confirm": "<farmerId>" }` so it is never a slip. 1 audit row with counts only.
 */
admin.post(
  '/privacy/:farmerId/erase',
  requireAuth,
  requireAdmin,
  validateJson(z.object({ confirm: z.string() })),
  async (c) => {
    const farmerId = farmerIdParam.safeParse(c.req.param('farmerId'));
    if (!farmerId.success) throw new ApiError(400, 'bad_farmer', 'Unknown farmer id.');
    if (c.get('body').confirm !== farmerId.data)
      throw new ApiError(400, 'confirm_mismatch', 'Type the farmer id to confirm.');
    const counts = await eraseFarmer(firestore(c.env), firebaseConfig(c.env), farmerId.data, c.env);
    await audit(c.env, c.get('user').uid, 'privacy_erase', farmerId.data, counts);
    return c.json({ farmerId: farmerId.data, deleted: counts });
  },
);

/**
 * GET /v1/admin/health (C11 "Data health"): the last mandi import, an import still running, mandis
 * seen in 30 days, the places and content versions, forecast cache writes today, D1 rows written
 * today against the budget (D14). Public data only.
 * Cost: 3 D1 queries, 5 KV reads, 0 Firestore reads.
 */
admin.get('/health', requireAuth, requireStaff, async (c) => {
  const today = istToday();
  const [run, markets, cursorRaw, metaRaw, polyIndex, writes, contentVersion, d1Writes, driftRaw] =
    await Promise.all([
      c.env.DB.prepare(
        "SELECT started_at, finished_at, ok, notes FROM job_runs WHERE job = 'mandiImport' ORDER BY started_at DESC LIMIT 1",
      ).first<{
        started_at: string;
        finished_at: string | null;
        ok: number;
        notes: string | null;
      }>(),
      c.env.DB.prepare(
        'SELECT COUNT(*) AS n, MAX(last_seen) AS latest FROM mandi_markets WHERE last_seen >= ?',
      )
        .bind(addDaysIso(today, -30))
        .first<{ n: number; latest: string | null }>(),
      c.env.KV.get(MANDI_CURSOR_KEY),
      c.env.KV.get(PLACES_META_KEY),
      c.env.KV.get(PLACES_POLY_INDEX_KEY),
      c.env.KV.get(`${FORECAST_CACHE.prefix}writes:${today}`),
      c.env.KV.get(CONTENT_VERSION_KEY),
      d1WritesToday(c.env),
      c.env.KV.get(ML_DRIFT_KEY, 'json') as Promise<{
        models?: Record<string, { flagged?: boolean }>;
      } | null>,
    ]);
  const notes = run?.notes
    ? (JSON.parse(run.notes) as Partial<MandiCursor> & { matchedPct?: number; districts?: number })
    : {};
  const cursor = cursorRaw ? (JSON.parse(cursorRaw) as MandiCursor) : null;
  const res: AdminHealthRes = {
    mandiImport: run
      ? {
          startedAt: run.started_at,
          finishedAt: run.finished_at,
          ok: run.ok === 1,
          rows: notes.rows ?? 0,
          matchedPct: notes.matchedPct ?? 0,
          districts: typeof notes.districts === 'number' ? notes.districts : 0,
          unmatched: Object.entries(notes.unmatched ?? {})
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10)
            .map(([pair, rows]) => ({ pair, rows })),
          failures: notes.failures ?? [],
        }
      : null,
    mandiRunning:
      cursor && cursor.phase !== 'done'
        ? { date: cursor.date, phase: cursor.phase, page: cursor.page }
        : null,
    mandiMarkets30d: markets?.n ?? 0,
    latestPriceDate: markets?.latest ?? null,
    placesVersion: metaRaw ? ((JSON.parse(metaRaw) as { version?: string }).version ?? null) : null,
    gpsDataLoaded: !!polyIndex,
    forecastWritesToday: Number(writes ?? 0),
    forecastWriteCap: FORECAST_CACHE.dailyWriteCap,
    contentVersion,
    d1WritesToday: d1Writes,
    d1WriteBudget: D1_DAILY_WRITE_BUDGET,
    pilotDataDistricts: PILOT_DATA_DISTRICTS.size,
    mandiSkipped: notes.skipped ?? 0,
    // M8: models whose inputs drifted at the last weekly check (1 KV read).
    mlDriftFlagged: Object.entries(driftRaw?.models ?? {})
      .filter(([, m]) => m.flagged)
      .map(([id]) => id),
  };
  return c.json(adminHealthRes.parse(res));
});

const auditQuery = z.object({
  before: z.string().regex(/^\d{4}-\d{2}-\d{2}T[0-9:.]+Z\|[A-Za-z0-9-]{1,64}$/).optional(),
  action: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/).optional(),
});

/**
 * GET /v1/admin/audit (K2, C25): the audit log, newest first, 50 a page; `action` keeps rows whose
 * action starts with it. Admin only. Cost: 1 D1 read of ≤ 51 rows (index on `at`), no writes.
 */
admin.get('/audit', requireAuth, requireAdmin, async (c) => {
  const q = auditQuery.safeParse({ before: c.req.query('before') || undefined, action: c.req.query('action') || undefined });
  if (!q.success) throw new ApiError(400, 'bad_query', 'Check the cursor and action filter.');
  const where: string[] = [];
  const args: unknown[] = [];
  if (q.data.before) {
    const [at, id] = q.data.before.split('|') as [string, string];
    where.push('(at < ? OR (at = ? AND id < ?))');
    args.push(at, at, id);
  }
  if (q.data.action) {
    // substr, not LIKE: an underscore in the action must match itself.
    where.push('substr(action, 1, ?) = ?');
    args.push(q.data.action.length, q.data.action);
  }
  const sql = `SELECT id, actor_uid, action, target, at, meta FROM audit_log${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY at DESC, id DESC LIMIT ?`;
  type Row = { id: string; actor_uid: string; action: string; target: string; at: string; meta: string | null };
  const { results } = await c.env.DB.prepare(sql).bind(...args, AUDIT_PAGE_SIZE + 1).all<Row>();
  const page = results.slice(0, AUDIT_PAGE_SIZE);
  const parseMeta = (m: string | null): Record<string, unknown> => {
    try {
      const v: unknown = m ? JSON.parse(m) : {};
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };
  const last = page[page.length - 1];
  return c.json({
    rows: page.map((r) => ({ id: r.id, actorUid: r.actor_uid, action: r.action, target: r.target, at: r.at, meta: parseMeta(r.meta) })),
    next: results.length > AUDIT_PAGE_SIZE && last ? `${last.at}|${last.id}` : null,
  });
});
