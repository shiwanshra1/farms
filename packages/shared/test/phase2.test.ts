import { describe, expect, it } from 'vitest';
import {
  agentTask,
  booking,
  BOOKING_FLOW,
  buyerBusiness,
  cellFeatures,
  contentBundle,
  cropPlan,
  dataDistricts,
  farmLog,
  languageCode,
  landInterest,
  landListing,
  ledgerEntry,
  listing,
  modelFile,
  order,
  orderContact,
  partner,
  path,
  pilotRegions,
  pilotStatusOf,
  policy,
  prediction,
  rateCard,
  recommendation,
  role,
  seasonOutlook,
  serviceRequestType,
  setupProject,
  subscription,
  ticket,
  user,
  zone,
  type PilotRegion,
} from '../src';

const now = new Date('2027-01-01T00:00:00Z');
const meta = { createdAt: now, updatedAt: now, schemaVersion: 1 };
const pt = { lat: 25.76, lng: 84.15 };
const square = [pt, { lat: 25.761, lng: 84.15 }, { lat: 25.761, lng: 84.151 }];

/** Each case: a valid document, then changes that must each make it invalid. */
const cases: [string, { safeParse: (x: unknown) => { success: boolean } }, Record<string, unknown>, Record<string, unknown>[]][] = [
  [
    'partner',
    partner,
    { name: 'Suresh', phone: '+919876543210', skills: ['labour'], serviceCells: ['873c'], radiusKm: 10, status: 'active', available: true, ...meta },
    [{ skills: [] }, { phone: '98765' }, { skills: ['cooking'] }, { radiusKm: 0 }],
  ],
  [
    'rateCard',
    rateCard,
    { zoneId: 'z1', service: 'equipment', workType: 'tractor', unit: 'hour', priceRs: { min: 800, max: 1200 }, fee: { kind: 'pct', value: 8 }, ...meta },
    [{ fee: { kind: 'pct', value: 80 } }, { unit: 'month' }, { priceRs: { min: 1.5, max: 2 } }],
  ],
  [
    'booking',
    booking,
    {
      farmerId: 'f1', service: 'labour', location: pt, h3Cell: '873c', workType: 'weeding', date: '2027-01-05', slot: 'morning',
      quantity: { workers: 3 }, callPhone: '+919876543210', status: 'requested', broadcastRound: 0, offeredTo: [], ...meta,
    },
    [{ status: 'lost' }, { broadcastRound: 4 }, { slot: 'night' }, { time: '25:00' }, { farmerRating: 6 }],
  ],
  [
    'setupProject',
    setupProject,
    {
      farmerId: 'f1', kind: 'drip', stage: 'quote', payments: [],
      quote: { lines: [{ item: 'Drip lines', qty: 1, unitRs: 45000, subsidyRs: 20000 }], totalRs: 45000, subsidyRs: 20000, validTill: '2027-02-01', status: 'sent' },
      ...meta,
    },
    [{ kind: 'pool' }, { stage: 'done' }, { quote: { lines: [], totalRs: 0, subsidyRs: 0, validTill: '2027-02-01', status: 'sent' } }],
  ],
  [
    'listing',
    listing,
    {
      sellerFarmerId: 'f1', category: 'produce', cropId: 'wheat', itemKey: 'wheat', quantity: 10, unit: 'qtl', priceRsPerUnit: 2400,
      availableFrom: '2027-04-01', availableTo: '2027-04-30', delivery: 'pickup', radiusKm: 20, villageName: 'Rasra', districtId: '126',
      stateId: 'UP', h3Cell: '873c', status: 'active', ...meta,
    },
    [{ priceRsPerUnit: 0 }, { unit: 'bag' }, { category: 'seeds' }, { radiusKm: 500 }],
  ],
  [
    'order',
    order,
    { buyerUid: 'u2', buyerCell: '873c', items: [{ itemKey: 'tomato', qty: 10, unit: 'kg' }], status: 'placed', round: 0, offeredTo: ['f1'], ...meta },
    [{ items: [] }, { round: 9 }, { status: 'lost' }],
  ],
  [
    'orderContact',
    orderContact,
    { buyerName: 'Asha', buyerPhone: '+919811111111', sellerName: 'Ram', sellerPhone: '+919822222222', ...meta },
    [{ buyerPhone: '9811' }, { sellerName: '' }],
  ],
  [
    'buyerBusiness',
    buyerBusiness,
    { name: 'Ballia Traders', kind: 'trader', cropIds: ['wheat'], districtId: '126', stateId: 'UP', phone: '+919833333333', verified: true, ...meta },
    [{ kind: 'bank' }, { phone: 'x' }],
  ],
  [
    'landListing',
    landListing,
    {
      ownerFarmerId: 'f1', kind: 'lease_out', boundary: square, centroid: pt, h3Cell: '873c', areaAcres: 2.5, villageName: 'Rasra', districtId: '126',
      stateId: 'UP', priceRs: 30000, priceUnit: 'per_acre_year', leaseYears: 3, ownerNameOnRecord: 'Ram Singh', ownerDeclaration: 'owner',
      status: 'pending_verification', ...meta,
    },
    [{ boundary: [pt, pt] }, { status: 'live' }, { ownerDeclaration: 'neighbour' }, { priceRs: 0 }],
  ],
  [
    'landInterest',
    landInterest,
    { listingId: 'l1', ownerFarmerId: 'f1', interestedUid: 'u2', kind: 'lease_in', status: 'sent', ...meta },
    [{ kind: 'rent' }, { status: 'maybe' }],
  ],
  [
    'policy',
    policy,
    { scheme: 'pmfby', policyNo: 'PM123', insurer: 'AIC', cropId: 'wheat', season: 'rabi', year: 2026, sumInsuredRs: 60000, ...meta },
    [{ scheme: 'lic' }, { year: 1999 }, { policyNo: '' }],
  ],
  [
    'subscription',
    subscription,
    { plan: 'pro_monthly', status: 'active', razorpaySubscriptionId: 'sub_123', lastEventAt: now, ...meta },
    [{ status: 'paid' }, { razorpaySubscriptionId: '' }],
  ],
  [
    'ledgerEntry',
    ledgerEntry,
    { partyKind: 'partner', partyId: 'p1', source: 'booking', sourceId: 'b1', grossRs: 1200, feeRs: 96, status: 'due', weekOf: '2027-01-04', ...meta },
    [{ status: 'pending' }, { feeRs: -1 }],
  ],
  [
    'ticket',
    ticket,
    { uid: 'u1', kind: 'dispute', subject: 'Worker did not come', body: 'Booked for Monday', status: 'open', ...meta },
    [{ kind: 'spam' }, { subject: '' }],
  ],
  ['zone', zone, { name: 'Ballia east', districtIds: ['126'], cells: ['873c'], ...meta }, [{ districtIds: [] }]],
  [
    'agentTask',
    agentTask,
    { agentUid: 'a1', farmerId: 'f1', kind: 'survey', note: 'Survey plot for drip', dueOn: '2027-01-10', status: 'open', ...meta },
    [{ kind: 'party' }, { dueOn: '10/01/2027' }],
  ],
  [
    'cellFeatures',
    cellFeatures,
    { cell: '873c', districtLgd: '126', soil: { texture: 'loam', ph: 7.4 }, rainMmByMonth: Array(12).fill(50), dataVersion: 'cf-2027-01' },
    [{ soil: { ph: 15 } }, { rainMmByMonth: [1, 2] }, { districtLgd: 'ballia' }],
  ],
  [
    'seasonOutlook',
    seasonOutlook,
    { enso: 'el_nino', ensoStrength: 'moderate', oni: 1.2, iod: 'neutral', imdMonsoon: 'below_normal', asOf: '2027-05-30' },
    [{ enso: 'hot' }, { oni: 9 }],
  ],
  [
    'prediction',
    prediction,
    { value: 18, range: { p10: 14, p50: 18, p90: 22 }, confidence: 0.6, reasons: ['yield.district_median'], modelVersion: 'yield-baseline@1' },
    [{ range: { p10: 20, p50: 18, p90: 22 } }, { confidence: 2 }, { modelVersion: '' }],
  ],
];

