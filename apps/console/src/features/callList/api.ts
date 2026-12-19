'use client';

import { col, path } from '@anvaddya/shared';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { apiFetch } from '@/lib/api';
import { getFirestoreDb } from '@/lib/firebase';
import { farmerIdsToCall, liveEvents, needsCall, type CallEvent, type CallFarmer, type CallRow } from './callList';

export const CALL_LOOKUPS = 50;

/**
 * Live alerts and the farmers in them who need a phone call. Cost: 2 queries (approved, sent;
 * ≤ 50 each) + ≤ 50 farmer reads, only when the page opens. No listener.
 */
export async function loadCallList(today: string): Promise<{ rows: CallRow[]; isDemo: boolean }> {
  const db = getFirestoreDb();
  if (!db) return { rows: [], isDemo: true };
  const snaps = await Promise.all(
    (['approved', 'sent'] as const).map((s) => getDocs(query(collection(db, col.riskEvents), where('status', '==', s), where('to', '>=', today), limit(50)))),
  );
  const events = liveEvents(
    snaps.flatMap((s) => s.docs.map((d) => ({ ...(d.data() as Omit<CallEvent, 'id'>), id: d.id }))),
    today,
  );
  const byId = new Map(events.map((e) => [e.id, e]));
  const rows: CallRow[] = [];
  for (const { farmerId, eventId } of farmerIdsToCall(events, CALL_LOOKUPS)) {
    const d = await getDoc(doc(db, path.farmer(farmerId)));
    if (!d.exists()) continue;
    const f = { ...(d.data() as Omit<CallFarmer, 'id'>), id: d.id };
    const e = byId.get(eventId)!;
    if (needsCall(f)) rows.push({ eventId, farmer: f, threat: e.threat, from: e.from, to: e.to, severity: e.severity });
  }
  return { rows, isDemo: false };
}

/** Audit row: farmer and event ids only. */
export async function markCalled(farmerId: string, eventId: string, outcome: 'reached' | 'no_answer'): Promise<void> {
  await apiFetch('/v1/admin/audit', { method: 'POST', body: JSON.stringify({ action: 'alert_called', target: farmerId, meta: { eventId, outcome } }) });
}
