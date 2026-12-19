'use client';

import { col, path, SCHEMA_VERSION, type LandListing, type SetupProject } from '@anvaddya/shared';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  type DocumentSnapshot,
  type QueryConstraint,
} from 'firebase/firestore';
import { apiFetch } from '@/lib/api';
import type { ConsoleAccessState } from '@/lib/auth';
import { getFirestoreDb } from '@/lib/firebase';
import { PAGE_SIZE, type BoardBooking, type BoardPartner, type BoardProject } from './ops';

type Authorized = Extract<ConsoleAccessState, { status: 'authorized' }>;
export type Cursor = DocumentSnapshot | null;
export interface Page<T> {
  items: T[];
  /** Pass back for the next page; null when this was the last page. */
  next: Cursor;
  isDemo: boolean;
}

const empty = <T>(isDemo: boolean): Page<T> => ({ items: [], next: null, isDemo });

/**
 * A zone-scoped board page, newest first: admins see every zone; zone managers only theirs (`in` on
 * ≤ 30 zones + createdAt, composite index). Cost: ≤ PAGE_SIZE reads per page.
 */
async function zonePage<T>(collName: string, access: Authorized, after: Cursor, extra: QueryConstraint[] = []): Promise<Page<T>> {
  const db = getFirestoreDb();
  if (!db) return empty(true);
  if (access.role !== 'admin' && access.zones.length === 0) return empty(false);
  const scope = access.role === 'admin' ? [] : [where('zoneId', 'in', access.zones.slice(0, 30))];
  const q = query(collection(db, collName), ...scope, ...extra, orderBy('createdAt', 'desc'), ...(after ? [startAfter(after)] : []), limit(PAGE_SIZE));
  const snap = await getDocs(q);
  return {
    items: snap.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id }) as T),
    next: snap.docs.length === PAGE_SIZE ? snap.docs[snap.docs.length - 1]! : null,
    isDemo: false,
  };
}

// ---------------------------------------------------------------- C16

export const listBookings = (access: Authorized, after: Cursor = null) => zonePage<BoardBooking>(col.bookings, access, after);

/** One write per action (rules: zone staff dispatch). */
export async function patchBooking(id: string, patch: Record<string, unknown>): Promise<void> {
  const db = getFirestoreDb();
  if (!db) throw new Error('no_db');
  await updateDoc(doc(db, path.booking(id)), { ...patch, updatedAt: serverTimestamp() });
}

// ---------------------------------------------------------------- C17

/**
 * Partners, newest first, optionally one status (composite index status + createdAt).
 * Cost: ≤ PAGE_SIZE reads per page.
 */
export async function listPartners(status: 'all' | 'pending' | 'active' | 'suspended', after: Cursor = null): Promise<Page<BoardPartner>> {
  const db = getFirestoreDb();
  if (!db) return empty(true);
  const q = query(collection(db, col.partners), ...(status === 'all' ? [] : [where('status', '==', status)]), orderBy('createdAt', 'desc'), ...(after ? [startAfter(after)] : []), limit(PAGE_SIZE));
  const snap = await getDocs(q);
  return {
    items: snap.docs.map((d) => ({ ...(d.data() as Omit<BoardPartner, 'id'>), id: d.id })),
    next: snap.docs.length === PAGE_SIZE ? snap.docs[snap.docs.length - 1]! : null,
    isDemo: false,
  };
}

/** Available verified partners for dispatch: ≤ 100 reads, only when staff open "Assign". */
export async function listActivePartners(): Promise<BoardPartner[]> {
  const db = getFirestoreDb();
  if (!db) return [];
  const snap = await getDocs(query(collection(db, col.partners), where('status', '==', 'active'), where('available', '==', true), limit(100)));
  return snap.docs.map((d) => ({ ...(d.data() as Omit<BoardPartner, 'id'>), id: d.id }));
}

/** Verify or pause through the Worker, which also sets the login's claims. */
export async function setPartnerStatus(id: string, status: 'active' | 'suspended'): Promise<void> {
  await apiFetch(`/v1/admin/partners/${encodeURIComponent(id)}/status`, { method: 'POST', body: JSON.stringify({ status }) });
}

// ---------------------------------------------------------------- C18

export interface RateCardRow {
  id: string;
  zoneId: string;
  service: string;
  unit: string;
  workType?: string;
  priceRs: { min: number; max: number };
  fee: { kind: 'pct' | 'fixed'; value: number };
}

/** Rate cards of one zone (equality only, a handful of reads). */
export async function listRateCards(zoneId: string): Promise<RateCardRow[]> {
  const db = getFirestoreDb();
  if (!db || !zoneId) return [];
  const snap = await getDocs(query(collection(db, col.rateCards), where('zoneId', '==', zoneId), limit(100)));
  return snap.docs.map((d) => ({ ...(d.data() as Omit<RateCardRow, 'id'>), id: d.id }));
}

/** Save under the id the Worker reads (admin only, by the rules). 1 write. */
export async function saveRateCard(id: string, data: Record<string, unknown>, isNew: boolean): Promise<void> {
  const db = getFirestoreDb();
  if (!db) throw new Error('no_db');
  await setDoc(doc(db, col.rateCards, id), { ...data, ...(isNew ? { createdAt: serverTimestamp() } : {}), updatedAt: serverTimestamp(), schemaVersion: SCHEMA_VERSION }, { merge: true });
}

// ---------------------------------------------------------------- C19

export const listProjects = (access: Authorized, after: Cursor = null) => zonePage<BoardProject>(col.setupProjects, access, after);

/** Stage, quote, payments or next step: 1 write (rules: zone staff). */
export async function patchProject(id: string, patch: Partial<Pick<SetupProject, 'stage' | 'quote' | 'payments' | 'nextStep'>>): Promise<void> {
  const db = getFirestoreDb();
  if (!db) throw new Error('no_db');
  await updateDoc(doc(db, path.setupProject(id)), { ...patch, updatedAt: serverTimestamp() });
}

// ---------------------------------------------------------------- B19 land

export type BoardLand = Pick<LandListing, 'kind' | 'areaAcres' | 'villageName' | 'districtId' | 'priceRs' | 'priceUnit' | 'ownerNameOnRecord' | 'ownerDeclaration' | 'status'> &
  Partial<Pick<LandListing, 'landRecordNo' | 'leaseYears' | 'verifyNote'>> & { id: string };

/** Land listings by status, newest first (composite index status + createdAt). Cost: ≤ PAGE_SIZE reads per page. */
export async function listLand(status: LandListing['status'], after: Cursor = null): Promise<Page<BoardLand>> {
  const db = getFirestoreDb();
  if (!db) return empty(true);
  const q = query(collection(db, col.landListings), where('status', '==', status), orderBy('createdAt', 'desc'), ...(after ? [startAfter(after)] : []), limit(PAGE_SIZE));
  const snap = await getDocs(q);
  return {
    items: snap.docs.map((d) => ({ ...(d.data() as Omit<BoardLand, 'id'>), id: d.id })),
    next: snap.docs.length === PAGE_SIZE ? snap.docs[snap.docs.length - 1]! : null,
    isDemo: false,
  };
}

/** Verified (goes public in D1) or Rejected with a note, through the Worker (audited). */
export async function verifyLand(id: string, status: 'verified' | 'rejected', note?: string): Promise<void> {
  await apiFetch(`/v1/admin/land/${encodeURIComponent(id)}/verify`, { method: 'POST', body: JSON.stringify({ status, ...(note?.trim() ? { note: note.trim() } : {}) }) });
}
