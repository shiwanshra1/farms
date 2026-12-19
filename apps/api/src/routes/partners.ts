import { Hono } from 'hono';
import { id as idSchema, partnerApplyReq, partnerStatusReq, path, type Partner, type User } from '@anvaddya/shared';
import { setCustomClaims } from '@anvaddya/server';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { firebaseConfig, firestore } from '../lib/firebase';
import { normalizeClaims } from '../lib/claims';
import { audit } from '../lib/audit';
import { requireAuth, requireRole } from '../middleware/auth';
import { applyPartner } from '../bookings/partner';

/** A28 partner applications (§10.2). Staff verify them in the console (C17). */
export const partners = new Hono<AppEnv>();

partners.post('/apply', requireAuth, async (c) => {
  const body = partnerApplyReq.safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw new ApiError(400, 'invalid_body', 'Check the partner details.');
  return c.json(await applyPartner(firestore(c.env), c.get('user').uid, body.data, new Date()));
});

/**
 * C17 verify or pause a partner (approvers): sets partners/{id}.status, and on verify the login's
 * claims (role `partner`, partnerId, keeping farmerId) and users/{uid}.role. Paused partners are
 * not rung and cannot accept (status checks in the booking code). The partner refreshes their
 * token to see it (the app does on opening Partner work). Cost: 2 reads, 2 writes, 1 audit row.
 */
export const adminPartners = new Hono<AppEnv>();

adminPartners.post('/:id/status', requireAuth, requireRole('zone_manager', 'admin'), async (c) => {
  const id = idSchema.safeParse(c.req.param('id'));
  if (!id.success) throw new ApiError(400, 'invalid_id', 'Check the partner id.');
  const body = partnerStatusReq.safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw new ApiError(400, 'invalid_body', 'Check the status.');
  const fs = firestore(c.env);
  const p = await fs.get<Partner>(path.partner(id.data));
  if (!p) throw new ApiError(404, 'not_found', 'No such partner.');
  const now = new Date();
  const status = body.data.status;
  await fs.commit([{ path: p.path, data: { status, ...(status === 'suspended' ? { available: false } : {}), updatedAt: now }, mask: ['status', ...(status === 'suspended' ? ['available'] : []), 'updatedAt'] }]);
  const uid = p.data.uid;
  if (status === 'active' && uid) {
    const user = (await fs.get<User>(path.user(uid)))?.data;
    if (user) {
      const claims = normalizeClaims({ role: 'partner', partnerId: id.data, ...(user.farmerId ? { farmerId: user.farmerId } : {}) });
      await setCustomClaims(firebaseConfig(c.env), uid, claims);
      // 0.3.1: the worker role joins the person's roles; the partnerId stays even while they use another role.
      const roles = [...new Set([...(user.roles ?? (user.farmerId ? ['farmer' as const] : [])), 'partner' as const])];
      await fs.commit([{ path: path.user(uid), data: { role: 'partner', roles, partnerId: id.data, updatedAt: now.toISOString() }, mask: ['role', 'roles', 'partnerId', 'updatedAt'] }]);
    }
  }
  await audit(c.env, c.get('user').uid, `partner_${status}`, id.data, {});
  return c.json({ id: id.data, status, claims: status === 'active' && !!uid });
});
