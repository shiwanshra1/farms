import { Hono } from 'hono';
import { setCustomClaims } from '@anvaddya/server';
import { SCHEMA_VERSION, path, setRoleReq, type User } from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { firebaseConfig, firestore } from '../lib/firebase';
import { normalizeClaims } from '../lib/claims';
import { validateJson } from '../lib/validate';
import { requireAdmin, requireAuth } from '../middleware/auth';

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
    await c.env.DB.prepare('INSERT INTO audit_log (id, actor_uid, action, target, at, meta) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), actor.uid, 'set_role', uid, now, JSON.stringify(claims))
      .run();

    return c.json({ uid, ...claims });
  },
);
