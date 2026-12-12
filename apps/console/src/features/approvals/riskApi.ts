'use client';

import { col, path as fsPath, type RiskEvent } from '@anvaddya/shared';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type QueryConstraint,
} from 'firebase/firestore';
import { getFirebaseAuth, getFirestoreDb } from '@/lib/firebase';
import {
  demoApproveRiskEvent,
  demoListRiskEvents,
  demoMarkFalseAlarmRiskEvent,
  type ApproveRiskInput,
  type FalseAlarmRiskInput,
  type RiskQueueItem,
} from './riskStore';

export async function listRiskEventsQueue(opts: {
  status: string;
  zoneId: string;
  search: string;
}): Promise<{ items: RiskQueueItem[]; isDemo: boolean }> {
  const db = getFirestoreDb();
  if (!db) {
    return { items: demoListRiskEvents(opts), isDemo: true };
  }

  const constraints: QueryConstraint[] = [];
  if (opts.zoneId !== 'all') {
    constraints.push(where('zoneIds', 'array-contains', opts.zoneId));
  }
  if (opts.status !== 'all') {
    constraints.push(where('status', '==', opts.status));
  }
  constraints.push(orderBy('from', 'asc'));
  constraints.push(limit(25));

  const snap = await getDocs(query(collection(db, col.riskEvents), ...constraints));
  const items: RiskQueueItem[] = snap.docs
    .map((d) => ({ id: d.id, event: d.data() as RiskEvent }))
    .filter((item) => {
      if (!opts.search.trim()) return true;
      const q = opts.search.trim().toLowerCase();
      return (
        item.event.threat.toLowerCase().includes(q) ||
        item.event.draft.title.en.toLowerCase().includes(q) ||
        item.event.draft.title.hi.toLowerCase().includes(q)
      );
    });

  return { items, isDemo: false };
}

export async function approveRiskEvent(
  input: ApproveRiskInput,
): Promise<{ ok: boolean; isDemo: boolean }> {
  const db = getFirestoreDb();
  if (!db) {
    return { ok: demoApproveRiskEvent(input), isDemo: true };
  }

  const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  const user = getFirebaseAuth()?.currentUser;
  if (apiBase && user) {
    try {
      const token = await user.getIdToken();
      const res = await fetch(`${apiBase.replace(/\/$/, '')}/v1/risk/${input.id}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ draft: input.draft }),
      });
      if (res.ok) {
        return { ok: true, isDemo: false };
      }
    } catch {
      // Fall back to direct Firestore update until B8 Worker route is deployed.
    }
  }

  await updateDoc(doc(db, fsPath.riskEvent(input.id)), {
    status: 'approved',
    approvedBy: input.approverUid,
    ...(input.draft ? { draft: input.draft } : {}),
    updatedAt: serverTimestamp(),
  });
  return { ok: true, isDemo: false };
}

export async function markRiskEventFalseAlarm(
  input: FalseAlarmRiskInput,
): Promise<{ ok: boolean; isDemo: boolean }> {
  const db = getFirestoreDb();
  if (!db) {
    return { ok: demoMarkFalseAlarmRiskEvent(input), isDemo: true };
  }

  await updateDoc(doc(db, fsPath.riskEvent(input.id)), {
    status: 'false_alarm',
    approvedBy: input.approverUid,
    updatedAt: serverTimestamp(),
  });
  return { ok: true, isDemo: false };
}
