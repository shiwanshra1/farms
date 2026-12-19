import { describe, expect, it } from 'vitest';
import { buildDataRequest, dueFor, dueState } from '../src/features/privacyOps/privacyOps';
import { canOpenPage, findLaterNavItem, PHASE1_NAV_ITEMS } from '../src/lib/navigation';

describe('K2 C23 privacy operations', () => {
  it('due in N days, or N days late', () => {
    expect(dueState('2026-12-26', '2026-12-19')).toEqual({ late: false, days: 7 });
    expect(dueState('2026-12-19', '2026-12-19')).toEqual({ late: false, days: 0 });
    expect(dueState('2026-12-16', '2026-12-19')).toEqual({ late: true, days: 3 });
  });
  it('a logged request: open, due in 90 days, ids only; a bad farmer id is refused', () => {
    expect(dueFor('2026-12-19')).toBe('2027-03-19');
    expect(buildDataRequest(' frm_1 ', 'grievance', '2026-12-19', 1)).toEqual({ farmerId: 'frm_1', type: 'grievance', dueAt: '2027-03-19', status: 'open', schemaVersion: 1 });
    expect(buildDataRequest('frm 1; drop', 'access', '2026-12-19', 1)).toBeNull();
    expect(buildDataRequest('', 'access', '2026-12-19', 1)).toBeNull();
  });
});

describe('K2 role guard', () => {
  it('zone managers open privacy operations but not the audit log; admins open both', () => {
    expect(canOpenPage('zone_manager', 'privacy')).toBe(true);
    expect(canOpenPage('zone_manager', 'audit')).toBe(false);
    expect(canOpenPage('admin', 'audit')).toBe(true);
    expect(canOpenPage('zone_manager', 'ml')).toBe(true);
  });
  it('C23 and C25 are live pages; privacy operations left Coming soon', () => {
    expect(PHASE1_NAV_ITEMS.filter((i) => ['C23', 'C25'].includes(i.screenId)).map((i) => i.href)).toEqual(['/privacy', '/audit']);
    expect(findLaterNavItem('privacy-operations')).toBeUndefined();
  });
});
