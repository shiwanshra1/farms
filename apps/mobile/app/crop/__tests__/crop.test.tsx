import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import TimelineScreen from '../[planId]';
import CareScreen from '../care';
import AddScreen from '../add';
import { I18nProvider } from '@/i18n/context';
import { saveRunningCrop, saveTaskDone } from '@/features/crops/api';
import { loadPlotCached } from '@/features/plots/api';
import { addDays, istToday } from '@/features/plan/plan';

let mockParams: Record<string, string> = {};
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
const mockIst = (n: number) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const mockWeather = {
  cell: '873c10471ffffff',
  risk: true,
  days: [0, 1, 2, 3].map((n) => ({ date: mockIst(n), tMinC: 12, tMaxC: 24, rainMm: n === 2 ? 70 : 0, windKmh: 8, symbol: n === 2 ? 'heavyrain' : 'clearsky_day' })),
};
jest.mock('@/lib/firebase', () => ({ firestore: jest.fn(), auth: jest.fn() }));
jest.mock('@/features/content/api', () => {
  const d = jest.requireActual('@anvaddya/content');
  return { loadContent: jest.fn(async () => ({ bundle: { version: 'cv1', crops: d.crops, variants: d.variants, careTemplates: d.careTemplates, playbooks: d.playbooks, organic: d.organic }, from: 'cache', raw: '{}' })) };
});
jest.mock('@/features/plots/api', () => ({
  loadPlots: jest.fn(async () => [{ id: 'p1', name: 'North field', areaAcres: 1.65, agroRegionId: 'middle-gangetic-up' }]),
  activeCropsByPlot: jest.fn(async () => ({})),
  loadPlotCached: jest.fn(async () => ({
    id: 'p1',
    name: 'North field',
    areaAcres: 1.6512,
    h3Cell: '873c10471ffffff',
    boundary: [
      { lat: 25.7, lng: 84.1 },
      { lat: 25.701, lng: 84.1 },
      { lat: 25.701, lng: 84.101 },
    ],
  })),
}));
let mockDone: string[] = [];
const mockSowDate = () => new Date(Date.now() + 5.5 * 3600_000 - 30 * 86_400_000).toISOString().slice(0, 10);
jest.mock('@/features/crops/api', () => ({
  loadPlan: jest.fn(async () => ({ id: 'cp1', plotId: 'p1', cropId: 'wheat', variantId: 'wheat-up-east-rabi', contentVersion: 'cv1', sowDate: mockSowDate(), areaAcres: 1.65, status: 'active', schemaVersion: 1 })),
  doneTaskKeys: jest.fn(async () => new Set(mockDone)),
  saveTaskDone: jest.fn(() => ({ id: 'log1', written: Promise.resolve() })),
  saveVariety: jest.fn(async () => undefined),
  saveRunningCrop: jest.fn(() => ({ id: 'cpNew', written: Promise.resolve() })),
}));

jest.mock('@/features/today/api', () => {
  const home = {
    crops: [{ planId: 'cp1', plotId: 'p1', cropId: 'wheat', day: 30, totalDays: 130, stageKey: 'vegetative', earnings: { lowRs: 54720, highRs: 101430, confidence: 'medium' } }],
    suggestions: [
      { id: 'price_rising:cp1:wheat', kind: 'price_rising', priority: 61, planId: 'cp1', titleKey: 'suggest.price_rising.title', bodyKey: 'suggest.price_rising.body', params: { crop: 'wheat', month: '2027-03', pct: 9 }, action: { route: '/mandi', label: 'suggest.price_rising.action' }, expiresOn: '2026-12-21' },
      { id: 'task_due:cp9:t1', kind: 'task_due', priority: 80, planId: 'cp9', titleKey: 'suggest.task_due.title', bodyKey: 'suggest.task_due.body', params: { crop: 'mustard', task: 'spray', when: 'today' }, expiresOn: '2026-12-14' },
    ],
  };
  return { useHome: () => ({ home: { ...home, weather: mockWeather }, fromCache: false, loading: false }) };
});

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
    // Done tasks leave the "next tasks" list.
    await waitFor(() => expect(screen.queryByTestId('task-wheat-weed-done')).toBeNull());
    // A24: the log buttons open the log screen for this crop.
    await press('crop-log-harvest');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/log/[planId]', params: { planId: 'cp1', kind: 'harvest', crop: expect.any(String) } });
    expect(screen.queryByTestId('crop-log-feedback')).toBeNull();
    // A34: the variety is saved on the running crop.
    expect(screen.getByTestId('crop-variety-save').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByTestId('crop-variety'), ' HD 2967 ');
    await press('crop-variety-save');
    expect(jest.requireMock('@/features/crops/api').saveVariety).toHaveBeenCalledWith('f1', 'cp1', ' HD 2967 ');
    expect(await screen.findByTestId('crop-variety-msg')).toHaveTextContent('Variety saved.');
    await press('crop-care');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/crop/care', params: { planId: 'cp1' } });
  });
});

