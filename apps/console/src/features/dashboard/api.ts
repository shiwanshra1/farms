import { col, sub, type CropPlan, type Plot, type ServiceRequest } from '@anvaddya/shared';
import {
  collection,
  collectionGroup,
  getAggregateFromServer,
  getCountFromServer,
  getDocs,
  limit,
  query,
  sum,
  Timestamp,
  where,
} from 'firebase/firestore';
import { getFirestoreDb } from '../../lib/firebase';
import { demoListRecommendations } from '../approvals/recommendationsStore';
import { demoListRiskEvents } from '../approvals/riskStore';
import { demoGetAllBundles, toMillis } from '../farmers/demoStore';
import type { DashboardMetrics, PlotMapFeature } from './types';

export const FARMERS_MVP_TARGET = 50;
export const MAX_DASHBOARD_READS = 50;

export function getDemoDashboardMetrics(zoneId: string): DashboardMetrics {
  const bundles = demoGetAllBundles().filter((b) => zoneId === 'all' || b.farmer.zoneId === zoneId);
  const nowMs = Date.now();
  const weekMs = 7 * 86_400_000;

  const weeklyActiveFarmers = bundles.filter((b) => {
    const ms = toMillis(b.farmer.lastActiveAt);
    return ms > 0 && nowMs - ms <= weekMs;
  }).length;

  const riskEvents = demoListRiskEvents({ status: 'all', zoneId, search: '' });
  const riskByFarmer = new Map<string, 'warning' | 'danger'>();
  for (const r of riskEvents) {
    if (r.event.status === 'false_alarm') continue;
    const lvl = r.event.severity === 3 ? 'danger' : 'warning';
    for (const fid of r.event.affectedFarmerIds) {
      const prev = riskByFarmer.get(fid);
      if (prev !== 'danger') riskByFarmer.set(fid, lvl);
    }
  }

  let plotsCount = 0;
  let totalAcres = 0;
  const cropCounts = new Map<string, number>();
  const srByType = new Map<string, number>();
  const srByStatus = new Map<string, number>();
  let serviceRequestsTotal = 0;
  let serviceRequestsOpen = 0;
  const plotFeatures: PlotMapFeature[] = [];

  for (const b of bundles) {
    plotsCount += b.plots.length;
    for (const p of b.plots) {
      totalAcres += p.areaAcres;
      const activePlan = b.cropPlans.find((cp) => cp.plotId === p.id && cp.status === 'active');
      plotFeatures.push({
        id: p.id,
        farmerId: b.farmer.id,
        farmerName: b.farmer.name,
        plotName: p.name,
        areaAcres: p.areaAcres,
        cropId: activePlan?.cropId ?? 'unplanted',
        riskLevel: riskByFarmer.get(b.farmer.id) ?? (p.floodProne ? 'warning' : 'none'),
        lat: p.centroid.lat,
        lng: p.centroid.lng,
        zoneId: p.zoneId ?? b.farmer.zoneId,
      });
    }

    for (const cp of b.cropPlans) {
      if (cp.status === 'active') {
        cropCounts.set(cp.cropId, (cropCounts.get(cp.cropId) ?? 0) + 1);
      }
    }

    for (const sr of b.serviceRequests) {
      serviceRequestsTotal++;
      if (sr.status === 'sent' || sr.status === 'in_progress') serviceRequestsOpen++;
      srByType.set(sr.type, (srByType.get(sr.type) ?? 0) + 1);
      srByStatus.set(sr.status, (srByStatus.get(sr.status) ?? 0) + 1);
    }
  }

  const recsPending = demoListRecommendations({ status: 'pending', zoneId, search: '' }).length;
  const recsApproved = demoListRecommendations({ status: 'approved', zoneId, search: '' }).length;

  const riskSentOrApproved = riskEvents.filter(
    (r) => r.event.status === 'approved' || r.event.status === 'sent',
  ).length;

  return {
    isDemo: true,
    firestoreReadsUsed: 0,
    farmersOnboarded: bundles.length,
    farmersTarget: FARMERS_MVP_TARGET,
    weeklyActiveFarmers,
    plotsCount,
    totalAcres: Math.round(totalAcres * 10) / 10,
    cropsRunningCount: Array.from(cropCounts.values()).reduce((a, b) => a + b, 0),
    cropsByCrop: Array.from(cropCounts.entries()).map(([cropId, count]) => ({ cropId, count })),
    recommendationsPending: recsPending,
    recommendationsApproved: recsApproved,
    riskAlertsSentOrApproved: riskSentOrApproved,
    riskAlertsActedOn: 0,
    serviceRequestsTotal,
    serviceRequestsOpen,
    serviceRequestsByType: Array.from(srByType.entries()).map(([type, count]) => ({ type, count })),
    serviceRequestsByStatus: Array.from(srByStatus.entries()).map(([status, count]) => ({
      status,
      count,
    })),
    plotFeatures,
  };
}

