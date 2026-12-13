import { existsSync } from 'fs';
import { join } from 'path';
import type { ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import TabsLayout, { unstable_settings } from '../(tabs)/_layout';
import { I18nProvider } from '@/i18n/context';
import { markSeen, unreadCount } from '@/features/alerts/unread';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  useFocusEffect: jest.fn(),
}));
// The tab navigator is replaced by a stub that renders the custom bar with a fake navigation state.
const mockNavigateToTab = jest.fn();
let mockTabsProps: Record<string, unknown> = {};
jest.mock('expo-router/js-tabs', () => {
  const Tabs = (props: { tabBar: (p: unknown) => ReactNode; children: ReactNode } & Record<string, unknown>) => {
    mockTabsProps = props;
    const names = ['today', 'mandi', 'seva', 'more'];
    return props.tabBar({ state: { index: 1, routes: names.map((name) => ({ name, key: `${name}-key` })) }, navigateToTab: mockNavigateToTab });
  };
  Tabs.Screen = () => null;
  return { Tabs };
});
jest.mock('@/features/today/api', () => ({ actedAlerts: jest.fn(async () => new Set(['acted1'])) }));

const wrap = (ui: ReactNode) => <I18nProvider initial="en">{ui}</I18nProvider>;

beforeEach(() => {
  jest.clearAllMocks();
  void AsyncStorage.clear();
});

describe('U3 bottom tabs', () => {
  it('shows Home, Mandi, Crop doctor, Seva, More with icon + word; the open tab is selected', async () => {
    await render(wrap(<TabsLayout />));
    for (const word of ['Home', 'Mandi', 'Crop doctor', 'Seva', 'More']) expect(screen.getByText(word)).toBeTruthy();
    expect(screen.getByTestId('tab-mandi')).toBeSelected();
    expect(screen.getByTestId('tab-today')).not.toBeSelected();
  });

  it('a tab switches by route key; the centre button opens Crop doctor (Coming soon)', async () => {
    await render(wrap(<TabsLayout />));
    await fireEvent.press(screen.getByTestId('tab-seva'));
    expect(mockNavigateToTab).toHaveBeenCalledWith('seva-key');
    await fireEvent.press(screen.getByTestId('tab-centre'));
    expect(router.push).toHaveBeenCalledWith('/soon/crop_doctor');
  });

  it('Android back on any tab goes to Home first (then the app exits)', async () => {
    await render(wrap(<TabsLayout />));
    expect(mockTabsProps.backBehavior).toBe('initialRoute');
    expect(unstable_settings.initialRouteName).toBe('today');
  });

  it('every old route still has a screen (deep links from push and WhatsApp keep working)', () => {
    const app = join(__dirname, '..');
    const files: Record<string, string> = {
      '/today': '(tabs)/today.tsx',
      '/mandi': '(tabs)/mandi.tsx',
      '/seva': '(tabs)/seva.tsx',
      '/mandi/trend': 'mandi/trend.tsx',
      '/inbox': 'inbox.tsx',
      '/farm': 'farm/index.tsx',
      '/profile': 'profile.tsx',
      '/schemes': 'schemes.tsx',
      '/insurance': 'insurance.tsx',
      '/weather': 'weather.tsx',
      '/requests': 'requests.tsx',
      '/alert/[id]': 'alert/[id].tsx',
      '/soon/[key]': 'soon/[key].tsx',
    };
    for (const [route, file] of Object.entries(files)) expect([route, existsSync(join(app, file))]).toEqual([route, true]);
  });
});

describe('U3 bell badge (no extra reads)', () => {
  it('the newest alert counts until the inbox shows it or the farmer acts on it', async () => {
    expect(await unreadCount(undefined)).toBe(0);
    expect(await unreadCount('a1')).toBe(1);
    expect(await unreadCount('acted1')).toBe(0);
    await markSeen(['a1']);
    expect(await unreadCount('a1')).toBe(0);
  });
});
