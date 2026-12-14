import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import TodayScreen from '../(tabs)/today';
import AlertScreen from '../alert/[id]';
import WeatherScreen from '../weather';
import { I18nProvider } from '@/i18n/context';
import { markAlert, remindTomorrow } from '@/features/today/api';
import { saveTaskDone } from '@/features/crops/api';

const TODAY = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const day = (n: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
  useLocalSearchParams: () => ({ id: 'ev1' }),
  Link: ({ children }: { children: unknown }) => children,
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
const mockDevTools = jest.fn(() => false);
jest.mock('@/lib/devTools', () => ({ devToolsOn: () => mockDevTools() }));
jest.mock('@/features/alerts/RemindersSync', () => ({ requestReminderSync: jest.fn() }));
jest.mock('@/features/crops/api', () => ({ saveTaskDone: jest.fn(() => ({ id: 'l1', written: Promise.resolve() })) }));
jest.mock('@/features/alerts/api', () => {
  const c = jest.requireActual('@anvaddya/content');
  const tpl = c.careTemplates.find((x: { id: string }) => x.id === 'care-wheat-v1');
  const task = tpl.tasks.find((x: { dayOffset: number }) => x.dayOffset > 0) ?? tpl.tasks[0];
  const sow = new Date(Date.now() + 5.5 * 3600_000 - task.dayOffset * 86_400_000).toISOString().slice(0, 10);
  return { loadReminderCrops: jest.fn(async () => [{ planId: 'cp1', sowDate: sow, cropName: 'Wheat', template: tpl, done: new Set() }]) };
});
jest.mock('@/features/today/api', () => {
  const days = Array.from({ length: 10 }, (_, i) => ({
    date: new Date(Date.parse(`${new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
    tMaxC: 24,
    tMinC: 9,
    rainMm: i === 2 ? 120 : 0,
    windKmh: 8,
    symbol: i === 2 ? 'heavyrain' : 'clearsky_day',
  }));
  const home = {
    farmerId: 'f1',
    weather: { cell: 'c1', days, risk: true },
    topAlert: { alertId: 'ev1', kind: 'risk', threat: 'heavy_rain', title: { en: 'Heavy rain', hi: 'भारी बारिश' }, body: { en: 'From day 3. Clear the drains.', hi: 'नालियाँ साफ़ करें।' } },
    crops: [{ planId: 'cp1', plotId: 'p1', cropId: 'wheat', day: 34, totalDays: 120, stageKey: 'vegetative' }],
    priceNudge: { cropId: 'wheat', mandi: 'Ballia', priceRsPerQtl: 2600, changePct: 4 },
    suggestions: [
      { id: 'weather_prep::ev1', kind: 'weather_prep', priority: 90, titleKey: 'suggest.weather_prep.title', bodyKey: 'suggest.weather_prep.body', params: { threat: 'heavy_rain', from: '2026-12-16', to: '2026-12-17' }, action: { route: '/weather', label: 'suggest.weather_prep.action' }, expiresOn: '2026-12-17' },
      { id: 'task_due:cp1:t1', kind: 'task_due', priority: 80, planId: 'cp1', titleKey: 'suggest.task_due.title', bodyKey: 'suggest.task_due.body', params: { crop: 'wheat', task: 'spray', when: 'tomorrow' }, action: { route: '/crop/cp1', label: 'suggest.task_due.action' }, expiresOn: '2026-12-15' },
      { id: 'insurance_deadline::pmfby', kind: 'insurance_deadline', priority: 70, titleKey: 'suggest.insurance_deadline.title', bodyKey: 'suggest.insurance_deadline.body', params: { scheme: 'pmfby', date: '2026-12-31' }, action: { route: '/insurance', label: 'suggest.insurance_deadline.action' }, expiresOn: '2026-12-31' },
      { id: 'complete_profile::village', kind: 'complete_profile', priority: 30, titleKey: 'suggest.complete_profile.title', bodyKey: 'suggest.complete_profile.body', params: {}, action: { route: '/profile-edit', label: 'suggest.complete_profile.action' }, expiresOn: '2026-12-21' },
    ],
    bundleVersion: 'v1',
    builtAt: new Date(),
  };
  return {
    useHome: () => ({ home, fromCache: false, loading: false }),
    cachedFirstName: jest.fn(async () => 'Ramesh'),
    actedAlerts: jest.fn(async () => new Set()),
    rememberActed: jest.fn(async () => undefined),
    markAlert: jest.fn(async () => undefined),
    remindTomorrow: jest.fn(async () => new Date()),
    loadAlert: jest.fn(async () => ({ kind: 'risk', threat: 'heavy_rain', title: home.topAlert.title, body: home.topAlert.body, sentVia: ['app'], sentAt: new Date() })),
  };
});

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);

it('F10 shows greeting, 4-day weather with risk, top alert, tasks, crop card and price', async () => {
  await wrap(<TodayScreen />);
  expect(await screen.findByText('Namaste, Ramesh')).toBeTruthy();
  expect(screen.getByTestId('today-risk')).toHaveTextContent(/Risk in the next 10 days/);
  // The forecast lives inside the crop card: tap its sky to see the next days.
  expect(screen.queryByTestId(`today-day-${TODAY}`)).toBeNull();
  await fireEvent.press(screen.getByTestId('home-card-cp1-weather'));
  expect(screen.getByTestId(`today-day-${TODAY}`)).toBeTruthy();
  expect(screen.getByTestId(`today-day-${day(3)}`)).toBeTruthy();
  expect(screen.queryByTestId(`today-day-${day(4)}`)).toBeNull();
  expect(screen.getByTestId('today-alert')).toHaveTextContent(/Clear the drains/);
  expect(screen.getByTestId('home-card-cp1-days').props.accessibilityLabel).toBe('34 days since sowing · 86 days to harvest');
  expect(screen.getByTestId('today-price')).toHaveTextContent(/Wheat at Ballia: ₹2,600 per quintal/);
  expect(screen.getByTestId('today-price-move')).toHaveTextContent(/Up 4% in a week/);

  await fireEvent.press(screen.getByTestId('today-alert-remind'));
  expect(remindTomorrow).toHaveBeenCalledWith('ev1', 'Heavy rain', 'From day 3. Clear the drains.', TODAY);
  expect(await screen.findByTestId('today-note')).toHaveTextContent(/remind you tomorrow/);
  await fireEvent.press(screen.getByTestId('today-alert-open'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/alert/[id]', params: { id: 'ev1' } });
  await fireEvent.press(screen.getByTestId('today-alert-done'));
  expect(markAlert).toHaveBeenCalledWith('f1', 'ev1', 'done');
  expect(screen.queryByTestId('today-alert')).toBeNull();
});

it('F10 task row: I did it writes a log and leaves the list', async () => {
  await wrap(<TodayScreen />);
  const done = (await screen.findAllByText('I did it'))[0]!;
  await fireEvent.press(done);
  expect(saveTaskDone).toHaveBeenCalledWith('f1', expect.objectContaining({ kind: 'task_done', planId: 'cp1', plotId: 'p1' }));
  expect(await screen.findByTestId('today-no-tasks')).toBeTruthy();
});

it('F11 shows the threat and playbook steps; I have done this records it', async () => {
  await wrap(<AlertScreen />);
  expect(await screen.findByTestId('alert-threat')).toHaveTextContent(/Heavy rain/);
  expect(screen.getByTestId('alert-steps')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('alert-done'));
  expect(markAlert).toHaveBeenCalledWith('f1', 'ev1', 'done');
  expect(await screen.findByTestId('alert-note')).toHaveTextContent(/Thank you/);
});

it('F12 lists 10 days, highlights the risk day and opens its detail', async () => {
  await wrap(<WeatherScreen />);
  expect(await screen.findByTestId(`weather-day-${day(9)}`)).toBeTruthy();
  expect(screen.getByTestId(`weather-day-${day(2)}-risk`)).toHaveTextContent(/Risk/);
  expect(screen.queryByTestId(`weather-day-${day(1)}-risk`)).toBeNull();
  await fireEvent.press(screen.getByTestId(`weather-day-${day(2)}-toggle`));
  expect(screen.getByTestId(`weather-day-${day(2)}-detail`)).toHaveTextContent(/Heavy rain/);
});

it('U1 release build: no developer entry on Today; dev build shows it', async () => {
  mockDevTools.mockReturnValue(false);
  await wrap(<TodayScreen />);
  expect(await screen.findByText('Namaste, Ramesh')).toBeTruthy();
  expect(screen.queryByTestId('today-dev')).toBeNull();
  expect(screen.queryByTestId('today-more')).toBeNull();
  await screen.unmount();
  mockDevTools.mockReturnValue(true);
  await wrap(<TodayScreen />);
  expect(await screen.findByTestId('today-dev')).toBeTruthy();
});

it('U8 Home shows the top 3 suggestions in words, each opening its screen', async () => {
  await wrap(<TodayScreen />);
  const strip = await screen.findByTestId('today-suggestions');
  expect(strip).toHaveTextContent(/Suggestions for you/);
  expect(screen.getByTestId('today-suggestion-weather_prep')).toHaveTextContent(/Get ready: Heavy rain/);
  expect(screen.getByTestId('today-suggestion-weather_prep')).toHaveTextContent(/16 December to 17 December/);
  expect(screen.getByTestId('today-suggestion-task_due')).toHaveTextContent(/Wheat: spraying tomorrow/);
  expect(screen.getByTestId('today-suggestion-insurance_deadline')).toHaveTextContent(/closes on 31 December/);
  expect(screen.queryByTestId('today-suggestion-complete_profile')).toBeNull();
  for (const [kind, route] of [['weather_prep', '/weather'], ['task_due', '/crop/cp1'], ['insurance_deadline', '/insurance']] as const) {
    await fireEvent.press(screen.getByTestId(`today-suggestion-${kind}-action`));
    expect(router.push).toHaveBeenCalledWith(route);
  }
});
