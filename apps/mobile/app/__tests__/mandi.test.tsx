import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import MandiScreen from '../(tabs)/mandi';
import TrendScreen from '../mandi/trend';
import { I18nProvider } from '@/i18n/context';
import { Share } from 'react-native';
import { farmerDistrict, loadLatest, loadMarkets, loadTrend } from '@/features/mandi/api';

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
  return { MandiError, farmerDistrict: jest.fn(async () => 'up-ballia'), loadMarkets: jest.fn(), loadLatest: jest.fn(), loadTrend: jest.fn() };
});

jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);

it('M01 lists every commodity at the latest mandi, my crop first, with the 14-day change; chips switch mandi; search filters', async () => {
  (loadMarkets as jest.Mock).mockResolvedValue({ districtLgd: '126', markets: [{ market: 'Ballia', lastSeen: '2026-12-13' }, { market: 'Rasda', lastSeen: '2026-12-12' }] });
  (loadLatest as jest.Mock).mockImplementation(async (_d: string, market: string) => ({
    districtLgd: '126',
    market,
    prices:
      market === 'Ballia'
        ? [
            { market, commodity: 'Onion', commodityId: 'onion', date: '2026-12-13', min: 1400, max: 1600, modal: 1500 },
            { market, commodity: 'Wheat', commodityId: 'wheat', date: '2026-12-12', min: 2400, max: 2700, modal: 2550, change14dPct: 10.9 },
          ]
        : [{ market, commodity: 'Wheat', commodityId: 'wheat', date: '2026-12-12', min: 2300, max: 2500, modal: 2400 }],
  }));
  await wrap(<MandiScreen />);
  const wheat = await screen.findByTestId('mandi-row-Wheat');
  expect(loadLatest).toHaveBeenCalledWith('up-ballia', 'Ballia');
  expect(wheat).toHaveTextContent(/₹2,550 per quintal/);
  expect(wheat).toHaveTextContent(/₹2,400 to ₹2,700/);
  expect(wheat).toHaveTextContent(/12 December/);
  expect(screen.getByTestId('mandi-row-Wheat-change')).toHaveTextContent(/Up 10.9% in 2 weeks/);
  expect(screen.getByTestId('mandi-row-Wheat-mine')).toBeTruthy();
  // My crop is pinned above the rest.
  const ids = screen.getAllByTestId(/^mandi-row-[A-Za-z]+$/).map((n) => n.props.testID);
  expect(ids).toEqual(['mandi-row-Wheat', 'mandi-row-Onion']);

  await fireEvent.press(screen.getByTestId('mandi-row-Wheat-explore'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/mandi/[commodity]', params: { commodity: 'wheat', name: 'Wheat', district: 'up-ballia', market: 'Ballia' } });
  await fireEvent.press(screen.getByTestId('mandi-row-Onion-share'));
  expect(Share.share).toHaveBeenCalledWith({ message: expect.stringContaining('Onion, Ballia mandi, 13 December: ₹1,500/quintal') });

  await fireEvent.changeText(screen.getByTestId('mandi-search'), 'oni');
  expect(screen.queryByTestId('mandi-row-Wheat')).toBeNull();
  await fireEvent.changeText(screen.getByTestId('mandi-search'), '');
  await fireEvent.press(screen.getByTestId('mandi-chip-Rasda'));
  expect(await screen.findByText('₹2,400 per quintal')).toBeTruthy();
  expect(loadLatest).toHaveBeenLastCalledWith('up-ballia', 'Rasda');
  await fireEvent.press(screen.getByTestId('mandi-buy'));
  expect(router.push).toHaveBeenCalledWith('/market/buy');
});

it('M01 says when no mandi in the district has reported', async () => {
  (loadMarkets as jest.Mock).mockResolvedValue({ districtLgd: '126', markets: [] });
  await wrap(<MandiScreen />);
  expect(await screen.findByTestId('mandi-no-mandis')).toBeTruthy();
});

it('M01 outside the pilot districts says the area is coming soon (D14)', async () => {
  (farmerDistrict as jest.Mock).mockResolvedValueOnce('599'); // Kasaragod: not a pilot district
  (loadMarkets as jest.Mock).mockResolvedValue({ districtLgd: '599', markets: [] });
  await wrap(<MandiScreen />);
  expect(await screen.findByTestId('mandi-area-soon')).toHaveTextContent(/Coming soon in your area/);
  expect(screen.queryByTestId('mandi-no-mandis')).toBeNull();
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
