import { booking as bookingSchema, path, type Booking, type Partner } from '@anvaddya/shared';
import { PreconditionFailed, type Firestore, type FsDoc } from '@anvaddya/server';
import type { PushFn } from '../jobs/alertSender';
import { JOB_BODY, NEW_JOB, SERVICE_NAME, TEAM_ARRANGING, TEAM_ARRANGING_BODY, fill } from '../i18n/bookings';
import { DISPATCH, nextStep, pickPartners, roundEnd } from './dispatch';

/** What the booking code needs from Firestore (tests pass a fake). */
export type BookingFs = Pick<Firestore, 'get' | 'query' | 'getMany' | 'commit'>;

/** Counts subrequests (each Firestore call and push) so a run stays inside its budget. */
export class Budget {
  used = 0;
  constructor(readonly max: number) {}
  left() {
    return this.max - this.used;
  }
  take(n = 1): boolean {
    if (this.used + n > this.max) return false;
    this.used += n;
    return true;
  }
}

type PartnerRow = FsDoc<Pick<Partner, 'status' | 'available' | 'skills' | 'machines' | 'serviceCells' | 'uid' | 'name' | 'phone' | 'upiId'> & { rating?: { avg: number; count: number }; jobsDone?: number }>;

/** Verified, available partners with this skill: 1 query (equality + array-contains: no composite index). */
export async function partnersFor(fs: BookingFs, service: Booking['service']): Promise<PartnerRow[]> {
  return fs.query('partners', {
    where: [
      ['status', 'EQUAL', 'active'],
      ['available', 'EQUAL', true],
      ['skills', 'ARRAY_CONTAINS', service],
    ],
    limit: 200,
  });
}

/** Push tokens of these partner logins: 1 batchGet of users/{uid}. */
async function tokensOf(fs: BookingFs, uids: string[]): Promise<string[]> {
  if (!uids.length) return [];
  const users = await fs.getMany<{ fcmTokens?: string[] }>(uids.map((u) => `users/${u}`));
  return [...new Set(users.flatMap((u) => (u.data.fcmTokens ?? []).slice(-3)))];
}

export interface RingResult {
  bookingId: string;
  action: 'rang' | 'dispatched' | 'waited' | 'skipped';
  round?: number;
  offered?: string[];
  pushes?: number;
}

/**
 * Rings one round (or sends the booking to dispatch). Writes 1 booking update; pushes within the
 * budget. `partners` may be passed in when the caller already loaded them for this service.
 */
export async function advanceBooking(
  fs: BookingFs,
  push: PushFn,
  doc: FsDoc<Booking>,
  now: Date,
  budget: Budget,
  partners?: PartnerRow[],
): Promise<RingResult> {
  const b = doc.data;
  const step = nextStep(b, now);
  if (step === 'wait') return { bookingId: doc.id, action: 'waited' };
  const masks = (data: Record<string, unknown>) => ({ path: doc.path, data, mask: Object.keys(data), ...(doc.updateTime ? { updateTime: doc.updateTime } : {}) });

  if (step === 'dispatch') {
    if (!budget.take(1)) return { bookingId: doc.id, action: 'skipped' };
    // The precondition keeps an accept that raced this run from being overwritten.
    await fs.commit([masks({ status: 'dispatch', updatedAt: now })]);
    let pushes = 0;
    if (budget.take(1)) {
      const users = await fs.query<{ fcmTokens?: string[] }>('users', { where: [['farmerId', 'EQUAL', b.farmerId]], limit: 3 });
      for (const token of [...new Set(users.flatMap((u) => u.data.fcmTokens ?? []))].slice(-3)) {
        if (!budget.take(1)) break;
        if (await push({ token, title: TEAM_ARRANGING.hi, body: TEAM_ARRANGING_BODY.hi, data: { kind: 'booking', bookingId: doc.id, status: 'dispatch' } })) pushes++;
      }
    }
    return { bookingId: doc.id, action: 'dispatched', pushes };
  }

  // ring: round 0 the first time, then one wider each time a round ends.
  const round = b.roundEndsAt ? b.broadcastRound + 1 : 0;
  if (!partners) {
    if (!budget.take(1)) return { bookingId: doc.id, action: 'skipped' };
    partners = await partnersFor(fs, b.service);
  }
  if (!budget.take(1)) return { bookingId: doc.id, action: 'skipped' };
  const offered = pickPartners(b, partners, round);
  await fs.commit([
    masks({ broadcastRound: round, roundEndsAt: roundEnd(now), offeredTo: [...b.offeredTo, ...offered].slice(-100), updatedAt: now }),
  ]);
  let pushes = 0;
  const uids = partners.filter((p) => offered.includes(p.id) && p.data.uid).map((p) => p.data.uid!);
  if (uids.length && budget.take(1)) {
    const service = SERVICE_NAME[b.service].hi;
    for (const token of await tokensOf(fs, uids)) {
      if (!budget.take(1)) break;
      const ok = await push({
        token,
        title: fill(NEW_JOB.hi, { service }),
        body: fill(JOB_BODY.hi, { work: b.workType, date: b.date }),
        data: { kind: 'job_offer', bookingId: doc.id },
        // The ringing channel the partner app creates (A28).
        channelId: 'jobs',
      });
      if (ok) pushes++;
    }
  }
  return { bookingId: doc.id, action: 'rang', round, offered, pushes };
}

export class BookingError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * A partner accepts: first one wins. Reads the booking, checks it is still `requested` and the
 * partner was rung, then writes `assigned` with an `updateTime` precondition: if two partners accept
 * at once, the second write fails and that partner is told it is taken.
 */
export async function acceptBooking(fs: BookingFs, bookingId: string, uid: string, now: Date): Promise<{ status: 'assigned'; partnerId: string }> {
  const [me] = await fs.query<PartnerRow['data']>('partners', { where: [['uid', 'EQUAL', uid]], limit: 1 });
  if (!me || me.data.status !== 'active') throw new BookingError(403, 'not_partner', 'Only a verified partner can accept.');
  const doc = await fs.get<Booking>(path.booking(bookingId));
  if (!doc) throw new BookingError(404, 'not_found', 'No such booking.');
  const b = bookingSchema.partial().safeParse(doc.data);
  if (!b.success) throw new BookingError(409, 'invalid', 'This booking cannot be accepted.');
  if (doc.data.status !== 'requested') throw new BookingError(409, 'taken', 'Someone else took this job.');
  if (!(doc.data.offeredTo ?? []).includes(me.id)) throw new BookingError(403, 'not_offered', 'This job was not offered to you.');
  try {
    await fs.commit([
      {
        path: doc.path,
        // A30: the partner's UPI ID goes on the booking so the farmer can pay them by UPI.
        data: { status: 'assigned', partnerId: me.id, partnerName: me.data.name.split(' ')[0]!, partnerPhone: me.data.phone, ...(me.data.upiId ? { partnerUpi: me.data.upiId } : {}), updatedAt: now },
        mask: ['status', 'partnerId', 'partnerName', 'partnerPhone', ...(me.data.upiId ? ['partnerUpi'] : []), 'updatedAt'],
        ...(doc.updateTime ? { updateTime: doc.updateTime } : { mustExist: true }),
      },
    ]);
  } catch (e) {
    if (e instanceof PreconditionFailed) throw new BookingError(409, 'taken', 'Someone else took this job.');
    throw e;
  }
  return { status: 'assigned', partnerId: me.id };
}

export { DISPATCH };
