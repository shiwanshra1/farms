import AsyncStorage from '@react-native-async-storage/async-storage';
import { getIdToken } from '@react-native-firebase/auth';
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, where } from '@react-native-firebase/firestore';
import { col, SERVICE_REQUESTS_PER_DAY, serviceRequest, type ServiceRequestType } from '@anvaddya/shared';
import { auth, firestore } from '@/lib/firebase';
import { fetchWithTimeout, settle } from '@/lib/offline';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';
const countKey = (farmerId: string, day: string) => `anvaddya.requests.${farmerId}.${day}`;

/** Requests sent from this phone today (the Worker keeps the real count; this stops the 6th early). */
export async function sentToday(farmerId: string, day: string): Promise<number> {
  return Number((await AsyncStorage.getItem(countKey(farmerId, day))) ?? '0');
}

export type SendResult = { id: string; email: 'sent' | 'later' } | { id: string; email: 'limit' };

/**
 * F25: 1 write (serviceRequests/{id}), then POST /v1/service-requests/:id/notify. The request is
 * saved even if the email fails (the daily cron retries); 429 = the 5-a-day limit.
 */
export async function sendRequest(farmerId: string, day: string, data: Record<string, unknown>): Promise<SendResult> {
  if ((await sentToday(farmerId, day)) >= SERVICE_REQUESTS_PER_DAY) throw new LimitError();
  const ref = doc(collection(firestore(), col.serviceRequests));
  const how = await settle(setDoc(ref, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await AsyncStorage.setItem(countKey(farmerId, day), String((await sentToday(farmerId, day)) + 1));
  // Offline: the request waits in the phone's queue; the daily cron emails it once it arrives.
  if (how === 'queued') return { id: ref.id, email: 'later' };
  try {
    const user = auth().currentUser;
    if (!user) return { id: ref.id, email: 'later' };
    const res = await fetchWithTimeout(`${API}/v1/service-requests/${ref.id}/notify`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await getIdToken(user)}` },
    });
    if (res.status === 429) {
      await AsyncStorage.setItem(countKey(farmerId, day), String(SERVICE_REQUESTS_PER_DAY));
      return { id: ref.id, email: 'limit' };
    }
    return { id: ref.id, email: res.ok ? 'sent' : 'later' };
  } catch {
    return { id: ref.id, email: 'later' };
  }
}

export class LimitError extends Error {
  constructor() {
    super('limit');
  }
}

export interface MyRequest {
  id: string;
  type: ServiceRequestType;
  status: 'sent' | 'in_progress' | 'done' | 'closed';
  createdAt: Date | null;
  date?: string;
  refId?: string;
}

const listFields = serviceRequest.pick({ type: true, status: true, date: true, refId: true });

/** F36 My requests: the 20 newest, one read each (index farmerId + createdAt desc). */
export async function loadMyRequests(farmerId: string): Promise<MyRequest[]> {
  const snap = await getDocs(query(collection(firestore(), col.serviceRequests), where('farmerId', '==', farmerId), orderBy('createdAt', 'desc'), limit(20)));
  return snap.docs.flatMap((d) => {
    const r = listFields.safeParse(d.data());
    if (!r.success) return [];
    const ts = (d.data() as { createdAt?: { toDate?: () => Date } }).createdAt;
    return [{ id: d.id, ...r.data, createdAt: ts?.toDate ? ts.toDate() : null }];
  });
}

