import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import TimelineScreen from '../[planId]';
import CareScreen from '../care';
import AddScreen from '../add';
import { I18nProvider } from '@/i18n/context';
import { saveRunningCrop, saveTaskDone } from '@/features/crops/api';
import { addDays, istToday } from '@/features/plan/plan';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/content/api', () => {
  const d = jest.requireActual('@anvaddya/content');
  return { loadContent: jest.fn(async () => ({ bundle: { version: 'cv1', crops: d.crops, variants: d.variants, careTemplates: d.careTemplates }, from: 'cache', raw: '{}' })) };
});
jest.mock('@/features/plots/api', () => ({
  loadPlots: jest.fn(async () => [{ id: 'p1', name: 'North field', areaAcres: 1.65, agroRegionId: 'middle-gangetic-up' }]),
  activeCropsByPlot: jest.fn(async () => ({})),
}));
let mockDone: string[] = [];
const mockSowDate = () => new Date(Date.now() + 5.5 * 3600_000 - 30 * 86_400_000).toISOString().slice(0, 10);
jest.mock('@/features/crops/api', () => ({
  loadPlan: jest.fn(async () => ({ id: 'cp1', plotId: 'p1', cropId: 'wheat', variantId: 'wheat-up-east-rabi', contentVersion: 'cv1', sowDate: mockSowDate(), areaAcres: 1.65, status: 'active', schemaVersion: 1 })),
  doneTaskKeys: jest.fn(async () => new Set(mockDone)),
  saveTaskDone: jest.fn(() => ({ id: 'log1', written: Promise.resolve() })),
  saveRunningCrop: jest.fn(() => ({ id: 'cpNew', written: Promise.resolve() })),
}));

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const press = (id: string) => fireEvent.press(screen.getByTestId(id));

beforeEach(() => {
  jest.clearAllMocks();
  mockDone = [];
  mockParams = { planId: 'cp1' };
});

describe('F19 Crop timeline', () => {
  it('a crop sown 30 days ago shows day 31 and its stage; I did it writes one log', async () => {
    await wrap(<TimelineScreen />);
    expect(await screen.findByTestId('crop-day')).toHaveTextContent('Day 31 of 130');
    expect(screen.getByTestId('crop-stage')).toHaveTextContent('Stage: Tillering & Vegetative');
    // The picture: vegetative plant with today's weeding hint.
    expect(screen.getByTestId('crop-plant-plant-stage-2-vegetative')).toBeTruthy();
    expect(screen.getByTestId('crop-plant-task-weed')).toBeTruthy();
    expect(screen.getByTestId('crop-plant').props.accessibilityLabel).toMatch(/Wheat plant, 23% through its season/);
    // Weeding is due on day 30 (yesterday) and not done.
    await press('task-wheat-weed-done');
    expect(saveTaskDone).toHaveBeenCalledTimes(1);
    expect((saveTaskDone as jest.Mock).mock.calls[0]).toEqual(['f1', { kind: 'task_done', planId: 'cp1', plotId: 'p1', taskKey: 'wheat-weed', date: istToday(), schemaVersion: 1 }]);
    expect(await screen.findByTestId('task-wheat-weed-due')).toHaveTextContent(/Done/);
    expect(screen.queryByTestId('task-wheat-weed-done')).toBeNull();
    // Later phases are only Coming soon.
    expect(screen.getByTestId('crop-logHarvest')).toHaveTextContent(/Coming soon/);
    await press('crop-care');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/crop/care', params: { planId: 'cp1' } });
  });
});

describe('F20 Care plan', () => {
  it('every task by stage, organic first, done ones marked', async () => {
    mockDone = ['wheat-sow'];
    await wrap(<CareScreen />);
    await screen.findByTestId('care-stage-germination');
    expect(screen.getByTestId('task-wheat-sow-due')).toHaveTextContent(/Done/);
    expect(screen.getByTestId('task-wheat-sow-organic')).toHaveTextContent('Trichoderma 5 g per kg seed');
    expect(screen.getByTestId('care-stage-vegetative')).toBeTruthy();
  });
});

describe('F18 Add a running crop', () => {
  it('saves wheat sown a week ago on the whole field, then opens the timeline', async () => {
    mockParams = { plotId: 'p1' };
    await wrap(<AddScreen />);
    await screen.findByTestId('add-crop-wheat');
    await press('add-crop-wheat');
    await press('add-week-earlier');
    expect(screen.getByTestId('add-date')).toHaveTextContent(addDays(istToday(), -7));
    // Never in the future.
    await press('add-week-later');
    await press('add-later');
    expect(screen.getByTestId('add-date')).toHaveTextContent(istToday());
    await press('add-week-earlier');
    await press('add-save');
    expect(saveRunningCrop).toHaveBeenCalledWith('f1', {
      plotId: 'p1', cropId: 'wheat', variantId: 'wheat-up-east-rabi', contentVersion: 'cv1', sowDate: addDays(istToday(), -7), areaAcres: 1.65, status: 'active', schemaVersion: 1,
    });
    expect(await screen.findByTestId('add-message')).toHaveTextContent(/Saved. Opening the timeline/);
  });
});
