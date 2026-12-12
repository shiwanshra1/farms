import { Hono } from 'hono';
import { z } from 'zod';
import { id as idSchema } from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { requireAuth } from '../middleware/auth';
import { notifyServiceRequest } from '../jobs/serviceRequestNotify';

/**
 * B11 (TRD §9). PROPOSED for packages/shared/src/api.ts: `notifyRes`. The app writes
 * serviceRequests/{id} first, then calls this. Cost: 1–3 Firestore reads, 1 write, 1 email.
 */
export const notifyRes = z.object({
  id: idSchema,
  emailStatus: z.enum(['pending', 'sent', 'failed']),
  emailAttempts: z.number().int(),
  skipped: z.enum(['already_sent', 'max_attempts']).optional(),
});

export const serviceRequests = new Hono<AppEnv>();

serviceRequests.post('/:id/notify', requireAuth, async (c) => {
  const id = idSchema.safeParse(c.req.param('id'));
  if (!id.success) throw new ApiError(400, 'invalid_id', 'Check the request id.');
  return c.json(await notifyServiceRequest(c.env, id.data, { user: c.get('user') }));
});
