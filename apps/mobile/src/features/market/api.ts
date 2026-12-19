import { useEffect, useState } from 'react';
import { getIdToken } from '@react-native-firebase/auth';
import { collection, doc, getDoc, getDocs, limit, onSnapshot, query, where } from '@react-native-firebase/firestore';
import {
  buyerBusiness,
  catalogueRes,
  col,
  listing as listingSchema,
  order as orderSchema,
  orderContact,
  orderRes,
  path,
  type BuyerBusiness,
  type CatalogueItem,
  type CatalogueKm,
  type Listing,
  type ListingReq,
  type Order,
  type OrderContact,
  type OrderReq,
  type OrderStatusReq,
} from '@anvaddya/shared';
import { auth, firestore } from '@/lib/firebase';
import { fetchWithTimeout } from '@/lib/offline';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';

/** A Worker answer that was not OK: `code` is the API's error code (e.g. `taken`). */
export class MarketCallError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

async function call(method: string, p: string, body?: unknown): Promise<unknown> {
  const user = auth().currentUser;
  if (!user) throw new MarketCallError(401, 'signed_out');
  const res = await fetchWithTimeout(`${API}${p}`, {
    method,
    headers: { authorization: `Bearer ${await getIdToken(user)}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
  if (!res.ok) throw new MarketCallError(res.status, json.error?.code ?? 'error');
  return json;
}

/** Seller lists (Worker: 1 listing write + the D1 catalogue row). */
export const createListing = async (req: ListingReq) => (await call('POST', '/v1/listings', req)) as { id: string; status: Listing['status'] };
export const setListingStatus = async (id: string, status: 'active' | 'paused' | 'sold') => (await call('PATCH', `/v1/listings/${id}`, { status })) as { id: string; status: Listing['status'] };
/** Catalogue near a cell: the Worker reads D1 only (0 Firestore reads). */
export const loadCatalogue = async (cell: string, km: CatalogueKm = 10): Promise<CatalogueItem[]> => catalogueRes.parse(await call('GET', `/v1/market/catalogue?cell=${cell}&km=${km}`)).items;
export const placeOrder = async (req: OrderReq) => orderRes.parse(await call('POST', '/v1/orders', req));
export const acceptOrder = async (id: string, pickupNote?: string) => (await call('POST', `/v1/orders/${id}/accept`, pickupNote ? { pickupNote } : {})) as { status: string };
export const moveOrder = async (id: string, req: OrderStatusReq) => (await call('POST', `/v1/orders/${id}/status`, req)) as { status: Order['status'] };

export type MyListing = Listing & { id: string };
const looseListing = listingSchema.partial({ createdAt: true, updatedAt: true });
/** My listings: ≤ 30 reads (equality only). No listener. */
export async function loadMyListings(farmerId: string): Promise<MyListing[]> {
  const snap = await getDocs(query(collection(firestore(), col.listings), where('sellerFarmerId', '==', farmerId), limit(30)));
  return snap.docs.flatMap((d) => {
    const r = looseListing.safeParse(d.data());
    return r.success ? [{ ...(r.data as Listing), id: d.id }] : [];
  });
}

export type LiveOrder = Order & { id: string };
const looseOrder = orderSchema.partial({ createdAt: true, updatedAt: true, roundEndsAt: true, acceptedAt: true });
const toOrders = (docs: { id: string; data: () => unknown }[]) =>
  docs.flatMap((d) => {
    const r = looseOrder.safeParse(d.data());
    return r.success ? [{ ...(r.data as Order), id: d.id }] : [];
  });

/**
 * My orders as buyer, as seller, and new ones offered to me: 3 equality queries, ≤ 20 reads each.
 * No listener (the open order has the one listener).
 */
export async function loadMyOrders(uid: string, farmerId: string | null): Promise<{ bought: LiveOrder[]; sold: LiveOrder[]; offered: LiveOrder[] }> {
  const db = firestore();
  const orders = collection(db, col.orders);
  const [bought, sold, offered] = await Promise.all([
    getDocs(query(orders, where('buyerUid', '==', uid), limit(20))).then((s) => toOrders(s.docs)),
    farmerId ? getDocs(query(orders, where('sellerFarmerId', '==', farmerId), limit(20))).then((s) => toOrders(s.docs)) : Promise.resolve([]),
    farmerId ? getDocs(query(orders, where('offeredTo', 'array-contains', farmerId), where('status', '==', 'placed'), limit(20))).then((s) => toOrders(s.docs)) : Promise.resolve([]),
  ]);
  return { bought, sold, offered };
}

/** The one listener of this feature: the open order's own doc (live status, §9.1). */
export function useOrder(id: string | undefined): { order: LiveOrder | null; loading: boolean } {
  const [state, setState] = useState<{ order: LiveOrder | null; loading: boolean }>({ order: null, loading: true });
  useEffect(() => {
    if (!id) return;
    return onSnapshot(
      doc(firestore(), path.order(id)),
      (snap) => {
        const r = snap.exists() ? looseOrder.safeParse(snap.data()) : null;
        setState({ order: r?.success ? { ...(r.data as Order), id } : null, loading: false });
      },
      () => setState((s) => ({ ...s, loading: false })),
    );
  }, [id]);
  return state;
}

/** Names and phones after accept: 1 read; the rules refuse it before that. */
export async function loadContact(id: string): Promise<OrderContact | null> {
  const snap = await getDoc(doc(firestore(), `${path.order(id)}/private/contact`));
  const r = orderContact.partial({ createdAt: true, updatedAt: true }).safeParse(snap.data());
  return r.success ? (r.data as OrderContact) : null;
}

export type Buyer = BuyerBusiness & { id: string };
/** §9.2 buyers in my district: ≤ 30 reads (equality only). */
export async function loadBuyers(districtId: string): Promise<Buyer[]> {
  const snap = await getDocs(query(collection(firestore(), col.buyers), where('districtId', '==', districtId), limit(30)));
  return snap.docs.flatMap((d) => {
    const r = buyerBusiness.partial({ createdAt: true, updatedAt: true }).safeParse(d.data());
    return r.success ? [{ ...(r.data as BuyerBusiness), id: d.id }] : [];
  });
}

export interface MyPlace {
  farmerId: string;
  name: string;
  phone: string | null;
  villageId?: string;
  districtId: string;
  cell: string | null;
}
/** Who and where I am for buying: the farmer doc + my first field's cell (2 reads, cached). */
export async function loadMyPlace(farmerId: string): Promise<MyPlace | null> {
  const db = firestore();
  const f = (await getDoc(doc(db, path.farmer(farmerId)))).data();
  if (!f || typeof f.districtId !== 'string') return null;
  const plots = await getDocs(query(collection(db, path.plots(farmerId)), limit(1)));
  const cell = plots.docs[0]?.data().h3Cell;
  return {
    farmerId,
    name: typeof f.name === 'string' ? f.name : '',
    phone: typeof f.phone === 'string' ? f.phone : null,
    ...(typeof f.villageId === 'string' ? { villageId: f.villageId } : {}),
    districtId: f.districtId,
    cell: typeof cell === 'string' ? cell : null,
  };
}
