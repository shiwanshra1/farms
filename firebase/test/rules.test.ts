/**
 * Firestore rules: every role × Phase 1 collection × operation (TRD §8, §14).
 * Runs against the emulator: `pnpm test:rules`.
 */
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

// The compat Firestore that rules-unit-testing hands out.
type Db = ReturnType<ReturnType<RulesTestEnvironment['authenticatedContext']>['firestore']>;
type Doc = Record<string, unknown>;

const ZONE = 'zone-ballia-1';
const OTHER_ZONE = 'zone-karnal-1';
const AT = '2026-12-12T00:00:00.000Z';
const meta = { createdAt: AT, updatedAt: AT, schemaVersion: 1 };

const ROLES = ['anon', 'farmer', 'otherFarmer', 'agent', 'agentOther', 'zoneManager', 'admin'] as const;
type RoleKey = (typeof ROLES)[number];
const STAFF: RoleKey[] = ['agent', 'zoneManager', 'admin'];
const OWNER_AND_STAFF: RoleKey[] = ['farmer', ...STAFF];
const SIGNED_IN: RoleKey[] = ROLES.filter((r) => r !== 'anon');
const ALL_STAFF: RoleKey[] = ['agent', 'agentOther', 'zoneManager', 'admin'];

const USERS: Record<Exclude<RoleKey, 'anon'>, { uid: string; claims: Doc }> = {
  farmer: { uid: 'u-f1', claims: { role: 'farmer', farmerId: 'f1' } },
  otherFarmer: { uid: 'u-f2', claims: { role: 'farmer', farmerId: 'f2' } },
  agent: { uid: 'u-agent', claims: { role: 'agent', zones: [ZONE] } },
  agentOther: { uid: 'u-agent2', claims: { role: 'agent', zones: [OTHER_ZONE] } },
  zoneManager: { uid: 'u-zm', claims: { role: 'zone_manager', zones: [ZONE] } },
  admin: { uid: 'u-admin', claims: { role: 'admin' } },
};

const farmerDoc = (fid: string, zoneId: string | null, phone: string, extra: Doc = {}): Doc => ({
  farmerId: fid,
  name: 'Demo Farmer',
  phone,
  language: 'hi',
  channels: ['app'],
  stateId: 'UP',
  districtId: 'up-ballia',
  villageName: 'Bansdih',
  ...(zoneId ? { zoneId } : {}),
  hasSmartphone: true,
  isAdultConfirmed: true,
  createdBy: { uid: 'u-agent', role: 'agent' },
  ...meta,
  ...extra,
});
const plotDoc = (zoneId: string | null = ZONE): Doc => ({
  name: 'Khet 1',
  boundary: [],
  centroid: { lat: 25.76, lng: 84.15 },
  h3Cell: '873d8a000ffffff',
  geohash: 'tuvzbcd',
  areaAcres: 1.5,
  localUnit: 'bigha',
  areaLocal: 2.4,
  stateId: 'UP',
  districtId: 'up-ballia',
  agroRegionId: 'middle-gangetic-up',
  soilType: 'loam',
  soilSource: 'guess',
  waterSources: ['tubewell'],
  ...(zoneId ? { zoneId } : {}),
  ...meta,
});
const historyDoc: Doc = { plotId: 'p1', season: 'kharif', year: 2026, cropId: 'rice', problems: [], ...meta };
const cropPlanDoc: Doc = {
  plotId: 'p1',
  cropId: 'wheat',
  variantId: 'wheat-placeholder',
  contentVersion: '2026.12.1',
  sowDate: '2026-11-20',
  areaAcres: 1.5,
  status: 'active',
  ...meta,
};
const logDoc: Doc = {
  kind: 'task_done',
  planId: 'c1',
  plotId: 'p1',
  taskKey: 'first-irrigation',
  date: '2026-12-12',
  ...meta,
};
const alertDoc: Doc = {
  kind: 'risk',
  title: { hi: 'पाला', en: 'Frost' },
  body: { hi: 'सिंचाई करें', en: 'Irrigate' },
  sentVia: ['app'],
  sentAt: AT,
  ...meta,
};
const consentDoc = (method: string, witnessUid?: string): Doc => ({
  noticeVersion: '2026-12',
  purposes: ['core'],
  language: 'hi',
  method,
  at: AT,
  ...(witnessUid ? { witnessUid } : {}),
  ...meta,
});
const recDoc = (status: string, extra: Doc = {}): Doc => ({
  farmerId: 'f1',
  plotId: 'p1',
  zoneId: ZONE,
  targetSowDate: '2027-06-15',
  ranked: [],
  mix: [],
  status,
  ...meta,
  ...extra,
});
const srDoc = (extra: Doc = {}): Doc => ({
  farmerId: 'f1',
  zoneId: ZONE,
  type: 'labour',
  location: { lat: 25.76, lng: 84.15, accuracyM: 12 },
  flexible: true,
  quantity: { workers: 3 },
  details: 'Need help with wheat sowing',
  callPhone: '+919000000001',
  status: 'sent',
  emailStatus: 'pending',
  emailAttempts: 0,
  ...meta,
  ...extra,
});

let env: RulesTestEnvironment;

function db(role: RoleKey): Db {
  if (role === 'anon') return env.unauthenticatedContext().firestore();
  const u = USERS[role];
  return env.authenticatedContext(u.uid, u.claims).firestore();
}

/** Documents every test starts from, written with rules off. */
async function seedBase(): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    const writes: [string, Doc][] = [
      ['farmers/f1', farmerDoc('f1', ZONE, '+919000000001', { authUid: 'u-f1' })],
      ['farmers/f2', farmerDoc('f2', OTHER_ZONE, '+919000000002', { authUid: 'u-f2' })],
      ['farmers/f4', farmerDoc('f4', ZONE, '+919000000004')],
      ['farmers/f1/plots/p1', plotDoc()],
      ['farmers/f2/plots/p2', plotDoc(OTHER_ZONE)],
      ['farmers/f1/history/h1', historyDoc],
      ['farmers/f1/cropPlans/c1', cropPlanDoc],
      ['farmers/f1/logs/l1', logDoc],
      ['farmers/f1/alerts/a1', alertDoc],
      ['farmers/f1/consents/k1', consentDoc('app')],
      ['home/f1', { weather: { cell: 'x', days: [], risk: false }, crops: [], bundleVersion: '1', builtAt: AT }],
      ['users/u-f1', { role: 'farmer', farmerId: 'f1', displayName: 'Demo', providers: ['google'], lastLoginAt: AT, ...meta }],
      ['phoneIndex/+919000000001', { farmerId: 'f1', uid: 'u-f1', ...meta }],
      ['emailIndex/farmer1@example.test', { uid: 'u-f1', ...meta }],
      ['weatherCells/873d8a000ffffff', { fetchedAt: AT, expiresAt: AT, days: [], flags: [] }],
      ['riskEvents/r1', { threat: 'frost', cells: [], from: '2026-12-20', to: '2026-12-22', severity: 2, affectedFarmerIds: ['f1'], status: 'draft' }],
      ['content/2026.12.1', { publishedAt: AT, publishedBy: 'u-admin', notes: 'seed', sha256: 'x' }],
      ['recommendations/rec1', recDoc('draft')],
      ['serviceRequests/sr1', srDoc()],
    ];
    for (const [p, data] of writes) await d.doc(p).set(data);
  });
}

type Op = 'get' | 'list' | 'create' | 'update' | 'delete';
interface Case {
  name: string;
  op: Op;
  allow: RoleKey[];
  run: (d: Db, role: RoleKey) => Promise<unknown>;
}

const get = (p: string) => (d: Db) => d.doc(p).get();
const listCol = (p: string) => (d: Db) => d.collection(p).limit(5).get();
const create = (p: string, data: Doc | ((role: RoleKey) => Doc)) => (d: Db, role: RoleKey) =>
  d.doc(p).set(typeof data === 'function' ? data(role) : data);
const update = (p: string, patch: Doc) => (d: Db) => d.doc(p).update({ ...patch, updatedAt: AT });
const del = (p: string) => (d: Db) => d.doc(p).delete();

const staffFarmer = (role: RoleKey): Doc => {
  const u = role === 'anon' ? { uid: 'nobody', claims: { role: 'farmer' } } : USERS[role];
  return farmerDoc('f3', ZONE, '+919000000003', {
    createdBy: { uid: u.uid, role: u.claims.role },
  });
};
const consentFor = (role: RoleKey): Doc =>
  role === 'farmer' || role === 'otherFarmer' || role === 'anon'
    ? consentDoc('app')
    : consentDoc('agent_verbal', USERS[role].uid);