describe('Phase 2 models', () => {
  it.each(cases)('%s: accepts a valid document and rejects bad ones', (_name, schema, valid, bad) => {
    expect(schema.safeParse(valid).success).toBe(true);
    for (const b of bad) expect(schema.safeParse({ ...valid, ...b }).success, JSON.stringify(b)).toBe(false);
  });

  it('bookings move forward in a fixed order', () => {
    expect(BOOKING_FLOW).toEqual(['assigned', 'on_the_way', 'started', 'done', 'paid', 'rated']);
  });

  it('model files: trees and tables, with feature lists', () => {
    const base = { model: 'yield', modelVersion: 'yield@1', trainedAt: '2027-01-01T00:00:00Z', dataVersion: 'd1', features: ['rain', 'ph'], metrics: { mae: 1.2 } };
    const trees = { ...base, kind: 'trees', outputs: { p50: [[{ f: 0, t: 500, l: 1, r: 2 }, { v: 12 }, { v: 18 }]] } };
    expect(modelFile.safeParse(trees).success).toBe(true);
    expect(modelFile.safeParse({ ...base, kind: 'table', table: { wheat: 18 } }).success).toBe(true);
    expect(modelFile.safeParse({ ...trees, outputs: { p50: [[]] } }).success).toBe(false);
    expect(modelFile.safeParse({ ...trees, features: [] }).success).toBe(false);
    expect(modelFile.safeParse({ ...base, kind: 'onnx' }).success).toBe(false);
  });
});

