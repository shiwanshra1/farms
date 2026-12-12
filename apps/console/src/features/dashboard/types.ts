export interface PlotMapFeature {
  id: string;
  farmerId: string;
  farmerName: string;
  plotName: string;
  areaAcres: number;
  cropId: string;
  riskLevel: 'none' | 'warning' | 'danger';
  lat: number;
  lng: number;
  zoneId?: string;
}

export interface DashboardMetrics {
  isDemo: boolean;
  firestoreReadsUsed: number;
  farmersOnboarded: number;
  farmersTarget: number;
  weeklyActiveFarmers: number;
  plotsCount: number;
  totalAcres: number;
  cropsRunningCount: number;
  cropsByCrop: Array<{ cropId: string; count: number }>;
  recommendationsPending: number;
  recommendationsApproved: number;
  riskAlertsSentOrApproved: number;
  riskAlertsActedOn: number;
  serviceRequestsTotal: number;
  serviceRequestsOpen: number;
  serviceRequestsByType: Array<{ type: string; count: number }>;
  serviceRequestsByStatus: Array<{ status: string; count: number }>;
  plotFeatures: PlotMapFeature[];
}
