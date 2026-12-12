import {
  SCHEMA_VERSION,
  h3CellFor,
  geohashFor,
  type ConsentRecord,
  type CropPlan,
  type Plot,
  type Recommendation,
  type ServiceRequest,
} from '@anvaddya/shared';
import { NOTICE_VERSION } from '@anvaddya/content';
import type {
  Farmer360Bundle,
  FarmerFilterState,
  FarmerListItem,
  PreparedFarmerWrite,
  ServiceRequestStatus,
} from './types';

const nowIso = '2026-12-12T10:00:00.000Z';
const recentIso = '2026-12-11T08:30:00.000Z';
const olderIso = '2026-10-15T08:30:00.000Z';

function seedDemoFarmers(): Map<string, Farmer360Bundle> {
  const map = new Map<string, Farmer360Bundle>();

  const seeds: Array<{
    id: string;
    name: string;
    phone: string;
    language: 'hi' | 'en' | 'mr' | 'pa';
    stateId: string;
    districtId: string;
    villageName: string;
    zoneId: string;
    hasSmartphone: boolean;
    channels: Array<'app' | 'whatsapp' | 'voice'>;
    lastActiveAt?: string;
    authUid?: string;
    plotCentroid: { lat: number; lng: number };
    soilType: Plot['soilType'];
    waterSources: Plot['waterSources'];
    floodProne?: boolean;
    cropId: string;
    variantId: string;
  }> = [
    {
      id: 'demo_ballia_1',
      name: 'Rameshwar Yadav',
      phone: '+919000000001',
      language: 'hi',
      stateId: 'UP',
      districtId: 'up-ballia',
      villageName: 'Bansdih',
      zoneId: 'zone-ballia-1',
      hasSmartphone: true,
      channels: ['app', 'whatsapp'],
      lastActiveAt: recentIso,
      authUid: 'uid_demo_1',
      plotCentroid: { lat: 25.8812, lng: 84.2115 },
      soilType: 'alluvial',
      waterSources: ['tubewell', 'canal'],
      floodProne: true,
      cropId: 'wheat',
      variantId: 'wheat-up-east-rabi',
    },
    {
      id: 'demo_karnal_1',
      name: 'Harpreet Singh',
      phone: '+919000000008',
      language: 'pa',
      stateId: 'HR',
      districtId: 'hr-karnal',
      villageName: 'Nilokheri',
      zoneId: 'zone-karnal-1',
      hasSmartphone: true,
      channels: ['app', 'whatsapp'],
      lastActiveAt: recentIso,
      authUid: 'uid_demo_2',
      plotCentroid: { lat: 29.8321, lng: 76.9245 },
      soilType: 'alluvial',
      waterSources: ['tubewell', 'canal'],
      cropId: 'wheat',
      variantId: 'wheat-hr-rabi',
    },
    {
      id: 'demo_nagpur_1',
      name: 'Prakash Deshmukh',
      phone: '+919000000014',
      language: 'mr',
      stateId: 'MH',
      districtId: 'mh-nagpur',
      villageName: 'Katol',
      zoneId: 'zone-nagpur-1',
      hasSmartphone: true,
      channels: ['app', 'whatsapp'],
      lastActiveAt: olderIso,
      plotCentroid: { lat: 21.2733, lng: 78.5872 },
      soilType: 'black',
      waterSources: ['borewell', 'rainfed'],
      cropId: 'orange',
      variantId: 'orange-mh-vidarbha-kharif',
    },
  ];

  for (const s of seeds) {
    const farmerDoc: FarmerListItem = {
      id: s.id,
      farmerId: s.id,
      authUid: s.authUid,
      name: s.name,
      phone: s.phone,
      language: s.language,
      channels: s.channels,
      stateId: s.stateId,
      districtId: s.districtId,
      villageName: s.villageName,
      zoneId: s.zoneId,
      hasSmartphone: s.hasSmartphone,
      isAdultConfirmed: true,
      createdBy: { uid: 'demo_staff', role: 'admin' },
      lastActiveAt: s.lastActiveAt,
      createdAt: nowIso,
      updatedAt: nowIso,
      schemaVersion: SCHEMA_VERSION,
      hasConsent: true,
    };

    const consents: Array<ConsentRecord & { id: string }> = [
      {
        id: `cns_${s.id}`,
        noticeVersion: NOTICE_VERSION,
        purposes: ['core'],
        language: s.language,
        method: 'agent_verbal',
        at: nowIso,
        witnessUid: 'demo_staff',
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: SCHEMA_VERSION,
      },
    ];

    const c = s.plotCentroid;
    const plots: Array<Plot & { id: string }> = [
      {
        id: `plot_${s.id}`,
        name: `${s.villageName} Plot 1`,
        boundary: [
          { lat: c.lat, lng: c.lng },
          { lat: c.lat + 0.001, lng: c.lng },
          { lat: c.lat + 0.001, lng: c.lng + 0.001 },
          { lat: c.lat, lng: c.lng + 0.001 },
        ],
        centroid: c,
        h3Cell: h3CellFor(c),
        geohash: geohashFor(c),
        areaAcres: 2.5,
        localUnit: s.stateId === 'MH' ? 'guntha' : s.stateId === 'HR' ? 'killa' : 'bigha',
        areaLocal: s.stateId === 'MH' ? 100 : s.stateId === 'HR' ? 2.5 : 4,
        stateId: s.stateId,
        districtId: s.districtId,
        agroRegionId:
          s.stateId === 'UP'
            ? 'middle-gangetic-up'
            : s.stateId === 'HR'
              ? 'trans-gangetic-hr'
              : 'vidarbha-mh',
        zoneId: s.zoneId,
        soilType: s.soilType,
        soilSource: 'guess',
        waterSources: s.waterSources,
        floodProne: s.floodProne,
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: SCHEMA_VERSION,
      },
    ];

    const cropPlans: Array<CropPlan & { id: string }> = [
      {
        id: `plan_${s.id}`,
        plotId: `plot_${s.id}`,
        cropId: s.cropId,
        variantId: s.variantId,
        contentVersion: '2026-12-12.1',
        sowDate: '2026-11-10',
        areaAcres: 2.5,
        status: 'active',
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: SCHEMA_VERSION,
      },
    ];

    const recommendations: Array<Recommendation & { id: string }> = [
      {
        id: `rec_${s.id}`,
        farmerId: s.id,
        plotId: `plot_${s.id}`,
        zoneId: s.zoneId,
        targetSowDate: '2026-11-15',
        ranked: [
          {
            variantId: s.variantId,
            cropId: s.cropId,
            score: 86,
            fit: 'high',
            riskPct: 15,
            investmentPerAcre: 14500,
            returnPerAcre: 34000,
            careLevel: 'medium',
            verdict: 'recommended',
            reasons: ['soil_fit_good', 'season_window_match'],
          },
        ],
        mix: [{ variantId: s.variantId, share: 1 }],
        status: 'approved',
        engineVersion: 'phase1-mock-v1',
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: SCHEMA_VERSION,
      },
    ];

    const serviceRequests: Array<ServiceRequest & { id: string }> = [
      {
        id: `sr_${s.id}`,
        farmerId: s.id,
        zoneId: s.zoneId,
        type: 'expert_visit',
        location: { lat: c.lat, lng: c.lng, accuracyM: 12 },
        plotId: `plot_${s.id}`,
        districtId: s.districtId,
        stateId: s.stateId,
        date: '2026-12-18',
        flexible: true,
        details: 'Soil and drainage visit requested (PLACEHOLDER)',
        callPhone: s.phone,
        status: 'sent',
        emailStatus: 'sent',
        emailAttempts: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: SCHEMA_VERSION,
      },
    ];

    map.set(s.id, {
      farmer: farmerDoc,
      consents,
      plots,
      cropPlans,
      recommendations,
      serviceRequests,
    });
  }

  return map;
}

