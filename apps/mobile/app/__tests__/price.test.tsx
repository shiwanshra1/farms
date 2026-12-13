import { fireEvent, render, screen } from '@testing-library/react-native';
import { Share } from 'react-native';
import type { MandiForecastRes } from '@anvaddya/shared';
import PriceScreen from '../mandi/[commodity]';
import { I18nProvider } from '@/i18n/context';
import { loadCompare, loadForecast } from '@/features/mandi/api';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ commodity: 'wheat', name: 'Wheat', district: '126', market: 'Rasda' }),
}));
jest.mock('@/features/mandi/api', () => ({ loadCompare: jest.fn(), loadForecast: jest.fn() }));
jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });

const months = (n: number) => Array.from({ length: n }, (_, k) => ({ period: `2026-${String(k + 1).padStart(2, '0')}`, price: 2000 + k * 10 }));
const monthRes: MandiForecastRes = {
  source: 'agmarknet',
  mspRsPerQtl: 2425,
  history: months(12),
  forecast: {
    method: 'seasonal-naive-trend@1', granularity: 'month', basis: 'district', commodity: 'wheat', districtLgd: '126',
    asOf: '2026-12-31', lastPrice: 2150, bestPeriod: '2027-03', upChance: { '2027-03': 0.7 }, yearsUsed: 7,
    points: ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'].map((period, i) => ({ period, mid: 2200 + (i === 2 ? 280 : i * 10), p10: 2100, p90: i === 2 ? 2600 : 2300 })),
  },
};
const dayRes: MandiForecastRes = {
  source: 'agmarknet',
  history: Array.from({ length: 90 }, (_, k) => ({ period: `2026-10-${String((k % 28) + 1).padStart(2, '0')}`, price: 2100 + k })),
  forecast: { ...monthRes.forecast!, method: 'short-trend@1', granularity: 'day', bestPeriod: null, upChance: undefined, yearsUsed: 0, points: [{ period: '2026-12-14', mid: 2190, p10: 2100, p90: 2280 }] },
};
const compare = {
  commodity: 'wheat',
  district: [
    { market: 'Ballia', commodity: 'Wheat', commodityId: 'wheat', date: '2026-12-13', min: 2200, max: 2400, modal: 2300 },
    { market: 'Rasda', commodity: 'Wheat', commodityId: 'wheat', date: '2026-12-13', min: 2050, max: 2250, modal: 2150 },
  ],
  stateTop: [{ market: 'Agra', commodity: 'Wheat', date: '2026-12-12', min: 2600, max: 2800, modal: 2700, districtLgd: '118' }],
};
const wrap = (lang: 'en' | 'hi' = 'en') => render(<I18nProvider initial={lang}>{<PriceScreen />}</I18nProvider>);

beforeEach(() => {
  (loadForecast as jest.Mock).mockImplementation(async (_d: string, _c: string, g: string) => (g === 'day' ? dayRes : monthRes));
  (loadCompare as jest.Mock).mockResolvedValue(compare);
});

it('M02: today at my mandi, 1-year chart with MSP, when prices rise, other mandis, share, source and note', async () => {
  await wrap();
  const today = await screen.findByTestId('price-today');
  expect(today).toHaveTextContent(/Today at Rasda/);
  expect(today).toHaveTextContent(/₹2,150 per quintal/);
  expect(today).toHaveTextContent(/₹2,050 to ₹2,250 per quintal/);
  expect(await screen.findByTestId('price-chart-month')).toBeTruthy();
  expect(loadForecast).toHaveBeenCalledWith('126', 'wheat', 'month', 'Rasda');
  expect(screen.getByTestId('price-years')).toHaveTextContent('Based on 7 years of prices.');
  expect(screen.getByTestId('price-rise')).toHaveTextContent(/usually rise in March; expected ₹2,100–₹2,600 \(today ₹2,150\)/);
  expect(screen.getByTestId('price-rise')).toHaveTextContent(/7 out of 10 past years were higher in March than in December/);
  expect(screen.getByTestId('price-nearby-Ballia')).toHaveTextContent(/₹2,300 per quintal/);
  expect(screen.queryByTestId('price-nearby-Rasda')).toBeNull();
  expect(screen.getByTestId('price-state-Agra')).toHaveTextContent(/₹2,700/);
  expect(screen.getByTestId('price-source')).toHaveTextContent(/Agmarknet via data.gov.in. Updated 13 December/);
  expect(screen.getByTestId('price-note')).toHaveTextContent(/not a promise/);
  await fireEvent.press(screen.getByTestId('price-share'));
  expect(Share.share).toHaveBeenCalledWith({ message: expect.stringMatching(/^Wheat, Rasda mandi, 13 December: ₹2,150\/quintal \(₹2,050–₹2,250\)\.\nEstimate: ₹2,100–₹2,600 by March\./) });
});

it('M02: the 90-day view loads once and shows the 30-day "Estimate"', async () => {
  await wrap();
  await screen.findByTestId('price-chart-month');
  await fireEvent.press(screen.getByTestId('price-view-day'));
  expect(await screen.findByTestId('price-chart-day')).toBeTruthy();
  expect(screen.getByTestId('price-estimate')).toHaveTextContent(/Estimate/);
  await fireEvent.press(screen.getByTestId('price-view-month'));
  await fireEvent.press(screen.getByTestId('price-view-day'));
  expect((loadForecast as jest.Mock).mock.calls.filter((c) => c[2] === 'day')).toHaveLength(1);
});

it('M02: no forecast under 3 years (the API sends none): history only, a plain note, in Hindi', async () => {
  (loadForecast as jest.Mock).mockResolvedValue({ ...monthRes, forecast: null });
  await wrap('hi');
  expect(await screen.findByTestId('price-no-forecast')).toHaveTextContent(/3 साल चाहिए/);
  expect(screen.queryByTestId('price-rise')).toBeNull();
  expect(screen.getByTestId('price-note')).toHaveTextContent(/वादा नहीं/);
});
