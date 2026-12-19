'use client';

import { col } from '@anvaddya/shared';
import { collection, getDocs, limit, orderBy, query, startAfter, where } from 'firebase/firestore';
import { getFirestoreDb } from '@/lib/firebase';
import type { Cursor, Page } from '@/features/ops/api';
import { PAGE_SIZE } from '@/features/ops/ops';
import type { BoardLedger, BoardOrder, OrderFilter } from './marketOps';

/** Orders with one status, newest first. ≤ 25 reads a page (index orders: status + createdAt). */
export async function listOrders(status: OrderFilter, after: Cursor = null): Promise<Page<BoardOrder>> {
  const db = getFirestoreDb();
  if (!db) return { items: [], next: null, isDemo: true };
  const snap = await getDocs(query(collection(db, col.orders), where('status', '==', status), orderBy('createdAt', 'desc'), ...(after ? [startAfter(after)] : []), limit(PAGE_SIZE)));
  return {
    items: snap.docs.map((d) => ({ ...(d.data() as Omit<BoardOrder, 'id'>), id: d.id })),
    next: snap.docs.length === PAGE_SIZE ? snap.docs[snap.docs.length - 1]! : null,
    isDemo: false,
  };
}

/** Fees due (ledger, staff-only): ≤ 100 reads, only when the tab is open. */
export async function listFeesDue(): Promise<BoardLedger[]> {
  const db = getFirestoreDb();
  if (!db) return [];
  const snap = await getDocs(query(collection(db, col.ledger), where('status', '==', 'due'), limit(100)));
  return snap.docs.map((d) => ({ ...(d.data() as Omit<BoardLedger, 'id'>), id: d.id }));
}
