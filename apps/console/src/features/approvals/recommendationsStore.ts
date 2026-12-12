import { SCHEMA_VERSION } from '@anvaddya/shared';
import type {
  ApproveRecommendationInput,
  RecommendationMixItem,
  RecommendationQueueItem,
  RejectRecommendationInput,
} from './types';

const nowIso = '2026-12-12T11:30:00.000Z';

function seedRecommendations(): RecommendationQueueItem[] {
  return [
    {
      id: 'rec_draft_ballia_1',
      farmerName: 'Rameshwar Yadav',
      farmerVillage: 'Bansdih',
      stateId: 'UP',
      districtId: 'up-ballia',
      plotName: 'Bansdih Plot 1',
      plotAreaAcres: 2.5,
      soilType: 'alluvial',
      waterSources: ['tubewell', 'canal'],
      floodProne: true,
      recommendation: {
        farmerId: 'demo_ballia_1',
        plotId: 'plot_demo_ballia_1',
        zoneId: 'zone-ballia-1',
        targetSowDate: '2026-11-20',
        status: 'draft',
        engineVersion: 'b5-placeholder-v1',
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: SCHEMA_VERSION,
        ranked: [
          {
            variantId: 'wheat-up-east-rabi',
            cropId: 'wheat',
            score: 88,
            fit: 'high',
            riskPct: 15,
            investmentPerAcre: 14500,
            returnPerAcre: 36000,
            careLevel: 'medium',
            verdict: 'recommended',
            reasons: ['soil_fit_alluvial', 'outside_aug_flood_window', 'tubewell_available'],
          },
          {
            variantId: 'mustard-up-east-rabi',
            cropId: 'mustard',
            score: 79,
            fit: 'high',
            riskPct: 10,
            investmentPerAcre: 9500,
            returnPerAcre: 29000,
            careLevel: 'low',
            verdict: 'good_backup',
            reasons: ['low_water_need', 'good_rabi_margin'],
          },
        ],
        mix: [
          { variantId: 'wheat-up-east-rabi', share: 0.7 },
          { variantId: 'mustard-up-east-rabi', share: 0.3 },
        ],
      },
    },
    {
      id: 'rec_draft_karnal_1',
      farmerName: 'Harpreet Singh',
      farmerVillage: 'Nilokheri',
      stateId: 'HR',
      districtId: 'hr-karnal',
      plotName: 'Nilokheri Plot 1',
      plotAreaAcres: 4,
      soilType: 'alluvial',
      waterSources: ['tubewell', 'canal'],
      floodProne: false,
      recommendation: {
        farmerId: 'demo_karnal_1',
        plotId: 'plot_demo_karnal_1',
        zoneId: 'zone-karnal-1',
        targetSowDate: '2026-11-15',
        status: 'draft',
        engineVersion: 'b5-placeholder-v1',
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: SCHEMA_VERSION,
        ranked: [
          {
            variantId: 'wheat-hr-rabi',
            cropId: 'wheat',
            score: 91,
            fit: 'high',
            riskPct: 10,
            investmentPerAcre: 16000,
            returnPerAcre: 42000,
            careLevel: 'medium',
            verdict: 'recommended',
            reasons: ['soil_fit_alluvial', 'irrigated_high_yield'],
          },
          {
            variantId: 'potato-hr-rabi',
            cropId: 'potato',
            score: 74,
            fit: 'medium',
            riskPct: 25,
            investmentPerAcre: 36000,
            returnPerAcre: 68000,
            careLevel: 'high',
            verdict: 'good_add_on',
            reasons: ['high_return_needs_frost_watch'],
          },
        ],
        mix: [
          { variantId: 'wheat-hr-rabi', share: 0.8 },
          { variantId: 'potato-hr-rabi', share: 0.2 },
        ],
      },
    },
    {
      id: 'rec_draft_nagpur_1',
      farmerName: 'Prakash Deshmukh',
      farmerVillage: 'Katol',
      stateId: 'MH',
      districtId: 'mh-nagpur',
      plotName: 'Katol Plot 1',
      plotAreaAcres: 3,
      soilType: 'black',
      waterSources: ['rainfed'],
      floodProne: false,
      recommendation: {
        farmerId: 'demo_nagpur_1',
        plotId: 'plot_demo_nagpur_1',
        zoneId: 'zone-nagpur-1',
        targetSowDate: '2026-06-25',
        status: 'requested',
        engineVersion: 'b5-placeholder-v1',
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: SCHEMA_VERSION,
        ranked: [
          {
            variantId: 'soybean-mh-vidarbha-kharif',
            cropId: 'soybean',
            score: 84,
            fit: 'high',
            riskPct: 20,
            investmentPerAcre: 13500,
            returnPerAcre: 31000,
            careLevel: 'medium',
            verdict: 'recommended',
            reasons: ['black_soil_fit', 'rainfed_suitable'],
          },
          {
            variantId: 'arhar-mh-vidarbha-kharif',
            cropId: 'arhar',
            score: 80,
            fit: 'high',
            riskPct: 15,
            investmentPerAcre: 11500,
            returnPerAcre: 33000,
            careLevel: 'low',
            verdict: 'good_backup',
            reasons: ['dry_spell_tolerant_intercrop'],
          },
        ],
        mix: [
          { variantId: 'soybean-mh-vidarbha-kharif', share: 0.65 },
          { variantId: 'arhar-mh-vidarbha-kharif', share: 0.35 },
        ],
      },
    },
  ];
}

