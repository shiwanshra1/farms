import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PlacesLocateQuery } from '@anvaddya/shared';
import LandScreen from '../land';
import { I18nProvider } from '@/i18n/context';
import { locatePlace, PlacesOfflineError } from '@/features/places/api';

jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn() }, useLocalSearchParams: () => ({}) }));
jest.mock('@/features/auth/session', () => ({ useSession: () => ({ status: 'signedIn', user: { uid: 'u1' } }) }));
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/profile/api', () => ({ farmerState: jest.fn(async () => 'UP') }));
jest.mock('expo-location', () => ({ Accuracy: { High: 4 }, requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: false })) }));
// The Camera's last props are where the map is told to go.
let mockCamera: Record<string, unknown> = {};
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = jest.requireActual('react-native');
  const React = jest.requireActual('react');
  return {
    Map: ({ children, testID }: { children: unknown; testID: string }) => React.createElement(View, { testID }, children),
    Camera: (p: Record<string, unknown>) => {
      mockCamera = p;
      return null;
    },
    GeoJSONSource: ({ children }: { children: unknown }) => children,
    Layer: () => null,
  };
});

const UP = { lgd: '9', code: 'UP', name: { en: 'Uttar Pradesh', hi: 'उत्तर प्रदेश' } };
const HR = { lgd: '6', code: 'HR', name: { en: 'Haryana', hi: 'हरियाणा' } };
const BALLIA = { lgd: '146', stateLgd: '9', name: { en: 'Ballia', hi: 'बलिया' } };
const BALLIA_BOX: [number, number, number, number] = [83.6, 25.5, 84.6, 26.1];
jest.mock('@/features/places/api', () => {
  class PlacesOfflineError extends Error {}
  return {
    PlacesOfflineError,
    loadStates: jest.fn(async () => [UP, HR]),
    loadDistricts: jest.fn(async (s: string) => (s === '9' ? [BALLIA, { lgd: '150', stateLgd: '9', name: { en: 'Basti', hi: 'बस्ती' } }] : [])),
    loadVillages: jest.fn(async () => [
      ['1001', 'Haldi', 'हल्दी', '801', '277001'],
      ['1002', 'Bairia', 'बैरिया', '801', '277201'],
    ]),
    lookupPin: jest.fn(async (pin: string) => (pin === '277201' ? { state: UP, district: BALLIA, villages: [['1002', 'Bairia', 'बैरिया', '801', '277201']] } : null)),
    locatePlace: jest.fn(async (q: PlacesLocateQuery) => {
      if (q.kind === 'district') return { lat: 25.8, lng: 84.1, bbox: BALLIA_BOX, approx: false, zoom: 11 };
      if (q.kind === 'state') return { lat: 27, lng: 80.9, bbox: [77, 23.8, 84.7, 30.4], approx: false, zoom: 7 };
      if (q.lgd === '1001') return { lat: 25.76, lng: 84.15, approx: false, zoom: 15 };
      return { lat: 25.79, lng: 84.2, approx: true, zoom: 12 };
    }),
  };
});

async function open() {
  await AsyncStorage.setItem('anvaddya.profile.u1', 'UP');
  await render(
    <I18nProvider initial="en">
      <LandScreen />
    </I18nProvider>,
  );
  await screen.findByTestId('land-search');
}
const type = (text: string) => fireEvent.changeText(screen.getByTestId('land-search-input'), text);

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  mockCamera = {};
});

describe('A21 Map search bar (Mark land)', () => {
  it.each(['baliya', 'बलिया'])('"%s" finds Ballia; picking it fits the map to the district', async (q) => {
    await open();
    await waitFor(() => expect(screen.getByTestId('land-search-input')).toBeTruthy());
    await type(q);
    const row = await screen.findByTestId('land-search-district-146');
    expect(row).toHaveTextContent(/Ballia district/);
    await fireEvent.press(row);
    expect(locatePlace).toHaveBeenCalledWith({ kind: 'district', lgd: '146', state: '9' });
    await waitFor(() => expect(mockCamera).toMatchObject({ bounds: BALLIA_BOX, duration: 800 }));
    expect(screen.queryByTestId('land-search-approx')).toBeNull();
  });

  it('after the district, a village flies to zoom 15; a village without a point shows the approx chip', async () => {
    await open();
    await type('ballia');
    await fireEvent.press(await screen.findByTestId('land-search-district-146'));
    await type('haldi');
    await fireEvent.press(await screen.findByTestId('land-search-village-1001'));
    await waitFor(() => expect(mockCamera).toMatchObject({ center: [84.15, 25.76], zoom: 15, duration: 800 }));
    expect(screen.queryByTestId('land-search-approx')).toBeNull();
    await type('bairia');
    await fireEvent.press(await screen.findByTestId('land-search-village-1002'));
    expect(locatePlace).toHaveBeenLastCalledWith({ kind: 'village', lgd: '1002', district: '146', sub: '801', state: '9' });
    expect(await screen.findByTestId('land-search-approx')).toHaveTextContent(/zoom in to find your land/);
  });

  it('a PIN finds its village; a state fits the state', async () => {
    await open();
    await type('277201');
    await fireEvent.press(await screen.findByTestId('land-search-pin-277201'));
    await waitFor(() => expect(mockCamera).toMatchObject({ center: [84.2, 25.79], zoom: 12 }));
    await type('haryana');
    await fireEvent.press(await screen.findByTestId('land-search-state-6'));
    expect(locatePlace).toHaveBeenLastCalledWith({ kind: 'state', lgd: '6' });
  });

  it('offline: a village never located falls back to its kept district, marked near', async () => {
    await open();
    await type('ballia');
    await fireEvent.press(await screen.findByTestId('land-search-district-146'));
    jest.mocked(locatePlace).mockImplementationOnce(async () => {
      throw new PlacesOfflineError('/locate');
    });
    await type('haldi');
    await fireEvent.press(await screen.findByTestId('land-search-village-1001'));
    await waitFor(() => expect(mockCamera).toMatchObject({ center: [84.1, 25.8], zoom: 11 }));
    expect(screen.getByTestId('land-search-approx')).toBeTruthy();
  });

  it('no match says so', async () => {
    await open();
    await type('zzzzzz');
    expect(await screen.findByTestId('land-search-none')).toHaveTextContent(/Pick your district first/);
  });
});
