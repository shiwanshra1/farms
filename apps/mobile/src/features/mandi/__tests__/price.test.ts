import type { PriceForecast } from '@anvaddya/shared';
import i18n from 'i18next';
import { change, dayMonth, riseSentence, shareText, PLAY_LINK } from '../price';
import { en } from '@/i18n/en';
import { hi } from '@/i18n/hi';

const make = (lang: 'en' | 'hi') => {
  const inst = i18n.createInstance();
  void inst.init({ lng: lang, resources: { en: { translation: en }, hi: { translation: hi } }, interpolation: { escapeValue: false }, initAsync: false });
  return (k: string, o?: Record<string, string | number>): string => inst.t(k, o ?? {});
};
const fc: PriceForecast = {
  method: 'seasonal-naive-trend@1', granularity: 'month', basis: 'district', commodity: 'wheat', districtLgd: '126',
  asOf: '2026-12-31', lastPrice: 2150, bestPeriod: '2027-03', upChance: { '2027-03': 0.7 }, yearsUsed: 7,
  points: [
    { period: '2027-01', mid: 2200, p10: 2100, p90: 2300 },
    { period: '2027-03', mid: 2480, p10: 2350, p90: 2600 },
  ],
};
const price = { market: 'Rasda', date: '2026-12-13', modal: 2150, min: 2050, max: 2250 };

it('share text: prices, mandi, date and estimate only, in Hindi and English', () => {
  const hiText = shareText(make('hi'), 'गेहूँ', price, fc);
  expect(hiText).toBe(`गेहूँ, रसड़ा मंडी, 13 दिसंबर: ₹2,150/क्विंटल (₹2,050–₹2,250)।\nअनुमान: मार्च तक ₹2,350–₹2,600।\n— Anvaddya Farms ${PLAY_LINK}`.replace('रसड़ा', 'Rasda'));
  const enText = shareText(make('en'), 'Wheat', price, null);
  expect(enText).toBe(`Wheat, Rasda mandi, 13 December: ₹2,150/quintal (₹2,050–₹2,250).\n— Anvaddya Farms ${PLAY_LINK}`);
  // Nothing personal: the builder takes no name, phone or place, and the text has no digits beyond prices, the date and the link.
  expect(enText.replace(PLAY_LINK, '').match(/\d[\d,]*/g)).toEqual(['13', '2,150', '2,050', '2,250']);
});

it('the daily estimate is not shared as a month estimate', () => {
  expect(shareText(make('en'), 'Wheat', price, { ...fc, granularity: 'day' })).not.toMatch(/Estimate/);
});

it('rise sentence with up-chance; none without a best month', () => {
  const t = make('en');
  expect(riseSentence(t, fc, 2150)).toEqual({
    main: 'Prices here usually rise in March; expected ₹2,350–₹2,600 (today ₹2,150).',
    chance: '7 out of 10 past years were higher in March than in December.',
  });
  expect(riseSentence(t, { ...fc, bestPeriod: null }, 2150)).toBeNull();
  expect(riseSentence(t, null, 2150)).toBeNull();
});

it('14-day change as icon + word; dates as day month', () => {
  const t = make('en');
  expect(change(t, 4.5)).toEqual({ icon: 'arrow-up', tone: 'success', text: 'Up 4.5% in 2 weeks' });
  expect(change(t, -2)).toMatchObject({ icon: 'arrow-down', text: 'Down 2.0% in 2 weeks' });
  expect(change(t, 0.4)).toMatchObject({ icon: 'arrow-right', text: 'Steady in 2 weeks' });
  expect(change(t, undefined)).toBeNull();
  expect(dayMonth(make('hi'), '2026-03-05')).toBe('5 मार्च');
});
