import { districts as contentDistricts } from '@anvaddya/content';
import { district, type District } from '@anvaddya/shared';
import { districtName, farmerDoc, findDistricts, missingFields, statesWithDistricts, type AboutForm } from '../profile';

const districts: District[] = contentDistricts.map((d) => district.parse(d));
const full: AboutForm = { name: ' Ram Singh ', stateId: 'UP', districtId: 'up-ballia', villageName: ' Sikandarpur ', adult: true };
const signer = { uid: 'u1', email: 'ram@example.test' };

describe('F04 About you', () => {
  it('blocks an under-18 answer even when everything else is filled', () => {
    expect(missingFields({ ...full, adult: false }, districts)).toEqual(['adult']);
    expect(() => farmerDoc('f1', { ...full, adult: false }, signer, 'hi', districts)).toThrow();
  });

  it('lists every empty field, and a district from another state counts as empty', () => {
    expect(missingFields({ name: ' ', stateId: null, districtId: null, villageName: '', adult: false }, districts)).toEqual([
      'name',
      'state',
      'district',
      'village',
      'adult',
    ]);
    expect(missingFields({ ...full, stateId: 'HR' }, districts)).toEqual(['district']);
  });

  it('builds the farmer document with state and district IDs, as the rules expect', () => {
    const d = farmerDoc('f1', full, signer, 'hi', districts);
    expect(d).toEqual({
      farmerId: 'f1',
      authUid: 'u1',
      name: 'Ram Singh',
      email: 'ram@example.test',
      language: 'hi',
      channels: ['app'],
      stateId: 'UP',
      districtId: 'up-ballia',
      villageName: 'Sikandarpur',
      hasSmartphone: true,
      isAdultConfirmed: true,
      createdBy: { uid: 'u1', role: 'farmer' },
      schemaVersion: 1,
    });
    expect(d).not.toHaveProperty('zoneId');
  });

  it('leaves out email when the account has none', () => {
    expect(farmerDoc('f1', full, { uid: 'u1', email: null }, 'en', districts)).not.toHaveProperty('email');
  });

  it('offers only states with launch districts, and finds districts by name in any language', () => {
    expect(statesWithDistricts(districts)).toEqual(['UP', 'HR', 'MH', 'MP', 'RJ', 'PB', 'GJ', 'AP', 'KA', 'KL', 'AS']);
    expect(findDistricts(districts, 'UP', '', 'hi').map((d) => d.id)).toEqual(['up-ballia']);
    expect(findDistricts(districts, 'UP', 'बलि', 'en').map((d) => d.id)).toEqual(['up-ballia']);
    expect(findDistricts(districts, 'UP', 'karnal', 'en')).toEqual([]);
    expect(districtName(districts[0]!, 'hi')).toBe('बलिया');
    expect(districtName(districts[0]!, 'pa')).toBe('बलिया');
  });
});
