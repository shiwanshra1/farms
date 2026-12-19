import { getIdToken } from '@react-native-firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import { path, SCHEMA_VERSION } from '@anvaddya/shared';
import { auth, firestore } from '@/lib/firebase';
import { fetchWithTimeout } from '@/lib/offline';
import type { MyPlace } from '@/features/market/api';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';

export interface BuyerProfileDoc {
  name: string;
  phone: string;
  villageName: string;
  districtId: string;
  stateId: string;
  cell: string;
  consent: { noticeVersion: string; at: Date; language: string };
}

/** My buyer profile (1 read), or null before sign-up. */
export async function loadBuyerProfile(uid: string): Promise<(BuyerProfileDoc & { villageId?: string }) | null> {
  const d = (await getDoc(doc(firestore(), path.buyerProfile(uid)))).data();
  return d && typeof d.name === 'string' && typeof d.cell === 'string' ? (d as BuyerProfileDoc) : null;
}

/** Saves the profile (1 write; rules check the shape and the buyer role). */
export async function saveBuyerProfile(uid: string, p: BuyerProfileDoc, isNew: boolean): Promise<void> {
  await setDoc(doc(firestore(), path.buyerProfile(uid)), {
    ...p,
    ...(isNew ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
    schemaVersion: SCHEMA_VERSION,
  }, { merge: true });
}

/** Where I buy from, in the shape the Buy screen uses (a buyer has no farm). */
export async function buyerPlace(uid: string): Promise<MyPlace | null> {
  const p = await loadBuyerProfile(uid);
  if (!p) return null;
  return { farmerId: '', name: p.name, phone: p.phone, ...(p.villageId ? { villageId: p.villageId } : {}), districtId: p.districtId, cell: p.cell };
}

async function me(method: 'GET' | 'POST', p: string, body?: unknown): Promise<unknown> {
  const user = auth().currentUser;
  if (!user) throw new Error('signed_out');
  const res = await fetchWithTimeout(`${API}/v1/me${p}`, {
    method,
    headers: { authorization: `Bearer ${await getIdToken(user)}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`http_${res.status}`);
  return res.json();
}
/** Everything we hold about this login, as JSON text (PRD §6.6 access). */
export const exportMyData = async (): Promise<string> => JSON.stringify(await me('GET', '/export'), null, 2);
/** Deletes this login and its data (PRD §6.6 erasure); the caller signs out after. */
export const eraseMe = async (): Promise<void> => void (await me('POST', '/erase', { confirm: 'DELETE' }));