const MATRIX: Case[] = [
  // farmers
  { name: 'farmers get', op: 'get', allow: OWNER_AND_STAFF, run: get('farmers/f1') },
  {
    name: 'farmers list by zone',
    op: 'list',
    allow: STAFF,
    run: (d) => d.collection('farmers').where('zoneId', '==', ZONE).get(),
  },
  // A36: staff need the consent record in the same batch (tested below), so alone it fails.
  { name: 'farmers create (staff, in zone, no consent)', op: 'create', allow: [], run: create('farmers/f3', staffFarmer) },
  { name: 'farmers update', op: 'update', allow: OWNER_AND_STAFF, run: update('farmers/f1', { name: 'Ramesh' }) },
  { name: 'farmers delete', op: 'delete', allow: [], run: del('farmers/f1') },

  // farmer subcollections
  ...(
    [
      ['plots', 'p1', plotDoc(), { name: 'Bada khet' }],
      ['history', 'h1', historyDoc, { problems: ['flood'] }],
      ['cropPlans', 'c1', cropPlanDoc, { status: 'harvested' }],
      ['logs', 'l1', logDoc, { note: 'done early' }],
    ] as const
  ).flatMap(([sub, id, doc, patch]): Case[] => [
    { name: `${sub} get`, op: 'get', allow: OWNER_AND_STAFF, run: get(`farmers/f1/${sub}/${id}`) },
    { name: `${sub} list`, op: 'list', allow: OWNER_AND_STAFF, run: listCol(`farmers/f1/${sub}`) },
    { name: `${sub} create`, op: 'create', allow: OWNER_AND_STAFF, run: create(`farmers/f1/${sub}/new`, doc) },
    { name: `${sub} update`, op: 'update', allow: OWNER_AND_STAFF, run: update(`farmers/f1/${sub}/${id}`, patch) },
    { name: `${sub} delete`, op: 'delete', allow: [], run: del(`farmers/f1/${sub}/${id}`) },
  ]),
  { name: 'alerts get', op: 'get', allow: OWNER_AND_STAFF, run: get('farmers/f1/alerts/a1') },
  { name: 'alerts list', op: 'list', allow: OWNER_AND_STAFF, run: listCol('farmers/f1/alerts') },
  { name: 'alerts create', op: 'create', allow: [], run: create('farmers/f1/alerts/new', alertDoc) },
  { name: 'alerts update (mark read)', op: 'update', allow: ['farmer'], run: update('farmers/f1/alerts/a1', { readAt: AT }) },
  { name: 'alerts delete', op: 'delete', allow: [], run: del('farmers/f1/alerts/a1') },
  { name: 'consents get', op: 'get', allow: OWNER_AND_STAFF, run: get('farmers/f1/consents/k1') },
  { name: 'consents list', op: 'list', allow: OWNER_AND_STAFF, run: listCol('farmers/f1/consents') },
  { name: 'consents create', op: 'create', allow: OWNER_AND_STAFF, run: create('farmers/f1/consents/new', consentFor) },
  {
    name: 'consents update (withdraw)',
    op: 'update',
    allow: OWNER_AND_STAFF,
    run: update('farmers/f1/consents/k1', { withdrawnAt: AT, withdrawnPurposes: ['core'] }),
  },
  { name: 'consents delete', op: 'delete', allow: [], run: del('farmers/f1/consents/k1') },

  // collection-group queries (console dashboard)
  {
    name: 'plots collection group by zone',
    op: 'list',
    allow: STAFF,
    run: (d) => d.collectionGroup('plots').where('zoneId', '==', ZONE).get(),
  },
  {
    name: 'cropPlans collection group',
    op: 'list',
    allow: ['admin'],
    run: (d) => d.collectionGroup('cropPlans').where('status', '==', 'active').get(),
  },

  // home
  { name: 'home get', op: 'get', allow: OWNER_AND_STAFF, run: get('home/f1') },
  { name: 'home create', op: 'create', allow: [], run: create('home/f9', { builtAt: AT }) },
  { name: 'home update', op: 'update', allow: [], run: update('home/f1', { bundleVersion: '2' }) },
  { name: 'home delete', op: 'delete', allow: [], run: del('home/f1') },

  // users, phoneIndex, emailIndex
  { name: 'users get own', op: 'get', allow: ['farmer', 'admin'], run: get('users/u-f1') },
  { name: 'users create', op: 'create', allow: [], run: create('users/u-new', { role: 'admin' }) },
  { name: 'users update', op: 'update', allow: [], run: update('users/u-f1', { role: 'admin' }) },
  { name: 'users delete', op: 'delete', allow: [], run: del('users/u-f1') },
  { name: 'phoneIndex get', op: 'get', allow: ['admin'], run: get('phoneIndex/+919000000001') },
  {
    name: 'phoneIndex create (farmer in zone)',
    op: 'create',
    allow: STAFF,
    run: create('phoneIndex/+919000000004', { farmerId: 'f4', ...meta }),
  },
  { name: 'phoneIndex update', op: 'update', allow: [], run: update('phoneIndex/+919000000001', { uid: 'x' }) },
  { name: 'phoneIndex delete', op: 'delete', allow: [], run: del('phoneIndex/+919000000001') },
  { name: 'emailIndex get', op: 'get', allow: ['admin'], run: get('emailIndex/farmer1@example.test') },
  { name: 'emailIndex create', op: 'create', allow: [], run: create('emailIndex/x@example.test', { uid: 'x', ...meta }) },
  { name: 'emailIndex update', op: 'update', allow: [], run: update('emailIndex/farmer1@example.test', { uid: 'x' }) },
  { name: 'emailIndex delete', op: 'delete', allow: [], run: del('emailIndex/farmer1@example.test') },

  // weatherCells, riskEvents, content
  { name: 'weatherCells get', op: 'get', allow: SIGNED_IN, run: get('weatherCells/873d8a000ffffff') },
  { name: 'weatherCells create', op: 'create', allow: [], run: create('weatherCells/x', { days: [] }) },
  { name: 'weatherCells update', op: 'update', allow: [], run: update('weatherCells/873d8a000ffffff', { flags: [] }) },
  { name: 'weatherCells delete', op: 'delete', allow: [], run: del('weatherCells/873d8a000ffffff') },
  { name: 'riskEvents get', op: 'get', allow: ALL_STAFF, run: get('riskEvents/r1') },
  {
    name: 'riskEvents list by status',
    op: 'list',
    allow: ALL_STAFF,
    run: (d) => d.collection('riskEvents').where('status', '==', 'draft').get(),
  },
  { name: 'riskEvents create', op: 'create', allow: [], run: create('riskEvents/r2', { status: 'draft' }) },
  { name: 'riskEvents update (approve)', op: 'update', allow: [], run: update('riskEvents/r1', { status: 'approved' }) },
  { name: 'riskEvents delete', op: 'delete', allow: [], run: del('riskEvents/r1') },
  { name: 'content get', op: 'get', allow: SIGNED_IN, run: get('content/2026.12.1') },
  { name: 'content create', op: 'create', allow: [], run: create('content/2027.1.1', { notes: 'x' }) },
  { name: 'content update', op: 'update', allow: [], run: update('content/2026.12.1', { notes: 'x' }) },
  { name: 'content delete', op: 'delete', allow: [], run: del('content/2026.12.1') },

  // recommendations
  { name: 'recommendations get', op: 'get', allow: OWNER_AND_STAFF, run: get('recommendations/rec1') },
  {
    name: 'recommendations list own',
    op: 'list',
    allow: ['farmer', 'admin'],
    run: (d) => d.collection('recommendations').where('farmerId', '==', 'f1').get(),
  },
  {
    name: 'recommendations list by zone',
    op: 'list',
    allow: STAFF,
    run: (d) => d.collection('recommendations').where('zoneId', '==', ZONE).get(),
  },
  {
    name: 'recommendations create (requested)',
    op: 'create',
    allow: ['farmer'],
    run: create('recommendations/rec2', recDoc('requested')),
  },
  {
    name: 'recommendations update (reject)',
    op: 'update',
    allow: STAFF,
    run: update('recommendations/rec1', { status: 'rejected', note: 'Soil too wet' }),
  },
  { name: 'recommendations delete', op: 'delete', allow: [], run: del('recommendations/rec1') },

  // serviceRequests
  { name: 'serviceRequests get', op: 'get', allow: OWNER_AND_STAFF, run: get('serviceRequests/sr1') },
  {
    name: 'serviceRequests list own',
    op: 'list',
    allow: ['farmer', 'admin'],
    run: (d) => d.collection('serviceRequests').where('farmerId', '==', 'f1').get(),
  },
  {
    name: 'serviceRequests list by zone',
    op: 'list',
    allow: STAFF,
    run: (d) => d.collection('serviceRequests').where('zoneId', '==', ZONE).get(),
  },
  // A36: staff in the farmer's zone may raise one for the farmer (A05).
  { name: 'serviceRequests create', op: 'create', allow: OWNER_AND_STAFF, run: create('serviceRequests/sr2', srDoc()) },
  {
    name: 'serviceRequests update (status)',
    op: 'update',
    allow: STAFF,
    run: (d) => d.doc('serviceRequests/sr1').update({ status: 'in_progress', updatedAt: AT }),
  },
  { name: 'serviceRequests delete', op: 'delete', allow: [], run: del('serviceRequests/sr1') },

  // anything not in Phase 1 is closed
  { name: 'tickets (no rules yet) get', op: 'get', allow: [], run: get('tickets/t1') },
  { name: 'tickets (no rules yet) create', op: 'create', allow: [], run: create('tickets/t2', { farmerId: 'f1' }) },
];

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-anvaddya-rules',
    firestore: {
      rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});
afterAll(async () => {
  await env?.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedBase();
});

