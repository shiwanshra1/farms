import { draftToPolicy, emptyPolicy, policyReminders, type SavedPolicy } from '../policies';
import { nomineeChanged, type FarmRecords } from '@/features/me/api';

jest.mock('@/features/me/api', () => jest.requireActual<object>('@/features/me/api'));

const draft = { ...emptyPolicy(2026), scheme: 'pmfby' as const, policyNo: ' PM-1 ', insurer: 'AIC', cropId: 'wheat', season: 'rabi' as const };
const pol = (p: Partial<SavedPolicy> = {}): SavedPolicy => ({ id: 'p1', scheme: 'pmfby', policyNo: 'PM-1', insurer: 'AIC', cropId: 'wheat', season: 'rabi', year: 2026, expiry: '2027-04-30', ...p });

describe('A35 policy form and reminders', () => {
  it('builds the policy doc; optional money and date; refuses bad values', () => {
    expect(draftToPolicy(draft)).toEqual({ ok: true, data: { scheme: 'pmfby', policyNo: 'PM-1', insurer: 'AIC', cropId: 'wheat', season: 'rabi', year: 2026 } });
    expect(draftToPolicy({ ...draft, sumInsured: '60,000', premium: '900', expiry: '2027-04-30' })).toMatchObject({ ok: true, data: { sumInsuredRs: 60000, premiumRs: 900, expiry: '2027-04-30' } });
    expect(draftToPolicy({ ...draft, scheme: null })).toEqual({ ok: false, error: 'policies.err.scheme' });
    expect(draftToPolicy({ ...draft, premium: '9.5' })).toEqual({ ok: false, error: 'policies.err.money' });
    expect(draftToPolicy({ ...draft, expiry: '30/04/2027' })).toEqual({ ok: false, error: 'policies.err.expiry' });
    expect(draftToPolicy({ ...draft, year: '26' })).toEqual({ ok: false, error: 'policies.err.year' });
  });
  it('reminds 7 days and 1 day before the end, at the reminder hour IST, only in the future', () => {
    const now = new Date('2027-04-25T00:00:00Z');
    const r = policyReminders([pol(), pol({ id: 'p2', expiry: undefined })], now, 7);
    expect(r.map((x) => [x.id, x.daysLeft, x.fireAt.toISOString()])).toEqual([['policy:p1:1', 1, '2027-04-29T01:30:00.000Z']]);
    expect(policyReminders([pol()], new Date('2027-04-01T00:00:00Z'), 7).map((x) => x.fireAt.toISOString())).toEqual(['2027-04-23T01:30:00.000Z', '2027-04-29T01:30:00.000Z']);
  });
  it('a nomination is filed only for a new or changed nominee', () => {
    const base: FarmRecords = { kisanId: '', kccHolder: null, pmKisan: null, upiId: '', nomineeName: 'Sita', nomineePhone: '+919800000009', nomineeRelation: 'spouse' };
    expect(nomineeChanged(null, base)).toBe(true);
    expect(nomineeChanged(base, { ...base, nomineePhone: '9800000009' })).toBe(false);
    expect(nomineeChanged(base, { ...base, nomineeRelation: 'son' })).toBe(true);
    expect(nomineeChanged(base, { ...base, nomineeName: '' })).toBe(false);
    expect(nomineeChanged(base, { ...base, kisanId: 'K-1234' })).toBe(false);
  });
});
