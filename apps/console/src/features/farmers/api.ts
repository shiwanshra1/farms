'use client';

import {
  col,
  path as fsPath,
  type ConsentRecord,
  type CropPlan,
  type Farmer,
  type Plot,
  type Recommendation,
  type ServiceRequest,
} from '@anvaddya/shared';
import type {
  Farmer360Bundle,
  FarmerFilterState,
  FarmerListItem,
  PreparedFarmerWrite,
  ServiceRequestStatus,
} from './types';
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
  writeBatch,
  type QueryConstraint,
} from 'firebase/firestore';
import { getFirestoreDb } from '@/lib/firebase';
import {
  demoGetFarmer360,
  demoInsertBatch,
  demoListFarmers,
  demoUpdateServiceRequestStatus,
  matchesFarmerFilters,
} from './demoStore';

export const FARMERS_PAGE_SIZE = 25;

export interface FarmersPageResult {
  items: FarmerListItem[];
  hasMore: boolean;
  isDemo: boolean;
}

export async function listFarmersPage(
  filters: FarmerFilterState,
  page: number,
): Promise<FarmersPageResult> {
  const db = getFirestoreDb();
  if (!db) {
    const res = demoListFarmers(filters, page, FARMERS_PAGE_SIZE);
    return { items: res.items, hasMore: res.hasMore, isDemo: true };
  }

  const constraints: QueryConstraint[] = [];
  if (filters.zoneId !== 'all') {
    constraints.push(where('zoneId', '==', filters.zoneId));
  }
  if (filters.stateId !== 'all') {
    constraints.push(where('stateId', '==', filters.stateId));
  }
  if (filters.districtId !== 'all') {
    constraints.push(where('districtId', '==', filters.districtId));
  }
  constraints.push(orderBy('createdAt', 'desc'));
  constraints.push(limit((page + 1) * FARMERS_PAGE_SIZE + 1));

  const snap = await getDocs(query(collection(db, col.farmers), ...constraints));
  const allDocs = snap.docs
    .map((d): FarmerListItem => {
      const data = d.data() as Farmer;
      return {
        ...data,
        id: d.id,
        farmerId: data.farmerId ?? d.id,
        hasConsent: true,
      };
    })
    .filter((f) => matchesFarmerFilters(f, filters));

  const start = page * FARMERS_PAGE_SIZE;
  const items = allDocs.slice(start, start + FARMERS_PAGE_SIZE);
  return {
    items,
    hasMore: allDocs.length > start + FARMERS_PAGE_SIZE,
    isDemo: false,
  };
}

export async function importFarmersBatch(
  preparedList: PreparedFarmerWrite[],
): Promise<{ imported: number; isDemo: boolean }> {
  const db = getFirestoreDb();
  if (!db) {
    return { imported: demoInsertBatch(preparedList), isDemo: true };
  }

  // Firestore batch max is 500 ops; each farmer writes 3 docs (farmer + consent + phoneIndex).
  const chunkSize = 150;
  let imported = 0;

  for (let i = 0; i < preparedList.length; i += chunkSize) {
    const slice = preparedList.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const item of slice) {
      batch.set(doc(db, fsPath.farmer(item.farmerId)), item.farmerDoc);
      batch.set(doc(db, fsPath.consents(item.farmerId), item.consentId), item.consentDoc);
      batch.set(doc(db, fsPath.phoneIndex(item.phoneE164)), item.phoneIndexDoc);
    }
    await batch.commit();
    imported += slice.length;
  }

  return { imported, isDemo: false };
}

export async function getFarmer360(farmerId: string): Promise<{
  bundle: Farmer360Bundle | null;
  isDemo: boolean;
}> {
  const db = getFirestoreDb();
  if (!db) {
    return { bundle: demoGetFarmer360(farmerId), isDemo: true };
  }

  const farmerSnap = await getDoc(doc(db, fsPath.farmer(farmerId)));
  if (!farmerSnap.exists()) {
    return { bundle: null, isDemo: false };
  }

  const [consentsSnap, plotsSnap, plansSnap, recsSnap, srSnap] = await Promise.all([
    getDocs(query(collection(db, fsPath.consents(farmerId)), limit(25))),
    getDocs(query(collection(db, fsPath.plots(farmerId)), limit(25))),
    getDocs(query(collection(db, fsPath.cropPlans(farmerId)), limit(25))),
    getDocs(
      query(collection(db, col.recommendations), where('farmerId', '==', farmerId), limit(25)),
    ),
    getDocs(
      query(collection(db, col.serviceRequests), where('farmerId', '==', farmerId), limit(25)),
    ),
  ]);

  const consents = consentsSnap.docs.map((d) => ({
    ...(d.data() as ConsentRecord),
    id: d.id,
  }));
  const farmerData = farmerSnap.data() as Farmer;

  return {
    bundle: {
      farmer: {
        ...farmerData,
        id: farmerSnap.id,
        farmerId: farmerData.farmerId ?? farmerSnap.id,
        hasConsent: consents.length > 0,
      },
      consents,
      plots: plotsSnap.docs.map((d) => ({ ...(d.data() as Plot), id: d.id })),
      cropPlans: plansSnap.docs.map((d) => ({ ...(d.data() as CropPlan), id: d.id })),
      recommendations: recsSnap.docs.map((d) => ({
        ...(d.data() as Recommendation),
        id: d.id,
      })),
      serviceRequests: srSnap.docs.map((d) => ({
        ...(d.data() as ServiceRequest),
        id: d.id,
      })),
    },
    isDemo: false,
  };
}

export async function updateServiceRequestStatus(
  farmerId: string,
  requestId: string,
  status: ServiceRequestStatus,
): Promise<{ ok: boolean; isDemo: boolean }> {
  const db = getFirestoreDb();
  if (!db) {
    return { ok: demoUpdateServiceRequestStatus(farmerId, requestId, status), isDemo: true };
  }

  await updateDoc(doc(db, fsPath.serviceRequest(requestId)), {
    status,
    updatedAt: serverTimestamp(),
  });
  return { ok: true, isDemo: false };
}