describe('U5 Crop detail 1.1', () => {
  it('field outline from the cached plot, stage dates, stats, next tasks and the money card', async () => {
    await wrap(<TimelineScreen />);
    expect(await screen.findByTestId('crop-plot-map')).toBeTruthy();
    expect(loadPlotCached).toHaveBeenCalledWith('f1', 'p1');
    await press('crop-plot');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/farm/[plotId]', params: { plotId: 'p1' } });
    // Stage dates = sow date + each stage's first day; vegetative is current at day 30.
    const sow = mockSowDate();
    const content = jest.requireActual('@anvaddya/content');
    const v = content.variants.find((x: { id: string }) => x.id === 'wheat-up-east-rabi');
    for (const st of v.stages) {
      const el = screen.getByTestId(`crop-stage-${st.key}${st.key === 'vegetative' ? '-now' : ''}`);
      expect(el.props.accessibilityLabel).toContain(`from ${addDays(sow, st.fromDay)}`);
    }
    expect(screen.getByTestId('crop-stat-since')).toHaveTextContent(/30/);
    expect(screen.getByTestId('crop-stat-left')).toHaveTextContent(/100/);
    expect(screen.getByTestId('crop-stat-grown')).toHaveTextContent(/23%/);
    expect(screen.getByTestId('crop-stat-area')).toHaveTextContent(/1.65 acres/);
    expect(screen.getByTestId('crop-money-cost')).toHaveTextContent(/Expected cost ₹/);
    // U8: earnings from the home doc, the projection link, and only this crop's suggestions.
    expect(screen.getByTestId('crop-money-earnings')).toHaveTextContent('Income ₹54,720–₹1,01,430');
    await press('crop-money-open');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/projection/[planId]', params: { planId: 'cp1', crop: 'Wheat' } });
    expect(screen.getByTestId('crop-suggestion-price_rising')).toHaveTextContent(/Wheat prices here usually rise by March \(\+9%\)/);
    expect(screen.queryByTestId('crop-suggestion-task_due')).toBeNull();
    await press('crop-suggestion-price_rising-action');
    expect(router.push).toHaveBeenCalledWith('/mandi');
  });

  it('the speaker reads crop, stage, next task and cost, in Hindi too', async () => {
    await render(<I18nProvider initial="hi"><TimelineScreen /></I18nProvider>);
    await screen.findByTestId('crop-day');
    // The first speaker is the hero card's.
    await fireEvent.press(screen.getAllByRole('button', { name: /सुनें|Listen/ })[0]!);
    const said = (Speech.speak as jest.Mock).mock.calls[0]![0] as string;
    expect(said).toMatch(/^गेहूँ/);
    expect(said).toMatch(/अगला: /);
    expect(said).toMatch(/अनुमानित लागत ₹/);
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
    expect(screen.queryByTestId('care-organic-org-stop-chem')).toBeNull();
  });

  it('A26: a plot moving to organic adds the organic tasks due now, tagged Organic', async () => {
    const mock = loadPlotCached as jest.Mock;
    const before = mock.getMockImplementation()!;
    mock.mockImplementation(async (...a: unknown[]) => ({ ...(await before(...a)), organicStartedOn: istToday() }));
    try {
      await wrap(<CareScreen />);
      expect(await screen.findByTestId('care-organic-org-stop-chem')).toHaveTextContent(/Stop chemical fertiliser and spray.*Organic.*Due · /);
      expect(screen.queryByTestId('care-organic-org-year3')).toBeNull();
    } finally {
      mock.mockImplementation(before);
    }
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

describe('A20 Weather and risk for this crop', () => {
  it('10 days from the home cell (0 reads), the rain day High at this stage, what to do and Book help', async () => {
    mockParams = { planId: 'cp1' };
    await wrap(<TimelineScreen />);
    expect(await screen.findByTestId('crop-weather-days')).toBeTruthy();
    expect(screen.getByTestId(`crop-weather-day-${mockIst(2)}-risk-high`)).toHaveTextContent(/High/);
    expect(screen.getByTestId(`crop-weather-day-${mockIst(1)}`).props.accessibilityLabel).not.toMatch(/Risk/);
    expect(screen.getByTestId('crop-weather-top')).toHaveTextContent(/Heavy rain on .*, crop is at .*Vegetative: High risk/);
    expect(screen.getByTestId('crop-weather-steps')).toBeTruthy();
    await press('crop-weather-book');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/request', params: { type: 'expert_visit' } });
  });
});

