import { Hono } from 'hono';
import { setCustomClaims } from '@anvaddya/server';
import { SCHEMA_VERSION, path, setRoleReq, type User } from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { firebaseConfig, firestore } from '../lib/firebase';
import { normalizeClaims } from '../lib/claims';
import { validateJson } from '../lib/validate';
import { audit } from '../lib/audit';
import { requireAdmin, requireAuth, requireStaff } from '../middleware/auth';
import { z } from 'zod';
import { eraseFarmer, exportFarmer } from '../privacy/farmerData';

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
    const claims = normalizeClaims({ role, ...(keepZones ? { zones: keepZones } : {}), ...(farmerId ? { farmerId } : {}) });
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
    .record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/), z.union([z.string().regex(/^[A-Za-z0-9_.:-]{0,64}$/), z.number(), z.boolean(), z.null()]))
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
admin.post('/privacy/:farmerId/erase', requireAuth, requireAdmin, validateJson(z.object({ confirm: z.string() })), async (c) => {
  const farmerId = farmerIdParam.safeParse(c.req.param('farmerId'));
  if (!farmerId.success) throw new ApiError(400, 'bad_farmer', 'Unknown farmer id.');
  if (c.get('body').confirm !== farmerId.data) throw new ApiError(400, 'confirm_mismatch', 'Type the farmer id to confirm.');
  const counts = await eraseFarmer(firestore(c.env), firebaseConfig(c.env), farmerId.data);
  await audit(c.env, c.get('user').uid, 'privacy_erase', farmerId.data, counts);
  return c.json({ farmerId: farmerId.data, deleted: counts });
});
