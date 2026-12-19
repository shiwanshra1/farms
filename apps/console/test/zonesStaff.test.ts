import { describe, expect, it } from 'vitest';
import { buildZone, isUid, roleChange, zoneSlug } from '../src/features/zonesStaff/zonesStaff';
import { canOpenPage, findLaterNavItem } from '../src/lib/navigation';

describe('K3 C08 zones and staff', () => {
  it('zone id from its name (rules accept the same shape)', () => {
    expect(zoneSlug('  Ballia East (Phase 1) ')).toBe('ballia-east-phase-1');
    expect(zoneSlug('x'.repeat(60))).toHaveLength(40);
    expect(zoneSlug('बलिया')).toBe('');
  });
  it('a new zone needs a name, 1–20 districts and a free id; starts with no cells', () => {
    expect(buildZone('Ballia East', ['up-ballia', 'up-ballia'], [])).toEqual({ ok: true, id: 'ballia-east', doc: { name: 'Ballia East', districtIds: ['up-ballia'], cells: [], managerUids: [] } });
    expect(buildZone('', ['up-ballia'], [])).toEqual({ ok: false, error: 'zonesStaff.err.name' });
    expect(buildZone('बलिया', ['up-ballia'], [])).toEqual({ ok: false, error: 'zonesStaff.err.name' });
    expect(buildZone('Ballia', [], [])).toEqual({ ok: false, error: 'zonesStaff.err.districts' });
    expect(buildZone('Ballia East', ['up-ballia'], ['ballia-east'])).toEqual({ ok: false, error: 'zonesStaff.err.taken' });
  });
  it('role changes: agents and zone managers need zones; admin none; remove = farmer role', () => {
    expect(roleChange('agent', [])).toEqual({ ok: false, error: 'zonesStaff.err.zones' });
    expect(roleChange('zone_manager', ['z1'])).toEqual({ ok: true, body: { role: 'zone_manager', zones: ['z1'] } });
    expect(roleChange('admin', ['z1'])).toEqual({ ok: true, body: { role: 'admin' } });
    expect(roleChange('remove', ['z1'])).toEqual({ ok: true, body: { role: 'farmer' } });
    expect(isUid('abcDEF123_-xyz')).toBe(true);
    expect(isUid('a b')).toBe(false);
  });
  it('admin only; left Coming soon', () => {
    expect(canOpenPage('zone_manager', 'zones')).toBe(false);
    expect(canOpenPage('admin', 'zones')).toBe(true);
    expect(findLaterNavItem('zones-staff')).toBeUndefined();
  });
});
