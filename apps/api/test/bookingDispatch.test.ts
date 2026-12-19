import { describe, expect, it } from 'vitest';
import { gridDisk, latLngToCell } from 'h3-js';
import type { Booking } from '@anvaddya/shared';
import { DISPATCH, nextStep, pickPartners, ringCells } from '../src/bookings/dispatch';
import { runBookingDispatch } from '../src/jobs/bookingDispatch';
import type { BookingFs } from '../src/bookings/service';
import type { Env } from '../src/env';

const HOME = latLngToCell(25.76, 84.15, 7);
const ringAt = (k: number) => gridDisk(HOME, k).find((c) => !gridDisk(HOME, k - 1).includes(c))!;
type PartnerFixture = { id: string; path: string; data: Parameters<typeof pickPartners>[1][number]['data'] & Record<string, unknown> };
const partner = (id: string, cell: string, over: Record<string, unknown> = {}): PartnerFixture => ({
  id,
  path: `partners/${id}`,
  data: { status: 'active', available: true, skills: ['labour'], machines: [], serviceCells: [cell], uid: `u-${id}`, name: `${id} Kumar`, phone: '+919800000000', ...over } as PartnerFixture['data'],
});
const booking = (over: Partial<Booking> = {}) =>
  ({ farmerId: 'f1', service: 'labour', h3Cell: HOME, workType: 'weeding', date: '2026-12-20', status: 'requested', broadcastRound: 0, offeredTo: [], ...over }) as Booking;

describe('B17 who gets rung', () => {
  const partners = [
    partner('near', HOME),
    partner('ring2', ringAt(2)),
    partner('ring4', ringAt(4)),
    partner('off', HOME, { available: false }),
    partner('pending', HOME, { status: 'pending' }),
    partner('tractor', HOME, { skills: ['equipment'], machines: ['tractor'] }),
    partner('far', latLngToCell(28.6, 77.2, 7)),
  ];
  it('only available, verified partners with the skill in the ring; the ring widens each round', () => {
    expect(pickPartners(booking(), partners, 0)).toEqual(['near']);
    expect(pickPartners(booking(), partners, 2)).toEqual(['near', 'ring2']);
    expect(pickPartners(booking({ offeredTo: ['near'] }), partners, 3)).toEqual(['ring2', 'ring4']);
    expect(ringCells(HOME, 0).size).toBe(1);
    expect(ringCells(HOME, 3).size).toBe(61);
  });
  it('equipment needs the machine; best rated first; at most perRound', () => {
    expect(pickPartners(booking({ service: 'equipment', machineType: 'tractor' }), partners, 0)).toEqual(['tractor']);
    expect(pickPartners(booking({ service: 'equipment', machineType: 'rotavator' }), partners, 0)).toEqual([]);
    const many = Array.from({ length: 15 }, (_, i) => partner(`p${String(i).padStart(2, '0')}`, HOME, { rating: { avg: i % 5, count: 3 } }));
    const picked = pickPartners(booking(), many, 0);
    expect(picked).toHaveLength(DISPATCH.perRound);
    expect(picked[0]).toBe('p04');
  });
  it('steps: ring at once if never rung, wait during a round, widen after it, dispatch after the last', () => {
    const now = new Date('2026-12-19T10:00:00Z');
    expect(nextStep(booking(), now)).toBe('ring');
    expect(nextStep(booking({ roundEndsAt: new Date('2026-12-19T10:05:00Z') }), now)).toBe('wait');
    expect(nextStep(booking({ roundEndsAt: new Date('2026-12-19T09:59:00Z'), broadcastRound: 1 }), now)).toBe('ring');
    expect(nextStep(booking({ roundEndsAt: new Date('2026-12-19T09:59:00Z'), broadcastRound: 3 }), now)).toBe('dispatch');
    expect(nextStep(booking({ status: 'assigned' }), now)).toBe('wait');
  });
});

