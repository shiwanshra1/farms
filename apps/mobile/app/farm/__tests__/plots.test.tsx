import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import PlotsScreen from '../index';
import PlotDetailScreen from '../[plotId]';
import { I18nProvider } from '@/i18n/context';
import { saveSoilWater, type SavedPlot } from '@/features/plots/api';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => mockParams,
  // On a real screen this runs on focus; in the test, once on mount.
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = jest.requireActual('react-native');
  const React = jest.requireActual('react');
  return {
    Map: ({ children }: { children: unknown }) => React.createElement(View, null, children),
    Camera: () => null,
    GeoJSONSource: ({ children }: { children: unknown }) => children,
    Layer: () => null,
  };
});
jest.mock('@/features/auth/session', () => ({ useSession: () => ({ status: 'signedIn', user: { uid: 'u1' } }) }));
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
const mockIst = (n: number) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const mockWeather = {
  cell: '873c10471ffffff',
  risk: true,
  days: [0, 1, 2, 3].map((n) => ({ date: mockIst(n), tMinC: 12, tMaxC: 24, rainMm: n === 2 ? 70 : 0, windKmh: 8, symbol: n === 2 ? 'heavyrain' : 'clearsky_day' })),
};
jest.mock('@/lib/firebase', () => ({ firestore: jest.fn(), auth: jest.fn() }));
jest.mock('@/features/today/api', () => ({ useHome: () => ({ home: { weather: mockWeather, crops: [] }, fromCache: false, loading: false }) }));
jest.mock('@/features/content/api', () => {
  const d = jest.requireActual('@anvaddya/content');
  return { loadContent: jest.fn(async () => ({ bundle: { crops: d.crops, variants: d.variants, playbooks: d.playbooks }, from: 'cache', raw: '{}' })) };
});

const square = [
  { lat: 25.76, lng: 84.15 },
  { lat: 25.76, lng: 84.1508 },
  { lat: 25.7606, lng: 84.1508 },
  { lat: 25.7606, lng: 84.15 },
];
const p1: SavedPlot = {
  id: 'p1',
  name: 'North field',
  boundary: square,
  centroid: { lat: 25.7603, lng: 84.1504 },
  h3Cell: '873c10471ffffff',
  geohash: 'tuefdck',
  areaAcres: 1.6,
  localUnit: 'bigha',
  areaLocal: 2.6,
  stateId: 'UP',
  districtId: 'up-ballia',
  agroRegionId: 'middle-gangetic-up',
  soilType: 'alluvial',
  soilSource: 'guess',
  waterSources: ['canal', 'tubewell'],
  schemaVersion: 1,
};
const p2: SavedPlot = { ...p1, id: 'p2', name: 'River field', waterSources: ['rainfed'], floodProne: true };
let mockWrite: Promise<void> = Promise.resolve();
jest.mock('@/features/plots/api', () => ({
  loadPlots: jest.fn(async () => [mockP1, mockP2]),
  activeCropsByPlot: jest.fn(async () => ({ p2: [{ planId: 'cp1', cropId: 'paddy', variantId: mockPaddyVariant, sowDate: mockIst(-50) }] })),
  loadHistory: jest.fn(async (_f: string, plotId: string) =>
    plotId === 'p1'
      ? [
          { plotId: 'p1', season: 'kharif', year: 2026, cropId: 'paddy', yieldPerAcre: 18, unit: 'quintal', problems: ['flood'], schemaVersion: 1 },
          { plotId: 'p1', season: 'rabi', year: 2025, cropId: 'wheat', unit: 'bags', problems: [], schemaVersion: 1 },
        ]
      : [],
  ),
  saveSoilWater: jest.fn(() => mockWrite),
}));
// jest.mock factories may only use variables named mock*.
const mockP1 = p1;
const mockP2 = p2;
const mockPaddyVariant = 'paddy-up-east-kharif';

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const press = (id: string) => fireEvent.press(screen.getByTestId(id));

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  mockWrite = Promise.resolve();
});