const demoBundles = seedDemoFarmers();
const demoPhoneIndex = new Map<string, string>(
  Array.from(demoBundles.values())
    .filter((b) => b.farmer.phone)
    .map((b) => [b.farmer.phone!, b.farmer.farmerId]),
);

export function toMillis(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (
    typeof val === 'object' &&
    'seconds' in val &&
    typeof (val as { seconds: unknown }).seconds === 'number'
  ) {
    return (val as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function matchesFarmerFilters(
  f: FarmerListItem,
  filters: FarmerFilterState,
  nowMs = Date.now(),
): boolean {
  if (filters.stateId !== 'all' && f.stateId !== filters.stateId) return false;
  if (filters.districtId !== 'all' && f.districtId !== filters.districtId) return false;
  if (filters.zoneId !== 'all' && f.zoneId !== filters.zoneId) return false;
  if (filters.village.trim()) {
    const vq = filters.village.trim().toLowerCase();
    if (!f.villageName.toLowerCase().includes(vq)) return false;
  }
  if (filters.search.trim()) {
    const sq = filters.search.trim().toLowerCase();
    const hit =
      f.name.toLowerCase().includes(sq) ||
      (f.phone ?? '').toLowerCase().includes(sq) ||
      f.villageName.toLowerCase().includes(sq);
    if (!hit) return false;
  }
  if (filters.lastActive !== 'all') {
    const lastMs = toMillis(f.lastActiveAt);
    const days30 = 30 * 86_400_000;
    const days7 = 7 * 86_400_000;
    if (filters.lastActive === '7d' && (!lastMs || nowMs - lastMs > days7)) return false;
    if (filters.lastActive === '30d' && (!lastMs || nowMs - lastMs > days30)) return false;
    if (filters.lastActive === 'inactive' && lastMs && nowMs - lastMs <= days30) return false;
  }
  return true;
}

export function demoListFarmers(filters: FarmerFilterState, page: number, pageSize: number) {
  const all = Array.from(demoBundles.values())
    .map((b) => b.farmer)
    .filter((f) => matchesFarmerFilters(f, filters))
    .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

  const start = page * pageSize;
  const items = all.slice(start, start + pageSize);
  return {
    items,
    hasMore: start + pageSize < all.length,
    totalKnown: all.length,
  };
}

export function demoInsertBatch(preparedList: PreparedFarmerWrite[]): number {
  let count = 0;
  for (const item of preparedList) {
    demoBundles.set(item.farmerId, {
      farmer: { ...item.farmerDoc, id: item.farmerId, hasConsent: true },
      consents: [{ ...item.consentDoc, id: item.consentId }],
      plots: [],
      cropPlans: [],
      recommendations: [],
      serviceRequests: [],
    });
    demoPhoneIndex.set(item.phoneE164, item.farmerId);
    count++;
  }
  return count;
}

export function demoGetFarmer360(farmerId: string): Farmer360Bundle | null {
  return demoBundles.get(farmerId) ?? null;
}

export function demoUpdateServiceRequestStatus(
  farmerId: string,
  requestId: string,
  status: ServiceRequestStatus,
): boolean {
  const bundle = demoBundles.get(farmerId);
  if (!bundle) return false;
  const req = bundle.serviceRequests.find((r) => r.id === requestId);
  if (!req) return false;
  req.status = status;
  req.updatedAt = new Date().toISOString();
  return true;
}

export function demoGetPhoneIndex(): ReadonlyMap<string, string> {
  return demoPhoneIndex;
}

export function demoGetAllBundles(): Farmer360Bundle[] {
  return Array.from(demoBundles.values());
}
