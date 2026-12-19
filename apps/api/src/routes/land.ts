import { Hono } from 'hono';
import { id as idSchema, LAND_LISTING_KINDS, landAnswerReq, landInterestReq, landListRes, landVerifyReq } from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { audit } from '../lib/audit';
import { firestore } from '../lib/firebase';
import { farmerIdOf } from '../lib/claims';
import { validateJson } from '../lib/validate';
import { requireAuth, requireRole } from '../middleware/auth';
import { defaultPush } from '../jobs/alertSender';
import { answerInterest, createInterest, LandError, listLand, verifyLand, withdrawLand } from '../land/service';

/**
 * B19 land (§11). Owners write their listing (pending) straight to Firestore under the rules; staff
 * verify here, which puts the public fields in D1. Buyers browse D1 and ask through the Worker,
 * which keeps names and phones private until the owner accepts.
 */
export const land = new Hono<AppEnv>();
export const adminLand = new Hono<AppEnv>();

const docId = (raw: string) => {
  const r = idSchema.safeParse(raw);
  if (!r.success) throw new ApiError(400, 'invalid_id', 'Check the id.');
  return r.data;
};
const rethrow = (e: unknown): never => {
  if (e instanceof LandError) throw new ApiError(e.status, e.code, e.message);
  throw e;
};
const who = (c: { get: (k: 'user') => Parameters<typeof farmerIdOf>[0] & { uid: string } }) => {
  const user = c.get('user');
  const fid = farmerIdOf(user);
  return { uid: user.uid, ...(fid ? { farmerId: fid } : {}) };
};

/** Verified land in a district: D1 only (0 Firestore reads), public fields, pin at the village. */
land.get('/', requireAuth, async (c) => {
  const district = c.req.query('district') ?? '';
  if (!/^[a-z0-9-]{2,40}$/.test(district)) throw new ApiError(400, 'invalid_district', 'Choose a district.');
  const k = c.req.query('kind');
  const kind = (LAND_LISTING_KINDS as readonly string[]).includes(k ?? '') ? (k as (typeof LAND_LISTING_KINDS)[number]) : undefined;
  c.header('Cache-Control', 'private, max-age=120');
  return c.json(landListRes.parse({ items: await listLand(c.env, district, kind) }));
});

/** The owner withdraws. Cost: 1 read, 1 write, 1 D1 delete. */
land.post('/:id/withdraw', requireAuth, async (c) => {
  const fid = farmerIdOf(c.get('user'));
  if (!fid) throw new ApiError(403, 'not_farmer', 'Only the owner can do this.');
  return c.json(await withdrawLand(firestore(c.env), c.env, fid, docId(c.req.param('id'))).catch(rethrow));
});

/** I'm interested. Cost: 1 listing read, 1 query, 1 commit, owner tokens + pushes. */
land.post('/:id/interest', requireAuth, validateJson(landInterestReq), async (c) => {
  return c.json(await createInterest(firestore(c.env), defaultPush(c.env), who(c), docId(c.req.param('id')), c.get('body')).catch(rethrow), 201);
});

/** The owner accepts or declines. Cost: 1 read (+3 on accept), 1 commit, pushes. */
land.post('/interests/:id/answer', requireAuth, validateJson(landAnswerReq), async (c) => {
  const fid = farmerIdOf(c.get('user'));
  if (!fid) throw new ApiError(403, 'not_farmer', 'Only the owner can do this.');
  return c.json(await answerInterest(firestore(c.env), defaultPush(c.env), fid, docId(c.req.param('id')), c.get('body').accept).catch(rethrow));
});

/** Console Land page: Verified (public) or Rejected with a note. Audited. */
adminLand.post('/:id/verify', requireAuth, requireRole('zone_manager', 'admin'), validateJson(landVerifyReq), async (c) => {
  const id = docId(c.req.param('id'));
  const res = await verifyLand(firestore(c.env), c.env, id, c.get('user').uid, c.get('body')).catch(rethrow);
  await audit(c.env, c.get('user').uid, `land_${res.status}`, id, {});
  return c.json(res);
});