describe('F13 Plots list', () => {
  it('a card per plot with area and running crops; Open and Add plot', async () => {
    await wrap(<PlotsScreen />);
    await screen.findByTestId('plot-p1');
    expect(screen.getByTestId('plot-p1-area')).toHaveTextContent('1.6 acre · 2.6 bigha');
    expect(screen.getByText('No crop running')).toBeTruthy();
    expect(screen.getByText('Growing: Paddy (Rice)')).toBeTruthy();
    await press('plot-p2-open');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/farm/[plotId]', params: { plotId: 'p2' } });
    await press('plots-add');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/onboarding/land', params: { add: '1', count: '2' } });
  });
});

describe('F14 Plot detail', () => {
  it('shows map, soil, water and past seasons', async () => {
    mockParams = { plotId: 'p1' };
    await wrap(<PlotDetailScreen />);
    await screen.findByTestId('plot');
    expect(screen.getByTestId('plot-map')).toBeTruthy();
    expect(screen.getByTestId('plot-soil')).toHaveTextContent('Soil: Alluvial (river soil)');
    expect(screen.getByTestId('plot-water')).toHaveTextContent('Water: Canal, Tube well');
    expect(screen.queryByTestId('plot-floods')).toBeNull();
    expect(await screen.findByTestId('history-kharif-2026')).toHaveTextContent(/Kharif 2026: Paddy \(Rice\).*18 Quintal per acre.*Problems: Flood/);
    expect(screen.getByTestId('history-rabi-2025')).toHaveTextContent(/Rabi 2025: Wheat$/);
    expect(screen.getByTestId('plot-crops')).toHaveTextContent('No crop running');
  });

  it('A34: Edit boundary opens Mark land on this plot', async () => {
    mockParams = { plotId: 'p1' };
    await wrap(<PlotDetailScreen />);
    await screen.findByTestId('plot');
    await press('plot-edit-boundary');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/onboarding/land', params: { edit: 'p1' } });
  });

  it('editing soil and water saves them and shows the new values', async () => {
    mockParams = { plotId: 'p1' };
    await wrap(<PlotDetailScreen />);
    await screen.findByTestId('plot');
    await press('plot-edit-open');
    await press('edit-soil-clay');
    await press('edit-water-canal');
    await press('edit-water-tubewell');
    await press('edit-save');
    expect(screen.getByTestId('plot-problem')).toHaveTextContent('Choose at least one.');
    expect(saveSoilWater).not.toHaveBeenCalled();
    await press('edit-water-pond');
    await press('edit-flood');
    await press('edit-save');
    expect(saveSoilWater).toHaveBeenCalledWith('f1', 'p1', { soilType: 'clay', waterSources: ['pond'], floodProne: true });
    expect(await screen.findByTestId('plot-soil')).toHaveTextContent('Soil: Clay');
    expect(screen.getByTestId('plot-water')).toHaveTextContent('Water: Pond');
    expect(screen.getByTestId('plot-floods')).toBeTruthy();
    expect(screen.getByTestId('plot-notice')).toHaveTextContent('Saved.');
  });

  it('a plot that does not exist says so', async () => {
    mockParams = { plotId: 'nope' };
    await wrap(<PlotDetailScreen />);
    expect(await screen.findByTestId('plot-missing')).toHaveTextContent('This field was not found.');
  });
});

describe('A20 Weather and risk for this farm', () => {
  it('the 10-day strip and one row per running crop with its worst day; tap opens the crop', async () => {
    mockParams = { plotId: 'p2' };
    await wrap(<PlotDetailScreen />);
    expect(await screen.findByTestId('plot-weather-days')).toBeTruthy();
    expect(screen.getByTestId(`plot-weather-day-${mockIst(2)}-risk`)).toHaveTextContent(/Risk/);
    expect(screen.getByTestId('plot-weather-crop-cp1')).toHaveTextContent(/Paddy.*: High risk, Heavy rain on/);
    await press('plot-weather-crop-cp1');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/crop/[planId]', params: { planId: 'cp1' } });
  });
});