describe('role × collection × operation', () => {
  for (const c of MATRIX) {
    describe(c.name, () => {
      for (const role of ROLES) {
        const allowed = c.allow.includes(role);
        it(`${role} ${allowed ? 'can' : 'cannot'} ${c.op}`, async () => {
          const p = c.run(db(role), role);
          await (allowed ? assertSucceeds(p) : assertFails(p));
        });
      }
    });
  }
});

describe('farmers: field rules', () => {
  const newFarmer = () =>
    env.authenticatedContext('u-f9', { role: 'farmer', farmerId: 'f9' }).firestore();
  const selfDoc = (extra: Doc = {}) =>
    farmerDoc('f9', null, '+919000000009', {
      authUid: 'u-f9',
      createdBy: { uid: 'u-f9', role: 'farmer' },
      ...extra,
    });

  it('a new farmer can create their own profile without a zone', async () => {
    await assertSucceeds(newFarmer().doc('farmers/f9').set(selfDoc()));
  });
  it('a new farmer cannot pick their own zone', async () => {
    await assertFails(newFarmer().doc('farmers/f9').set(selfDoc({ zoneId: ZONE })));
  });
  it('a new farmer must confirm they are an adult', async () => {
    await assertFails(newFarmer().doc('farmers/f9').set(selfDoc({ isAdultConfirmed: false })));
  });
  it('a farmer cannot change zoneId, authUid or createdBy', async () => {
    await assertFails(db('farmer').doc('farmers/f1').update({ zoneId: OTHER_ZONE }));
    await assertFails(db('farmer').doc('farmers/f1').update({ authUid: 'u-other' }));
    await assertFails(
      db('farmer').doc('farmers/f1').update({ createdBy: { uid: 'u-f1', role: 'admin' } }),
    );
  });
  it('an agent cannot create a farmer in another zone or move one out of their zone', async () => {
    const outside = { ...staffFarmer('agent'), zoneId: OTHER_ZONE };
    await assertFails(db('agent').doc('farmers/f3').set(outside));
    await assertFails(db('agent').doc('farmers/f1').update({ zoneId: OTHER_ZONE }));
  });
  it('staff cannot attach a login to a farmer', async () => {
    await assertFails(db('agent').doc('farmers/f3').set({ ...staffFarmer('agent'), authUid: 'u-x' }));
    await assertFails(db('agent').doc('farmers/f4').update({ authUid: 'u-x' }));
  });
  it('an agent cannot claim to be an admin in createdBy', async () => {
    const lying = { ...staffFarmer('agent'), createdBy: { uid: 'u-agent', role: 'admin' } };
    await assertFails(db('agent').doc('farmers/f3').set(lying));
  });
  it('an admin can assign a zone', async () => {
    await assertSucceeds(db('admin').doc('farmers/f1').update({ zoneId: OTHER_ZONE }));
  });
});

describe('console CSV import batch', () => {
  it('an agent can add farmer + consent + phoneIndex in one batch', async () => {
    const d = db('agent');
    const b = d.batch();
    b.set(d.doc('farmers/f3'), staffFarmer('agent'));
    b.set(d.doc('farmers/f3/consents/onboarding'), consentDoc('agent_verbal', 'u-agent'));
    b.set(d.doc('phoneIndex/+919000000003'), { farmerId: 'f3', ...meta });
    await assertSucceeds(b.commit());
  });
  it('the phone index must match the farmer’s phone', async () => {
    const d = db('agent');
    const b = d.batch();
    b.set(d.doc('farmers/f3'), staffFarmer('agent'));
    b.set(d.doc('phoneIndex/+919999999999'), { farmerId: 'f3', ...meta });
    await assertFails(b.commit());
  });
  it('staff cannot overwrite an existing phone index or attach a uid', async () => {
    await assertFails(db('admin').doc('phoneIndex/+919000000001').set({ farmerId: 'f4', ...meta }));
    await assertFails(
      db('agent').doc('phoneIndex/+919000000004').set({ farmerId: 'f4', uid: 'u-x', ...meta }),
    );
  });
  it('verbal consent must name the agent as witness', async () => {
    await assertFails(
      db('agent').doc('farmers/f4/consents/k9').set(consentDoc('agent_verbal', 'u-someone-else')),
    );
  });
});

describe('consents', () => {
  it('core purpose is required and unknown purposes are rejected', async () => {
    const d = db('farmer');
    await assertFails(d.doc('farmers/f1/consents/k2').set({ ...consentDoc('app'), purposes: ['offers'] }));
    await assertFails(
      d.doc('farmers/f1/consents/k2').set({ ...consentDoc('app'), purposes: ['core', 'sell_data'] }),
    );
  });
  it('a farmer cannot record agent-witnessed consent for themselves', async () => {
    await assertFails(
      db('farmer').doc('farmers/f1/consents/k2').set(consentDoc('agent_verbal', 'u-f1')),
    );
  });
  it('a consent cannot be edited except to withdraw, and only once', async () => {
    const d = db('farmer');
    await assertFails(d.doc('farmers/f1/consents/k1').update({ purposes: ['core', 'offers'] }));
    await assertSucceeds(d.doc('farmers/f1/consents/k1').update({ withdrawnAt: AT }));
    await assertFails(d.doc('farmers/f1/consents/k1').update({ withdrawnPurposes: ['core'] }));
  });
});

describe('logs and alerts', () => {
  it('A24: a task log with harvest fields missing is refused', async () => {
    await assertFails(db('farmer').doc('farmers/f1/logs/l2').set({ ...logDoc, kind: 'harvest' }));
  });
  const base = { plotId: 'p1', date: '2026-12-12', ...meta };
  const good: Record<string, Doc> = {
    action: { kind: 'action', planId: 'c1', chip: 'fertiliser', qty: 50, qtyUnit: 'kg', costRs: 1400, ...base },
    problem: { kind: 'problem', chip: 'pest', severity: 2, affectedPct: 20, note: 'leaf holes', ...base },
    harvest: { kind: 'harvest', planId: 'c1', qty: 12, qtyUnit: 'qtl', soldNow: true, priceRsPerQtl: 2200, soldWhere: 'mandi', lastPicking: true, ...base },
    feedback: { kind: 'feedback', planId: 'c1', overall: 4, adviceRight: 'partly', growAgain: true, wentWrong: ['weather'], ...base },
  };
  for (const [kind, doc] of Object.entries(good)) {
    it(`A24: the farmer and staff of the zone may write a ${kind} log; others may not`, async () => {
      await assertSucceeds(db('farmer').doc(`farmers/f1/logs/${kind}1`).set(doc));
      await assertSucceeds(db('agent').doc(`farmers/f1/logs/${kind}2`).set(doc));
      await assertFails(db('otherFarmer').doc(`farmers/f1/logs/${kind}3`).set(doc));
      await assertFails(db('agentOther').doc(`farmers/f1/logs/${kind}4`).set(doc));
    });
  }
  it('A24: bad values are refused', async () => {
    const bad: Doc[] = [
      { ...good.action, chip: 'dance' },
      { ...good.action, costRs: -5 },
      { ...good.problem, severity: 4 },
      { ...good.problem, affectedPct: 150 },
      { ...good.harvest, qtyUnit: 'ton' },
      { ...good.harvest, lastPicking: 'yes' },
      { ...good.harvest, planId: undefined },
      { ...good.feedback, overall: 6 },
      { ...good.feedback, adviceRight: 'maybe' },
      { ...good.feedback, wentWrong: ['aliens'] },
      { ...good.action, note: 'x'.repeat(501) },
    ].map((d) => Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)));
    for (const [i, d] of bad.entries()) await assertFails(db('farmer').doc(`farmers/f1/logs/bad${i}`).set(d));
  });
  it('A26: organic_help and export_help requests may be sent; a made-up type may not', async () => {
    await assertSucceeds(db('farmer').doc('serviceRequests/sr-org').set(srDoc({ type: 'organic_help' })));
    await assertSucceeds(db('farmer').doc('serviceRequests/sr-exp').set(srDoc({ type: 'export_help' })));
    await assertFails(db('farmer').doc('serviceRequests/sr-bad').set(srDoc({ type: 'organic_magic' })));
  });
  it('A26: a plot keeps the day its move to organic started (a date only)', async () => {
    const p = db('farmer').doc('farmers/f1/plots/p1');
    await assertSucceeds(p.update({ organicStartedOn: '2026-12-19', updatedAt: AT }));
    await assertFails(p.update({ organicStartedOn: 'soon', updatedAt: AT }));
  });
  it('A34: a running crop takes a variety of 1–60 characters', async () => {
    const plan = db('farmer').doc('farmers/f1/cropPlans/c1');
    await assertSucceeds(plan.update({ variety: 'HD 2967', updatedAt: AT }));
    await assertFails(plan.update({ variety: '', updatedAt: AT }));
    await assertFails(plan.update({ variety: 'x'.repeat(61), updatedAt: AT }));
    await assertFails(plan.update({ variety: 42, updatedAt: AT }));
  });
  it('A34: an edited boundary may be saved with its new area; a zero area may not', async () => {
    const p = db('farmer').doc('farmers/f1/plots/p1');
    const boundary = [{ lat: 25.76, lng: 84.15 }, { lat: 25.761, lng: 84.15 }, { lat: 25.761, lng: 84.151 }];
    await assertSucceeds(p.update({ boundary, areaAcres: 1.4, areaLocal: 2.2, centroid: { lat: 25.7607, lng: 84.1503 }, h3Cell: '8742d0', geohash: 'tuv12', updatedAt: AT }));
    await assertFails(p.update({ boundary, areaAcres: 0, updatedAt: AT }));
    await assertFails(db('otherFarmer').doc('farmers/f1/plots/p1').update({ boundary, areaAcres: 1.4, updatedAt: AT }));
  });
  it('A24: the last harvest may close the plan (status harvested)', async () => {
    await assertSucceeds(
      db('farmer').doc('farmers/f1/cropPlans/c1').update({ status: 'harvested', updatedAt: AT }),
    );
  });
  it('a farmer cannot rewrite an alert’s text', async () => {
    await assertFails(
      db('farmer').doc('farmers/f1/alerts/a1').update({ title: { hi: 'x', en: 'x' } }),
    );
  });
});