/** A fake Firestore that counts every call (each is one subrequest in the Worker). */
function fakeFs(docs: Record<string, Record<string, unknown>>) {
  const calls: string[] = [];
  const commits: { path: string; data: Record<string, unknown> }[] = [];
  const fs: BookingFs = {
    get: (async (p: string) => (calls.push('get'), docs[p] ? { id: p.split('/').pop()!, path: p, data: docs[p] } : null)) as BookingFs['get'],
    getMany: (async (paths: string[]) => (calls.push('getMany'), paths.filter((p) => docs[p]).map((p) => ({ id: p.split('/').pop()!, path: p, data: docs[p]! })))) as BookingFs['getMany'],
    query: (async (col: string, opts: { where?: [string, string, unknown][] }) => {
      calls.push(`query:${col}`);
      return Object.entries(docs)
        .filter(([p]) => p.startsWith(`${col}/`) && p.split('/').length === 2)
        .filter(([, d]) =>
          (opts.where ?? []).every(([f, op, v]) => (op === 'ARRAY_CONTAINS' ? ((d[f] as unknown[]) ?? []).includes(v) : d[f] === v)),
        )
        .map(([p, d]) => ({ id: p.split('/')[1]!, path: p, data: d }));
    }) as BookingFs['query'],
    commit: (async (writes: { path: string; data: Record<string, unknown> }[]) => {
      calls.push('commit');
      for (const w of writes) {
        commits.push(w);
        docs[w.path] = { ...docs[w.path], ...w.data };
      }
    }) as BookingFs['commit'],
  };
  return { fs, calls, commits, docs };
}

describe('B17 dispatcher (cron)', () => {
  const env = {} as Env;
  const now = new Date('2026-12-19T10:00:00Z');
  const ended = new Date('2026-12-19T09:50:00Z');

  it('widens the ring after a round with no accept, rings the new partners, then falls back to dispatch', async () => {
    const pushes: { token: string; channelId?: string }[] = [];
    const push = async (m: { token: string; channelId?: string }) => (pushes.push(m), true);
    const { fs, docs } = fakeFs({
      'bookings/b1': { ...booking({ offeredTo: ['near'], broadcastRound: 0 }), roundEndsAt: ended },
      'partners/near': partner('near', HOME).data,
      'partners/ring2': partner('ring2', ringAt(1)).data,
      'users/u-ring2': { fcmTokens: ['tok-ring2'] },
      'users/farmer': { farmerId: 'f1', fcmTokens: ['tok-farmer'] },
    });
    const r1 = await runBookingDispatch(env, { fs, push, now });
    expect(r1.results).toEqual([{ bookingId: 'b1', action: 'rang', round: 1, offered: ['ring2'], pushes: 1 }]);
    expect(docs['bookings/b1']).toMatchObject({ broadcastRound: 1, offeredTo: ['near', 'ring2'] });
    expect(pushes).toEqual([expect.objectContaining({ token: 'tok-ring2', channelId: 'jobs' })]);
    // Inside the new round: nothing happens.
    expect((await runBookingDispatch(env, { fs, push, now: new Date('2026-12-19T10:05:00Z') })).results).toEqual([]);
    // Last round ended: the team takes over and the farmer is told.
    docs['bookings/b1'] = { ...docs['bookings/b1'], broadcastRound: 3, roundEndsAt: ended };
    const r3 = await runBookingDispatch(env, { fs, push, now });
    expect(r3.results).toEqual([{ bookingId: 'b1', action: 'dispatched', pushes: 1 }]);
    expect(docs['bookings/b1']!.status).toBe('dispatch');
    expect(pushes.at(-1)).toMatchObject({ token: 'tok-farmer' });
  });

  it('never goes past its subrequest budget, however many bookings and tokens wait', async () => {
    const docs: Record<string, Record<string, unknown>> = {};
    for (let i = 0; i < 30; i++) docs[`bookings/b${i}`] = { ...booking({ service: i % 2 ? 'labour' : 'drone' }) };
    for (let i = 0; i < 40; i++) {
      docs[`partners/p${i}`] = partner(`p${i}`, HOME, { skills: ['labour', 'drone'] }).data;
      docs[`users/u-p${i}`] = { fcmTokens: ['a', 'b', 'c'].map((x) => `${x}${i}`) };
    }
    const { fs, calls } = fakeFs(docs);
    let pushes = 0;
    const r = await runBookingDispatch(env, { fs, push: async () => (pushes++, true), now });
    const subrequests = calls.length + pushes;
    expect(subrequests).toBe(r.subrequests);
    expect(subrequests).toBeLessThanOrEqual(DISPATCH.budget);
    // Shared with weatherScan's worst case (~31) the run stays under 50.
    expect(subrequests + 31).toBeLessThanOrEqual(50);
    expect(r.results.filter((x) => x.action === 'rang').length).toBeGreaterThan(0);
  });
});
