import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import MandiScreen from '../(tabs)/mandi';
import TrendScreen from '../mandi/trend';
import { I18nProvider } from '@/i18n/context';
import { loadPrices, loadTrend, MandiError } from '@/features/mandi/api';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useLocalSearchParams: () => ({ market: 'Ballia', crop: 'wheat' }),
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/content/api', () => {
  const c = jest.requireActual('@anvaddya/content');
  return { loadContent: jest.fn(async () => ({ bundle: { ...c, version: 'v1' }, from: 'cache', raw: '{}' })) };
});
jest.mock('@/features/today/api', () => {
  const home = { crops: [{ planId: 'cp1', plotId: 'p1', cropId: 'wheat', day: 10, totalDays: 120, stageKey: 's' }] };
  return { useHome: () => ({ home, fromCache: false, loading: false }) };
});
jest.mock('@/features/mandi/api', () => {
  class MandiError extends Error {
    kind: string;
    constructor(k: string) {
      super(k);
      this.kind = k;
    }
  }
  return { MandiError, farmerDistrict: jest.fn(async () => 'up-ballia'), loadPrices: jest.fn(), loadTrend: jest.fn() };
});

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);

it('F31 lists the nearest mandis for my crop; Trend opens F32; another crop can show the empty state', async () => {
  (loadPrices as jest.Mock).mockImplementation(async (_d: string, crop: string) =>
    crop === 'wheat'
      ? { district: 'up-ballia', commodity: 'wheat', markets: [{ market: 'Ballia', date: '2026-12-11', min: 2700, max: 2900, modal: 2800, varieties: 1 }] }
      : { district: 'up-ballia', commodity: crop, markets: [] },
  );
  await wrap(<MandiScreen />);
  const card = await screen.findByTestId('mandi-market-Ballia');
  expect(card).toHaveTextContent(/₹2,800 per quintal/);
  expect(card).toHaveTextContent(/₹2,700 to ₹2,900/);
  expect(card).toHaveTextContent(/Price on 2026-12-11/);
  expect(loadPrices).toHaveBeenCalledWith('up-ballia', 'wheat');
  await fireEvent.press(screen.getByTestId('mandi-market-Ballia-trend'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/mandi/trend', params: { market: 'Ballia', crop: 'wheat' } });
  await fireEvent.press(screen.getByTestId('mandi-crop-mustard'));
  expect(await screen.findByTestId('mandi-none')).toBeTruthy();
});

it('F31 says when a crop has no mandi prices at all', async () => {
  (loadPrices as jest.Mock).mockRejectedValue(new MandiError('unknown'));
  await wrap(<MandiScreen />);
  expect(await screen.findByTestId('mandi-no-crop')).toBeTruthy();
});

it('F32 shows the chart, the expected range, the direction and the note', async () => {
  (loadTrend as jest.Mock).mockResolvedValue({
    market: 'Ballia',
    commodity: 'wheat',
    series: [
      { month: '2024-12', median: 2300, days: 10 },
      { month: '2025-12', median: 2450, days: 12 },
      { month: '2026-12', median: 2800, days: 5 },
    ],
    expected: { month: '2026-12', median: 2375, low: 2300, high: 2450, years: 2 },
    direction: 'up',
    changePct: 5.2,
  });
  await wrap(<TrendScreen />);
  expect(await screen.findByTestId('trend-chart')).toBeTruthy();
  expect(screen.getByTestId('trend-expected')).toHaveTextContent(/₹2,300 to ₹2,450 per quintal \(usual ₹2,375\), from 2 past years/);
  expect(screen.getByTestId('trend-direction')).toHaveTextContent(/up 5.2% in two weeks/);
  expect(screen.getByTestId('trend-note')).toHaveTextContent(/not a promise/);
});

it('F32 empty state without history', async () => {
  (loadTrend as jest.Mock).mockResolvedValue({ market: 'Ballia', commodity: 'wheat', series: [], expected: null, direction: null, changePct: null });
  await wrap(<TrendScreen />);
  expect(await screen.findByTestId('trend-none')).toBeTruthy();
});
