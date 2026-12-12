'use client';

import { col, path as fsPath, type Farmer, type Plot, type Recommendation } from '@anvaddya/shared';
import {
  collection,
  doc,
  getDoc,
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
  demoApproveRecommendation,
  demoListRecommendations,
  demoRejectRecommendation,
  validateMixShares,
} from './recommendationsStore';
import type {
  ApproveRecommendationInput,
  FarmerPlotContext,
  RecommendationQueueItem,
  RejectRecommendationInput,
} from './types';

export interface RecommendationsListResult {
  items: RecommendationQueueItem[];
  isDemo: boolean;
}

export async function listRecommendationsQueue(opts: {
  status: string;
  zoneId: string;
  search: string;
}): Promise<RecommendationsListResult> {
  const db = getFirestoreDb();
  if (!db) {
    return { items: demoListRecommendations(opts), isDemo: true };
  }

  const constraints: QueryConstraint[] = [];
  if (opts.zoneId !== 'all') {
    constraints.push(where('zoneId', '==', opts.zoneId));
  }
  if (opts.status === 'approved' || opts.status === 'rejected') {
    constraints.push(where('status', '==', opts.status));
  } else if (opts.status === 'pending') {
    constraints.push(where('status', 'in', ['draft', 'requested']));
  }
  constraints.push(orderBy('createdAt', 'desc'));
  constraints.push(limit(25));

  const snap = await getDocs(query(collection(db, col.recommendations), ...constraints));
  const recs = snap.docs.map((d) => ({ id: d.id, data: d.data() as Recommendation }));

  const ctxCache = new Map<string, FarmerPlotContext>();
  await Promise.all(
    recs.map(async ({ data }) => {
      const key = `${data.farmerId}:${data.plotId}`;
      if (ctxCache.has(key)) return;
      const [fSnap, pSnap] = await Promise.all([
        getDoc(doc(db, fsPath.farmer(data.farmerId))),
        getDoc(doc(db, fsPath.plot(data.farmerId, data.plotId))),
      ]);
      ctxCache.set(key, {
        farmer: fSnap.exists() ? (fSnap.data() as Farmer) : undefined,
        plot: pSnap.exists() ? (pSnap.data() as Plot) : undefined,
      });
    }),
  );

  const items: RecommendationQueueItem[] = recs
    .map(({ id, data }) => {
      const ctx = ctxCache.get(`${data.farmerId}:${data.plotId}`);
      return {
        id,
        recommendation: data,
        farmerName: ctx?.farmer?.name ?? data.farmerId,
        farmerVillage: ctx?.farmer?.villageName ?? '—',
        stateId: ctx?.farmer?.stateId ?? '—',
        districtId: ctx?.farmer?.districtId ?? '—',
        plotName: ctx?.plot?.name ?? data.plotId,
        plotAreaAcres: ctx?.plot?.areaAcres ?? 0,
        soilType: ctx?.plot?.soilType ?? 'unknown',
        waterSources: ctx?.plot?.waterSources ?? [],
        floodProne: Boolean(ctx?.plot?.floodProne),
      };
    })
    .filter((item) => {
      if (!opts.search.trim()) return true;
      const q = opts.search.trim().toLowerCase();
      return (
        item.farmerName.toLowerCase().includes(q) ||
        item.farmerVillage.toLowerCase().includes(q) ||
        item.plotName.toLowerCase().includes(q)
      );
    });

  return { items, isDemo: false };
}

export async function approveRecommendation(
  input: ApproveRecommendationInput,
): Promise<{ ok: boolean; isDemo: boolean }> {
  if (input.mix && !validateMixShares(input.mix).valid) {
    throw new Error('Mix shares must sum to 100%');
  }

  const db = getFirestoreDb();
  if (!db) {
    return { ok: demoApproveRecommendation(input), isDemo: true };
  }

  const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  const user = getFirebaseAuth()?.currentUser;
  if (apiBase && user) {
    try {
      const token = await user.getIdToken();
      const res = await fetch(`${apiBase.replace(/\/$/, '')}/v1/plans/${input.id}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mix: input.mix, note: input.note }),
      });
      if (res.ok) {
        return { ok: true, isDemo: false };
      }
    } catch {
      // Fall back to direct Firestore update until B5 Worker route is deployed.
    }
  }

  await updateDoc(doc(db, fsPath.recommendation(input.id)), {
    status: 'approved',
    approvedBy: input.approverUid,
    ...(input.mix ? { mix: input.mix } : {}),
    ...(input.note !== undefined ? { note: input.note } : {}),
    updatedAt: serverTimestamp(),
  });
  return { ok: true, isDemo: false };
}

export async function rejectRecommendation(
  input: RejectRecommendationInput,
): Promise<{ ok: boolean; isDemo: boolean }> {
  if (!input.note.trim()) {
    throw new Error('Rejection note is required');
  }

  const db = getFirestoreDb();
  if (!db) {
    return { ok: demoRejectRecommendation(input), isDemo: true };
  }

  await updateDoc(doc(db, fsPath.recommendation(input.id)), {
    status: 'rejected',
    approvedBy: input.approverUid,
    note: input.note.trim(),
    updatedAt: serverTimestamp(),
  });
  return { ok: true, isDemo: false };
}
