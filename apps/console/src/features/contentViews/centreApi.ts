'use client';

import { col } from '@anvaddya/shared';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { getFirestoreDb } from '@/lib/firebase';
import type { CentreEvent } from './weatherCentre';

/** C13: draft, approved and sent events still running. 3 queries, ≤ 50 reads each, on open only. */
export async function loadCentre(today: string): Promise<{ events: CentreEvent[]; isDemo: boolean }> {
  const db = getFirestoreDb();
  if (!db) return { events: [], isDemo: true };
  const snaps = await Promise.all((['draft', 'approved', 'sent'] as const).map((s) => getDocs(query(collection(db, col.riskEvents), where('status', '==', s), where('to', '>=', today), limit(50)))));
  return { events: snaps.flatMap((s) => s.docs.map((d) => ({ ...(d.data() as Omit<CentreEvent, 'id'>), id: d.id }))), isDemo: false };
}
