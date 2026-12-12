/**
 * Firestore paths for the Phase 1 collections (TRD §1A), in one place.
 * Shaped around one rule: a farmer opening the app costs about one read.
 */
export const col = {
  farmers: 'farmers',
  home: 'home',
  users: 'users',
  phoneIndex: 'phoneIndex',
  emailIndex: 'emailIndex',
  recommendations: 'recommendations',
  weatherCells: 'weatherCells',
  riskEvents: 'riskEvents',
  serviceRequests: 'serviceRequests',
  content: 'content',
} as const;

export const sub = {
  plots: 'plots',
  history: 'history',
  cropPlans: 'cropPlans',
  logs: 'logs',
  alerts: 'alerts',
  consents: 'consents',
} as const;

const farmerSub = (farmerId: string, s: string) => `${col.farmers}/${farmerId}/${s}`;

export const path = {
  farmer: (farmerId: string) => `${col.farmers}/${farmerId}`,
  plots: (farmerId: string) => farmerSub(farmerId, sub.plots),
  plot: (farmerId: string, plotId: string) => `${farmerSub(farmerId, sub.plots)}/${plotId}`,
  history: (farmerId: string) => farmerSub(farmerId, sub.history),
  cropPlans: (farmerId: string) => farmerSub(farmerId, sub.cropPlans),
  cropPlan: (farmerId: string, planId: string) => `${farmerSub(farmerId, sub.cropPlans)}/${planId}`,
  logs: (farmerId: string) => farmerSub(farmerId, sub.logs),
  alerts: (farmerId: string) => farmerSub(farmerId, sub.alerts),
  alert: (farmerId: string, alertId: string) => `${farmerSub(farmerId, sub.alerts)}/${alertId}`,
  consents: (farmerId: string) => farmerSub(farmerId, sub.consents),
  home: (farmerId: string) => `${col.home}/${farmerId}`,
  user: (uid: string) => `${col.users}/${uid}`,
  phoneIndex: (e164: string) => `${col.phoneIndex}/${e164}`,
  emailIndex: (email: string) => `${col.emailIndex}/${email.trim().toLowerCase()}`,
  recommendation: (id: string) => `${col.recommendations}/${id}`,
  weatherCell: (h3Cell: string) => `${col.weatherCells}/${h3Cell}`,
  riskEvent: (id: string) => `${col.riskEvents}/${id}`,
  serviceRequest: (id: string) => `${col.serviceRequests}/${id}`,
  content: (version: string) => `${col.content}/${version}`,
} as const;