describe('recommendations', () => {
  it('an agent cannot approve; a zone manager can', async () => {
    await assertFails(db('agent').doc('recommendations/rec1').update({ status: 'approved', updatedAt: AT }));
    await assertSucceeds(
      db('zoneManager').doc('recommendations/rec1').update({ status: 'approved', approvedBy: 'u-zm', updatedAt: AT }),
    );
  });
  it('staff cannot mark a plan sent (the Worker does)', async () => {
    await assertFails(db('admin').doc('recommendations/rec1').update({ status: 'sent', updatedAt: AT }));
  });
  it('a farmer can only request, for themselves, in their own zone', async () => {
    const d = db('farmer');
    await assertFails(d.doc('recommendations/r3').set(recDoc('draft')));
    await assertFails(d.doc('recommendations/r3').set(recDoc('requested', { farmerId: 'f2' })));
    await assertFails(d.doc('recommendations/r3').set(recDoc('requested', { zoneId: OTHER_ZONE })));
  });
  it('staff cannot move a recommendation to another farmer or zone', async () => {
    await assertFails(db('admin').doc('recommendations/rec1').update({ farmerId: 'f2', updatedAt: AT }));
  });
});

describe('serviceRequests: create validation', () => {
  const d = () => db('farmer');
  it.each([
    ['status other than sent', { status: 'done' }],
    ['emailStatus other than pending', { emailStatus: 'sent' }],
    ['emailAttempts above 0', { emailAttempts: 1 }],
    ['details over 500 characters', { details: 'x'.repeat(501) }],
    ['an unknown type', { type: 'loan' }],
    ['a phone not in E.164', { callPhone: '9000000001' }],
    ['a bad date', { date: '12/12/2026' }],
    ['an extra field', { priority: 'high' }],
    ['another farmer', { farmerId: 'f2' }],
    ['another zone', { zoneId: OTHER_ZONE }],
  ])('rejects %s', async (_label, patch) => {
    await assertFails(d().doc('serviceRequests/sr9').set(srDoc(patch)));
  });
  it('accepts exactly 500 characters of details and an ISO date', async () => {
    await assertSucceeds(
      d().doc('serviceRequests/sr9').set(srDoc({ details: 'x'.repeat(500), date: '2026-12-20' })),
    );
  });
  it.each(['land_sell', 'land_buy', 'land_lease_in', 'land_lease_out'])('U9 accepts a %s request with land details', async (type) => {
    await assertSucceeds(
      d().doc(`serviceRequests/l-${type}`).set(
        srDoc({
          type,
          land: { areaAcres: 2.5, areaMinAcres: 1, areaMaxAcres: 5, priceRs: 1500000, priceUnit: 'total', purpose: 'farming', waterSource: 'tubewell', roadAccess: true, docsReady: 'not_sure', byDate: '2027-03-01', villageIds: ['123456'] },
        }),
      ),
    );
  });
  it.each([
    ['land on a non-land type', { type: 'labour', land: { areaAcres: 2 } }],
    ['an unknown land field', { type: 'land_sell', land: { owner: 'x' } }],
    ['a negative price', { type: 'land_sell', land: { priceRs: -1 } }],
    ['four villages', { type: 'land_buy', land: { villageIds: ['1', '2', '3', '4'] } }],
    ['a bad purpose', { type: 'land_buy', land: { purpose: 'mining' } }],
    ['a bad docsReady', { type: 'land_sell', land: { docsReady: 'maybe' } }],
  ])('U9 rejects %s', async (_label, patch) => {
    await assertFails(d().doc('serviceRequests/l9').set(srDoc(patch)));
  });
  it('staff can change status only', async () => {
    await assertFails(db('agent').doc('serviceRequests/sr1').update({ emailStatus: 'sent' }));
    await assertFails(db('farmer').doc('serviceRequests/sr1').update({ status: 'closed' }));
  });
});

describe('cropPlans: my actual costs (U9)', () => {
  it('the farmer saves costs per item in one update', async () => {
    await assertSucceeds(db('farmer').doc('farmers/f1/cropPlans/c1').update({ costs: { seed: 5000, labour: 12000 }, updatedAt: AT }));
  });
  it.each([
    ['an unknown item', { tractor: 100 }],
    ['a negative amount', { seed: -5 }],
    ['text', { seed: '5000' }],
  ])('rejects %s', async (_label, costs) => {
    await assertFails(db('farmer').doc('farmers/f1/cropPlans/c1').update({ costs, updatedAt: AT }));
  });
  it('another farmer cannot set them', async () => {
    await assertFails(db('otherFarmer').doc('farmers/f1/cropPlans/c1').update({ costs: { seed: 1 }, updatedAt: AT }));
  });
});

describe('farmers: farm records (U10, D7)', () => {
  const upd = (patch: Doc) => db('farmer').doc('farmers/f1').update({ ...patch, updatedAt: AT });
  it('the farmer saves Kisan ID, UPI, KCC, PM-KISAN and a nominee', async () => {
    await assertSucceeds(upd({ kisanId: 'UP-1234-5678', upiId: 'ramesh.k@okaxis', kccHolder: true, pmKisan: false, nomineeName: 'Sita', nomineePhone: '+919800000009' }));
  });
  it.each([
    ['a UPI ID without a bank', { upiId: 'ramesh' }],
    ['a UPI ID with spaces', { upiId: 'ram esh@okaxis' }],
    ['a short Kisan ID', { kisanId: 'K1' }],
    ['a Kisan ID with symbols', { kisanId: 'KID#1234' }],
    ['KCC as text', { kccHolder: 'yes' }],
    ['a bad nominee phone', { nomineePhone: '98000' }],
    ['a bank account number', { bankAccount: '123456789012' }],
  ])('rejects %s', async (_label, patch) => {
    await assertFails(upd(patch));
  });
  it('a land record number on a plot, at most 60 characters', async () => {
    await assertSucceeds(db('farmer').doc('farmers/f1/plots/p1').update({ landRecordNo: 'Khasra 77/2', updatedAt: AT }));
    await assertFails(db('farmer').doc('farmers/f1/plots/p1').update({ landRecordNo: 'x'.repeat(61), updatedAt: AT }));
  });
});

