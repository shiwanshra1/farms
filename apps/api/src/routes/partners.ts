import { Hono } from 'hono';
import { partnerApplyReq } from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { firestore } from '../lib/firebase';
import { requireAuth } from '../middleware/auth';
import { applyPartner } from '../bookings/partner';

/** A28 partner applications (§10.2). Staff verify them in the console (C17). */
export const partners = new Hono<AppEnv>();

partners.post('/apply', requireAuth, async (c) => {
  const body = partnerApplyReq.safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw new ApiError(400, 'invalid_body', 'Check the partner details.');
  return c.json(await applyPartner(firestore(c.env), c.get('user').uid, body.data, new Date()));
});
