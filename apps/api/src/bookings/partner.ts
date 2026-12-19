import { gridDisk, gridDistance, latLngToCell } from 'h3-js';
import {
  bookingOffer,
  bookingUnit,
  feeOn,
  H3_RES,
  path,
  PARTNER_NEXT,
  rateCard,
  weekOf,
  type Booking,
  type BookingOffer,
  type BookingStatusReq,
  type Partner,
  type PartnerApplyReq,
} from '@anvaddya/shared';
import { PreconditionFailed, type FsDoc } from '@anvaddya/server';
import type { PushFn } from '../jobs/alertSender';
import { OPEN_BOOKING, ON_THE_WAY, RATE_PARTNER, WORK_DONE, fill } from '../i18n/bookings';
import { BookingError, type BookingFs } from './service';
import { time } from './dispatch';

/** Centre-to-centre distance of neighbouring H3 res-7 cells (≈ edge 1.22 km × √3). */
const RES7_STEP_KM = 2.11;

/** The res-7 cells within `radiusKm` of the centre (5 km → 37 cells, 10 → 91, 20 → 331; ≤ 400). */
export function serviceCellsFor(centre: { lat: number; lng: number }, radiusKm: number): string[] {
  const k = Math.ceil(radiusKm / RES7_STEP_KM);
  return gridDisk(latLngToCell(centre.lat, centre.lng, H3_RES), k);
}

/**
 * A28 partner application (§10.2): partners/{uid}, `pending` and not available, until staff verify
 * it (C17 sets status `active`, role `partner` and the partnerId claim). An application already
 * verified is not changed here (staff edit it). 1 read + 1 write.
 */
export async function applyPartner(fs: BookingFs, uid: string, req: PartnerApplyReq, now: Date) {
  const id = uid;
  const existing = await fs.get<Partner>(path.partner(id));
  if (existing && existing.data.status !== 'pending') return { partnerId: id, status: existing.data.status, cells: existing.data.serviceCells.length };
  const serviceCells = serviceCellsFor(req.centre, req.radiusKm);
  const data: Record<string, unknown> = {
    uid,
    name: req.name,
    phone: req.phone,
    skills: req.skills,
    machines: req.machines,
    serviceCells,
    radiusKm: req.radiusKm,
    status: 'pending',
    available: false,
    jobsDone: 0,
    feesDueRs: 0,
    updatedAt: now,
    schemaVersion: 1,
    ...(req.workingHours ? { workingHours: req.workingHours } : {}),
    ...(req.upiId ? { upiId: req.upiId } : {}),
  };
  if (!existing) data.createdAt = now;
  await fs.commit([{ path: path.partner(id), data, ...(existing ? { mask: Object.keys(data) } : {}) }]);
  return { partnerId: id, status: 'pending' as const, cells: serviceCells.length };
}

/**
 * Open jobs rung to this partner, with no phone and no exact spot (rules keep the booking doc from
 * partners who were not assigned). 1 partner read + 1 query (≤ 20 bookings).
 */
export async function offersFor(fs: BookingFs, partnerId: string, now: Date): Promise<BookingOffer[]> {
  const me = await fs.get<Partner>(path.partner(partnerId));
  if (!me || me.data.status !== 'active') throw new BookingError(403, 'not_partner', 'Only a verified partner sees jobs.');
  const rows = await fs.query<Booking>('bookings', {
    where: [
      ['offeredTo', 'ARRAY_CONTAINS', partnerId],
      ['status', 'EQUAL', 'requested'],
    ],
    limit: 20,
  });
  const cells = me.data.serviceCells ?? [];
  const steps = (cell: string) => {
    let best = Infinity;
    for (const c of cells) {
      try {
        best = Math.min(best, gridDistance(cell, c));
      } catch {
        // Cells too far apart for h3 to measure: leave as far.
      }
      if (best === 0) break;
    }
    return Number.isFinite(best) ? best : 50;
  };
  return rows
    .map((d) => {
      const b = d.data;
      const ends = b.roundEndsAt ? time(b.roundEndsAt) : 0;
      return bookingOffer.parse({
        id: d.id,
        service: b.service,
        workType: b.workType,
        date: b.date,
        slot: b.slot,
        ...(b.time ? { time: b.time } : {}),
        ...(b.quantity ? { quantity: b.quantity } : {}),
        ...(b.machineType ? { machineType: b.machineType } : {}),
        ...(b.estimate ? { estimate: b.estimate } : {}),
        distanceKm: Math.round(steps(b.h3Cell) * RES7_STEP_KM * 2) / 2,
        ...(ends ? { roundEndsAt: new Date(ends).toISOString() } : {}),
      });
    })
    .filter((o) => o.date >= new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10))
    .sort((a, z) => a.date.localeCompare(z.date) || a.distanceKm - z.distanceKm);
}