describe('A27 bookings', () => {
  const CELL = '873da1b2affffff';
  const bookingDoc = (patch: Doc = {}): Doc => ({
    farmerId: 'f1', zoneId: ZONE, service: 'labour', plotId: 'p1', location: { lat: 25.76, lng: 84.15 }, h3Cell: CELL,
    workType: 'weeding', date: '2026-12-20', slot: 'morning', quantity: { workers: 3 },
    estimate: { minRs: 1200, maxRs: 1500, feeRs: 60 }, callPhone: '+919000000001', status: 'requested',
    broadcastRound: 0, offeredTo: [], ...meta, ...patch,
  });
  const partner = (pid: string) => env.authenticatedContext(`u-${pid}`, { role: 'partner', partnerId: pid }).firestore();
  const seed = (id: string, patch: Doc = {}) =>
    env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`bookings/${id}`).set(bookingDoc(patch));
    });
  const upd = (who: Db, id: string, patch: Doc) => who.doc(`bookings/${id}`).update({ ...patch, updatedAt: AT });

  it('the farmer creates a requested booking for themselves, in their own zone', async () => {
    await assertSucceeds(db('farmer').doc('bookings/b1').set(bookingDoc()));
    await assertFails(db('otherFarmer').doc('bookings/b2').set(bookingDoc()));
    await assertFails(db('farmer').doc('bookings/b3').set(bookingDoc({ zoneId: OTHER_ZONE })));
  });
  it.each([
    ['already assigned', { status: 'assigned' }],
    ['a partner set', { partnerId: 'pa' }],
    ['pre-filled offers', { offeredTo: ['pa'] }],
    ['a later round', { broadcastRound: 2 }],
    ['a bad service', { service: 'plumbing' }],
    ['a bad slot', { slot: 'night' }],
    ['a bad cell', { h3Cell: 'nope' }],
    ['an estimate with max below min', { estimate: { minRs: 900, maxRs: 100, feeRs: 0 } }],
    ['too many workers', { quantity: { workers: 500 } }],
    ['a bad phone', { callPhone: '98000' }],
    ['a rating at create', { farmerRating: 5 }],
  ])('create rejects %s', async (_label, patch) => {
    await assertFails(db('farmer').doc('bookings/bx').set(bookingDoc(patch)));
  });
  it('read: the farmer, staff in the zone and the assigned partner; not other partners or farmers', async () => {
    await seed('b1', { status: 'assigned', partnerId: 'pa', offeredTo: ['pa', 'pb'] });
    await assertSucceeds(db('farmer').doc('bookings/b1').get());
    await assertSucceeds(db('agent').doc('bookings/b1').get());
    await assertSucceeds(partner('pa').doc('bookings/b1').get());
    await assertFails(partner('pb').doc('bookings/b1').get());
    await assertFails(db('otherFarmer').doc('bookings/b1').get());
    await assertFails(db('agentOther').doc('bookings/b1').get());
    await assertSucceeds(db('farmer').collection('bookings').where('farmerId', '==', 'f1').get());
    await assertFails(partner('pb').collection('bookings').where('farmerId', '==', 'f1').get());
  });
  it('cancel: free before assigned; with a reason once assigned or on the way; never after work started', async () => {
    await seed('b1');
    await assertSucceeds(upd(db('farmer'), 'b1', { status: 'cancelled' }));
    await seed('b2', { status: 'dispatch' });
    await assertSucceeds(upd(db('farmer'), 'b2', { status: 'cancelled' }));
    await seed('b3', { status: 'assigned', partnerId: 'pa' });
    await assertFails(upd(db('farmer'), 'b3', { status: 'cancelled' }));
    await assertFails(upd(db('farmer'), 'b3', { status: 'cancelled', cancelReason: '' }));
    await assertSucceeds(upd(db('farmer'), 'b3', { status: 'cancelled', cancelReason: 'Rain today' }));
    await seed('b4', { status: 'on_the_way', partnerId: 'pa' });
    await assertSucceeds(upd(db('farmer'), 'b4', { status: 'cancelled', cancelReason: 'Rain today' }));
    await seed('b5', { status: 'started', partnerId: 'pa' });
    await assertFails(upd(db('farmer'), 'b5', { status: 'cancelled', cancelReason: 'Rain today' }));
    await assertFails(upd(db('otherFarmer'), 'b1', { status: 'cancelled' }));
  });
  it('the farmer cannot assign, change the price or skip ahead', async () => {
    await seed('b1');
    await assertFails(upd(db('farmer'), 'b1', { status: 'assigned' }));
    await assertFails(upd(db('farmer'), 'b1', { partnerId: 'pa' }));
    await seed('b2', { status: 'assigned', partnerId: 'pa' });
    await assertFails(upd(db('farmer'), 'b2', { status: 'done' }));
    await assertFails(upd(db('farmer'), 'b2', { priceRs: 1 }));
  });
  it('rate: 1–5 with chips once done or paid, not before', async () => {
    await seed('b1', { status: 'done', partnerId: 'pa' });
    await assertFails(upd(db('farmer'), 'b1', { status: 'rated', farmerRating: 6 }));
    await assertFails(upd(db('farmer'), 'b1', { status: 'rated', farmerRating: 4, ratingChips: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }));
    await assertSucceeds(upd(db('farmer'), 'b1', { status: 'rated', farmerRating: 4, ratingChips: ['on_time'] }));
    await seed('b2', { status: 'started', partnerId: 'pa' });
    await assertFails(upd(db('farmer'), 'b2', { status: 'rated', farmerRating: 5 }));
  });
  it('the assigned partner moves status forward only; another partner cannot touch it', async () => {
    await seed('b1', { status: 'assigned', partnerId: 'pa' });
    await assertSucceeds(upd(partner('pa'), 'b1', { status: 'on_the_way' }));
    await assertFails(upd(partner('pa'), 'b1', { status: 'assigned' }));
    await assertFails(upd(partner('pb'), 'b1', { status: 'started' }));
    await assertSucceeds(upd(partner('pa'), 'b1', { status: 'started' }));
    await assertSucceeds(upd(partner('pa'), 'b1', { status: 'done', priceRs: 1400 }));
    await assertFails(upd(partner('pa'), 'b1', { status: 'rated' }));
    await assertFails(upd(partner('pa'), 'b1', { feeRs: 0 }));
    await assertFails(upd(partner('pa'), 'b1', { farmerRating: 5 }));
    await assertSucceeds(upd(partner('pa'), 'b1', { status: 'paid', partnerRatingOfFarmer: 5 }));
    await assertFails(upd(partner('pa'), 'b1', { status: 'cancelled' }));
  });
  it('staff in the zone assign from the dispatch board; staff of another zone cannot', async () => {
    await seed('b1', { status: 'dispatch' });
    await assertSucceeds(upd(db('agent'), 'b1', { status: 'assigned', partnerId: 'pa', partnerName: 'Ravi', partnerPhone: '+919811111111' }));
    await assertFails(upd(db('agentOther'), 'b1', { status: 'cancelled' }));
    await assertFails(upd(db('agent'), 'b1', { farmerRating: 5 }));
  });
  it('rate cards: anyone signed in reads; only admins write', async () => {
    const card = { zoneId: ZONE, service: 'labour', unit: 'worker_day', priceRs: { min: 400, max: 500 }, fee: { kind: 'pct', value: 5 }, ...meta };
    await assertSucceeds(db('admin').doc(`rateCards/${ZONE}_labour_worker_day`).set(card));
    await assertSucceeds(db('farmer').doc(`rateCards/${ZONE}_labour_worker_day`).get());
    await assertSucceeds(db('farmer').collection('rateCards').where('zoneId', '==', ZONE).get());
    await assertFails(db('anon').doc(`rateCards/${ZONE}_labour_worker_day`).get());
    await assertFails(db('zoneManager').doc(`rateCards/${ZONE}_labour_worker_day`).set(card));
    await assertFails(db('farmer').doc(`rateCards/${ZONE}_labour_worker_day`).set(card));
  });
});

describe('A28 partners and ledger', () => {
  const partnerDoc = (patch: Doc = {}): Doc => ({
    uid: 'u-pa', name: 'Ravi Kumar', phone: '+919811111111', skills: ['labour'], machines: [], serviceCells: ['873da1b2affffff'],
    radiusKm: 10, status: 'active', available: false, jobsDone: 0, feesDueRs: 0, ...meta, ...patch,
  });
  const partner = (pid: string, uid = `u-${pid}`) => env.authenticatedContext(uid, { role: 'partner', partnerId: pid }).firestore();
  const seed = () =>
    env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc('partners/pa').set(partnerDoc());
      await ctx.firestore().doc('ledger/bk_b1').set({ partyKind: 'partner', partyId: 'pa', source: 'booking', sourceId: 'b1', grossRs: 1400, feeRs: 70, status: 'due', weekOf: '2026-12-14', ...meta });
    });

  it('a partner reads their own doc (by claim, or by login while pending); not others', async () => {
    await seed();
    await assertSucceeds(partner('pa').doc('partners/pa').get());
    await assertSucceeds(env.authenticatedContext('u-pa', { role: 'farmer' }).firestore().doc('partners/pa').get());
    await assertFails(partner('pb').doc('partners/pa').get());
    await assertFails(db('farmer').doc('partners/pa').get());
    await assertSucceeds(db('agent').doc('partners/pa').get());
  });
  it('a partner flips availability (and hours, UPI) only; never status, cells or fees', async () => {
    await seed();
    const upd = (who: Db, patch: Doc) => who.doc('partners/pa').update({ ...patch, updatedAt: AT });
    await assertSucceeds(upd(partner('pa'), { available: true }));
    await assertSucceeds(upd(partner('pa'), { available: false, workingHours: { from: '07:00', to: '17:00' }, upiId: 'ravi.k@okaxis' }));
    await assertFails(upd(partner('pa'), { available: 'yes' }));
    await assertFails(upd(partner('pa'), { status: 'suspended' }));
    await assertFails(upd(partner('pa'), { serviceCells: [] }));
    await assertFails(upd(partner('pa'), { feesDueRs: 5 }));
    await assertFails(upd(partner('pa'), { upiId: 'nope' }));
    await assertFails(upd(partner('pb'), { available: true }));
    await assertFails(partner('pa').doc('partners/pnew').set(partnerDoc()));
  });
  it('the ledger: approvers read; nobody writes from a client', async () => {
    await seed();
    await assertSucceeds(db('zoneManager').doc('ledger/bk_b1').get());
    await assertFails(db('agent').doc('ledger/bk_b1').get());
    await assertFails(partner('pa').doc('ledger/bk_b1').get());
    await assertFails(db('admin').doc('ledger/bk_b2').set({ grossRs: 1 }));
  });
  it('a partner lists the bookings assigned to them', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc('bookings/m1').set({ farmerId: 'f1', zoneId: ZONE, partnerId: 'pa', status: 'assigned', date: '2026-12-20', ...meta });
    });
    await assertSucceeds(partner('pa').collection('bookings').where('partnerId', '==', 'pa').get());
    await assertFails(partner('pa').collection('bookings').where('partnerId', '==', 'pb').get());
  });
});

