'use client';

import { col, SCHEMA_VERSION } from '@anvaddya/shared';
import { collection, deleteDoc, doc, documentId, getDocs, limit, orderBy, query, serverTimestamp, setDoc, startAfter, where } from 'firebase/firestore';
import { apiFetch } from '@/lib/api';
import { getFirestoreDb } from '@/lib/firebase';
import { PAGE_SIZE } from '@/features/ops/ops';
import type { Cursor, Page } from '@/features/ops/api';
import { STAFF_ROLES, type StaffRow, type ZoneRow } from './zonesStaff';

const logAudit = (action: string, target: string, meta: Record<string, string | number | boolean> = {}) =>
  apiFetch('/v1/admin/audit', { method: 'POST', body: JSON.stringify({ action, target, meta }) });

/** All zones (a handful per state). Cost: ≤ 100 reads, once per page visit. */
export async function listZones(): Promise<ZoneRow[] | null> {
  const db = getFirestoreDb();
  if (!db) return null;
  const snap = await getDocs(query(collection(db, col.zones), limit(100)));
  return snap.docs.map((d) => {
    const v = d.data();
    return { id: d.id, name: String(v.name ?? d.id), districtIds: (v.districtIds as string[]) ?? [], cells: (v.cells as string[]) ?? [] };
  });
}

/** New zone: 1 write + 1 audit row. */
export async function createZone(id: string, z: { name: string; districtIds: string[]; cells: string[]; managerUids: string[] }): Promise<void> {
  const db = getFirestoreDb();
  if (!db) throw new Error('no_db');
  await setDoc(doc(db, col.zones, id), { ...z, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), schemaVersion: SCHEMA_VERSION });
  await logAudit('zone_create', id, { districts: z.districtIds.length });
}

/** Delete a zone nobody works in any more: 1 delete + 1 audit row. */
export async function deleteZone(id: string): Promise<void> {
  const db = getFirestoreDb();
  if (!db) throw new Error('no_db');
  await deleteDoc(doc(db, col.zones, id));
  await logAudit('zone_delete', id);
}

/** Staff logins (agents, zone managers, admins), 25 a page. Admin only (rules). */
export async function listStaff(after: Cursor = null): Promise<Page<StaffRow>> {
  const db = getFirestoreDb();
  if (!db) return { items: [], next: null, isDemo: true };
  const q = query(collection(db, col.users), where('role', 'in', [...STAFF_ROLES]), orderBy(documentId()), ...(after ? [startAfter(after)] : []), limit(PAGE_SIZE));
  const snap = await getDocs(q);
  return {
    items: snap.docs.map((d) => {
      const v = d.data();
      return { id: d.id, role: v.role, zones: (v.zones as string[]) ?? [], displayName: String(v.displayName ?? '') };
    }),
    next: snap.docs.length === PAGE_SIZE ? snap.docs[snap.docs.length - 1]! : null,
    isDemo: false,
  };
}

/** Role and zones through the Worker (sets the login's claims; audited there). */
export async function setStaffRole(uid: string, body: { role: string; zones?: string[] }): Promise<void> {
  await apiFetch(`/v1/admin/staff/${encodeURIComponent(uid.trim())}/role`, { method: 'POST', body: JSON.stringify(body) });
}
