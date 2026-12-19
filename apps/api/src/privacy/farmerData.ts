import { deleteAuthUser, type FirebaseConfig, type Firestore } from '@anvaddya/server';
import { col, path, sub } from '@anvaddya/shared';
import type { Env } from '../env';
import { unmirrorListings } from '../market/mirror';
import { unmirrorLand } from '../land/service';

/** Every subcollection under farmers/{id} (PRD §10). New ones must be added here. */
export const FARMER_SUBCOLLECTIONS = [sub.plots, sub.history, sub.cropPlans, sub.logs, sub.alerts, sub.consents, sub.policies] as const;

export interface FarmerExport {
  farmerId: string;
  exportedAt: string;
  farmer: Record<string, unknown> | null;
  /** By subcollection name: id → fields. */
  records: Record<string, Record<string, Record<string, unknown>>>;
  serviceRequests: Record<string, Record<string, unknown>>;
  /** A27 bookings (phone, location, work, ratings). */
  bookings: Record<string, Record<string, unknown>>;
  /** A29/A30 setup projects (kind, field, notes, quote, payments and UPI refs). */
  setupProjects: Record<string, Record<string, unknown>>;
  /** B18: their marketplace listings, and orders they placed or sold with the contact doc (names, phones). */
  listings: Record<string, Record<string, unknown>>;
  orders: Record<string, Record<string, unknown>>;
  /** B19: their land listings (owner name, record number, boundary) and land interests with the contact. */
  landListings: Record<string, Record<string, unknown>>;
  landInterests: Record<string, Record<string, unknown>>;
  /** A35: their DPDP rights requests (nomination). Policies are under `records.policies`. */
  dataRequests: Record<string, Record<string, unknown>>;
  /** A28: this login's partner application or profile (name, phone, skills, area, UPI ID). */
  partner: Record<string, unknown> | null;
  account: Record<string, unknown> | null;
}

async function subDocs(fs: Firestore, farmerId: string, name: string) {
  const ids = await fs.listIds(`${path.farmer(farmerId)}/${name}`);
  const docs = await fs.getMany(ids.map((id) => `${path.farmer(farmerId)}/${name}/${id}`));
  return docs;
}

/**
 * PRD §6.6 right of access: everything held about one farmer as JSON (the farmer doc with the 1.1
 * profile fields, every subcollection incl. cropPlans.costs, their service requests incl. land
 * details, and the login account). Admin only; the caller audits it.
 */
export async function exportFarmer(fs: Firestore, farmerId: string, now = new Date()): Promise<FarmerExport> {
  const farmer = (await fs.get(path.farmer(farmerId)))?.data ?? null;
  const records: FarmerExport['records'] = {};
  for (const name of FARMER_SUBCOLLECTIONS) {
    records[name] = Object.fromEntries((await subDocs(fs, farmerId, name)).map((d) => [d.id, d.data]));
  }
  const requests = await fs.query(col.serviceRequests, { where: [['farmerId', 'EQUAL', farmerId]] });
  const bookings = await fs.query(col.bookings, { where: [['farmerId', 'EQUAL', farmerId]] });
  const setupProjects = await fs.query(col.setupProjects, { where: [['farmerId', 'EQUAL', farmerId]] });
  const dataRequests = await fs.query(col.dataRequests, { where: [['farmerId', 'EQUAL', farmerId]] });
  const authUid = typeof farmer?.authUid === 'string' ? farmer.authUid : null;
  const account = authUid ? ((await fs.get(path.user(authUid)))?.data ?? null) : null;
  const partner = authUid ? ((await fs.get(path.partner(authUid)))?.data ?? null) : null;
  const listings = await fs.query(col.listings, { where: [['sellerFarmerId', 'EQUAL', farmerId]] });
  const orders = await marketOrders(fs, farmerId, authUid);
  const orderOut: FarmerExport['orders'] = {};
  for (const o of orders) {
    const contact = (await fs.get(`${o.path}/private/contact`))?.data;
    const buyer = o.data.buyerUid === authUid ? (await fs.get(`${o.path}/private/buyer`))?.data : undefined;
    orderOut[o.id] = { ...o.data, ...(contact ? { contact } : {}), ...(buyer ? { buyerContact: buyer } : {}) };
  }
  const lands = await fs.query(col.landListings, { where: [['ownerFarmerId', 'EQUAL', farmerId]] });
  const landOut: FarmerExport['landInterests'] = {};
  for (const i of await landInterestsOf(fs, farmerId, authUid)) {
    const contact = (await fs.get(`${i.path}/private/contact`))?.data;
    const mine = i.data.interestedUid === authUid ? (await fs.get(`${i.path}/private/interested`))?.data : undefined;
    landOut[i.id] = { ...i.data, ...(contact ? { contact } : {}), ...(mine ? { myContact: mine } : {}) };
  }
  return {
    farmerId,
    exportedAt: now.toISOString(),
    farmer,
    records,
    serviceRequests: Object.fromEntries(requests.map((d) => [d.id, d.data])),
    // The partner's rating of the farmer is staff-only (dispatch), but it is about the farmer, so the
    // right of access includes it.
    bookings: Object.fromEntries(bookings.map((d) => [d.id, d.data])),
    setupProjects: Object.fromEntries(setupProjects.map((d) => [d.id, d.data])),
    listings: Object.fromEntries(listings.map((d) => [d.id, d.data])),
    orders: orderOut,
    landListings: Object.fromEntries(lands.map((d) => [d.id, d.data])),
    landInterests: landOut,
    dataRequests: Object.fromEntries(dataRequests.map((d) => [d.id, d.data])),
    partner,
    account,
  };
}

