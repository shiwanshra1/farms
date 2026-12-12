/**
 * Firestore paths, in one place. 22 collections shaped around one rule:
 * a farmer opening the app should cost about one read.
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
  bookings: 'bookings',
  partners: 'partners',
  setupProjects: 'setupProjects',
  requests: 'requests',
  dataRequests: 'dataRequests',
  tickets: 'tickets',
  zones: 'zones',
  content: 'content',
} as const;

export const sub = {
  plots: 'plots',
  history: 'history',
  cropPlans: 'cropPlans',
  logs: 'logs',
  alerts: 'alerts',
  consents: 'consents',
  setupItems: 'items',
  setupPayments: 'payments',
} as const;

export const path = {
  farmer: (farmerId: string) => `${col.farmers}/${farmerId}`,
  plots: (farmerId: string) => `${col.farmers}/${farmerId}/${sub.plots}`,
  plot: (farmerId: string, plotId: string) => `${col.farmers}/${farmerId}/${sub.plots}/${plotId}`,
  history: (farmerId: string) => `${col.farmers}/${farmerId}/${sub.history}`,
  cropPlans: (farmerId: string) => `${col.farmers}/${farmerId}/${sub.cropPlans}`,
  cropPlan: (farmerId: string, planId: string) => `${col.farmers}/${farmerId}/${sub.cropPlans}/${planId}`,
  logs: (farmerId: string) => `${col.farmers}/${farmerId}/${sub.logs}`,
  alerts: (farmerId: string) => `${col.farmers}/${farmerId}/${sub.alerts}`,
  consents: (farmerId: string) => `${col.farmers}/${farmerId}/${sub.consents}`,
  home: (farmerId: string) => `${col.home}/${farmerId}`,
  user: (uid: string) => `${col.users}/${uid}`,
  phoneIndex: (e164: string) => `${col.phoneIndex}/${e164}`,
  emailIndex: (email: string) => `${col.emailIndex}/${email.trim().toLowerCase()}`,
  weatherCell: (h3Cell: string) => `${col.weatherCells}/${h3Cell}`,
  zone: (zoneId: string) => `${col.zones}/${zoneId}`,
} as const;
