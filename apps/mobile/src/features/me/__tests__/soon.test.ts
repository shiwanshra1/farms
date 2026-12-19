import { en } from '@/i18n/en';
import { hi } from '@/i18n/hi';
import { isSoonKey, SOON, soonIn } from '../soon';

describe('Coming soon entries (PRD §4A)', () => {
  it('covers every place the PRD lists', () => {
    expect(soonIn('today')).toEqual(['crop_doctor', 'assistant']);
    // A24–A26 built logs, next season and the organic toolkit: nothing on the farm is Coming soon now.
    expect((Object.values(SOON) as { place: string }[]).some((x) => x.place === 'farm')).toBe(false);
    expect(soonIn('seva')).toEqual(['book_workers', 'drone_booking', 'setup_projects', 'pay_in_app']);
    expect(soonIn('mandi')).toEqual(['sell_produce', 'buyers', 'brand']);
    expect(soonIn('me')).toEqual(['add_policy', 'nominate', 'more_languages', 'certification', 'agent_mode', 'partner_app']);
    expect(soonIn('about')).toEqual(['abroad']);
  });

  it('has a name and one line in English and Hindi for each', () => {
    for (const k of Object.keys(SOON)) {
      for (const lang of [en, hi] as unknown as { soon: Record<string, { name: string; description: string }> }[]) {
        expect(lang.soon[k]?.name).toBeTruthy();
        expect(lang.soon[k]?.description).toBeTruthy();
      }
    }
  });

  it('accepts only known keys (the API key pattern too)', () => {
    expect(isSoonKey('crop_doctor')).toBe(true);
    expect(isSoonKey('toString')).toBe(false);
    expect(isSoonKey('nope')).toBe(false);
    for (const k of Object.keys(SOON)) expect(k).toMatch(/^[a-z][a-z0-9_]{1,39}$/);
  });
});
