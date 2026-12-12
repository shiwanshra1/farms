import { describe, expect, it } from 'vitest';
import { consoleEn } from '../src/i18n/en';
import { consoleHi } from '../src/i18n/hi';
import { evaluateConsoleAccess } from '../src/lib/auth';
import { LATER_NAV_ITEMS, PHASE1_NAV_ITEMS, findLaterNavItem } from '../src/lib/navigation';

const staffUser = { uid: 'u1', email: 'staff@anvaddya.in', displayName: 'Staff User' };

describe('C3 console role guard', () => {
  it('returns unauthenticated when no Firebase user is signed in', () => {
    expect(evaluateConsoleAccess(null, {})).toEqual({ status: 'unauthenticated' });
  });

  it('denies farmer, agent, and missing role claims with no_access', () => {
    expect(evaluateConsoleAccess(staffUser, { role: 'farmer' })).toEqual({
      status: 'no_access',
      role: 'farmer',
      email: 'staff@anvaddya.in',
    });
    expect(evaluateConsoleAccess(staffUser, { role: 'agent' })).toEqual({
      status: 'no_access',
      role: 'agent',
      email: 'staff@anvaddya.in',
    });
    expect(evaluateConsoleAccess(staffUser, {})).toEqual({
      status: 'no_access',
      role: null,
      email: 'staff@anvaddya.in',
    });
  });

  it('allows admin and zone_manager roles with zones', () => {
    expect(evaluateConsoleAccess(staffUser, { role: 'admin' })).toEqual({
      status: 'authorized',
      uid: 'u1',
      email: 'staff@anvaddya.in',
      displayName: 'Staff User',
      role: 'admin',
      zones: [],
    });
    expect(
      evaluateConsoleAccess(staffUser, { role: 'zone_manager', zones: ['up-ballia-z1'] }),
    ).toEqual({
      status: 'authorized',
      uid: 'u1',
      email: 'staff@anvaddya.in',
      displayName: 'Staff User',
      role: 'zone_manager',
      zones: ['up-ballia-z1'],
    });
  });
});

describe('C3 navigation & Coming soon coverage (PRD §4A)', () => {
  it('lists Phase 1 pages and every later-phase page with unique slugs', () => {
    expect(PHASE1_NAV_ITEMS.map((i) => i.href)).toEqual(['/dashboard', '/approvals', '/farmers']);

    const slugs = LATER_NAV_ITEMS.map((i) => i.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const expectedSlug of [
      'support-inbox',
      'plots-map',
      'zones-staff',
      'crop-library',
      'care-builder',
      'rules-bench',
      'risk-calendars',
      'weather-centre',
      'broadcasts',
      'templates-voice',
      'bookings-dispatch',
      'partners',
      'rate-cards',
      'setup-pipeline',
      'mandi-buyers',
      'schemes-desk',
      'insurance-desk',
      'privacy-operations',
      'translations',
      'settings-audit',
      'crop-doctor',
    ]) {
      expect(findLaterNavItem(expectedSlug)).toBeDefined();
    }
  });

  it('keeps en and hi console translation packs in full parity', () => {
    for (const [group, entries] of Object.entries(consoleEn)) {
      const hiGroup = consoleHi[group as keyof typeof consoleHi] as Record<string, string>;
      expect(hiGroup).toBeDefined();
      for (const key of Object.keys(entries)) {
        expect(typeof hiGroup[key]).toBe('string');
        expect(hiGroup[key]!.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
