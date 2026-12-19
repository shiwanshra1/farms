'use client';

import { col, path, SCHEMA_VERSION } from '@anvaddya/shared';
import { collection, deleteDoc, doc, getDocs, limit, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { apiFetch } from '@/lib/api';
import { getFirestoreDb } from '@/lib/firebase';
import type { DirBuyer } from './buyersDir';

const audit = (action: string, target: string) => apiFetch('/v1/admin/audit', { method: 'POST', body: JSON.stringify({ action, target }) }).catch(() => null);

/** Buyers in one district: ≤ 100 reads (equality only), on district change. */
export async function listBuyers(districtId: string): Promise<{ items: DirBuyer[]; isDemo: boolean }> {
  const db = getFirestoreDb();
  if (!db) return { items: [], isDemo: true };
  const snap = await getDocs(query(collection(db, col.buyers), where('districtId', '==', districtId), limit(100)));
  return { items: snap.docs.map((d) => ({ ...(d.data() as Omit<DirBuyer, 'id'>), id: d.id })), isDemo: false };
}

/** Create (new id) or update one buyer: 1 write + 1 audit row (id only). */
export async function saveBuyer(id: string | null, data: Omit<DirBuyer, 'id'>): Promise<string> {
  const db = getFirestoreDb();
  if (!db) throw new Error('no_db');
  const ref = id ? doc(db, path.buyer(id)) : doc(collection(db, col.buyers));
  await setDoc(ref, { ...data, ...(id ? {} : { createdAt: serverTimestamp() }), updatedAt: serverTimestamp(), schemaVersion: SCHEMA_VERSION }, { merge: !!id });
  await audit(id ? 'buyer_update' : 'buyer_create', ref.id);
  return ref.id;
}

export async function deleteBuyer(id: string): Promise<void> {
  const db = getFirestoreDb();
  if (!db) throw new Error('no_db');
  await deleteDoc(doc(db, path.buyer(id)));
  await audit('buyer_delete', id);
}