/**
 * The assigned partner moves a job forward (§10.1 step 5). `done` needs the price: the fee comes
 * from the zone rate card (1 read), and the same commit writes the booking, the ledger entry
 * (ledger/bk_{id}, the fee the partner owes, §10.4) and the partner's jobsDone and feesDueRs. The
 * farmer is pushed for "on the way" and "done". Preconditions make a double tap safe.
 */
export async function moveBooking(fs: BookingFs, push: PushFn, bookingId: string, partnerId: string, req: BookingStatusReq, now: Date) {
  const doc = (await fs.get<Booking>(path.booking(bookingId))) as FsDoc<Booking> | null;
  if (!doc) throw new BookingError(404, 'not_found', 'No such booking.');
  const b = doc.data;
  if (b.partnerId !== partnerId) throw new BookingError(403, 'not_yours', 'This job is not yours.');
  if (!(PARTNER_NEXT[b.status] ?? []).includes(req.status)) throw new BookingError(409, 'not_next', 'That step is not next.');
  const pre = (d: FsDoc<unknown>) => (d.updateTime ? { updateTime: d.updateTime } : { mustExist: true });
  const writes: Parameters<BookingFs['commit']>[0] = [];
  const patch: Record<string, unknown> = { status: req.status, updatedAt: now };
  if (req.status === 'done') {
    if (req.priceRs === undefined) throw new BookingError(400, 'price_needed', 'Enter the price for the work.');
    const unit = bookingUnit(b);
    const card = b.zoneId ? await fs.get(path.rateCard(b.zoneId, b.service, unit)) : null;
    const parsed = card ? rateCard.safeParse(card.data) : null;
    const feeRs = feeOn(req.priceRs, parsed?.success ? parsed.data.fee : null);
    patch.priceRs = req.priceRs;
    patch.feeRs = feeRs;
    const me = await fs.get<Partner>(path.partner(partnerId));
    if (!me) throw new BookingError(403, 'not_partner', 'Only a verified partner can do this.');
    writes.push({
      path: path.ledgerEntry(`bk_${bookingId}`),
      data: { partyKind: 'partner', partyId: partnerId, source: 'booking', sourceId: bookingId, grossRs: req.priceRs, feeRs, status: 'due', weekOf: weekOf(now), createdAt: now, updatedAt: now, schemaVersion: 1 },
    });
    writes.push({
      path: me.path,
      data: { jobsDone: (me.data.jobsDone ?? 0) + 1, feesDueRs: (me.data.feesDueRs ?? 0) + feeRs, updatedAt: now },
      mask: ['jobsDone', 'feesDueRs', 'updatedAt'],
      ...pre(me),
    });
  }
  writes.unshift({ path: doc.path, data: patch, mask: Object.keys(patch), ...pre(doc) });
  try {
    await fs.commit(writes);
  } catch (e) {
    if (e instanceof PreconditionFailed) throw new BookingError(409, 'changed', 'This job just changed. Try again.');
    throw e;
  }
  if (req.status === 'on_the_way' || req.status === 'done') {
    const name = (b.partnerName ?? '').split(' ')[0] ?? '';
    const users = await fs.query<{ fcmTokens?: string[] }>('users', { where: [['farmerId', 'EQUAL', b.farmerId]], limit: 3 });
    const tokens = [...new Set(users.flatMap((u) => u.data.fcmTokens ?? []))].slice(-3);
    const title = req.status === 'on_the_way' ? fill(ON_THE_WAY.hi, { name }) : WORK_DONE.hi;
    const body = req.status === 'done' ? fill(RATE_PARTNER.hi, { name }) : OPEN_BOOKING.hi;
    for (const token of tokens) await push({ token, title, body, data: { kind: 'booking', bookingId, status: req.status } }).catch(() => false);
  }
  return { id: bookingId, status: req.status, ...(patch.feeRs !== undefined ? { priceRs: req.priceRs, feeRs: patch.feeRs as number } : {}) };
}
