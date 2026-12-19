import { collection, doc, getDoc, getDocFromCache, getDocs, limit, query, serverTimestamp, updateDoc, where } from '@react-native-firebase/firestore';
import { historyEntry, path, plot, type SoilType, type WaterSource } from '@anvaddya/shared';
import { firestore } from '@/lib/firebase';

/** 1 read (limit 1): does this farmer have any saved plot? Used once per device. */
export async function hasSavedPlots(farmerId: string): Promise<boolean> {
  return !(await getDocs(query(collection(firestore(), path.plots(farmerId)), limit(1)))).empty;
}

const plotFields = plot.omit({ createdAt: true, updatedAt: true });
export type SavedPlot = ReturnType<typeof plotFields.parse> & { id: string };
const historyFields = historyEntry.omit({ createdAt: true, updatedAt: true });
export type SavedHistory = ReturnType<typeof historyFields.parse>;

/** F13: one read per plot (a farmer has a few). Served from the phone's cache when offline. */
export async function loadPlots(farmerId: string): Promise<SavedPlot[]> {
  const snap = await getDocs(collection(firestore(), path.plots(farmerId)));
  return snap.docs.flatMap((d) => {
    const p = plotFields.safeParse(d.data());
    return p.success ? [{ ...p.data, id: d.id }] : [];
  });
}

/** U5: one plot, from the phone's cache first (usually 0 billed reads, else 1). */
export async function loadPlotCached(farmerId: string, plotId: string): Promise<SavedPlot | null> {
  const ref = doc(firestore(), `${path.plots(farmerId)}/${plotId}`);
  let snap = await getDocFromCache(ref).catch(() => null);
  if (!snap?.exists()) snap = await getDoc(ref);
  const p = plotFields.safeParse(snap.data());
  return p.success ? { ...p.data, id: plotId } : null;
}

/** F14: the plot's past seasons, one read per entry (two from F08, more later). */
export async function loadHistory(farmerId: string, plotId: string): Promise<SavedHistory[]> {
  const snap = await getDocs(query(collection(firestore(), path.history(farmerId)), where('plotId', '==', plotId)));
  return snap.docs
    .flatMap((d) => {
      const h = historyFields.safeParse(d.data());
      return h.success ? [h.data] : [];
    })
    .sort((a, b) => b.year - a.year);
}

/** Running crops by plot: one query for all plots, one read per active crop plan. */
export interface RunningCrop {
  planId: string;
  cropId: string;
  /** A20: for the per-crop weather risk (same query, no extra read). */
  variantId?: string;
  sowDate?: string;
}

export async function activeCropsByPlot(farmerId: string): Promise<Record<string, RunningCrop[]>> {
  const snap = await getDocs(query(collection(firestore(), path.cropPlans(farmerId)), where('status', '==', 'active')));
  const out: Record<string, RunningCrop[]> = {};
  for (const d of snap.docs) {
    const { plotId, cropId, variantId, sowDate } = d.data() as { plotId?: unknown; cropId?: unknown; variantId?: unknown; sowDate?: unknown };
    if (typeof plotId === 'string' && typeof cropId === 'string')
      (out[plotId] ??= []).push({
        planId: d.id,
        cropId,
        ...(typeof variantId === 'string' ? { variantId } : {}),
        ...(typeof sowDate === 'string' ? { sowDate } : {}),
      });
  }
  return out;
}

export interface SoilWater {
  soilType: SoilType;
  waterSources: WaterSource[];
  floodProne: boolean;
}

/** F14 Edit soil/water: 1 write; queued by Firestore when offline. The farmer's own answer. */
export function saveSoilWater(farmerId: string, plotId: string, v: SoilWater): Promise<void> {
  return updateDoc(doc(firestore(), path.plot(farmerId, plotId)), {
    soilType: v.soilType,
    soilSource: 'farmer',
    waterSources: v.waterSources,
    floodProne: v.floodProne,
    updatedAt: serverTimestamp(),
  });
}

/** A34: 1 write. The new boundary and everything derived from it (see `boundaryPatch`). */
export function savePlotBoundary(farmerId: string, plotId: string, patch: Record<string, unknown>): Promise<void> {
  return updateDoc(doc(firestore(), path.plot(farmerId, plotId)), { ...patch, updatedAt: serverTimestamp() });
}

/** A25: this plot's harvested crop plans, newest sowing first (1 query; a few plans a year). */
export async function harvestedPlans(farmerId: string, plotId: string): Promise<{ cropId: string; sowDate: string; endDate?: string }[]> {
  const snap = await getDocs(
    query(collection(firestore(), path.cropPlans(farmerId)), where('plotId', '==', plotId), where('status', '==', 'harvested')),
  );
  return snap.docs
    .map((d) => d.data() as { cropId?: unknown; sowDate?: unknown; endDate?: unknown })
    .flatMap((p) =>
      typeof p.cropId === 'string' && typeof p.sowDate === 'string'
        ? [{ cropId: p.cropId, sowDate: p.sowDate, ...(typeof p.endDate === 'string' ? { endDate: p.endDate } : {}) }]
        : [],
    )
    .sort((a, b) => b.sowDate.localeCompare(a.sowDate));
}

/** A26: 1 write. The day "My move to organic" starts on this plot. */
export function saveOrganicStart(farmerId: string, plotId: string, date: string): Promise<void> {
  return updateDoc(doc(firestore(), path.plot(farmerId, plotId)), { organicStartedOn: date, updatedAt: serverTimestamp() });
}
