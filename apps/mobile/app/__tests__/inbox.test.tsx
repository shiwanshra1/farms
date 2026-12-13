import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import InboxScreen from '../inbox';
import { I18nProvider } from '@/i18n/context';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/content/api', () => ({ loadContent: jest.fn(async () => ({ bundle: {}, from: 'cache', raw: '{}' })) }));
jest.mock('@/features/alerts/api', () => {
  const c = jest.requireActual('@anvaddya/content');
  const tpl = c.careTemplates.find((x: { id: string }) => x.id === 'care-wheat-v1');
  const sow = new Date(Date.now() + 5.5 * 3600_000 - 20 * 86_400_000).toISOString().slice(0, 10);
  return {
    loadReminderCrops: jest.fn(async () => [{ planId: 'cp1', sowDate: sow, cropName: 'Wheat', template: tpl, done: new Set() }]),
    loadAlerts: jest.fn(async () => [{ id: 'a1', kind: 'risk', title: { en: 'Heavy rain on Friday', hi: 'शुक्रवार को भारी बारिश' }, body: { en: 'Drain the field.', hi: 'खेत से पानी निकालें।' }, sentAtMs: 1, read: false }]),
  };
});

it('F40 lists the task due tomorrow and alerts; Open goes to the crop', async () => {
  await render(
    <I18nProvider initial="en">
      <InboxScreen />
    </I18nProvider>,
  );
  const card = await screen.findByTestId('inbox-task-cp1-wheat-cri-irrigate');
  expect(card).toHaveTextContent(/Wheat: First irrigation \(CRI stage\)/);
  expect(card).toHaveTextContent(/Due /);
  expect(screen.getByTestId('inbox-alert-a1')).toHaveTextContent(/Heavy rain on Friday/);
  await fireEvent.press(screen.getByTestId('inbox-task-cp1-wheat-cri-irrigate-open'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/crop/[planId]', params: { planId: 'cp1' } });
});