describe('A29 setup projects and dispatch reschedule', () => {
  const setupDoc = (patch: Doc = {}): Doc => ({ farmerId: 'f1', zoneId: ZONE, kind: 'drip', plotId: 'p1', stage: 'survey', preferredDates: ['2026-12-22'], notes: 'Two acres of vegetables', payments: [], ...meta, ...patch });
  const quote = { lines: [{ item: 'Drip kit', qty: 2, unitRs: 30000, subsidyRs: 20000 }], totalRs: 60000, subsidyRs: 20000, validTill: '2027-01-15', status: 'sent' };
  const seed = (id: string, patch: Doc = {}) =>
    env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`setupProjects/${id}`).set(setupDoc(patch));
    });

  it('the farmer asks for a survey in their own zone; not past survey, not with a quote or payments', async () => {
    await assertSucceeds(db('farmer').doc('setupProjects/s1').set(setupDoc()));
    await assertFails(db('otherFarmer').doc('setupProjects/s2').set(setupDoc()));
    await assertFails(db('farmer').doc('setupProjects/s3').set(setupDoc({ stage: 'quote' })));
    await assertFails(db('farmer').doc('setupProjects/s4').set(setupDoc({ quote })));
    await assertFails(db('farmer').doc('setupProjects/s5').set(setupDoc({ payments: [{ amountRs: 1 }] })));
    await assertFails(db('farmer').doc('setupProjects/s6').set(setupDoc({ kind: 'swimming_pool' })));
    await assertFails(db('farmer').doc('setupProjects/s7').set(setupDoc({ zoneId: OTHER_ZONE })));
  });
  it('read: the farmer and zone staff', async () => {
    await seed('s1');
    await assertSucceeds(db('farmer').doc('setupProjects/s1').get());
    await assertSucceeds(db('agent').doc('setupProjects/s1').get());
    await assertFails(db('otherFarmer').doc('setupProjects/s1').get());
    await assertFails(db('agentOther').doc('setupProjects/s1').get());
  });
  it('accept quote: one write, only the status of a sent quote', async () => {
    await seed('s1', { stage: 'quote', quote });
    await assertFails(db('farmer').doc('setupProjects/s1').update({ quote: { ...quote, totalRs: 1, status: 'accepted' }, updatedAt: AT }));
    await assertFails(db('farmer').doc('setupProjects/s1').update({ stage: 'build', updatedAt: AT }));
    await assertSucceeds(db('farmer').doc('setupProjects/s1').update({ quote: { ...quote, status: 'accepted' }, updatedAt: AT }));
    await assertFails(db('farmer').doc('setupProjects/s1').update({ quote: { ...quote, status: 'declined' }, updatedAt: AT }));
    await seed('s2');
    await assertFails(db('farmer').doc('setupProjects/s2').update({ quote: { ...quote, status: 'accepted' }, updatedAt: AT }));
  });
  it('zone staff move stages, write the quote and record payments; not the owner or kind', async () => {
    await seed('s1');
    await assertSucceeds(db('agent').doc('setupProjects/s1').update({ stage: 'quote', quote, updatedAt: AT }));
    await assertSucceeds(db('agent').doc('setupProjects/s1').update({ payments: [{ amountRs: 10000, at: AT, method: 'upi', confirmedBy: 'staff' }], updatedAt: AT }));
    await assertFails(db('agent').doc('setupProjects/s1').update({ farmerId: 'f2', updatedAt: AT }));
    await assertFails(db('agent').doc('setupProjects/s1').update({ stage: 'done', updatedAt: AT }));
    await assertFails(db('agentOther').doc('setupProjects/s1').update({ stage: 'design', updatedAt: AT }));
  });
  it('dispatch staff may reschedule a booking', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc('bookings/r1').set({ farmerId: 'f1', zoneId: ZONE, status: 'dispatch', date: '2026-12-20', slot: 'morning', ...meta });
    });
    await assertSucceeds(db('agent').doc('bookings/r1').update({ date: '2026-12-22', slot: 'afternoon', updatedAt: AT }));
    await assertFails(db('agent').doc('bookings/r1').update({ date: 'tomorrow', updatedAt: AT }));
  });
});

describe('A30 UPI pay marks', () => {
  const seedBooking = (id: string, status: string) =>
    env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`bookings/${id}`).set({ farmerId: 'f1', zoneId: ZONE, status, partnerId: 'pa', priceRs: 1400, partnerUpi: 'ravi.k@okaxis', ...meta });
    });
  it('the farmer marks a done booking "I paid" with an optional UPI ref; not before done, not a bad ref', async () => {
    await seedBooking('u1', 'done');
    await assertFails(db('farmer').doc('bookings/u1').update({ payerMark: { at: AT, upiRef: '12 34' }, updatedAt: AT }));
    await assertFails(db('farmer').doc('bookings/u1').update({ payerMark: { at: AT, amountRs: 5 }, updatedAt: AT }));
    await assertFails(db('farmer').doc('bookings/u1').update({ payerMark: { at: AT }, status: 'paid', updatedAt: AT }));
    await assertFails(db('otherFarmer').doc('bookings/u1').update({ payerMark: { at: AT }, updatedAt: AT }));
    await assertSucceeds(db('farmer').doc('bookings/u1').update({ payerMark: { at: AT, upiRef: '412345678901' }, updatedAt: AT }));
    await seedBooking('u2', 'started');
    await assertFails(db('farmer').doc('bookings/u2').update({ payerMark: { at: AT }, updatedAt: AT }));
  });
  it('setup: "I paid" with an amount only on an accepted quote', async () => {
    const quote = { lines: [{ item: 'Kit', qty: 1, unitRs: 1000 }], totalRs: 1000, subsidyRs: 0, validTill: '2027-01-15', status: 'accepted' };
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc('setupProjects/pm1').set({ farmerId: 'f1', zoneId: ZONE, kind: 'drip', stage: 'build', quote, payments: [], ...meta });
      await ctx.firestore().doc('setupProjects/pm2').set({ farmerId: 'f1', zoneId: ZONE, kind: 'drip', stage: 'quote', quote: { ...quote, status: 'sent' }, payments: [], ...meta });
    });
    await assertFails(db('farmer').doc('setupProjects/pm1').update({ payerMark: { at: AT }, updatedAt: AT }));
    await assertFails(db('farmer').doc('setupProjects/pm1').update({ payerMark: { at: AT, amountRs: 0 }, updatedAt: AT }));
    await assertFails(db('farmer').doc('setupProjects/pm1').update({ payerMark: { at: AT, amountRs: 500 }, payments: [{ amountRs: 500 }], updatedAt: AT }));
    await assertSucceeds(db('farmer').doc('setupProjects/pm1').update({ payerMark: { at: AT, amountRs: 500, upiRef: 'UTR412345678' }, updatedAt: AT }));
    await assertFails(db('farmer').doc('setupProjects/pm2').update({ payerMark: { at: AT, amountRs: 500 }, updatedAt: AT }));
  });
  it('staff assign may copy the partner UPI ID', async () => {
    await seedBooking('u3', 'dispatch');
    await assertSucceeds(db('agent').doc('bookings/u3').update({ status: 'assigned', partnerId: 'pb', partnerName: 'Ravi', partnerPhone: '+919800000001', partnerUpi: 'ravi.k@okaxis', updatedAt: AT }));
  });
});

describe('B18 marketplace: listings, orders and the contact after accept', () => {
  const order = (patch: Doc = {}): Doc => ({ buyerUid: 'u-f2', buyerCell: '87283472bffffff', items: [{ listingId: 'l1', itemKey: 'tomato', qty: 10, unit: 'kg' }], status: 'placed', round: 0, offeredTo: ['f1'], totalRs: 200, ...meta, ...patch });
  const seed = (patch: Doc = {}) =>
    env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore();
      await f.doc('listings/l1').set({ sellerFarmerId: 'f1', category: 'produce', itemKey: 'tomato', quantity: 50, unit: 'kg', priceRsPerUnit: 20, status: 'active', villageName: 'Rampur', h3Cell: '87283472bffffff', ...meta });
      await f.doc('orders/o1').set(order(patch));
      await f.doc('orders/o1/private/contact').set({ buyerName: 'Asha', buyerPhone: '+919800000002', sellerName: 'Ram', sellerPhone: '+919800000001', ...meta });
      await f.doc('orders/o1/private/buyer').set({ name: 'Asha Devi', phone: '+919800000002', ...meta });
    });

  it('listings: the seller and staff read; nobody writes from a phone', async () => {
    await seed();
    await assertSucceeds(db('farmer').doc('listings/l1').get());
    await assertSucceeds(db('admin').doc('listings/l1').get());
    await assertFails(db('otherFarmer').doc('listings/l1').get());
    await assertFails(db('farmer').doc('listings/l1').update({ priceRsPerUnit: 1, updatedAt: AT }));
    await assertFails(db('farmer').doc('listings/l2').set({ sellerFarmerId: 'f1', ...meta }));
  });
  it('orders: buyer, rung sellers while placed, staff; no phone writes', async () => {
    await seed();
    await assertSucceeds(db('otherFarmer').doc('orders/o1').get());
    await assertSucceeds(db('farmer').doc('orders/o1').get());
    await assertSucceeds(db('zoneManager').doc('orders/o1').get());
    await assertFails(db('agent').doc('orders/o1').get());
    await assertFails(db('otherFarmer').doc('orders/o1').update({ status: 'cancelled', updatedAt: AT }));
    await assertFails(db('otherFarmer').doc('orders/o9').set(order()));
  });
  it('contact is shown only after accept, and only to the two parties', async () => {
    await seed();
    await assertFails(db('otherFarmer').doc('orders/o1/private/contact').get());
    await assertFails(db('farmer').doc('orders/o1/private/contact').get());
    await seed({ status: 'accepted', sellerFarmerId: 'f1' });
    await assertSucceeds(db('otherFarmer').doc('orders/o1/private/contact').get());
    await assertSucceeds(db('farmer').doc('orders/o1/private/contact').get());
    await assertFails(db('agent').doc('orders/o1/private/contact').get());
    await assertFails(db('farmer').doc('orders/o1/private/buyer').get());
    await assertFails(db('otherFarmer').doc('orders/o1/private/buyer').get());
  });
  it('A31 app queries: my bought, my sold and orders offered to me', async () => {
    await seed();
    await assertSucceeds(db('otherFarmer').collection('orders').where('buyerUid', '==', 'u-f2').limit(20).get());
    await assertSucceeds(db('farmer').collection('orders').where('offeredTo', 'array-contains', 'f1').where('status', '==', 'placed').limit(20).get());
    await assertSucceeds(db('farmer').collection('orders').where('sellerFarmerId', '==', 'f1').limit(20).get());
    await assertFails(db('farmer').collection('orders').where('status', '==', 'placed').limit(20).get());
    await assertSucceeds(db('farmer').collection('listings').where('sellerFarmerId', '==', 'f1').limit(30).get());
    await assertFails(db('farmer').collection('listings').limit(30).get());
  });
  it('A31 buyers directory: any signed-in user reads; only approvers write', async () => {
    const b = { name: 'Ballia Traders', kind: 'trader', cropIds: ['wheat'], districtId: 'up-ballia', stateId: 'UP', phone: '+919800000009', whatsapp: true, verified: true, ...meta };
    await assertSucceeds(db('admin').doc('buyers/b1').set(b));
    await assertSucceeds(db('farmer').collection('buyers').where('districtId', '==', 'up-ballia').limit(30).get());
    await assertFails(db('farmer').doc('buyers/b2').set(b));
    await assertFails(db('agent').doc('buyers/b2').set(b));
    await assertFails(db('anon').doc('buyers/b1').get());
  });
  it('a rung seller loses sight of the order once someone else accepts', async () => {
    await seed({ status: 'accepted', sellerFarmerId: 'f9', offeredTo: ['f1', 'f9'] });
    await assertFails(db('farmer').doc('orders/o1').get());
  });
});

