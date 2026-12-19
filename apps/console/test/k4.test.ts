import { describe, expect, it } from 'vitest';
import { groupOf, openCounts } from '../src/features/requests/filter';
import { dueBySeller, isStuck, ORDER_FILTERS } from '../src/features/marketOps/marketOps';
import { farmerIdsToCall, liveEvents, needsCall, type CallEvent } from '../src/features/callList/callList';
import { LATER_NAV_ITEMS, PHASE1_NAV_ITEMS, canOpenPage } from '../src/lib/navigation';
import { consoleEn as en } from '../src/i18n/en';
import { consoleHi as hi } from '../src/i18n/hi';

describe('K4 support inbox, desks, marketplace, call list', () => {
  it('routes Contact us to support, scheme and insurance help to their desks', () => {
    expect(groupOf('contact')).toBe('support');
    expect(groupOf('other')).toBe('support');
    expect(groupOf('scheme_help')).toBe('schemes');
    expect(groupOf('insurance_help')).toBe('insurance');
    expect(groupOf('drone')).toBe('services');
    expect(groupOf('land_sell')).toBe('land');
    const r = (type: 'contact' | 'scheme_help', status: 'sent' | 'done') => ({ id: type + status, type, status }) as never;
    expect(openCounts([r('contact', 'sent'), r('scheme_help', 'sent'), r('contact', 'done')])).toMatchObject({ all: 2, support: 1, schemes: 1 });
  });

  it('flags stuck orders and totals fees due per seller', () => {
    const now = new Date('2026-12-19T10:00:00Z');
    expect(isStuck({ status: 'team' }, now)).toBe(true);
    expect(isStuck({ status: 'placed', roundEndsAt: '2026-12-19T09:00:00Z' }, now)).toBe(true);
    expect(isStuck({ status: 'placed', roundEndsAt: '2026-12-19T11:00:00Z' }, now)).toBe(false);
    expect(isStuck({ status: 'accepted', roundEndsAt: '2026-12-19T09:00:00Z' }, now)).toBe(false);
    expect(ORDER_FILTERS[0]).toBe('placed');
    const l = (partyId: string, feeRs: number, status: 'due' | 'paid') => ({ id: partyId + feeRs, partyKind: 'seller' as const, partyId, source: 'order' as const, sourceId: 'o', grossRs: 1000, feeRs, status, weekOf: '2026-12-14' });
    expect(dueBySeller([l('a', 20, 'due'), l('b', 50, 'due'), l('a', 40, 'due'), l('b', 99, 'paid')])).toEqual([
      { partyId: 'a', partyKind: 'seller', feeRs: 60, count: 2 },
      { partyId: 'b', partyKind: 'seller', feeRs: 50, count: 1 },
    ]);
  });

  it('call list: live alerts only, each farmer once, only those without a login and with a phone', () => {
    const e = (id: string, status: CallEvent['status'], to: string, severity: 1 | 2 | 3, ids: string[]): CallEvent => ({ id, threat: 'frost', from: '2026-12-18', to, severity, affectedFarmerIds: ids, status });
    const live = liveEvents([e('a', 'sent', '2026-12-20', 1, ['f1', 'f2']), e('b', 'approved', '2026-12-21', 3, ['f2', 'f3']), e('c', 'sent', '2026-12-18', 3, ['f4']), e('d', 'false_alarm', '2026-12-25', 3, ['f5'])], '2026-12-19');
    expect(live.map((x) => x.id)).toEqual(['b', 'a']);
    expect(farmerIdsToCall(live, 3)).toEqual([
      { farmerId: 'f2', eventId: 'b' },
      { farmerId: 'f3', eventId: 'b' },
      { farmerId: 'f1', eventId: 'a' },
    ]);
    expect(needsCall({ id: 'f', name: 'Sita', phone: '+919800000001' })).toBe(true);
    expect(needsCall({ id: 'f', name: 'Sita', phone: '+919800000001', authUid: 'u' })).toBe(false);
    expect(needsCall({ id: 'f', name: 'Sita' })).toBe(false);
  });

  it('nav: the new pages are live for both roles and gone from Coming soon; strings in en and hi', () => {
    for (const id of ['support', 'callList', 'marketplace', 'schemesDesk', 'insuranceDesk']) {
      expect(PHASE1_NAV_ITEMS.some((i) => i.id === id)).toBe(true);
      expect(canOpenPage('zone_manager', id)).toBe(true);
    }
    expect(LATER_NAV_ITEMS.map((i) => i.slug)).not.toEqual(expect.arrayContaining(['support-inbox']));
    expect(LATER_NAV_ITEMS.some((i) => ['schemes-desk', 'insurance-desk'].includes(i.slug))).toBe(false);
    for (const pack of [en, hi] as const) {
      expect(pack.marketOps.status.team).toBeTruthy();
      expect(pack.callList.threat.frost).toBeTruthy();
      expect(pack.requests.groupSupport).toBeTruthy();
      expect(pack.nav.callList).toBeTruthy();
    }
  });
});
