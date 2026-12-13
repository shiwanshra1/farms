import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import PlaceSearchScreen from '../places/search';
import { I18nProvider } from '@/i18n/context';
import { setPicked, takePicked } from '@/features/places/pick';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearPlacesMemory } from '@/features/places/api';
import { installFakePlaces, placesCalls, setPlacesOffline } from '@/features/places/__tests__/fakePlaces';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
let mockGps: { granted: boolean; lat?: number; lng?: number } = { granted: false };
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: mockGps.granted })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: mockGps.lat, longitude: mockGps.lng, accuracy: 10 } })),
}));
jest.mock('@/features/content/api', () => {
  const c = jest.requireActual('@anvaddya/content');
  return { loadContent: jest.fn(async () => ({ bundle: { districts: c.districts }, from: 'cache', raw: '{}' })) };
});

const show = (lang: 'en' | 'hi' = 'en') => render(<I18nProvider initial={lang}><PlaceSearchScreen /></I18nProvider>);

beforeEach(async () => {
  jest.clearAllMocks();
  installFakePlaces();
  clearPlacesMemory();
  await AsyncStorage.clear();
  mockParams = {};
  mockGps = { granted: false };
  takePicked('about');
});

describe('U6 place search screen', () => {
  it('state → district → type "baliya" → Ballia; saves LGD codes and keeps the content district id', async () => {
    mockParams = { purpose: 'about', state: 'UP' };
    await show();
    await fireEvent.press(await screen.findByTestId('places-district-9101'));
    await fireEvent.changeText(screen.getByTestId('places-village-search'), 'baliya');
    await fireEvent.press(await screen.findByTestId('places-village-9101001'));
    expect(router.back).toHaveBeenCalled();
    expect(takePicked('about')).toEqual({
      stateLgd: '9',
      stateId: 'UP',
      districtLgd: '9101',
      districtId: 'up-ballia',
      districtName: 'Ballia',
      villageLgd: '9101001',
      villageName: 'Ballia',
      subDistrictLgd: '91011',
      pin: '277001',
    });
  });

  it('Hindi: typing "रसड़ा" finds Rasra and saves the Hindi name; a district without content keeps its LGD code', async () => {
    mockParams = { purpose: 'about', state: 'UP' };
    await show('hi');
    await fireEvent.press(await screen.findByTestId('places-district-9101'));
    await fireEvent.changeText(screen.getByTestId('places-village-search'), 'रसड़ा');
    await fireEvent.press(await screen.findByTestId('places-village-9101003'));
    expect(takePicked('about')).toMatchObject({ villageName: 'रसड़ा', districtId: 'up-ballia' });
    await screen.unmount();
    await show();
    await fireEvent.press(await screen.findByTestId('places-district-9103'));
    await fireEvent.press(await screen.findByTestId('places-village-9103001'));
    expect(takePicked('about')).toMatchObject({ districtId: '9103', villageName: 'Ghosi' });
  });

  it('PIN code → its district and villages', async () => {
    mockParams = { purpose: 'profile' };
    await show();
    await fireEvent.press(await screen.findByTestId('places-way-pin'));
    await fireEvent.changeText(screen.getByTestId('places-pin'), '132114');
    await fireEvent.press(screen.getByTestId('places-pin-go'));
    await fireEvent.press(await screen.findByTestId('places-village-6101002'));
    expect(takePicked('profile')).toMatchObject({ stateId: 'HR', districtId: 'hr-karnal', villageName: 'Gharaunda', pin: '132114' });
  });

  it('district mode with "use my field’s district" returns the district at once', async () => {
    mockParams = { purpose: 'mandi', mode: 'district', near: 'mh-nagpur' };
    await show();
    await fireEvent.press(await screen.findByTestId('places-near'));
    expect(takePicked('mandi')).toMatchObject({ stateId: 'MH', districtId: 'mh-nagpur', districtName: 'Nagpur' });
    expect(router.back).toHaveBeenCalled();
  });

  it('D3 Use my location: GPS → Ballia, villages near you; the point is rounded and not kept on the phone', async () => {
    mockParams = { purpose: 'about', state: 'UP' };
    mockGps = { granted: true, lat: 25.761234, lng: 84.149912 };
    await show();
    await fireEvent.press(await screen.findByTestId('places-near'));
    expect(await screen.findByTestId('places-nearby')).toHaveTextContent(/Villages near you/);
    const call = placesCalls.find((p) => p.startsWith('/nearest'))!;
    expect(call).toBe('/nearest?lat=25.761&lng=84.15');
    const keys = await AsyncStorage.getAllKeys();
    expect(keys.some((k) => k.includes('nearest') || k.includes('25.76'))).toBe(false);
    const first = screen.getAllByTestId(/^places-nearby-\d/)[0]!;
    await fireEvent.press(first);
    expect(takePicked('about')).toMatchObject({ stateId: 'UP', districtLgd: '9101' });
    expect(screen.getByTestId('places-osm-credit')).toHaveTextContent(/OpenStreetMap/);
  });

  it('D3 GPS outside our places → falls back to the field district hint, else says so', async () => {
    mockParams = { purpose: 'mandi', mode: 'district' };
    mockGps = { granted: true, lat: 19.07, lng: 72.87 };
    await show();
    await fireEvent.press(await screen.findByTestId('places-near'));
    expect(await screen.findByTestId('places-near-miss')).toBeTruthy();
  });

  it('offline with nothing saved: says so, and Try again loads once the network is back', async () => {
    setPlacesOffline(true);
    await show();
    expect(await screen.findByTestId('places-offline')).toBeTruthy();
    setPlacesOffline(false);
    await fireEvent.press(screen.getByTestId('places-retry'));
    expect(await screen.findByTestId('places-state-9')).toBeTruthy();
    expect(screen.queryByTestId('places-offline')).toBeNull();
  });

  it('the hand-off is read once and only by its own purpose', () => {
    setPicked('about', { stateLgd: '9', stateId: 'UP', districtLgd: '9101', districtId: 'up-ballia', districtName: 'Ballia' });
    expect(takePicked('profile')).toBeNull();
    expect(takePicked('about')?.districtId).toBe('up-ballia');
    expect(takePicked('about')).toBeNull();
  });
});
