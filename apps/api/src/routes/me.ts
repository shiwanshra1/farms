import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { firebaseConfig, firestore } from '../lib/firebase';
import { validateJson } from '../lib/validate';
import { audit } from '../lib/audit';
import { requireAuth } from '../middleware/auth';
import { eraseLogin, exportLogin } from '../privacy/loginData';

/**
 * A39 (PRD §6.6): a buyer or farm worker downloads or deletes their own data. Farmers keep the
 * existing flow (their data hangs off the farmer doc). 1 audit row each (uid only).
 */
const noFarm = (user: { role?: string; farmerId?: string }) => {
  // 0.3.1: anyone who has joined as a farmer (whatever role they use now) has a farm to erase too.
  if (user.farmerId) throw new ApiError(409, 'has_farm', 'Farmers use My data and privacy.');
  if (!['buyer', 'partner'].includes(user.role ?? '')) throw new ApiError(403, 'forbidden', 'Only buyer and worker logins.');
};

export const me = new Hono<AppEnv>()
  .get('/export', requireAuth, async (c) => {
    const user = c.get('user');
    noFarm(user);
    const data = await exportLogin(firestore(c.env), user.uid);
    await audit(c.env, user.uid, 'privacy_export_self', user.uid);
    return c.json(data);
  })
  .post('/erase', requireAuth, validateJson(z.object({ confirm: z.literal('DELETE') })), async (c) => {
    const user = c.get('user');
    noFarm(user);
    const counts = await eraseLogin(firestore(c.env), firebaseConfig(c.env), user.uid);
    await audit(c.env, user.uid, 'privacy_erase_self', user.uid, counts);
    return c.json({ deleted: counts });
  });
