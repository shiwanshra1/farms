import { Hono } from 'hono';
import { catalogueKm, catalogueRes, id as idSchema, listingPatchReq, listingReq, orderAcceptReq, orderReq, orderStatusReq, type OrderStatusReq } from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { firestore } from '../lib/firebase';
import { farmerIdOf } from '../lib/claims';
import { validateJson } from '../lib/validate';
import { requireAuth } from '../middleware/auth';
import { defaultPush } from '../jobs/alertSender';
import { catalogue } from '../market/mirror';
import { acceptOrder, createListing, createOrder, istToday, MarketError, moveOrder, patchListing } from '../market/service';

/**
 * B18 marketplace (§9.1–9.3). Listings and orders go through the Worker: it keeps the D1 catalogue
 * mirror (non-personal fields) in step, rings sellers in the cascade, and lets the first accept win.
 */
export const market = new Hono<AppEnv>();

const docId = (raw: string) => {
  const r = idSchema.safeParse(raw);
  if (!r.success) throw new ApiError(400, 'invalid_id', 'Check the id.');
  return r.data;
};
const rethrow = (e: unknown): never => {
  if (e instanceof MarketError) throw new ApiError(e.status, e.code, e.message);
  throw e;
};
const sellerOf = (user: Parameters<typeof farmerIdOf>[0]) => {
  const fid = farmerIdOf(user);
  if (!fid) throw new ApiError(403, 'not_farmer', 'Only a farmer can sell here.');
  return fid;
};

/** Seller lists. Cost: 2 reads, 1 write, 1 D1 upsert. */
market.post('/listings', requireAuth, validateJson(listingReq), async (c) => {
  const fid = sellerOf(c.get('user'));
  return c.json(await createListing(firestore(c.env), c.env, fid, c.get('body')).catch(rethrow), 201);
});

/** Seller changes a listing. Cost: 1 read, 1 write, 1 D1 upsert. */
market.patch('/listings/:id', requireAuth, validateJson(listingPatchReq), async (c) => {
  const fid = sellerOf(c.get('user'));
  return c.json(await patchListing(firestore(c.env), c.env, fid, docId(c.req.param('id')), c.get('body')).catch(rethrow));
});

/** Buyer catalogue from the D1 mirror (10, 25 or 50 km): 0 Firestore reads, no seller identity or exact place. */
market.get('/market/catalogue', requireAuth, async (c) => {
  const cell = c.req.query('cell') ?? '';
  if (!/^[0-9a-f]{15}$/.test(cell)) throw new ApiError(400, 'invalid_cell', 'Send your H3 cell.');
  const km = catalogueKm.safeParse(c.req.query('km'));
  if (!km.success) throw new ApiError(400, 'invalid_km', 'Choose 10, 25 or 50 km.');
  const items = await catalogue(c.env, cell, istToday(), km.data);
  c.header('Cache-Control', 'private, max-age=60');
  return c.json(catalogueRes.parse({ items }));
});

/** Buyer orders. Cost: listings batchGet, 1 commit, then round 0 (D1 + ≤ 1 batchGet + 1 write + pushes). */
market.post('/orders', requireAuth, validateJson(orderReq), async (c) => {
  const user = c.get('user');
  const fid = farmerIdOf(user);
  const res = await createOrder(firestore(c.env), c.env, defaultPush(c.env), { uid: user.uid, ...(fid ? { farmerId: fid } : {}) }, c.get('body')).catch(rethrow);
  return c.json(res, 201);
});

/** A rung seller accepts; first wins. Cost: 1 read, 1 batchGet, 1 commit, 1 user read + pushes. */
market.post('/orders/:id/accept', requireAuth, validateJson(orderAcceptReq), async (c) => {
  const fid = sellerOf(c.get('user'));
  return c.json(await acceptOrder(firestore(c.env), defaultPush(c.env), docId(c.req.param('id')), fid, c.get('body').pickupNote).catch(rethrow));
});

/** Seller forward / buyer cancel or rate. Cost: 1 read, 1 write (+ a push to the buyer). */
market.post('/orders/:id/status', requireAuth, validateJson(orderStatusReq), async (c) => {
  const user = c.get('user');
  const fid = farmerIdOf(user);
  const body: OrderStatusReq = c.get('body');
  return c.json(await moveOrder(firestore(c.env), defaultPush(c.env), docId(c.req.param('id')), { uid: user.uid, ...(fid ? { farmerId: fid } : {}) }, body).catch(rethrow));
});