describe('B19 land: pending listings, interests and the contact after accept', () => {
  const B = [{ lat: 25.7, lng: 84.1 }, { lat: 25.71, lng: 84.1 }, { lat: 25.71, lng: 84.11 }];
  const listing = (p: Doc = {}): Doc => ({ ownerFarmerId: 'f1', kind: 'sell', boundary: B, centroid: { lat: 25.705, lng: 84.105 }, h3Cell: '87283472bffffff', areaAcres: 2, villageName: 'Rampur', districtId: 'up-ballia', stateId: 'UP', priceRs: 1500000, priceUnit: 'per_acre', waterSources: ['tubewell'], landRecordNo: 'KH-77/2', ownerNameOnRecord: 'Ram Kumar', ownerDeclaration: 'owner', status: 'pending_verification', ...meta, ...p });
  const interest = (p: Doc = {}): Doc => ({ listingId: 'L1', ownerFarmerId: 'f1', interestedUid: 'u-f2', kind: 'buy', status: 'sent', ...meta, ...p });
  const seed = (ip: Doc = {}) =>
    env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore();
      await f.doc('landListings/L1').set(listing({ status: 'verified' }));
      await f.doc('landInterests/I1').set(interest(ip));
      await f.doc('landInterests/I1/private/contact').set({ ownerName: 'Ram', ownerPhone: '+919811111111', interestedName: 'Asha', interestedPhone: '+919800000002', boundary: B, ...meta });
      await f.doc('landInterests/I1/private/interested').set({ name: 'Asha Devi', phone: '+919800000002', ...meta });
    });

  it('the owner saves a pending listing; nothing else can be written from a phone', async () => {
    await assertSucceeds(db('farmer').doc('landListings/N1').set(listing()));
    await assertFails(db('farmer').doc('landListings/N2').set(listing({ status: 'verified' })));
    await assertFails(db('farmer').doc('landListings/N3').set(listing({ ownerFarmerId: 'f2' })));
    await assertFails(db('farmer').doc('landListings/N4').set(listing({ verifiedBy: 'u-x' })));
    await assertFails(db('farmer').doc('landListings/N5').set(listing({ boundary: B.slice(0, 2) })));
    await assertFails(db('farmer').doc('landListings/N6').set(listing({ priceRs: 0 })));
    await assertFails(db('farmer').doc('landListings/N1').update({ status: 'verified', updatedAt: AT }));
  });
  it('owner name, record number and boundary: the owner and staff only', async () => {
    await seed();
    await assertSucceeds(db('farmer').doc('landListings/L1').get());
    await assertSucceeds(db('agent').doc('landListings/L1').get());
    await assertFails(db('otherFarmer').doc('landListings/L1').get());
    await assertSucceeds(db('farmer').collection('landListings').where('ownerFarmerId', '==', 'f1').get());
  });
  it('interests: the two parties and staff read; no phone writes', async () => {
    await seed();
    await assertSucceeds(db('otherFarmer').doc('landInterests/I1').get());
    await assertSucceeds(db('farmer').doc('landInterests/I1').get());
    await assertSucceeds(db('zoneManager').doc('landInterests/I1').get());
    await assertFails(db('otherFarmer').doc('landInterests/I1').update({ status: 'accepted', updatedAt: AT }));
    await assertFails(db('otherFarmer').doc('landInterests/I2').set(interest()));
    await assertSucceeds(db('otherFarmer').collection('landInterests').where('interestedUid', '==', 'u-f2').get());
    await assertSucceeds(db('farmer').collection('landInterests').where('ownerFarmerId', '==', 'f1').get());
  });
  it('contact only after the owner accepts, and only to the two of them', async () => {
    await seed();
    await assertFails(db('otherFarmer').doc('landInterests/I1/private/contact').get());
    await assertFails(db('farmer').doc('landInterests/I1/private/contact').get());
    await seed({ status: 'accepted' });
    await assertSucceeds(db('otherFarmer').doc('landInterests/I1/private/contact').get());
    await assertSucceeds(db('farmer').doc('landInterests/I1/private/contact').get());
    await assertFails(db('agent').doc('landInterests/I1/private/contact').get());
    await assertFails(db('farmer').doc('landInterests/I1/private/interested').get());
  });
});

describe('A35 policies, nominee relation and nomination requests', () => {
  const pol = (p: Doc = {}): Doc => ({ scheme: 'pmfby', policyNo: 'PM-2026-123', insurer: 'AIC', cropId: 'wheat', season: 'rabi', year: 2026, sumInsuredRs: 60000, premiumRs: 900, expiry: '2027-04-30', ...meta, ...p });
  const req = (p: Doc = {}): Doc => ({ farmerId: 'f1', type: 'nomination', dueAt: '2027-03-19', status: 'open', ...meta, ...p });

  it('the farmer adds, edits and deletes their own policies; others cannot', async () => {
    await assertSucceeds(db('farmer').doc('farmers/f1/policies/P1').set(pol()));
    await assertSucceeds(db('farmer').doc('farmers/f1/policies/P1').update({ premiumRs: 950, updatedAt: AT }));
    await assertFails(db('farmer').doc('farmers/f1/policies/P2').set(pol({ season: 'monsoon' })));
    await assertFails(db('farmer').doc('farmers/f1/policies/P3').set(pol({ claimPhoto: 'x' })));
    await assertFails(db('farmer').doc('farmers/f1/policies/P4').set(pol({ expiry: '30/04/2027' })));
    await assertFails(db('otherFarmer').doc('farmers/f1/policies/P5').set(pol()));
    await assertFails(db('otherFarmer').doc('farmers/f1/policies/P1').get());
    await assertSucceeds(db('agent').doc('farmers/f1/policies/P1').get());
    await assertFails(db('agent').doc('farmers/f1/policies/P6').set(pol()));
    await assertSucceeds(db('farmer').doc('farmers/f1/policies/P1').delete());
  });
  it('nominee relation must be a listed one', async () => {
    await assertSucceeds(db('farmer').doc('farmers/f1').update({ nomineeName: 'Sita', nomineePhone: '+919800000009', nomineeRelation: 'spouse', updatedAt: AT }));
    await assertFails(db('farmer').doc('farmers/f1').update({ nomineeRelation: 'neighbour', updatedAt: AT }));
  });
  it('a nomination request: the farmer files their own, open; approvers close it', async () => {
    await assertSucceeds(db('farmer').doc('dataRequests/D1').set(req()));
    await assertFails(db('farmer').doc('dataRequests/D2').set(req({ farmerId: 'f2' })));
    await assertFails(db('farmer').doc('dataRequests/D3').set(req({ status: 'done' })));
    await assertFails(db('farmer').doc('dataRequests/D4').set(req({ type: 'erasure' })));
    await assertFails(db('farmer').doc('dataRequests/D5').set(req({ nomineePhone: '+919800000009' })));
    await assertSucceeds(db('farmer').doc('dataRequests/D1').get());
    await assertFails(db('otherFarmer').doc('dataRequests/D1').get());
    await assertFails(db('agent').doc('dataRequests/D1').get());
    await assertFails(db('farmer').doc('dataRequests/D1').update({ status: 'done', updatedAt: AT }));
    await assertSucceeds(db('zoneManager').doc('dataRequests/D1').update({ status: 'done', outcome: 'Nominee recorded', updatedAt: AT }));
    await assertFails(db('zoneManager').doc('dataRequests/D1').update({ farmerId: 'f2', updatedAt: AT }));
    await assertFails(db('admin').doc('dataRequests/D1').delete());
  });
  it('K2: approvers log a request received by phone (any type, open, no personal data); agents cannot', async () => {
    await assertSucceeds(db('zoneManager').doc('dataRequests/K1').set(req({ type: 'grievance' })));
    await assertSucceeds(db('admin').doc('dataRequests/K2').set(req({ type: 'erasure', farmerId: 'f2' })));
    await assertFails(db('admin').doc('dataRequests/K3').set(req({ type: 'complaint' })));
    await assertFails(db('admin').doc('dataRequests/K4').set(req({ status: 'done' })));
    await assertFails(db('admin').doc('dataRequests/K5').set(req({ callerName: 'Ramesh' })));
    await assertFails(db('agent').doc('dataRequests/K6').set(req({ type: 'grievance' })));
  });
});

