'use client';

import { auditListRes, col, SCHEMA_VERSION, todayIST, type AuditListRes } from '@anvaddya/shared';
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, startAfter, updateDoc, where } from 'firebase/firestore';
import { apiFetch } from '@/lib/api';
import { getFirestoreDb } from '@/lib/firebase';
import { PAGE_SIZE } from '@/features/ops/ops';
import type { Cursor, Page } from '@/features/ops/api';
import { buildDataRequest, type BoardDataRequest, type RequestType } from './privacyOps';

/** One audit row through the Worker (ids and short codes only). */
const logAudit = (action: string, target: string, meta: Record<string, string | number | boolean> = {}) =>
  apiFetch('/v1/admin/audit', { method: 'POST', body: JSON.stringify({ action, target, meta }) });

/** C23 list, soonest due first (index status + dueAt). Cost: ≤ PAGE_SIZE reads per page. */
export async function listDataRequests(status: BoardDataRequest['status'], after: Cursor = null): Promise<Page<BoardDataRequest>> {
  const db = getFirestoreDb();
  if (!db) return { items: [], next: null, isDemo: true };
  const q = query(collection(db, col.dataRequests), where('status', '==', status), orderBy('dueAt', 'asc'), ...(after ? [startAfter(after)] : []), limit(PAGE_SIZE));
  const snap = await getDocs(q);
  return {
    items: snap.docs.map((d) => ({ ...(d.data() as Omit<BoardDataRequest, 'id'>), id: d.id })),
    next: snap.docs.length === PAGE_SIZE ? snap.docs[snap.docs.length - 1]! : null,
    isDemo: false,
  };
}

/** Done or closed with a short outcome: 1 write + 1 audit row. */
export async function closeDataRequest(id: string, status: 'done' | 'closed', outcome: string): Promise<void> {
  const db = getFirestoreDb();
  if (!db) throw new Error('no_db');
  const text = outcome.trim().slice(0, 500);
  await updateDoc(doc(db, col.dataRequests, id), { status, ...(text ? { outcome: text } : {}), updatedAt: serverTimestamp() });
  await logAudit(`data_request_${status}`, id);
}

/** A request received by phone or WhatsApp: 1 write + 1 audit row. Returns the new id, or null if the farmer id is not valid. */
export async function logDataRequest(farmerId: string, type: RequestType): Promise<string | null> {
  const db = getFirestoreDb();
  if (!db) throw new Error('no_db');
  const req = buildDataRequest(farmerId, type, todayIST(), SCHEMA_VERSION);
  if (!req) return null;
  const ref = doc(collection(db, col.dataRequests));
  await setDoc(ref, { ...req, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  await logAudit('data_request_logged', ref.id, { type });
  return ref.id;
}

/** C25: one page of the audit log (admin only, through the Worker). */
export async function listAudit(before: string | null, action: string): Promise<AuditListRes> {
  const params = new URLSearchParams();
  if (before) params.set('before', before);
  if (action.trim()) params.set('action', action.trim());
  const res = await apiFetch(`/v1/admin/audit${params.size ? `?${params.toString()}` : ''}`);
  return auditListRes.parse(await res.json());
}
