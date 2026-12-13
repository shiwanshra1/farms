import { Hono } from 'hono';
import { z } from 'zod';
import { path, type HomeDoc } from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { firestore } from '../lib/firebase';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { auditSafe } from '../lib/audit';
import { rebuildHome, runHomeBuilder } from '../jobs/homeBuilder';

/** PROPOSED for packages/shared/src/api.ts (founder-gated): the rebuild response (B10). */
export const homeRebuildRes = z.object({ farmerId: z.string(), status: z.enum(['rebuilt', 'fresh', 'no_farmer']) });
export type HomeRebuildRes = z.infer<typeof homeRebuildRes>;

const STAFF = new Set(['agent', 'zone_manager', 'admin']);
/** A farmer's own rebuilds (after starting a crop) are skipped while the doc is this fresh. */
const OWNER_MIN_AGE_MS = 60_000;

const millis = (v: unknown): number => {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string') return Date.parse(v);
  return 0;
};

/**
 * POST /v1/home/rebuild/:farmerId (TRD §9). Staff for any farmer; a farmer for their own home
 * (the app calls it after starting a crop, which it writes itself). PROPOSED: owner access.
 * Cost: 1 farmer read + 1 riskEvents query + plots, cropPlans, cells reads + 1 write
 * (an owner's call adds 1 home read, and skips the rest when the home is under a minute old).
 */
export const home = new Hono<AppEnv>().post('/rebuild/:farmerId', requireAuth, async (c) => {
  const user = c.get('user');
  const farmerId = c.req.param('farmerId');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(farmerId)) throw new ApiError(400, 'invalid_id', 'Unknown farmer.');
  const staff = !!user.role && STAFF.has(user.role);
  if (!staff && user.farmerId !== farmerId) throw new ApiError(403, 'forbidden', 'You do not have access to this.');
  const fs = firestore(c.env);
  if (!staff) {
    const cur = await fs.get<Pick<HomeDoc, 'builtAt'>>(path.home(farmerId));
    if (cur && Date.now() - millis(cur.data.builtAt) < OWNER_MIN_AGE_MS) {
      return c.json({ farmerId, status: 'fresh' } satisfies HomeRebuildRes);
    }
  }
  const ok = await rebuildHome(c.env, farmerId, fs);
  return c.json({ farmerId, status: ok ? 'rebuilt' : 'no_farmer' } satisfies HomeRebuildRes, ok ? 200 : 404);
});

/** Admin: start (or continue, with ?continue=1) a homeBuilder pass now (local development and checks). */
home.post('/run', requireAuth, requireAdmin, async (c) => {
  await auditSafe(c.env, c.get('user').uid, 'run_home_builder', 'job');
  return c.json(await runHomeBuilder(c.env, { start: c.req.query('continue') !== '1' }));
});
