'use client';

import { col } from '@anvaddya/shared';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import type { ConsoleAccessState } from '@/lib/auth';
import { getFirestoreDb } from '@/lib/firebase';
import { demoGetAllBundles } from '../farmers/demoStore';
import type { InboxRequest } from './filter';

/** The inbox reads at most this many requests per page view. */
export const INBOX_LIMIT = 50;

type Authorized = Extract<ConsoleAccessState, { status: 'authorized' }>;

/**
 * C11: the latest requests. Admins read all (newest 50, single-field index); zone managers read
 * only their zones, as the rules require (`in` on ≤ 30 zones, no composite index, sorted here).
 * Cost: ≤ 50 reads per page view.
 */
export async function listInbox(access: Authorized): Promise<{ items: InboxRequest[]; isDemo: boolean }> {
  const db = getFirestoreDb();
  if (!db) {
    return { items: demoGetAllBundles().flatMap((b) => b.serviceRequests), isDemo: true };
  }
  const ref = collection(db, col.serviceRequests);
  if (access.role !== 'admin' && access.zones.length === 0) return { items: [], isDemo: false };
  const q =
    access.role === 'admin'
      ? query(ref, orderBy('createdAt', 'desc'), limit(INBOX_LIMIT))
      : query(ref, where('zoneId', 'in', access.zones.slice(0, 30)), limit(INBOX_LIMIT));
  const snap = await getDocs(q);
  return { items: snap.docs.map((d) => ({ ...(d.data() as Omit<InboxRequest, 'id'>), id: d.id })), isDemo: false };
}