describe('Phase 2 changes to existing models', () => {
  const plan = { plotId: 'p1', cropId: 'wheat', variantId: 'wheat-up', contentVersion: 'v1', sowDate: '2026-11-20', areaAcres: 1, status: 'active', ...meta };

  it('crop plans take a variety, a combo and a layout; old plans still parse', () => {
    expect(cropPlan.safeParse(plan).success).toBe(true);
    expect(cropPlan.safeParse({ ...plan, variety: 'HD 2967', comboId: 'c1', layout: { pattern: 'rows', share: 0.6, plantCount: 0 } }).success).toBe(true);
    expect(cropPlan.safeParse({ ...plan, layout: { pattern: 'spiral', share: 0.5 } }).success).toBe(false);
    expect(cropPlan.safeParse({ ...plan, layout: { pattern: 'rows', share: 1.5 } }).success).toBe(false);
  });

  it('logs: action, problem, harvest and feedback', () => {
    const l = { plotId: 'p1', date: '2027-01-02', ...meta };
    expect(farmLog.safeParse({ ...l, kind: 'action', chip: 'spray', costRs: 450 }).success).toBe(true);
    expect(farmLog.safeParse({ ...l, kind: 'problem', chip: 'pest', severity: 2, affectedPct: 20 }).success).toBe(true);
    expect(farmLog.safeParse({ ...l, kind: 'problem', severity: 4 }).success).toBe(false);
    const h = { ...l, kind: 'harvest', planId: 'c1', qty: 18, qtyUnit: 'qtl', soldNow: true, priceRsPerQtl: 2400, soldWhere: 'mandi', lastPicking: true };
    expect(farmLog.safeParse(h).success).toBe(true);
    expect(farmLog.safeParse({ ...h, qtyUnit: 'bags' }).success).toBe(false);
    const f = { ...l, kind: 'feedback', planId: 'c1', overall: 4, adviceRight: 'partly', growAgain: true, wentWrong: ['weather'] };
    expect(farmLog.safeParse(f).success).toBe(true);
    expect(farmLog.safeParse({ ...f, overall: 0 }).success).toBe(false);
    // Phase 1 task_done logs are unchanged.
    expect(farmLog.safeParse({ ...l, kind: 'task_done', planId: 'c1', taskKey: 't1' }).success).toBe(true);
  });

  it('recommendations keep working without Phase 2 fields and accept combos', () => {
    const r = { farmerId: 'f1', plotId: 'p1', targetSowDate: '2027-06-15', status: 'draft', ...meta };
    const parsed = recommendation.parse(r);
    expect(parsed.alternatives).toEqual([]);
    expect(parsed.combos).toEqual([]);
    const c = {
      id: 'c1', label: '2 + 3',
      items: [{ variantId: 'guava', share: 0.6, pattern: 'alley' }, { variantId: 'dhania', share: 0.4, pattern: 'rows' }],
      totals: { investmentRs: 40000, profitRs: { low: 20000, high: 60000 }, riskPct: 15 }, reasons: [],
    };
    expect(recommendation.safeParse({ ...r, named: 'guava', combos: [c], modelVersions: { yield: 'yield@1' } }).success).toBe(true);
    expect(recommendation.safeParse({ ...r, combos: [{ ...c, items: c.items.slice(0, 1) }] }).success).toBe(false);
  });

  it('users carry entitlements; roles, request types and languages grow', () => {
    const u = { role: 'partner', displayName: 'Suresh', providers: ['google'], ...meta };
    expect(user.safeParse({ ...u, entitlements: ['combo_planner'] }).success).toBe(true);
    expect(user.safeParse({ ...u, entitlements: ['weather_alerts'] }).success).toBe(false);
    expect(role.safeParse('buyer').success).toBe(true);
    expect(serviceRequestType.safeParse('organic_help').success).toBe(true);
    expect(serviceRequestType.safeParse('export_help').success).toBe(true);
    for (const l of ['te', 'kn', 'ml']) expect(languageCode.safeParse(l).success).toBe(true);
  });

  it('paths for the new collections', () => {
    expect(path.orderContact('o1')).toBe('orders/o1/private/contact');
    expect(path.policies('f1')).toBe('farmers/f1/policies');
    expect(path.rateCard('z1', 'equipment', 'hour')).toBe('rateCards/z1_equipment_hour');
  });
});

