import { hasDistrictData, PILOT_REGIONS, pilotStatus } from '../pilot';

describe('pilot districts (D14)', () => {
  it('has the 55 approved districts, 40 of them loading data', () => {
    expect(PILOT_REGIONS).toHaveLength(55);
    expect(PILOT_REGIONS.filter((r) => hasDistrictData(r.districtLgd))).toHaveLength(40);
  });

  it('reads LGD codes and content ids', () => {
    expect(pilotStatus('126')).toBe('live'); // Ballia
    expect(pilotStatus('up-ballia')).toBe('live');
    expect(pilotStatus('mh-nagpur')).toBe('next');
    expect(pilotStatus('566')).toBe('planned'); // Thrissur
    expect(pilotStatus('999')).toBeUndefined();
    expect(hasDistrictData('566')).toBe(false);
    expect(hasDistrictData(null)).toBe(false);
  });
});
