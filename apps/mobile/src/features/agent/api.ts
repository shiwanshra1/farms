import { getIdToken } from '@react-native-firebase/auth';
import { addDoc, collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from '@react-native-firebase/firestore';
import * as Location from 'expo-location';
import { agentTask, col, path, type AgentTask } from '@anvaddya/shared';
import { auth, firestore } from '@/lib/firebase';
import { fetchWithTimeout, settle } from '@/lib/offline';
import type { AgentFarmer, AgentRequestType, NewFarmerWrite } from './agent';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';
const meta = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp(), schemaVersion: 1 });

/** A01: farmers in my zones (≤ 30 zones, ≤ 100 farmers), 1 query. Cached offline. */
export async function loadMyFarmers(zones: string[]): Promise<AgentFarmer[]> {
  if (!zones.length) return [];
  const snap = await getDocs(query(collection(firestore(), col.farmers), where('zoneId', 'in', zones.slice(0, 30)), limit(100)));
  return snap.docs.map((d) => {
    const v = d.data() as Record<string, unknown>;
    const s = (x: unknown) => (typeof x === 'string' ? x : '');
    return { id: d.id, name: s(v.name), villageName: s(v.villageName), phone: s(v.phone) || null, hasLogin: typeof v.authUid === 'string', zoneId: s(v.zoneId), districtId: s(v.districtId), stateId: s(v.stateId) };
  });
}

/** A02: farmer + consent (+ phone index) in one batch: 2–3 writes; rules refuse a farmer without the consent. */
export async function saveNewFarmer(w: NewFarmerWrite): Promise<void> {
  const db = firestore();
  const b = writeBatch(db);
  b.set(doc(db, path.farmer(w.farmerId)), { ...w.farmer, ...meta() });
  b.set(doc(db, `${path.consents(w.farmerId)}/onboarding`), { ...w.consent, ...meta() });
  if (w.phone) b.set(doc(db, path.phoneIndex(w.phone)), { farmerId: w.farmerId, ...meta() });
  await settle(b.commit());
}

/** A04: 1 log doc. */
export async function saveVisit(farmerId: string, visit: Record<string, unknown>): Promise<void> {
  await settle(addDoc(collection(firestore(), path.logs(farmerId)), { ...visit, ...meta() }));
}

export type LiveTask = AgentTask & { id: string };
/** A07: my open tasks, 1 query (≤ 30). */
export async function loadMyTasks(uid: string): Promise<LiveTask[]> {
  const snap = await getDocs(query(collection(firestore(), col.agentTasks), where('agentUid', '==', uid), where('status', '==', 'open'), limit(30)));
  const loose = agentTask.partial({ createdAt: true, updatedAt: true, schemaVersion: true });
  return snap.docs
    .flatMap((d) => {
      const r = loose.safeParse(d.data());
      return r.success ? [{ ...(r.data as AgentTask), id: d.id }] : [];
    })
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}
/** 1 write. */
export async function markTaskDone(id: string): Promise<void> {
  await settle(updateDoc(doc(firestore(), path.agentTask(id)), { status: 'done', updatedAt: serverTimestamp() }));
}

/** Where the agent stands (they are at the farm), for the request's map link. */
async function here(): Promise<{ lat: number; lng: number; accuracyM: number } | null> {
  try {
    if (!(await Location.requestForegroundPermissionsAsync()).granted) return null;
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const r5 = (n: number) => Math.round(n * 1e5) / 1e5;
    return { lat: r5(p.coords.latitude), lng: r5(p.coords.longitude), accuracyM: Math.round(p.coords.accuracy ?? 0) };
  } catch {
    return null;
  }
}

/**
 * A05: a service request for a farmer, raised by the agent (1 write), then the Worker emails the
 * team (it checks the agent's zone). Returns false when the phone has no location yet.
 */
export async function raiseRequest(f: AgentFarmer & { phone: string }, type: AgentRequestType, details: string): Promise<'sent' | 'later' | 'no_location'> {
  const location = await here();
  if (!location) return 'no_location';
  const ref = doc(collection(firestore(), col.serviceRequests));
  const how = await settle(
    setDoc(ref, {
      farmerId: f.id,
      zoneId: f.zoneId,
      type,
      location,
      districtId: f.districtId,
      stateId: f.stateId,
      flexible: true,
      ...(details.trim() ? { details: details.trim().slice(0, 500) } : {}),
      callPhone: f.phone,
      status: 'sent',
      emailStatus: 'pending',
      emailAttempts: 0,
      ...meta(),
    }),
  );
  if (how === 'queued') return 'later';
  try {
    const user = auth().currentUser;
    if (!user) return 'later';
    const res = await fetchWithTimeout(`${API}/v1/service-requests/${ref.id}/notify`, { method: 'POST', headers: { authorization: `Bearer ${await getIdToken(user)}` } });
    return res.ok ? 'sent' : 'later';
  } catch {
    return 'later';
  }
}

/** One farmer for A05 (1 read, cached). */
export async function loadFarmerForAgent(farmerId: string): Promise<AgentFarmer | null> {
  const snap = await getDoc(doc(firestore(), path.farmer(farmerId)));
  const v = snap.data() as Record<string, unknown> | undefined;
  if (!v) return null;
  const s = (x: unknown) => (typeof x === 'string' ? x : '');
  return { id: farmerId, name: s(v.name), villageName: s(v.villageName), phone: s(v.phone) || null, hasLogin: typeof v.authUid === 'string', zoneId: s(v.zoneId), districtId: s(v.districtId), stateId: s(v.stateId) };
}
