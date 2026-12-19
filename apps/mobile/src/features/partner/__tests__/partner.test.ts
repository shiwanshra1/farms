import { buildApplication, emptyApply, minutesLeft, toggle } from '../partner';

describe('A28 partner application', () => {
  const ok = { ...emptyApply(), name: ' Ravi Kumar ', phone: '98111 11111', skills: ['labour' as const], centre: { lat: 25.7612345, lng: 84.1498765 } };
  it('builds the request: trimmed name, +91 phone, 5-decimal centre, machines only with equipment', () => {
    const r = buildApplication({ ...ok, machines: ['tractor'] });
    expect(r).toEqual({ ok: true, data: { name: 'Ravi Kumar', phone: '+919811111111', skills: ['labour'], machines: [], centre: { lat: 25.76123, lng: 84.14988 }, radiusKm: 10 } });
    const e = buildApplication({ ...ok, skills: ['equipment'], machines: ['tractor'], upiId: 'ravi@okaxis' });
    expect(e.ok && e.data).toMatchObject({ machines: ['tractor'], upiId: 'ravi@okaxis' });
  });
  it('says what is missing', () => {
    expect(buildApplication({ ...ok, name: ' ' })).toEqual({ ok: false, error: 'name' });
    expect(buildApplication({ ...ok, phone: '123' })).toEqual({ ok: false, error: 'phone' });
    expect(buildApplication({ ...ok, skills: [] })).toEqual({ ok: false, error: 'skills' });
    expect(buildApplication({ ...ok, centre: null })).toEqual({ ok: false, error: 'centre' });
    expect(buildApplication({ ...ok, upiId: 'nope' })).toEqual({ ok: false, error: 'upi' });
  });
  it('toggle and minutes left', () => {
    expect(toggle(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggle(['a', 'b'], 'a')).toEqual(['b']);
    expect(minutesLeft('2026-12-19T10:07:30Z', new Date('2026-12-19T10:00:00Z'))).toBe(8);
    expect(minutesLeft('2026-12-19T09:00:00Z', new Date('2026-12-19T10:00:00Z'))).toBe(0);
    expect(minutesLeft(undefined, new Date())).toBeNull();
  });
});
