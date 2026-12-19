/**
 * Firestore paths (TRD §1A; Phase 2 collections from docs/PHASE_2_SPEC.md §16.1), in one place.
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
  // Phase 2 (§16.1)
  partners: 'partners',
  rateCards: 'rateCards',
  bookings: 'bookings',
  setupProjects: 'setupProjects',
  listings: 'listings',
  orders: 'orders',
  buyers: 'buyers',
  landListings: 'landListings',
  landInterests: 'landInterests',
  subscriptions: 'subscriptions',
  ledger: 'ledger',
  tickets: 'tickets',
  zones: 'zones',
  agentTasks: 'agentTasks',
  dataRequests: 'dataRequests',
  // A39: profiles of buyer logins (one per uid).
  buyerProfiles: 'buyerProfiles',
} as const;

export const sub = {
  plots: 'plots',
  history: 'history',
  cropPlans: 'cropPlans',
  logs: 'logs',
  alerts: 'alerts',
  consents: 'consents',
  policies: 'policies',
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
  // Phase 2
  policies: (farmerId: string) => farmerSub(farmerId, sub.policies),
  partner: (id: string) => `${col.partners}/${id}`,
  buyerProfile: (uid: string) => `${col.buyerProfiles}/${uid}`,
  rateCard: (zoneId: string, service: string, unit: string) => `${col.rateCards}/${zoneId}_${service}_${unit}`,
  booking: (id: string) => `${col.bookings}/${id}`,
  setupProject: (id: string) => `${col.setupProjects}/${id}`,
  listing: (id: string) => `${col.listings}/${id}`,
  order: (id: string) => `${col.orders}/${id}`,
  orderContact: (id: string) => `${col.orders}/${id}/private/contact`,
  buyer: (id: string) => `${col.buyers}/${id}`,
  landListing: (id: string) => `${col.landListings}/${id}`,
  landInterest: (id: string) => `${col.landInterests}/${id}`,
  dataRequest: (id: string) => `${col.dataRequests}/${id}`,
  policy: (farmerId: string, policyId: string) => `${farmerSub(farmerId, sub.policies)}/${policyId}`,
  subscription: (uid: string) => `${col.subscriptions}/${uid}`,
  ledgerEntry: (id: string) => `${col.ledger}/${id}`,
  ticket: (id: string) => `${col.tickets}/${id}`,
  zone: (id: string) => `${col.zones}/${id}`,
  agentTask: (id: string) => `${col.agentTasks}/${id}`,
} as const;