/** Orders this farmer sold (seller) or placed from their login (buyer). 1–2 queries. */
async function marketOrders(fs: Firestore, farmerId: string, authUid: string | null) {
  const sold = await fs.query(col.orders, { where: [['sellerFarmerId', 'EQUAL', farmerId]] });
  const bought = authUid ? await fs.query(col.orders, { where: [['buyerUid', 'EQUAL', authUid]] }) : [];
  const seen = new Set<string>();
  return [...sold, ...bought].filter((d) => !seen.has(d.id) && !!seen.add(d.id));
}

/** Land interests about their land (owner) or sent from their login. 1–2 queries. */
async function landInterestsOf(fs: Firestore, farmerId: string, authUid: string | null) {
  const got = await fs.query(col.landInterests, { where: [['ownerFarmerId', 'EQUAL', farmerId]] });
  const sent = authUid ? await fs.query(col.landInterests, { where: [['interestedUid', 'EQUAL', authUid]] }) : [];
  const seen = new Set<string>();
  return [...got, ...sent].filter((d) => !seen.has(d.id) && !!seen.add(d.id));
}

/**
 * PRD §6.6 erasure: deletes the farmer doc, every subcollection, home/{id}, their service requests,
 * bookings, phone/email index entries, users/{uid} and the Auth user. Returns counts for the audit line.
 */
export async function eraseFarmer(fs: Firestore, cfg: FirebaseConfig, farmerId: string, env?: Pick<Env, 'DB'>): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  const farmer = (await fs.get(path.farmer(farmerId)))?.data ?? null;
  const authUid = typeof farmer?.authUid === 'string' ? farmer.authUid : null;
  for (const name of FARMER_SUBCOLLECTIONS) {
    const ids = await fs.listIds(`${path.farmer(farmerId)}/${name}`);
    for (const id of ids) await fs.delete(`${path.farmer(farmerId)}/${name}/${id}`);
    counts[name] = ids.length;
  }
  const requests = await fs.query(col.serviceRequests, { where: [['farmerId', 'EQUAL', farmerId]], select: [] });
  for (const r of requests) await fs.delete(r.path);
  counts.serviceRequests = requests.length;
  const bookings = await fs.query(col.bookings, { where: [['farmerId', 'EQUAL', farmerId]], select: [] });
  for (const b of bookings) await fs.delete(b.path);
  counts.bookings = bookings.length;
  const projects = await fs.query(col.setupProjects, { where: [['farmerId', 'EQUAL', farmerId]], select: [] });
  for (const p of projects) await fs.delete(p.path);
  counts.setupProjects = projects.length;
  const dataRequests = await fs.query(col.dataRequests, { where: [['farmerId', 'EQUAL', farmerId]], select: [] });
  for (const d of dataRequests) await fs.delete(d.path);
  counts.dataRequests = dataRequests.length;
  // B18: listings (and their D1 catalogue rows); the contact and buyer docs of their orders. The
  // order itself stays for the other party (items, money and status; no names or phones on it).
  const listings = await fs.query(col.listings, { where: [['sellerFarmerId', 'EQUAL', farmerId]], select: [] });
  for (const l of listings) await fs.delete(l.path);
  if (env) await unmirrorListings(env, listings.map((l) => l.id));
  counts.listings = listings.length;
  const orders = await marketOrders(fs, farmerId, authUid);
  for (const o of orders) {
    await fs.delete(`${o.path}/private/contact`);
    if (o.data.buyerUid === authUid) await fs.delete(`${o.path}/private/buyer`);
  }
  counts.orderContacts = orders.length;
  // B19: land listings (and their D1 rows); interests about their land go with them; for interests
  // they sent, the private name/phone and the contact go (the owner keeps the bare request).
  const lands = await fs.query(col.landListings, { where: [['ownerFarmerId', 'EQUAL', farmerId]], select: [] });
  for (const l of lands) await fs.delete(l.path);
  if (env) await unmirrorLand(env, lands.map((l) => l.id));
  counts.landListings = lands.length;
  const interests = await landInterestsOf(fs, farmerId, authUid);
  for (const i of interests) {
    await fs.delete(`${i.path}/private/contact`);
    await fs.delete(`${i.path}/private/interested`);
    if (i.data.ownerFarmerId === farmerId) await fs.delete(i.path);
  }
  counts.landInterests = interests.length;
  if (typeof farmer?.phone === 'string') await fs.delete(path.phoneIndex(farmer.phone));
  if (authUid) {
    const emails = await fs.query(col.emailIndex, { where: [['uid', 'EQUAL', authUid]], select: [] });
    for (const e of emails) await fs.delete(e.path);
    await fs.delete(path.user(authUid));
    // A28: a partner application made from this login (ledger rows stay: money records, no personal data).
    await fs.delete(path.partner(authUid));
    await deleteAuthUser(cfg, authUid);
  }
  await fs.delete(path.home(farmerId));
  await fs.delete(path.farmer(farmerId));
  counts.farmer = farmer ? 1 : 0;
  return counts;
}