describe('A36 field agent: consent with every new farmer, visits and tasks', () => {
  const addWith = async (role: RoleKey, farmer: Doc, consentId = 'onboarding', witness = 'u-agent') => {
    const d = db(role);
    const b = d.batch();
    b.set(d.doc('farmers/f3'), farmer);
    b.set(d.doc(`farmers/f3/consents/${consentId}`), consentDoc('agent_verbal', witness));
    return b.commit();
  };
  const visit = (p: Doc = {}): Doc => ({ kind: 'visit', date: '2026-12-19', agentUid: 'u-agent', purpose: 'onboarding', outcome: 'Added', nextVisitOn: '2027-01-05', ...meta, ...p });
  const task = (p: Doc = {}): Doc => ({ agentUid: 'u-agent', farmerId: 'f1', kind: 'call', note: 'Call about the drip quote', dueOn: '2026-12-20', status: 'open', ...meta, ...p });

  it('an agent saves a farmer only together with the onboarding consent they witnessed', async () => {
    await assertFails(db('agent').doc('farmers/f3').set(staffFarmer('agent')));
    await assertFails(addWith('agent', staffFarmer('agent'), 'k1'));
    await assertFails(addWith('agent', staffFarmer('agent'), 'onboarding', 'u-someone'));
    await assertFails(addWith('agent', { ...staffFarmer('agent'), zoneId: OTHER_ZONE }));
    await assertFails(addWith('agent', { ...staffFarmer('agent'), createdBy: { uid: 'u-agent', role: 'admin' } }));
    await assertSucceeds(addWith('agent', staffFarmer('agent')));
  });
  it('a visit is 1 log doc by the agent as themselves, in their zone; a farmer cannot write one', async () => {
    await assertSucceeds(db('agent').doc('farmers/f1/logs/v1').set(visit()));
    await assertSucceeds(db('agent').doc('farmers/f1/logs/v2').set(visit({ plotId: 'p1', purpose: 'survey' })));
    await assertFails(db('agent').doc('farmers/f1/logs/v3').set(visit({ agentUid: 'u-agent2' })));
    await assertFails(db('agent').doc('farmers/f1/logs/v4').set(visit({ purpose: 'chat' })));
    await assertFails(db('agent').doc('farmers/f1/logs/v5').set(visit({ phone: '+919800000000' })));
    await assertFails(db('agentOther').doc('farmers/f1/logs/v6').set(visit({ agentUid: 'u-agent2' })));
    await assertFails(db('farmer').doc('farmers/f1/logs/v7').set(visit({ agentUid: 'u-f1' })));
  });
  it('tasks: approvers assign; the agent reads their own and marks it done, nothing else', async () => {
    await assertFails(db('agent').doc('agentTasks/t1').set(task()));
    await assertSucceeds(db('zoneManager').doc('agentTasks/t1').set(task()));
    await assertSucceeds(db('agent').doc('agentTasks/t1').get());
    await assertSucceeds(db('agent').collection('agentTasks').where('agentUid', '==', 'u-agent').get());
    await assertFails(db('agentOther').doc('agentTasks/t1').get());
    await assertFails(db('agent').doc('agentTasks/t1').update({ note: 'changed', updatedAt: AT }));
    await assertSucceeds(db('agent').doc('agentTasks/t1').update({ status: 'done', updatedAt: AT }));
    await assertFails(db('agent').doc('agentTasks/t1').delete());
  });
});

describe('A36 agent: my zone farmers list and requests raised for a farmer', () => {
  it('lists farmers only in my zones', async () => {
    await assertSucceeds(db('agent').collection('farmers').where('zoneId', 'in', [ZONE]).get());
    await assertFails(db('agent').collection('farmers').where('zoneId', 'in', [OTHER_ZONE]).get());
    await assertFails(db('agent').collection('farmers').get());
  });
  it('raises a service request for a farmer in my zone, not elsewhere', async () => {
    await assertSucceeds(db('agent').doc('serviceRequests/ag1').set(srDoc({ type: 'scheme_help' })));
    await assertFails(db('agentOther').doc('serviceRequests/ag2').set(srDoc()));
    await assertFails(db('agent').doc('serviceRequests/ag3').set(srDoc({ farmerId: 'f2', zoneId: OTHER_ZONE })));
  });
});

describe('K3 zones: staff read, admins write', () => {
  const zoneDoc = (extra: Doc = {}): Doc => ({ name: 'Ballia east', districtIds: ['up-ballia'], cells: [], managerUids: [], ...meta, ...extra });
  it('admin creates and renames a zone; shape and id checked; staff read; others cannot', async () => {
    await assertSucceeds(db('admin').doc('zones/ballia-east').set(zoneDoc()));
    await assertSucceeds(db('admin').doc('zones/ballia-east').set(zoneDoc({ name: 'Ballia East' })));
    await assertFails(db('admin').doc('zones/Ballia East').set(zoneDoc()));
    await assertFails(db('admin').doc('zones/z-empty').set(zoneDoc({ districtIds: [] })));
    await assertFails(db('admin').doc('zones/z-extra').set(zoneDoc({ phone: '+919800000001' })));
    await assertFails(db('zoneManager').doc('zones/z-zm').set(zoneDoc()));
    await assertSucceeds(db('agent').doc('zones/ballia-east').get());
    await assertSucceeds(db('zoneManager').doc('zones/ballia-east').get());
    await assertFails(db('farmer').doc('zones/ballia-east').get());
    await assertFails(db('zoneManager').doc('zones/ballia-east').delete());
    await assertSucceeds(db('admin').doc('zones/ballia-east').delete());
  });
});

describe('A39 buyer profiles', () => {
  const prof = (extra: Doc = {}): Doc => ({ name: 'Asha', phone: '+919800000011', villageName: 'Rampur', districtId: 'up-ballia', stateId: 'UP', cell: '873da1b2bffffff', consent: { noticeVersion: 'v1', at: AT, language: 'hi' }, ...meta, ...extra });
  const buyerDb = () => env.authenticatedContext('u-buyer', { role: 'buyer' }).firestore();
  it('the buyer writes and reads their own; shape checked; farmers and others cannot; approvers read', async () => {
    await assertSucceeds(buyerDb().doc('buyerProfiles/u-buyer').set(prof()));
    await assertSucceeds(buyerDb().doc('buyerProfiles/u-buyer').get());
    await assertFails(buyerDb().doc('buyerProfiles/u-other').set(prof()));
    await assertFails(buyerDb().doc('buyerProfiles/u-buyer').set(prof({ phone: '98000' })));
    await assertFails(buyerDb().doc('buyerProfiles/u-buyer').set(prof({ lat: 25.7 })));
    await assertFails(db('farmer').doc('buyerProfiles/u-farmer').set(prof()));
    await assertFails(db('agent').doc('buyerProfiles/u-buyer').get());
    await assertSucceeds(db('zoneManager').doc('buyerProfiles/u-buyer').get());
    await assertFails(buyerDb().doc('buyerProfiles/u-buyer').delete());
  });
});

describe('K6 buyers directory', () => {
  const biz = (extra: Doc = {}): Doc => ({ name: 'Ballia Traders', kind: 'trader', cropIds: ['wheat'], districtId: 'up-ballia', stateId: 'UP', phone: '+919800000021', whatsapp: true, verified: false, ...meta, ...extra });
  it('approvers write checked entries; agents and farmers cannot; everyone signed in reads', async () => {
    await assertSucceeds(db('zoneManager').doc('buyers/b1').set(biz()));
    await assertFails(db('zoneManager').doc('buyers/b2').set(biz({ kind: 'bank' })));
    await assertFails(db('zoneManager').doc('buyers/b2').set(biz({ phone: '12345' })));
    await assertFails(db('zoneManager').doc('buyers/b2').set(biz({ secret: 1 })));
    await assertFails(db('agent').doc('buyers/b3').set(biz()));
    await assertFails(db('farmer').doc('buyers/b3').set(biz()));
    await assertSucceeds(db('farmer').doc('buyers/b1').get());
    await assertSucceeds(db('admin').doc('buyers/b1').delete());
  });
});
