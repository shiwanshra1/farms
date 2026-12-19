import { hasDistrictData, PILOT_REGIONS, pilotStatus } from '../pilot';

describe('pilot districts (D14)', () => {
  it('has the 55 approved districts, all loading data (switched on 19 Dec)', () => {
    expect(PILOT_REGIONS).toHaveLength(55);
    expect(PILOT_REGIONS.filter((r) => hasDistrictData(r.districtLgd))).toHaveLength(55);
  });

  it('reads LGD codes and content ids', () => {
    expect(pilotStatus('126')).toBe('live'); // Ballia
    expect(pilotStatus('up-ballia')).toBe('live');
    expect(pilotStatus('mh-nagpur')).toBe('live');
    expect(pilotStatus('566')).toBe('live'); // Thrissur, switched on 19 Dec
    expect(pilotStatus('999')).toBeUndefined();
    expect(hasDistrictData('566')).toBe(true);
    expect(hasDistrictData(null)).toBe(false);
  });
});
