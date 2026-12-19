import { buildNewFarmer, buildVisit, filterFarmers, type NewFarmerForm } from '../agent';

const form: NewFarmerForm = { name: ' Ramesh Kumar ', phone: '98000 00002', villageName: 'Rampur', districtId: 'up-ballia', smartphone: false, language: 'hi', agreed: true };
const agent = { uid: 'u-agent', zones: ['zone-ballia-1'] };
const stateOf = (id: string) => (id === 'up-ballia' ? 'UP' : null);
const NOW = new Date('2026-12-19T05:00:00Z');

describe('A36 agent logic', () => {
  it('a new farmer: in my zone, no login, voice channel without a smartphone, verbal consent I witnessed', () => {
    const r = buildNewFarmer(form, agent, stateOf, NOW, 'abc123');
    if (!r.ok) throw new Error(r.error);
    expect(r.write.farmerId).toBe('frm_00000002_abc123');
    expect(r.write.phone).toBe('+919800000002');
    expect(r.write.farmer).toMatchObject({ name: 'Ramesh Kumar', phone: '+919800000002', zoneId: 'zone-ballia-1', stateId: 'UP', districtId: 'up-ballia', villageName: 'Rampur', channels: ['voice'], hasSmartphone: false, createdBy: { uid: 'u-agent', role: 'agent' }, isAdultConfirmed: true });
    expect(r.write.farmer).not.toHaveProperty('authUid');
    expect(r.write.consent).toMatchObject({ method: 'agent_verbal', witnessUid: 'u-agent', purposes: ['core'], language: 'hi', at: NOW });
  });
  it('refuses without consent, district, smartphone answer or a zone; a bad phone; no phone is fine', () => {
    expect(buildNewFarmer({ ...form, agreed: false }, agent, stateOf, NOW, 'x')).toEqual({ ok: false, error: 'agent.err.consent' });
    expect(buildNewFarmer({ ...form, districtId: 'nowhere' }, agent, stateOf, NOW, 'x')).toEqual({ ok: false, error: 'agent.err.district' });
    expect(buildNewFarmer({ ...form, smartphone: null }, agent, stateOf, NOW, 'x')).toEqual({ ok: false, error: 'agent.err.smartphone' });
    expect(buildNewFarmer(form, { uid: 'u-agent', zones: [] }, stateOf, NOW, 'x')).toEqual({ ok: false, error: 'agent.err.zone' });
    expect(buildNewFarmer({ ...form, phone: '12345' }, agent, stateOf, NOW, 'x')).toEqual({ ok: false, error: 'agent.err.phone' });
    const noPhone = buildNewFarmer({ ...form, phone: '' }, agent, stateOf, NOW, 'x');
    expect(noPhone.ok && noPhone.write.phone).toBe(null);
  });
  it('search by name, village or phone digits; filter by village', () => {
    const f = (id: string, name: string, villageName: string, phone: string | null) => ({ id, name, villageName, phone, hasLogin: false, zoneId: 'z', districtId: 'd', stateId: 'UP' });
    const list = [f('a', 'Sita', 'Sonpur', '+919811111111'), f('b', 'Ramesh', 'Rampur', '+919800000002'), f('c', 'Mohan', 'Rampur', null)];
    expect(filterFarmers(list, '', 'Rampur').map((x) => x.id)).toEqual(['c', 'b']);
    expect(filterFarmers(list, 'son', null).map((x) => x.id)).toEqual(['a']);
    expect(filterFarmers(list, '0002', null).map((x) => x.id)).toEqual(['b']);
  });
  it('a visit: purpose needed; next visit not in the past', () => {
    expect(buildVisit({ purpose: null, note: '', outcome: '', nextVisitOn: '' }, 'u-agent', '2026-12-19')).toEqual({ ok: false, error: 'agent.err.purpose' });
    expect(buildVisit({ purpose: 'advice', note: '', outcome: '', nextVisitOn: '2026-12-01' }, 'u-agent', '2026-12-19')).toEqual({ ok: false, error: 'agent.err.date' });
    expect(buildVisit({ purpose: 'advice', note: ' Aphids ', outcome: 'Sprayed neem', nextVisitOn: '2027-01-05' }, 'u-agent', '2026-12-19')).toEqual({
      ok: true,
      doc: { kind: 'visit', date: '2026-12-19', agentUid: 'u-agent', purpose: 'advice', outcome: 'Sprayed neem', nextVisitOn: '2027-01-05', note: 'Aphids' },
    });
  });
});
