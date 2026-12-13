import { buildRequest, nextDays, quantityKind, toE164, type RequestForm } from '../requests';

const base: RequestForm = {
  type: 'labour',
  where: { lat: 25.7612345678, lng: 84.1498765432, accuracyM: 7.6 },
  date: '2026-12-15',
  flexible: false,
  hours: '6',
  workers: '4',
  acres: '',
  details: '  Wheat weeding  ',
  phone: '98765 43210',
};

describe('requests', () => {
  it('normalises Indian mobile numbers', () => {
    expect(toE164('9876543210')).toBe('+919876543210');
    expect(toE164('+91 98765-43210')).toBe('+919876543210');
    expect(toE164('09876543210')).toBe('+919876543210');
    expect(toE164('12345')).toBeNull();
  });

  it('builds a request the rules accept: 5-decimal location, contextual quantity, no empty fields', () => {
    const r = buildRequest(base, { farmerId: 'f1', zoneId: null, districtId: 'up-ballia', stateId: 'UP' });
    expect(r.ok && r.data).toMatchObject({
      farmerId: 'f1',
      type: 'labour',
      location: { lat: 25.76123, lng: 84.14988, accuracyM: 8 },
      date: '2026-12-15',
      flexible: false,
      quantity: { hours: 6, workers: 4 },
      details: 'Wheat weeding',
      callPhone: '+919876543210',
      status: 'sent',
      emailStatus: 'pending',
      emailAttempts: 0,
    });
    expect(r.ok && 'zoneId' in r.data).toBe(false);
    const flex = buildRequest({ ...base, type: 'expert_visit', flexible: true, details: '' }, { farmerId: 'f1' });
    expect(flex.ok && ['date', 'quantity', 'details'].some((k) => k in flex.data)).toBe(false);
  });

  it('reports the first problem', () => {
    expect(buildRequest({ ...base, where: null }, { farmerId: 'f1' })).toEqual({ ok: false, error: 'where' });
    expect(buildRequest({ ...base, phone: '123' }, { farmerId: 'f1' })).toEqual({ ok: false, error: 'phone' });
    expect(buildRequest({ ...base, details: 'x'.repeat(501) }, { farmerId: 'f1' })).toEqual({ ok: false, error: 'details' });
  });

  it('picks the how-much fields and the day chips', () => {
    expect([quantityKind('labour'), quantityKind('drone'), quantityKind('scheme_help')]).toEqual(['labour', 'acres', 'none']);
    expect(nextDays('2026-12-30', 3)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });
});
