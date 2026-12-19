import { getIdToken } from '@react-native-firebase/auth';
import { collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, where } from '@react-native-firebase/firestore';
import { col, landContact, landInterest, landListing, landListRes, path, type LandContact, type LandInterest, type LandInterestReq, type LandListing, type LandPublic } from '@anvaddya/shared';
import { auth, firestore } from '@/lib/firebase';
import { fetchWithTimeout, settle } from '@/lib/offline';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';

export class LandCallError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}
async function call(method: string, p: string, body?: unknown): Promise<unknown> {
  const user = auth().currentUser;
  if (!user) throw new LandCallError(401, 'signed_out');
  const res = await fetchWithTimeout(`${API}${p}`, {
    method,
    headers: { authorization: `Bearer ${await getIdToken(user)}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
  if (!res.ok) throw new LandCallError(res.status, json.error?.code ?? 'error');
  return json;
}

/** §11.1 save as pending: 1 write (queued when offline); the team calls to verify. */
export async function saveLand(data: Record<string, unknown>): Promise<string> {
  const ref = doc(collection(firestore(), col.landListings));
  await settle(setDoc(ref, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), schemaVersion: 1 }));
  return ref.id;
}
export const withdrawLand = (id: string) => call('POST', `/v1/land/${id}/withdraw`);
/** Verified land in a district: Worker reads D1 (0 Firestore reads). */
export const browseLand = async (districtId: string, kind?: LandPublic['kind']): Promise<LandPublic[]> =>
  landListRes.parse(await call('GET', `/v1/land?district=${encodeURIComponent(districtId)}${kind ? `&kind=${kind}` : ''}`)).items;
export const sendInterest = async (listingId: string, req: LandInterestReq) => (await call('POST', `/v1/land/${listingId}/interest`, req)) as { id: string };
export const answerInterest = async (id: string, accept: boolean) => (await call('POST', `/v1/land/interests/${id}/answer`, { accept })) as { status: string };

export type MyLand = LandListing & { id: string };
export type LiveInterest = LandInterest & { id: string };
const looseListing = landListing.partial({ createdAt: true, updatedAt: true });
const looseInterest = landInterest.partial({ createdAt: true, updatedAt: true });

/** My listings, interests about my land, and interests I sent: 3 equality queries (≤ 20 each). No listener. */
export async function loadMyLand(farmerId: string, uid: string): Promise<{ listings: MyLand[]; received: LiveInterest[]; sent: LiveInterest[] }> {
  const db = firestore();
  const [l, r, s] = await Promise.all([
    getDocs(query(collection(db, col.landListings), where('ownerFarmerId', '==', farmerId), limit(20))),
    getDocs(query(collection(db, col.landInterests), where('ownerFarmerId', '==', farmerId), limit(20))),
    getDocs(query(collection(db, col.landInterests), where('interestedUid', '==', uid), limit(20))),
  ]);
  const interests = (docs: typeof r.docs) =>
    docs.flatMap((d) => {
      const x = looseInterest.safeParse(d.data());
      return x.success ? [{ ...(x.data as LandInterest), id: d.id }] : [];
    });
  return {
    listings: l.docs.flatMap((d) => {
      const x = looseListing.safeParse(d.data());
      return x.success ? [{ ...(x.data as LandListing), id: d.id }] : [];
    }),
    received: interests(r.docs),
    sent: interests(s.docs),
  };
}

/** Names, phones and the boundary after the owner accepts: 1 read, rules-gated. */
export async function loadLandContact(interestId: string): Promise<LandContact | null> {
  const snap = await getDoc(doc(firestore(), `${path.landInterest(interestId)}/private/contact`));
  const r = landContact.partial({ createdAt: true, updatedAt: true }).safeParse(snap.data());
  return r.success ? (r.data as LandContact) : null;
}

export interface MeForLand {
  farmerId: string;
  name: string;
  phone: string | null;
  villageId?: string;
  villageName: string;
  districtId: string;
  stateId: string;
}
/** The farmer doc (1 read, cached): village, district and the phone for an interest. */
export async function loadMeForLand(farmerId: string): Promise<MeForLand | null> {
  const f = (await getDoc(doc(firestore(), path.farmer(farmerId)))).data();
  if (!f || typeof f.districtId !== 'string' || typeof f.stateId !== 'string') return null;
  return {
    farmerId,
    name: typeof f.name === 'string' ? f.name : '',
    phone: typeof f.phone === 'string' ? f.phone : null,
    ...(typeof f.villageId === 'string' ? { villageId: f.villageId } : {}),
    villageName: typeof f.villageName === 'string' ? f.villageName : '',
    districtId: f.districtId,
    stateId: f.stateId,
  };
}
