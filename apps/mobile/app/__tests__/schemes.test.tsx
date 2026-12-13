import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import SchemesScreen from '../schemes';
import InsuranceScreen from '../insurance';
import { I18nProvider } from '@/i18n/context';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/profile/api', () => ({ farmerPlace: jest.fn(async () => ({ stateId: 'UP', districtId: 'up-ballia' })) }));
jest.mock('@/features/plan/plan', () => ({ istToday: () => '2026-12-13' }));
jest.mock('@/features/content/api', () => {
  const c = jest.requireActual('@anvaddya/content');
  return { loadContent: jest.fn(async () => ({ bundle: { ...c, version: 'v1' }, from: 'cache', raw: JSON.stringify({ schemes: c.schemes }) })) };
});
jest.mock('@/features/today/api', () => {
  const c = jest.requireActual('@anvaddya/content');
  const v = c.variants.find((x: { id: string }) => x.id === 'wheat-up-east-rabi');
  const home = { crops: [{ planId: 'cp1', plotId: 'p1', cropId: 'wheat', day: 10, totalDays: 120, stageKey: v.stages[0].key }] };
  return { useHome: () => ({ home, fromCache: false, loading: false }) };
});

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);

it('F34 lists central and UP schemes with documents; Help me apply opens F25 prefilled', async () => {
  await wrap(<SchemesScreen />);
  expect(await screen.findByTestId('scheme-pm-kisan')).toBeTruthy();
  expect(screen.getByTestId('scheme-up-krishi-yantra')).toBeTruthy();
  expect(screen.queryByTestId('scheme-hr-bhavantar-bharpai')).toBeNull();
  expect(screen.getByTestId('scheme-pm-kisan-docs')).toHaveTextContent(/Documents needed/);
  await fireEvent.press(screen.getByTestId('scheme-pm-kisan-apply'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/request', params: { type: 'scheme_help', refId: 'pm-kisan' } });
});

it('F35 shows PMFBY last dates, marks rabi for my wheat, and Help me claim opens F25', async () => {
  await wrap(<InsuranceScreen />);
  expect(await screen.findByTestId('insurance-pmfby')).toBeTruthy();
  expect(screen.getByTestId('insurance-pmfby-rabi')).toHaveTextContent(/Rabi crops: Last date/);
  expect(screen.getByTestId('insurance-pmfby-rabi-mine')).toBeTruthy();
  expect(screen.queryByTestId('insurance-pmfby-kharif-mine')).toBeNull();
  await fireEvent.press(screen.getByTestId('insurance-pmfby-claim'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/request', params: { type: 'insurance_help', refId: 'pmfby' } });
});
