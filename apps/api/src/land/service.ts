import { cellToLatLng, latLngToCell } from 'h3-js';
import { path, SCHEMA_VERSION, type LandInterest, type LandInterestReq, type LandListing, type LandPublic, type LandVerifyReq } from '@anvaddya/shared';
import { PreconditionFailed, type Firestore } from '@anvaddya/server';
import type { Env } from '../env';
import type { PushFn } from '../jobs/alertSender';
import { CONTENT_BUNDLE_KEY } from '../content/bundle';
import { recordD1Writes, rowsWritten } from '../lib/d1Budget';
import { PlacesStore } from '../places/store';
import { LAND_ACCEPTED, LAND_ACCEPTED_BODY, LAND_INTEREST, LAND_INTEREST_BODY } from '../i18n/land';
import { locateIn, round3 } from '../places/geo';

export type LandFs = Pick<Firestore, 'get' | 'getMany' | 'query' | 'commit'>;
export type LandEnv = Pick<Env, 'DB' | 'KV'>;

export class LandError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const rid = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`;

/**
 * Where the public pin goes (§11.2): the village's map point from the places data, else the centre
 * of the listing's res-7 H3 cell (~5 km²), rounded. Never the field. KV: the district's geo text
 * (and the bundle, to map a content district id to its LGD code); only at verification.
 */
export async function villagePin(env: Pick<Env, 'KV'>, l: Pick<LandListing, 'villageId' | 'districtId' | 'centroid'>): Promise<{ lat: number; lng: number }> {
  try {
    let lgd = /^\d+$/.test(l.districtId) ? l.districtId : null;
    if (!lgd && l.villageId) {
      const raw = await env.KV.get(CONTENT_BUNDLE_KEY);
      const d = raw ? (JSON.parse(raw) as { districts?: { id: string; lgdCode?: string }[] }).districts?.find((x) => x.id === l.districtId) : undefined;
      lgd = d?.lgdCode ?? null;
    }
    if (lgd && l.villageId) {
      const text = await new PlacesStore(env.KV).geo(lgd);
      const at = text ? locateIn(text, 'village', l.villageId) : null;
      if (at && !at.approx) return { lat: round3(at.lat), lng: round3(at.lng) };
    }
  } catch {
    // Places or bundle missing: the cell centre below.
  }
  const [lat, lng] = cellToLatLng(latLngToCell(l.centroid.lat, l.centroid.lng, 7));
  return { lat: round3(lat), lng: round3(lng) };
}

type Row = {
  id: string;
  kind: LandPublic['kind'];
  area_acres: number;
  price_rs: number;
  price_unit: LandPublic['priceUnit'];
  lease_years: number | null;
  water: string;
  road: number | null;
  soil: string | null;
  village: string;
  district_id: string;
  state_id: string;
  pin_lat: number;
  pin_lng: number;
};

export async function mirrorLand(env: Pick<Env, 'DB'>, id: string, l: LandListing, pin: { lat: number; lng: number }, now = new Date()): Promise<void> {
  const r = await env.DB.prepare(
    `INSERT INTO land_listings (id, kind, area_acres, price_rs, price_unit, lease_years, water, road, soil, village, district_id, state_id, pin_lat, pin_lng, verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET price_rs = excluded.price_rs, pin_lat = excluded.pin_lat, pin_lng = excluded.pin_lng, verified_at = excluded.verified_at`,
  )
    .bind(id, l.kind, l.areaAcres, l.priceRs, l.priceUnit, l.leaseYears ?? null, l.waterSources.join(','), l.roadAccess === undefined ? null : l.roadAccess ? 1 : 0, l.soilType ?? null, l.villageName, l.districtId, l.stateId, pin.lat, pin.lng, now.toISOString())
    .run();
  await recordD1Writes(env as Env, rowsWritten(r as never));
}

export async function unmirrorLand(env: Pick<Env, 'DB'>, ids: string[]): Promise<void> {
  for (const id of ids) await env.DB.prepare('DELETE FROM land_listings WHERE id = ?').bind(id).run();
}

/** Verified land in a district (D1 only, 0 Firestore reads), public fields. */
export async function listLand(env: Pick<Env, 'DB'>, districtId: string, kind?: LandPublic['kind']): Promise<LandPublic[]> {
  const res = await env.DB.prepare(
    `SELECT id, kind, area_acres, price_rs, price_unit, lease_years, water, road, soil, village, district_id, state_id, pin_lat, pin_lng
     FROM land_listings WHERE district_id = ?${kind ? ' AND kind = ?' : ''} ORDER BY verified_at DESC LIMIT 100`,
  )
    .bind(...(kind ? [districtId, kind] : [districtId]))
    .all<Row>();
  return (res.results ?? []).map((r) => ({
    id: r.id,
    kind: r.kind,
    areaAcres: r.area_acres,
    priceRs: r.price_rs,
    priceUnit: r.price_unit,
    ...(r.lease_years ? { leaseYears: r.lease_years } : {}),
    waterSources: (r.water ? r.water.split(',') : []) as LandPublic['waterSources'],
    ...(r.road === null ? {} : { roadAccess: r.road === 1 }),
    ...(r.soil ? { soilType: r.soil as NonNullable<LandPublic['soilType']> } : {}),
    villageName: r.village,
    districtId: r.district_id,
    stateId: r.state_id,
    pin: { lat: r.pin_lat, lng: r.pin_lng },
    verified: true as const,
  }));
}

/** Staff set Verified (goes public) or Rejected after checking the land record (§11.1 step 4). */
export async function verifyLand(fs: LandFs, env: LandEnv, id: string, staffUid: string, req: LandVerifyReq, now = new Date()): Promise<{ status: LandListing['status'] }> {
  const doc = await fs.get<LandListing>(path.landListing(id));
  if (!doc) throw new LandError(404, 'not_found', 'No such listing.');
  if (doc.data.status !== 'pending_verification' && doc.data.status !== 'verified') throw new LandError(409, 'closed', 'This listing is withdrawn or closed.');
  const data = { status: req.status, verifiedBy: staffUid, ...(req.note ? { verifyNote: req.note } : {}), updatedAt: now };
  await fs.commit([{ path: doc.path, data, mask: Object.keys(data), ...(doc.updateTime ? { updateTime: doc.updateTime } : { mustExist: true }) }]);
  if (req.status === 'verified') await mirrorLand(env, id, { ...doc.data, status: 'verified' }, await villagePin(env, doc.data), now);
  else await unmirrorLand(env, [id]);
  return { status: req.status };
}

/** The owner withdraws (leaves the public list at once). */
export async function withdrawLand(fs: LandFs, env: LandEnv, farmerId: string, id: string, now = new Date()): Promise<{ status: 'withdrawn' }> {
  const doc = await fs.get<LandListing>(path.landListing(id));
  if (!doc) throw new LandError(404, 'not_found', 'No such listing.');
  if (doc.data.ownerFarmerId !== farmerId) throw new LandError(403, 'forbidden', 'This is not your listing.');
  await fs.commit([{ path: doc.path, data: { status: 'withdrawn', updatedAt: now }, mask: ['status', 'updatedAt'], mustExist: true }]);
  await unmirrorLand(env, [id]);
  return { status: 'withdrawn' };
}

async function tokensOf(fs: LandFs, where: { farmerId: string } | { uid: string }): Promise<string[]> {
  if ('uid' in where) return ((await fs.get<{ fcmTokens?: string[] }>(`users/${where.uid}`))?.data.fcmTokens ?? []).slice(-3);
  const users = await fs.query<{ fcmTokens?: string[] }>('users', { where: [['farmerId', 'EQUAL', where.farmerId]], limit: 3 });
  return users.flatMap((u) => (u.data.fcmTokens ?? []).slice(-3)).slice(0, 5);
}
const pushAll = async (push: PushFn, tokens: string[], msg: { title: string; body: string; data: Record<string, string> }) => {
  for (const token of tokens) await push({ token, ...msg }).catch(() => false);
};

/** "I'm interested" (§11.2): the interest + a Worker-only doc with the name and phone; the owner is told. */
export async function createInterest(fs: LandFs, push: PushFn, user: { uid: string; farmerId?: string }, listingId: string, req: LandInterestReq, now = new Date()): Promise<{ id: string; status: 'sent' }> {
  const l = await fs.get<LandListing>(path.landListing(listingId));
  if (!l || l.data.status !== 'verified') throw new LandError(404, 'not_found', 'This land is not on offer.');
  if (user.farmerId && l.data.ownerFarmerId === user.farmerId) throw new LandError(400, 'own_listing', 'This is your own land.');
  const open = await fs.query<LandInterest>('landInterests', { where: [['listingId', 'EQUAL', listingId], ['interestedUid', 'EQUAL', user.uid]], limit: 5 });
  if (open.some((d) => d.data.status === 'sent' || d.data.status === 'accepted')) throw new LandError(409, 'already', 'You have already asked about this land.');
  const id = rid('li');
  const interest: LandInterest = { listingId, ownerFarmerId: l.data.ownerFarmerId, interestedUid: user.uid, kind: req.kind, ...(req.message ? { message: req.message } : {}), status: 'sent', createdAt: now, updatedAt: now, schemaVersion: SCHEMA_VERSION };
  await fs.commit([
    { path: path.landInterest(id), data: interest },
    { path: `${path.landInterest(id)}/private/interested`, data: { name: req.name, phone: req.phone, createdAt: now, updatedAt: now, schemaVersion: SCHEMA_VERSION } },
  ]);
  await pushAll(push, await tokensOf(fs, { farmerId: l.data.ownerFarmerId }).catch(() => []), { title: LAND_INTEREST.hi, body: LAND_INTEREST_BODY.hi, data: { kind: 'land_interest', interestId: id } });
  return { id, status: 'sent' };
}

/** The owner answers. Accept writes the contact (names, phones, exact boundary) for this interest only. */
export async function answerInterest(fs: LandFs, push: PushFn, farmerId: string, interestId: string, accept: boolean, now = new Date()): Promise<{ status: 'accepted' | 'declined' }> {
  const doc = await fs.get<LandInterest>(path.landInterest(interestId));
  if (!doc) throw new LandError(404, 'not_found', 'No such request.');
  if (doc.data.ownerFarmerId !== farmerId) throw new LandError(403, 'forbidden', 'This request is not for your land.');
  if (doc.data.status !== 'sent') throw new LandError(409, 'answered', 'You have already answered.');
  const status = accept ? 'accepted' : 'declined';
  const writes: Parameters<Firestore['commit']>[0] = [{ path: doc.path, data: { status, updatedAt: now }, mask: ['status', 'updatedAt'], ...(doc.updateTime ? { updateTime: doc.updateTime } : { mustExist: true }) }];
  if (accept) {
    const [farmer, listing, interested] = await Promise.all([
      fs.get<{ name?: string; phone?: string }>(path.farmer(farmerId)),
      fs.get<LandListing>(path.landListing(doc.data.listingId)),
      fs.get<{ name: string; phone: string }>(`${doc.path}/private/interested`),
    ]);
    if (!farmer?.data.phone) throw new LandError(400, 'no_phone', 'Add your phone number in your profile first.');
    if (!listing || !interested) throw new LandError(409, 'invalid', 'This request cannot be accepted.');
    const first = (s: unknown) => String(s ?? '').trim().split(/\s+/)[0]!.slice(0, 80) || '—';
    writes.push({
      path: `${doc.path}/private/contact`,
      data: { ownerName: first(farmer.data.name), ownerPhone: farmer.data.phone, interestedName: first(interested.data.name), interestedPhone: interested.data.phone, boundary: listing.data.boundary, createdAt: now, updatedAt: now, schemaVersion: SCHEMA_VERSION },
    });
  }
  try {
    await fs.commit(writes);
  } catch (e) {
    if (e instanceof PreconditionFailed) throw new LandError(409, 'answered', 'You have already answered.');
    throw e;
  }
  if (accept) await pushAll(push, await tokensOf(fs, { uid: doc.data.interestedUid }).catch(() => []), { title: LAND_ACCEPTED.hi, body: LAND_ACCEPTED_BODY.hi, data: { kind: 'land_interest', interestId } });
  return { status };
}
