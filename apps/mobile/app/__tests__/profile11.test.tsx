import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Share } from 'react-native';
import ProfileScreen from '../profile';
import FarmRecordsScreen from '../farm-records';
import SettingsScreen from '../settings';
import AboutScreen from '../about';
import { I18nProvider } from '@/i18n/context';
import { SettingsProvider } from '@/features/settings/settings';
import { AppText } from '@/components';
import { fileNomination, saveRecords } from '@/features/me/api';
import { requestReminderSync } from '@/features/alerts/RemindersSync';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }, useLocalSearchParams: () => ({}) }));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({
  SignInFailure: class extends Error {},
  currentFarmerId: jest.fn(async () => 'f1'),
  linkedLogins: jest.fn(async () => ({ google: true, whatsapp: false })),
  linkGoogle: jest.fn(),
  signOut: jest.fn(async () => undefined),
}));
jest.mock('@react-native-firebase/firestore', () => ({ deleteField: () => '<delete>' }));
jest.mock('@/features/me/api', () => {
  const actual = jest.requireActual('@/features/me/api');
  return {
    recordsPatch: actual.recordsPatch,
    nomineeChanged: actual.nomineeChanged,
    fileNomination: jest.fn(async () => undefined),
    loadDetails: jest.fn(async () => ({ name: 'Ramesh', villageName: 'Rampur', districtId: null, stateId: null, language: 'en', phone: null, email: null, channels: ['app'] })),
    loadRecords: jest.fn(async () => ({ kisanId: '', kccHolder: null, pmKisan: true, upiId: '', nomineeName: '', nomineePhone: '', nomineeRelation: '' })),
    saveRecords: jest.fn(async () => undefined),
    loadNotifyMe: jest.fn(async () => []),
    setNotifyMe: jest.fn(async () => undefined),
  };
});
jest.mock('@/features/alerts/RemindersSync', () => ({ requestReminderSync: jest.fn() }));

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);

it('U10 Profile: sections, and every row opens its screen', async () => {
  await wrap(<ProfileScreen />);
  await screen.findByTestId('profile-details');
  for (const sec of ['farm', 'records', 'more', 'app']) expect(screen.getByTestId(`profile-section-${sec}`)).toBeTruthy();
  const rows: [string, unknown][] = [
    ['profile-farms', '/farm'],
    ['profile-crops', '/farm'],
    ['profile-records', '/farm-records'],
    ['profile-nominee', '/farm-records'],
    ['profile-requests', '/requests'],
    ['profile-schemes', '/schemes'],
    ['profile-insurance', '/insurance'],
    ['profile-contact', { pathname: '/message', params: { type: 'contact' } }],
    ['profile-report', { pathname: '/message', params: { type: 'contact' } }],
    ['profile-settings', '/settings'],
    ['profile-privacy', '/privacy'],
    ['profile-about', '/about'],
  ];
  for (const [id, to] of rows) {
    await fireEvent.press(screen.getByTestId(id));
    expect(router.push).toHaveBeenLastCalledWith(to);
  }
});

it('U10 Farm records: bad UPI and Kisan ID are refused; a good save is one write; bank accounts are Coming soon', async () => {
  await wrap(<FarmRecordsScreen />);
  expect(await screen.findByTestId('records-bank-soon')).toHaveTextContent(/We do not ask for account numbers/);
  await fireEvent.changeText(screen.getByTestId('records-upi'), 'ramesh');
  await fireEvent.press(screen.getByTestId('records-save'));
  expect(await screen.findByText('Write a UPI ID like name@bank.')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('records-upi'), 'ramesh@okaxis');
  await fireEvent.changeText(screen.getByTestId('records-kisan-id'), 'K#1');
  await fireEvent.press(screen.getByTestId('records-save'));
  expect(await screen.findByText(/4 to 32 letters/)).toBeTruthy();
  expect(saveRecords).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByTestId('records-kisan-id'), 'UP-1234-5678');
  await fireEvent.press(screen.getByTestId('records-kcc-yes'));
  await fireEvent.changeText(screen.getByTestId('records-nominee-name'), 'Sita');
  await fireEvent.changeText(screen.getByTestId('records-nominee-phone'), '9800000009');
  await fireEvent.press(screen.getByTestId('records-relation-spouse'));
  await fireEvent.press(screen.getByTestId('records-save'));
  expect(await screen.findByTestId('records-saved')).toBeTruthy();
  expect(saveRecords).toHaveBeenCalledTimes(1);
  expect(saveRecords).toHaveBeenCalledWith('f1', {
    kisanId: 'UP-1234-5678',
    kccHolder: true,
    pmKisan: true,
    upiId: 'ramesh@okaxis',
    nomineeName: 'Sita',
    nomineePhone: '+919800000009',
    nomineeRelation: 'spouse',
  });
  // A35: a new nominee files a DPDP nomination request (90-day due date); saving again without a change does not.
  expect(fileNomination).toHaveBeenCalledTimes(1);
  expect(fileNomination).toHaveBeenCalledWith('f1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  await fireEvent.press(screen.getByTestId('records-save'));
  await waitFor(() => expect(saveRecords).toHaveBeenCalledTimes(2));
  expect(fileNomination).toHaveBeenCalledTimes(1);
});

it('U10 App settings: Large text scales every AppText; the reminder hour reschedules', async () => {
  await render(
    <I18nProvider initial="en">
      <SettingsProvider initial={{}}>
        <SettingsScreen />
        <AppText testID="probe">x</AppText>
      </SettingsProvider>
    </I18nProvider>,
  );
  expect(screen.getByTestId('probe').props.className).toContain('text-body ');
  await fireEvent.press(screen.getByTestId('settings-text-large'));
  expect(screen.getByTestId('probe').props.className).toContain('text-body-lg');
  await fireEvent.press(screen.getByTestId('settings-hour-6'));
  expect(requestReminderSync).toHaveBeenCalled();
});

it('U10 About: version, licences, share the app', async () => {
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  await wrap(<AboutScreen />);
  expect(screen.getByTestId('about-licences')).toHaveTextContent(/OpenStreetMap.*data.gov.in.*MET Norway/);
  await fireEvent.press(screen.getByTestId('about-share'));
  expect(share.mock.calls[0]![0]).toMatchObject({ message: expect.stringContaining('play.google.com') });
});
