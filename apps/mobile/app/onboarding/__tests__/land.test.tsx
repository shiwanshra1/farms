import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import LandScreen from '../land';
import { I18nProvider } from '@/i18n/context';
import { loadDrafts } from '@/features/plots/drafts';
import { savePlotBoundary } from '@/features/plots/api';
import { boundaryPatch, checkPlot } from '@/features/plots/draw';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() }, useLocalSearchParams: () => mockParams }));
jest.mock('@/features/plots/api', () => ({
  loadPlotCached: jest.fn(async () => ({
    id: 'p1', name: 'North field', stateId: 'UP',
    boundary: [{ lat: 25.76, lng: 84.15 }, { lat: 25.76, lng: 84.1508 }, { lat: 25.7606, lng: 84.1508 }, { lat: 25.7606, lng: 84.15 }],
    centroid: { lat: 25.7603, lng: 84.1504 },
  })),
  savePlotBoundary: jest.fn(async () => undefined),
}));
jest.mock('@/features/auth/session', () => ({ useSession: () => ({ status: 'signedIn', user: { uid: 'u1' } }) }));
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/profile/api', () => ({ farmerState: jest.fn(async () => 'UP') }));
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = jest.requireActual('react-native');
  const React = jest.requireActual('react');
  return {
    Map: ({ children, testID, onPress }: { children: unknown; testID: string; onPress: unknown }) =>
      React.createElement(View, { testID, onPress }, children),
    Camera: () => null,
    GeoJSONSource: ({ children }: { children: unknown }) => children,
    Layer: () => null,
  };
});
type Watcher = (loc: { coords: { latitude: number; longitude: number; accuracy: number | null }; timestamp?: number }) => void;
let watcher: Watcher | null = null;
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getLastKnownPositionAsync: jest.fn(async () => null),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 25.76, longitude: 84.15, accuracy: 6 } })),
  watchPositionAsync: jest.fn(async (_opts: unknown, cb: Watcher) => {
    watcher = cb;
    return { remove: jest.fn() };
  }),
}));

const LAT = 25.76;
const LNG = 84.15;
const corners: [number, number][] = [
  [LNG, LAT],
  [LNG + 0.0008, LAT],
  [LNG + 0.0008, LAT + 0.0006],
  [LNG, LAT + 0.0006],
];

async function open() {
  await AsyncStorage.setItem('anvaddya.profile.u1', 'UP');
  await render(
    <I18nProvider initial="en">
      <LandScreen />
    </I18nProvider>,
  );
  await screen.findByTestId('land');
}
const tapMap = (lngLat: [number, number]) => fireEvent.press(screen.getByTestId('land-map'), { nativeEvent: { lngLat } });

beforeEach(async () => {
  mockParams = {};
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

describe('F05 Mark land screen', () => {
  it('tap corners: live area in acre and bigha; saves the plot', async () => {
    await open();
    for (const c of corners) await tapMap(c);
    expect(screen.getByTestId('land-points')).toHaveTextContent(/4 corners$/);
    expect(screen.getByTestId('land-area')).toHaveTextContent(/^1\.\d acre · \d+\.?\d? bigha$/);
    await fireEvent.press(screen.getByTestId('land-save'));
    const [draft] = await loadDrafts('u1');
    expect(draft).toMatchObject({ name: 'Field 1', mode: 'tap', localUnit: 'bigha', geohash: expect.any(String) });
    expect(draft!.areaAcres).toBeGreaterThan(1);
    expect(screen.getByTestId('land-saved-count')).toHaveTextContent('1 plot saved');
    expect(screen.getByTestId('land-points')).toHaveTextContent(/0 corners$/);
  });

  it('a self-intersecting boundary is refused with a clear message', async () => {
    await open();
    for (const c of [corners[0]!, corners[2]!, corners[1]!, corners[3]!]) await tapMap(c);
    await fireEvent.press(screen.getByTestId('land-save'));
    expect(screen.getByTestId('land-problem')).toHaveTextContent(/lines cross/);
    expect(await loadDrafts('u1')).toEqual([]);
  });

  it('undo removes the last corner; clear removes all', async () => {
    await open();
    for (const c of corners.slice(0, 3)) await tapMap(c);
    await fireEvent.press(screen.getByTestId('land-undo'));
    expect(screen.getByTestId('land-points')).toHaveTextContent(/2 corners$/);
    await fireEvent.press(screen.getByTestId('land-clear'));
    expect(screen.getByTestId('land-points')).toHaveTextContent(/0 corners$/);
  });

  it('walk mode drops GPS points worse than 15 m', async () => {
    await open();
    await fireEvent.press(screen.getByTestId('mode-walk'));
    await fireEvent.press(screen.getByTestId('walk-start'));
    expect(Location.watchPositionAsync).toHaveBeenCalledWith(
      expect.objectContaining({ distanceInterval: 5, timeInterval: 3000 }),
      expect.any(Function),
    );
    let clock = 0;
    const send = (c: [number, number], accuracy: number) =>
      act(() => watcher!({ coords: { latitude: c[1], longitude: c[0], accuracy }, timestamp: (clock += 60_000) }));
    await send(corners[0]!, 5);
    await send([LNG + 0.0004, LAT + 0.0003], 40); // weak fix inside the field: dropped
    await send(corners[1]!, 8);
    await send(corners[2]!, 12);
    await send(corners[3]!, 15);
    expect(screen.getByTestId('land-walking')).toHaveTextContent(/4 points$/);
    expect(screen.getByTestId('land-accuracy')).toHaveTextContent(/15 m$/);
    await fireEvent.press(screen.getByTestId('walk-stop'));
    await fireEvent.press(screen.getByTestId('land-save'));
    expect(await loadDrafts('u1')).toEqual([expect.objectContaining({ mode: 'walk', boundary: expect.any(Array) })]);
    expect((await loadDrafts('u1'))[0]!.boundary).toHaveLength(4);
  });

  it('from My Farm: names the plot after the saved ones; Next goes to soil and water only', async () => {
    mockParams = { add: '1', count: '2' };
    await open();
    for (const c of corners) await tapMap(c);
    await fireEvent.press(screen.getByTestId('land-save'));
    expect((await loadDrafts('u1'))[0]!.name).toBe('Field 3');
    await fireEvent.press(screen.getByTestId('land-next'));
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/onboarding/farm', params: { add: '1' } });
  });
});

describe('A34 Edit boundary', () => {
  it('starts from the saved corners; Save writes the new boundary with everything derived from it', async () => {
    mockParams = { edit: 'p1' };
    await open();
    expect(await screen.findByTestId('land-points')).toHaveTextContent(/4 corners$/);
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
    // Undo one corner and add a farther one: the plot grows.
    await fireEvent.press(screen.getByTestId('land-undo'));
    await tapMap([LNG, LAT + 0.0012]);
    await fireEvent.press(screen.getByTestId('land-save'));
    expect(savePlotBoundary).toHaveBeenCalledTimes(1);
    const [fid, pid, patch] = (savePlotBoundary as jest.Mock).mock.calls[0];
    expect([fid, pid]).toEqual(['f1', 'p1']);
    const check = checkPlot(patch.boundary, 'UP');
    if (!check.ok) throw new Error('bad plot');
    expect(patch).toEqual({ ...boundaryPatch(patch.boundary, check.geometry), name: 'North field' });
    expect(patch.areaAcres).toBeGreaterThan(1.2);
    expect(patch.h3Cell).toMatch(/^87/);
    expect(await loadDrafts('u1')).toEqual([]);
    expect(router.back).toHaveBeenCalled();
    expect(screen.queryByTestId('land-next')).toBeNull();
  });
});