describe('pilot regions', () => {
  const r = (districtLgd: string, status: PilotRegion['status'], wave = 1): PilotRegion => ({
    districtLgd, name: `D${districtLgd}`, stateId: 'UP', stateLgd: '9', wave, languages: ['hi'], status,
  });
  const list = [r('126', 'live'), r('184', 'next', 2), r('485', 'planned', 4)];

  it('validates and refuses a district listed twice', () => {
    expect(pilotRegions.safeParse(list).success).toBe(true);
    expect(pilotRegions.safeParse([...list, r('126', 'next')]).success).toBe(false);
    expect(pilotRegions.safeParse([{ ...list[0], languages: [] }]).success).toBe(false);
  });

  it('status lookup and which districts load data', () => {
    expect(pilotStatusOf(list, '126')).toBe('live');
    expect(pilotStatusOf(list, '999')).toBeUndefined();
    expect(pilotStatusOf(list, undefined)).toBeUndefined();
    expect(dataDistricts(list)).toEqual(['126', '184']);
  });

  it('the content bundle takes the pilot list and still validates without it', () => {
    const b = {
      version: 'v', publishedAt: '2027-01-01T00:00:00Z', crops: [], variants: [], careTemplates: [], playbooks: [], riskCalendar: [], schemes: [],
      agroRegions: [], districts: [],
    };
    expect(contentBundle.safeParse(b).success).toBe(true);
    expect(contentBundle.safeParse({ ...b, pilotRegions: list }).success).toBe(true);
  });
});