export async function loadDashboardMetrics(zoneId: string): Promise<DashboardMetrics> {
  const db = getFirestoreDb();
  if (!db) {
    return getDemoDashboardMetrics(zoneId);
  }

  const weekAgo = Timestamp.fromMillis(Date.now() - 7 * 86_400_000);
  const zoneFilter = zoneId !== 'all' ? [where('zoneId', '==', zoneId)] : [];

  // 8 count/aggregate queries + up to 40 bounded sample reads = <= 48 reads (<= 50 cap).
  const [
    farmersCountSnap,
    weeklyActiveSnap,
    plotsAggSnap,
    cropsActiveCountSnap,
    recsPendingSnap,
    recsApprovedSnap,
    riskApprovedSnap,
    srTotalSnap,
    srOpenSnap,
    plotsSampleSnap,
    cropsSampleSnap,
    srSampleSnap,
  ] = await Promise.all([
    getCountFromServer(query(collection(db, col.farmers), ...zoneFilter)),
    getCountFromServer(
      query(collection(db, col.farmers), ...zoneFilter, where('lastActiveAt', '>=', weekAgo)),
    ),
    getAggregateFromServer(query(collectionGroup(db, sub.plots), ...zoneFilter), {
      totalAcres: sum('areaAcres'),
    }),
    getCountFromServer(query(collectionGroup(db, sub.cropPlans), where('status', '==', 'active'))),
    getCountFromServer(
      query(
        collection(db, col.recommendations),
        ...zoneFilter,
        where('status', 'in', ['draft', 'requested']),
      ),
    ),
    getCountFromServer(
      query(collection(db, col.recommendations), ...zoneFilter, where('status', '==', 'approved')),
    ),
    getCountFromServer(
      query(collection(db, col.riskEvents), where('status', 'in', ['approved', 'sent'])),
    ),
    getCountFromServer(query(collection(db, col.serviceRequests), ...zoneFilter)),
    getCountFromServer(
      query(
        collection(db, col.serviceRequests),
        ...zoneFilter,
        where('status', 'in', ['sent', 'in_progress']),
      ),
    ),
    getDocs(query(collectionGroup(db, sub.plots), ...zoneFilter, limit(15))),
    getDocs(query(collectionGroup(db, sub.cropPlans), where('status', '==', 'active'), limit(15))),
    getDocs(query(collection(db, col.serviceRequests), ...zoneFilter, limit(10))),
  ]);

  const cropCounts = new Map<string, number>();
  const cropByPlotId = new Map<string, string>();
  for (const d of cropsSampleSnap.docs) {
    const cp = d.data() as CropPlan;
    cropCounts.set(cp.cropId, (cropCounts.get(cp.cropId) ?? 0) + 1);
    cropByPlotId.set(cp.plotId, cp.cropId);
  }

  const srByType = new Map<string, number>();
  const srByStatus = new Map<string, number>();
  for (const d of srSampleSnap.docs) {
    const sr = d.data() as ServiceRequest;
    srByType.set(sr.type, (srByType.get(sr.type) ?? 0) + 1);
    srByStatus.set(sr.status, (srByStatus.get(sr.status) ?? 0) + 1);
  }

  const plotFeatures: PlotMapFeature[] = plotsSampleSnap.docs.map((d) => {
    const p = d.data() as Plot;
    const farmerId = d.ref.parent.parent?.id ?? 'farmer';
    return {
      id: d.id,
      farmerId,
      farmerName: farmerId,
      plotName: p.name,
      areaAcres: p.areaAcres,
      cropId: cropByPlotId.get(d.id) ?? 'unplanted',
      riskLevel: p.floodProne ? 'warning' : 'none',
      lat: p.centroid.lat,
      lng: p.centroid.lng,
      zoneId: p.zoneId,
    };
  });

  const firestoreReadsUsed = 9 + plotsSampleSnap.size + cropsSampleSnap.size + srSampleSnap.size;

  const plotsCountSnap = await getCountFromServer(
    query(collectionGroup(db, sub.plots), ...zoneFilter),
  );

  return {
    isDemo: false,
    firestoreReadsUsed: Math.min(firestoreReadsUsed + 1, MAX_DASHBOARD_READS),
    farmersOnboarded: farmersCountSnap.data().count,
    farmersTarget: FARMERS_MVP_TARGET,
    weeklyActiveFarmers: weeklyActiveSnap.data().count,
    plotsCount: plotsCountSnap.data().count,
    totalAcres: Math.round((plotsAggSnap.data().totalAcres ?? 0) * 10) / 10,
    cropsRunningCount: cropsActiveCountSnap.data().count,
    cropsByCrop: Array.from(cropCounts.entries()).map(([cropId, count]) => ({ cropId, count })),
    recommendationsPending: recsPendingSnap.data().count,
    recommendationsApproved: recsApprovedSnap.data().count,
    riskAlertsSentOrApproved: riskApprovedSnap.data().count,
    riskAlertsActedOn: 0,
    serviceRequestsTotal: srTotalSnap.data().count,
    serviceRequestsOpen: srOpenSnap.data().count,
    serviceRequestsByType: Array.from(srByType.entries()).map(([type, count]) => ({ type, count })),
    serviceRequestsByStatus: Array.from(srByStatus.entries()).map(([status, count]) => ({
      status,
      count,
    })),
    plotFeatures,
  };
}
