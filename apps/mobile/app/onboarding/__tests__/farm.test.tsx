import { fireEvent, render, screen } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import FarmScreen from '../farm';
import { I18nProvider } from '@/i18n/context';
import { addDraft, loadDrafts } from '@/features/plots/drafts';
import { checkPlot } from '@/features/plots/draw';
import { isFarmDone } from '@/features/onboarding/storage';
import { saveFarm } from '@/features/farm/api';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn() }, useLocalSearchParams: () => mockParams }));
jest.mock('@/features/auth/session', () => ({ useSession: () => ({ status: 'signedIn', user: { uid: 'u1' } }) }));
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/content/api', () => {
  const d = jest.requireActual('@anvaddya/content');
  const bundle = { districts: d.districts, crops: d.crops, variants: d.variants };
  return { loadContent: jest.fn(async () => ({ bundle, from: 'cache', raw: JSON.stringify({ ...bundle, districtSoil: d.districtSoil }) })) };
});
let mockSettle: 'synced' | 'queued' = 'synced';
let mockConfirm: () => void = () => undefined;
jest.mock('@/features/farm/api', () => ({
  farmerInfo: jest.fn(async () => ({ stateId: 'UP', districtId: 'up-ballia' })),
  saveFarm: jest.fn(() => ({ synced: new Promise<void>((r) => (mockConfirm = r)), settled: Promise.resolve(mockSettle) })),
}));

const LAT = 25.76;
const LNG = 84.15;
const square = (d: number) => [
  { lat: LAT + d, lng: LNG },
  { lat: LAT + d, lng: LNG + 0.0008 },
  { lat: LAT + d + 0.0006, lng: LNG + 0.0008 },
  { lat: LAT + d + 0.0006, lng: LNG },
];
async function draft(id: string, name: string, d: number) {
  const c = checkPlot(square(d), 'UP');
  if (!c.ok) throw new Error(c.problem);
  await addDraft('u1', { id, name, boundary: square(d), mode: 'tap', ...c.geometry });
}
async function open() {
  await render(
    <I18nProvider initial="en">
      <FarmScreen />
    </I18nProvider>,
  );
  await screen.findByTestId('farm');
}
const press = (id: string) => fireEvent.press(screen.getByTestId(id));

beforeEach(async () => {
  mockParams = {};
  await AsyncStorage.clear();
  jest.clearAllMocks();
  mockSettle = 'synced';
});

describe('F06–F09 farm screen', () => {
  it('two plots: soil guess, water, history, alerts; one batch with everything; lands on home', async () => {
    await draft('p1', 'Field 1', 0);
    await draft('p2', 'Field 2', 0.01);
    await open();

    // Plot 1: accept the district's soil guess.
    expect(screen.getByTestId('farm-plot')).toHaveTextContent('Field 1 of 2: Field 1');
    expect(screen.getByTestId('soil-guess')).toHaveTextContent(/^Alluvial/);
    await press('soil-yes');
    await press('water-next');
    expect(screen.getByTestId('farm-problem')).toHaveTextContent('Choose at least one.');
    await press('water-canal');
    await press('water-tubewell');
    await press('flood-prone');
    await press('water-next');
    // History: kharif paddy with a flood, rabi left blank.
    await press('season-0-crop-paddy');
    await fireEvent.changeText(screen.getByTestId('season-0-yield'), '18');
    await press('season-0-problem-flood');
    await press('history-save');

    // Plot 2: other soil, rain only, skip history.
    expect(screen.getByTestId('farm-plot')).toHaveTextContent('Field 2 of 2: Field 2');
    await press('soil-others');
    await press('soil-loamy');
    await press('water-rainfed');
    await press('water-next');
    await press('history-skip');

    // Alerts: app is on; add voice.
    await press('channel-voice');
    await press('farm-finish');

    expect(saveFarm).toHaveBeenCalledTimes(1);
    const [farmerId, w] = (saveFarm as jest.Mock).mock.calls[0];
    expect(farmerId).toBe('f1');
    expect(w.channels).toEqual(['app', 'voice']);
    expect(w.plots).toHaveLength(2);
    expect(w.plots[0]).toMatchObject({ id: 'p1', data: { soilType: 'alluvial', soilSource: 'guess', waterSources: ['canal', 'tubewell'], floodProne: true, agroRegionId: 'middle-gangetic-up' } });
    expect(w.plots[1]).toMatchObject({ id: 'p2', data: { soilType: 'loamy', soilSource: 'farmer', waterSources: ['rainfed'] } });
    expect(w.plots[1].data).not.toHaveProperty('floodProne');
    expect(w.history).toEqual([{ id: expect.stringMatching(/^p1_kharif_\d{4}$/), data: expect.objectContaining({ cropId: 'paddy', yieldPerAcre: 18, problems: ['flood'] }) }]);
    expect(await isFarmDone('u1')).toBe(true);
    expect(router.replace).toHaveBeenCalledWith('/');

    // Drafts stay until the server confirms, then go.
    expect(await loadDrafts('u1')).toHaveLength(2);
    mockConfirm();
    await new Promise((r) => setTimeout(r, 0));
    expect(await loadDrafts('u1')).toEqual([]);
  });

  it('offline: says it is saved on the phone and still moves on', async () => {
    mockSettle = 'queued';
    await draft('p1', 'Field 1', 0);
    await open();
    await press('soil-unsure');
    await press('water-pond');
    await press('water-next');
    await press('history-skip');
    await press('channel-app'); // none left
    await press('farm-finish');
    expect(screen.getByTestId('farm-problem')).toHaveTextContent('Choose at least one.');
    await press('channel-whatsapp');
    expect(screen.getByTestId('whatsapp-note')).toBeTruthy();
    await press('farm-finish');
    expect(await screen.findByTestId('farm-notice')).toHaveTextContent(/^Saved on your phone/);
    expect((saveFarm as jest.Mock).mock.calls[0][1].plots[0].data).toMatchObject({ soilType: 'unknown', waterSources: ['pond'] });
    expect(await isFarmDone('u1')).toBe(true);
  });

  it('adding a plot from My Farm: no alerts step, channels untouched, back to My Farm', async () => {
    mockParams = { add: '1' };
    await draft('p3', 'Field 3', 0);
    await open();
    await press('soil-yes');
    await press('water-borewell');
    await press('water-next');
    // A crop picked, then Skip: nothing is saved for history.
    await press('season-0-crop-wheat');
    await press('history-skip');
    expect(saveFarm).toHaveBeenCalledTimes(1);
    const w = (saveFarm as jest.Mock).mock.calls[0][1];
    expect(w).not.toHaveProperty('channels');
    expect(w.history).toEqual([]);
    expect(w.plots[0]).toMatchObject({ id: 'p3', data: { waterSources: ['borewell'] } });
    expect(screen.queryByTestId('channel-app')).toBeNull();
    expect(router.replace).toHaveBeenCalledWith('/farm');
  });
});