const demoQueue = seedRecommendations();

export function validateMixShares(mix: RecommendationMixItem[]): {
  valid: boolean;
  totalPct: number;
} {
  if (mix.length === 0) return { valid: false, totalPct: 0 };
  const sum = mix.reduce((acc, m) => acc + m.share, 0);
  const totalPct = Math.round(sum * 100);
  const valid = mix.every((m) => m.share >= 0 && m.share <= 1) && Math.abs(sum - 1) <= 0.01;
  return { valid, totalPct };
}

export function demoListRecommendations(opts: {
  status: string;
  zoneId: string;
  search: string;
}): RecommendationQueueItem[] {
  return demoQueue.filter((item) => {
    if (opts.zoneId !== 'all' && item.recommendation.zoneId !== opts.zoneId) return false;
    if (opts.status === 'pending') {
      if (item.recommendation.status !== 'draft' && item.recommendation.status !== 'requested') {
        return false;
      }
    } else if (opts.status !== 'all' && item.recommendation.status !== opts.status) {
      return false;
    }
    if (opts.search.trim()) {
      const q = opts.search.trim().toLowerCase();
      const hit =
        item.farmerName.toLowerCase().includes(q) ||
        item.farmerVillage.toLowerCase().includes(q) ||
        item.plotName.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });
}

export function demoApproveRecommendation(input: ApproveRecommendationInput): boolean {
  const item = demoQueue.find((r) => r.id === input.id);
  if (!item) return false;
  if (input.mix) {
    const check = validateMixShares(input.mix);
    if (!check.valid) return false;
    item.recommendation.mix = input.mix;
  }
  item.recommendation.status = 'approved';
  item.recommendation.approvedBy = input.approverUid;
  if (input.note !== undefined) item.recommendation.note = input.note;
  item.recommendation.updatedAt = new Date().toISOString();
  item.pushQueued = true;
  return true;
}

export function demoRejectRecommendation(input: RejectRecommendationInput): boolean {
  if (!input.note.trim()) return false;
  const item = demoQueue.find((r) => r.id === input.id);
  if (!item) return false;
  item.recommendation.status = 'rejected';
  item.recommendation.approvedBy = input.approverUid;
  item.recommendation.note = input.note.trim();
  item.recommendation.updatedAt = new Date().toISOString();
  return true;
}
