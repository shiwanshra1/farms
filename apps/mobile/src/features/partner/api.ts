import { getIdToken } from '@react-native-firebase/auth';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc, where } from '@react-native-firebase/firestore';
import {
  booking as bookingSchema,
  bookingOffersRes,
  col,
  partner as partnerSchema,
  partnerApplyRes,
  path,
  type Booking,
  type BookingOffer,
  type BookingStatus,
  type Partner,
  type PartnerApplyReq,
} from '@anvaddya/shared';
import { auth, firestore } from '@/lib/firebase';
import { fetchWithTimeout } from '@/lib/offline';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';

export class PartnerApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

async function call(pathName: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<unknown> {
  const user = auth().currentUser;
  if (!user) throw new PartnerApiError(401, 'signed_out');
  const res = await fetchWithTimeout(`${API}${pathName}`, {
    method: init.method ?? 'GET',
    headers: { authorization: `Bearer ${await getIdToken(user)}`, ...(init.body ? { 'content-type': 'application/json' } : {}) },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  const json = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
  if (!res.ok) throw new PartnerApiError(res.status, json?.error?.code ?? 'error');
  return json;
}

/** POST /v1/partners/apply: saved `pending` until staff verify it. */
export async function applyPartner(req: PartnerApplyReq) {
  return partnerApplyRes.parse(await call('/v1/partners/apply', { method: 'POST', body: req }));
}

/** Jobs tab: open jobs rung to me (Worker: 1 partner read + 1 query). */
export async function loadOffers(): Promise<BookingOffer[]> {
  return bookingOffersRes.parse(await call('/v1/bookings/offers')).offers;
}

/** Accept: the first partner wins; 409 `taken` when someone was faster. */
export async function acceptJob(id: string): Promise<void> {
  await call(`/v1/bookings/${id}/accept`, { method: 'POST' });
}

/** Status buttons: forward only; `done` needs the price (the Worker writes fee and ledger). */
export async function moveJob(id: string, status: BookingStatus, priceRs?: number): Promise<void> {
  await call(`/v1/bookings/${id}/status`, { method: 'POST', body: { status, ...(priceRs !== undefined ? { priceRs } : {}) } });
}

const loosePartner = partnerSchema.partial({ createdAt: true, updatedAt: true });
export type MyPartner = Partner & { id: string };

/** My partner doc (1 read): by partnerId, or by login id while the application is pending. */
export async function loadPartner(id: string): Promise<MyPartner | null> {
  const snap = await getDoc(doc(firestore(), path.partner(id)));
  if (!snap.exists()) return null;
  const r = loosePartner.safeParse(snap.data());
  return r.success ? ({ ...(r.data as Partner), id }) : null;
}

/** Availability switch (§10.2): only available partners are rung. 1 write. */
export function setAvailable(id: string, available: boolean): Promise<void> {
  return updateDoc(doc(firestore(), path.partner(id)), { available, updatedAt: serverTimestamp() });
}

export type MyJob = Pick<Booking, 'service' | 'workType' | 'date' | 'slot' | 'status' | 'priceRs' | 'feeRs'> & { id: string };
const jobFields = bookingSchema.pick({ service: true, workType: true, date: true, slot: true, status: true, priceRs: true, feeRs: true });

/** My jobs and earnings: my 50 newest bookings by day (index partnerId + date desc). No listener. */
export async function loadMyJobs(partnerId: string): Promise<MyJob[]> {
  const snap = await getDocs(query(collection(firestore(), col.bookings), where('partnerId', '==', partnerId), orderBy('date', 'desc'), limit(50)));
  return snap.docs.flatMap((d) => {
    const r = jobFields.safeParse(d.data());
    return r.success ? [{ id: d.id, ...r.data }] : [];
  });
}

/** The partner's hidden rating of the farmer (used for dispatch). */
export function rateFarmer(id: string, rating: number): Promise<void> {
  return updateDoc(doc(firestore(), path.booking(id)), { partnerRatingOfFarmer: rating, updatedAt: serverTimestamp() });
}
