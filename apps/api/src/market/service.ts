import {
  buyerCanCancel,
  buyerCanRate,
  listing as listingSchema,
  ORDER_SELLER_NEXT,
  orderTotal,
  path,
  SCHEMA_VERSION,
  type Farmer,
  type Listing,
  type ListingReq,
  type Order,
  type OrderReq,
  type OrderStatusReq,
} from '@anvaddya/shared';
import { PreconditionFailed, type Firestore, type FsDoc } from '@anvaddya/server';
import type { Env } from '../env';
import type { PushFn } from '../jobs/alertSender';
import { Budget } from '../bookings/service';
import { fill, NEW_ORDER, NEW_ORDER_BODY, ORDER_ACCEPTED, ORDER_ACCEPTED_BODY, ORDER_STEP, ORDER_TEAM, ORDER_TEAM_BODY } from '../i18n/market';
import { CASCADE, LAST_ROUND, orderStep, roundEnd } from './cascade';
import { listingIdsFor, mirrorListing } from './mirror';

export type MarketFs = Pick<Firestore, 'get' | 'getMany' | 'query' | 'commit' | 'set'>;
export type MarketEnv = Pick<Env, 'DB'>;

export class MarketError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const rid = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`;
export const istToday = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- listings

/**
 * Seller lists produce or a byproduct (§9.1, §9.3): the village, district and H3 cell come from the
 * plot (or the seller's first plot); no exact location is stored on the listing. 1 Firestore write
 * + 1 D1 upsert. Cost: farmer read + plot read (or a 1-plot query).
 */
export async function createListing(fs: MarketFs, env: MarketEnv, farmerId: string, req: ListingReq, now = new Date()): Promise<{ id: string; status: Listing['status'] }> {
  if (req.availableTo < req.availableFrom) throw new MarketError(400, 'bad_dates', 'The last day is before the first day.');
  const farmer = await fs.get<Farmer>(path.farmer(farmerId));
  if (!farmer) throw new MarketError(404, 'no_profile', 'Finish your profile first.');
  const plot = req.plotId
    ? await fs.get<{ h3Cell: string }>(path.plot(farmerId, req.plotId))
    : (await fs.query<{ h3Cell: string }>('plots', { parent: path.farmer(farmerId), limit: 1 }))[0];
  if (!plot?.data.h3Cell) throw new MarketError(400, 'no_place', 'Mark a field first so buyers near you can find this.');
  const doc = listingSchema.parse({
    sellerFarmerId: farmerId,
    category: req.category,
    ...(req.cropId ? { cropId: req.cropId } : {}),
    itemKey: req.itemKey,
    quantity: req.quantity,
    unit: req.unit,
    priceRsPerUnit: req.priceRsPerUnit,
    availableFrom: req.availableFrom,
    availableTo: req.availableTo,
    delivery: req.delivery,
    radiusKm: req.radiusKm,
    organic: req.organic,
    ...(req.grade ? { grade: req.grade } : {}),
    ...(farmer.data.villageId ? { villageId: farmer.data.villageId } : {}),
    villageName: farmer.data.villageName,
    districtId: farmer.data.districtId,
    stateId: farmer.data.stateId,
    h3Cell: plot.data.h3Cell,
    status: 'active',
    createdAt: now,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
  });
  const id = rid('l');
  await fs.set(path.listing(id), doc);
  await mirrorListing(env, id, doc);
  return { id, status: 'active' };
}

/** The seller changes quantity, price, last day or status. 1 read, 1 write, 1 D1 upsert. */
export async function patchListing(fs: MarketFs, env: MarketEnv, farmerId: string, id: string, patch: Partial<Pick<Listing, 'quantity' | 'priceRsPerUnit' | 'availableTo' | 'status'>>, now = new Date()) {
  const doc = await fs.get<Listing>(path.listing(id));
  if (!doc) throw new MarketError(404, 'not_found', 'No such listing.');
  if (doc.data.sellerFarmerId !== farmerId) throw new MarketError(403, 'forbidden', 'This is not your listing.');
  const next = { ...doc.data, ...patch, updatedAt: now };
  if (next.availableTo < next.availableFrom) throw new MarketError(400, 'bad_dates', 'The last day is before the first day.');
  await fs.commit([{ path: doc.path, data: { ...patch, updatedAt: now }, mask: [...Object.keys(patch), 'updatedAt'] }]);
  await mirrorListing(env, id, next);
  return { id, status: next.status };
}

// ---------------------------------------------------------------- pushes

/** Push tokens of farmers' logins: 1 query on users (farmerId IN ≤ 30). */
async function farmerTokens(fs: MarketFs, farmerIds: string[]): Promise<string[]> {
  if (!farmerIds.length) return [];
  const users = await fs.query<{ fcmTokens?: string[] }>('users', { where: [['farmerId', 'IN', farmerIds.slice(0, 30)]], limit: 60 });
  return [...new Set(users.flatMap((u) => (u.data.fcmTokens ?? []).slice(-3)))];
}
async function uidTokens(fs: MarketFs, uid: string): Promise<string[]> {
  const u = await fs.get<{ fcmTokens?: string[] }>(`users/${uid}`);
  return (u?.data.fcmTokens ?? []).slice(-3);
}
async function pushAll(push: PushFn, tokens: string[], budget: Budget, msg: { title: string; body: string; data: Record<string, string> }): Promise<number> {
  let n = 0;
  for (const token of tokens) {
    if (!budget.take(1)) break;
    if (await push({ token, ...msg })) n++;
  }
  return n;
}

// ---------------------------------------------------------------- orders

/** Sellers of these listings who have not been rung yet (1 batchGet). */
async function sellersOf(fs: MarketFs, listingIds: string[], already: string[], buyerFarmerId?: string): Promise<string[]> {
  if (!listingIds.length) return [];
  const docs = await fs.getMany<Listing>(listingIds.map((id) => path.listing(id)));
  return [...new Set(docs.filter((d) => d.data.status === 'active').map((d) => d.data.sellerFarmerId))].filter((s) => !already.includes(s) && s !== buyerFarmerId);
}

export interface OrderRing {
  orderId: string;
  action: 'rang' | 'team' | 'waited' | 'skipped';
  round?: number;
  offered?: string[];
  pushes?: number;
}

/**
 * One cascade step for a placed order (§9.1): ring the next round with new sellers (a round with
 * none moves straight on), or after the last round hand it to the team and tell the buyer. One order
 * write under an updateTime precondition, so a racing accept is never overwritten.
 */
export async function advanceOrder(fs: MarketFs, env: MarketEnv, push: PushFn, doc: FsDoc<Order>, now: Date, budget: Budget, extra: { listingIds?: string[]; buyerFarmerId?: string } = {}): Promise<OrderRing> {
  const o = doc.data;
  const step = orderStep(o, now);
  if (step === 'wait') return { orderId: doc.id, action: 'waited' };
  const pre = doc.updateTime ? { updateTime: doc.updateTime } : { mustExist: true };
  const itemKeys = [...new Set(o.items.map((i) => i.itemKey))];
  const today = istToday(now);

  let round = o.roundEndsAt ? o.round + 1 : 0;
  let offered: string[] = [];
  while (step === 'ring' && round <= LAST_ROUND && !offered.length) {
    const ids =
      round === 0
        ? [...new Set([...(extra.listingIds ?? []), ...(o.buyerVillageId ? await listingIdsFor(env, { villageId: o.buyerVillageId }, itemKeys, today) : []), ...(await listingIdsFor(env, { cell: o.buyerCell, k: 0 }, itemKeys, today))])]
        : await listingIdsFor(env, { cell: o.buyerCell, k: CASCADE.ringK[round]! }, itemKeys, today);
    if (ids.length) {
      if (!budget.take(1)) return { orderId: doc.id, action: 'skipped' };
      offered = await sellersOf(fs, ids.slice(0, 30), o.offeredTo, extra.buyerFarmerId);
    }
    if (!offered.length) round++;
  }

  if (!offered.length) {
    // Nobody (new) to ring in any round left: the team takes it (C16-style console board).
    if (!budget.take(1)) return { orderId: doc.id, action: 'skipped' };
    await fs.commit([{ path: doc.path, data: { status: 'team', round: LAST_ROUND + 1, updatedAt: now }, mask: ['status', 'round', 'updatedAt'], ...pre }]);
    let pushes = 0;
    if (budget.take(1)) pushes = await pushAll(push, await uidTokens(fs, o.buyerUid), budget, { title: ORDER_TEAM.hi, body: ORDER_TEAM_BODY.hi, data: { kind: 'order', orderId: doc.id, status: 'team' } });
    return { orderId: doc.id, action: 'team', pushes };
  }

  if (!budget.take(1)) return { orderId: doc.id, action: 'skipped' };
  await fs.commit([{ path: doc.path, data: { round, roundEndsAt: roundEnd(now), offeredTo: [...o.offeredTo, ...offered].slice(-200), updatedAt: now }, mask: ['round', 'roundEndsAt', 'offeredTo', 'updatedAt'], ...pre }]);
  let pushes = 0;
  if (budget.take(1)) {
    const first = o.items[0]!;
    pushes = await pushAll(push, await farmerTokens(fs, offered), budget, {
      title: fill(NEW_ORDER.hi, { item: first.itemKey }),
      body: fill(NEW_ORDER_BODY.hi, { qty: `${first.qty} ${first.unit}` }),
      data: { kind: 'order_offer', orderId: doc.id },
    });
  }
  return { orderId: doc.id, action: 'rang', round, offered, pushes };
}

/**
 * Buyer places an order from catalogue listings (§9.1): 1 order write + a Worker-only contact doc,
 * then round 0 rings at once (the 5-minute dispatcher widens it after 30 min).
 */
export async function createOrder(fs: MarketFs, env: MarketEnv, push: PushFn, buyer: { uid: string; farmerId?: string }, req: OrderReq, now = new Date()): Promise<{ id: string; status: Order['status']; offered: number }> {
  const docs = await fs.getMany<Listing>(req.items.map((i) => path.listing(i.listingId)));
  const byId = new Map(docs.map((d) => [d.id, d.data]));
  const lines = req.items.map((i) => {
    const l = byId.get(i.listingId);
    if (!l || l.status !== 'active' || l.availableTo < istToday(now)) throw new MarketError(409, 'listing_gone', 'This item is no longer on offer.');
    if (i.qty > l.quantity) throw new MarketError(400, 'too_much', 'That is more than the seller has.');
    if (buyer.farmerId && l.sellerFarmerId === buyer.farmerId) throw new MarketError(400, 'own_listing', 'You cannot order your own produce.');
    return { listingId: i.listingId, itemKey: l.itemKey, qty: i.qty, unit: l.unit, priceRsPerUnit: l.priceRsPerUnit };
  });
  const id = rid('o');
  const order: Order = {
    buyerUid: buyer.uid,
    ...(req.buyerVillageId ? { buyerVillageId: req.buyerVillageId } : {}),
    buyerCell: req.buyerCell,
    items: lines.map(({ listingId, itemKey, qty, unit }) => ({ listingId, itemKey, qty, unit })),
    status: 'placed',
    round: 0,
    offeredTo: [],
    totalRs: orderTotal(lines),
    createdAt: now,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
  };
  await fs.commit([
    { path: path.order(id), data: order },
    // Kept apart and closed to clients: given to the seller only in the contact doc at accept.
    { path: `${path.order(id)}/private/buyer`, data: { name: req.buyerName, phone: req.buyerPhone, createdAt: now, updatedAt: now, schemaVersion: SCHEMA_VERSION } },
  ]);
  const fresh = await fs.get<Order>(path.order(id));
  const ring = fresh ? await advanceOrder(fs, env, push, fresh, now, new Budget(20), { listingIds: lines.map((l) => l.listingId), ...(buyer.farmerId ? { buyerFarmerId: buyer.farmerId } : {}) }) : null;
  return { id, status: ring?.action === 'team' ? 'team' : 'placed', offered: ring?.offered?.length ?? 0 };
}

/**
 * A rung seller accepts: first one wins (updateTime precondition on the order). The same commit
 * writes orders/{id}/private/contact with both first names and phones, which the rules open to the
 * two parties only now. Pushes the buyer.
 */
export async function acceptOrder(fs: MarketFs, push: PushFn, orderId: string, sellerFarmerId: string, pickupNote: string | undefined, now = new Date()): Promise<{ status: 'accepted' }> {
  const doc = await fs.get<Order>(path.order(orderId));
  if (!doc) throw new MarketError(404, 'not_found', 'No such order.');
  if (doc.data.status !== 'placed') throw new MarketError(409, 'taken', 'Someone else took this order.');
  if (!doc.data.offeredTo.includes(sellerFarmerId)) throw new MarketError(403, 'not_offered', 'This order was not offered to you.');
  const [seller, buyer] = await fs.getMany<Record<string, unknown>>([path.farmer(sellerFarmerId), `${path.order(orderId)}/private/buyer`]).then((l) => [l.find((d) => d.path.startsWith('farmers/')), l.find((d) => d.path.endsWith('/private/buyer'))]);
  if (!seller || !buyer) throw new MarketError(409, 'invalid', 'This order cannot be accepted.');
  const sellerPhone = typeof seller.data.phone === 'string' ? seller.data.phone : null;
  if (!sellerPhone) throw new MarketError(400, 'no_phone', 'Add your phone number in your profile first.');
  const first = (s: unknown) => String(s ?? '').trim().split(/\s+/)[0]!.slice(0, 80) || '—';
  const note = (pickupNote ?? '').trim().slice(0, 200) || String(seller.data.villageName ?? '').slice(0, 200);
  try {
    await fs.commit([
      {
        path: doc.path,
        data: { status: 'accepted', sellerFarmerId, acceptedAt: now, ...(note ? { pickupNote: note } : {}), updatedAt: now },
        mask: ['status', 'sellerFarmerId', 'acceptedAt', ...(note ? ['pickupNote'] : []), 'updatedAt'],
        ...(doc.updateTime ? { updateTime: doc.updateTime } : { mustExist: true }),
      },
      {
        path: `${path.order(orderId)}/private/contact`,
        data: { buyerName: first(buyer.data.name), buyerPhone: buyer.data.phone, sellerName: first(seller.data.name), sellerPhone, createdAt: now, updatedAt: now, schemaVersion: SCHEMA_VERSION },
      },
    ]);
  } catch (e) {
    if (e instanceof PreconditionFailed) throw new MarketError(409, 'taken', 'Someone else took this order.');
    throw e;
  }
  const budget = new Budget(5);
  await pushAll(push, await uidTokens(fs, doc.data.buyerUid), budget, { title: ORDER_ACCEPTED.hi, body: ORDER_ACCEPTED_BODY.hi, data: { kind: 'order', orderId, status: 'accepted' } }).catch(() => 0);
  return { status: 'accepted' };
}

/** Seller forward steps; buyer cancel (before accept) or rate (after hand-over). 1 read, 1 write. */
export async function moveOrder(fs: MarketFs, push: PushFn, orderId: string, who: { uid: string; farmerId?: string }, req: OrderStatusReq, now = new Date()): Promise<{ status: Order['status'] }> {
  const doc = await fs.get<Order>(path.order(orderId));
  if (!doc) throw new MarketError(404, 'not_found', 'No such order.');
  const o = doc.data;
  const isSeller = !!who.farmerId && o.sellerFarmerId === who.farmerId;
  const isBuyer = o.buyerUid === who.uid;
  const pre = doc.updateTime ? { updateTime: doc.updateTime } : { mustExist: true };
  let data: Record<string, unknown>;
  if (req.status === 'cancelled') {
    if (!isBuyer) throw new MarketError(403, 'forbidden', 'Only the buyer can cancel.');
    if (!buyerCanCancel(o.status)) throw new MarketError(409, 'too_late', 'A seller already accepted. Call them to change it.');
    data = { status: 'cancelled' };
  } else if (req.status === 'rated') {
    if (!isBuyer) throw new MarketError(403, 'forbidden', 'Only the buyer can rate.');
    if (!buyerCanRate(o.status) || !req.rating) throw new MarketError(409, 'cannot_rate', 'You can rate once the order is handed over.');
    data = { status: 'rated', buyerRating: req.rating };
  } else {
    if (!isSeller) throw new MarketError(403, 'forbidden', 'Only the seller who accepted can do this.');
    if (ORDER_SELLER_NEXT[o.status] !== req.status) throw new MarketError(409, 'not_next', 'That is not the next step.');
    data = { status: req.status };
  }
  try {
    await fs.commit([{ path: doc.path, data: { ...data, updatedAt: now }, mask: [...Object.keys(data), 'updatedAt'], ...pre }]);
  } catch (e) {
    if (e instanceof PreconditionFailed) throw new MarketError(409, 'changed', 'This order just changed. Open it again.');
    throw e;
  }
  if (isSeller && (req.status === 'ready' || req.status === 'handed_over' || req.status === 'paid')) {
    const t = ORDER_STEP[req.status];
    await pushAll(push, await uidTokens(fs, o.buyerUid), new Budget(4), { title: t.hi, body: t.hi, data: { kind: 'order', orderId, status: req.status } }).catch(() => 0);
  }
  return { status: data.status as Order['status'] };
}
