import type { Farmer, Plot, Recommendation } from '@anvaddya/shared';

export interface RecommendationMixItem {
  variantId: string;
  share: number;
}

export interface RecommendationQueueItem {
  id: string;
  recommendation: Recommendation;
  farmerName: string;
  farmerVillage: string;
  stateId: string;
  districtId: string;
  plotName: string;
  plotAreaAcres: number;
  soilType: Plot['soilType'];
  waterSources: Plot['waterSources'];
  floodProne: boolean;
  pushQueued?: boolean;
}

export interface ApproveRecommendationInput {
  id: string;
  approverUid: string;
  mix?: RecommendationMixItem[];
  note?: string;
}

export interface RejectRecommendationInput {
  id: string;
  approverUid: string;
  note: string;
}

export interface FarmerPlotContext {
  farmer?: Pick<Farmer, 'name' | 'villageName' | 'stateId' | 'districtId'>;
  plot?: Pick<Plot, 'name' | 'areaAcres' | 'soilType' | 'waterSources' | 'floodProne'>;
}
