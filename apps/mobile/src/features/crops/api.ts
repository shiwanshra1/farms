import { collection, deleteField, doc, getDoc, getDocs, getDocsFromCache, query, serverTimestamp, setDoc, updateDoc, where } from '@react-native-firebase/firestore';
import { path, type CostItem } from '@anvaddya/shared';
import { firestore } from '@/lib/firebase';
import { parsePlan, type PlanDoc, type SavedPlan, type TaskDoneLog } from './crop';

/** F19/F20: 1 read. */
export async function loadPlan(farmerId: string, planId: string): Promise<SavedPlan | null> {
  const snap = await getDoc(doc(firestore(), path.cropPlan(farmerId, planId)));
  return snap.exists() ? parsePlan(snap.id, snap.data()) : null;
}

/** Template task ids done for a plan: one query on `logs` (a few dozen docs over a season). */
export async function doneTaskKeys(farmerId: string, planId: string, cacheOnly = false): Promise<Set<string>> {
  const snap = await (cacheOnly ? getDocsFromCache : getDocs)(query(collection(firestore(), path.logs(farmerId)), where('planId', '==', planId)));
  const keys = new Set<string>();
  for (const d of snap.docs) {
    const v = d.data() as { kind?: unknown; taskKey?: unknown; deletedAt?: unknown };
    if (v.kind === 'task_done' && typeof v.taskKey === 'string' && !v.deletedAt) keys.add(v.taskKey);
  }
  return keys;
}

const stamps = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp() });

/** One write. The promise settles when the server has it; the local cache has it at once. */
export function saveTaskDone(farmerId: string, log: TaskDoneLog): { id: string; written: Promise<void> } {
  const ref = doc(collection(firestore(), path.logs(farmerId)));
  return { id: ref.id, written: setDoc(ref, { ...log, ...stamps() }) };
}

/** Undo of "I did it": one write, a soft delete the rules allow (readers skip `deletedAt`). */
export function undoTaskDone(farmerId: string, logId: string): Promise<void> {
  return updateDoc(doc(firestore(), path.logs(farmerId), logId), { deletedAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

/** F18: one write. */
export function saveRunningCrop(farmerId: string, plan: PlanDoc): { id: string; written: Promise<void> } {
  const ref = doc(collection(firestore(), path.cropPlans(farmerId)));
  return { id: ref.id, written: setDoc(ref, { ...plan, ...stamps() }) };
}

/** U9 "My actual costs": one write. Empty = back to typical costs (the field is removed). */
export async function saveCosts(farmerId: string, planId: string, costs: Partial<Record<CostItem, number>>): Promise<void> {
  const ref = doc(firestore(), path.cropPlan(farmerId, planId));
  await updateDoc(ref, { costs: Object.keys(costs).length ? costs : deleteField(), updatedAt: serverTimestamp() });
}
