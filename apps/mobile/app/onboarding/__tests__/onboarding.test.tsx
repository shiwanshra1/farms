import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text } from 'react-native';
import { LANGUAGES } from '@anvaddya/shared';
import { I18nProvider, LANGUAGE_KEY, useT } from '@/i18n/context';
import LanguageScreen, { orderLanguages } from '../language';
import ConsentScreen from '../consent';
import SignInScreen from '../sign-in';
import { loadPending, savePending } from '@/features/onboarding/storage';
import { draftConsent } from '@/features/onboarding/consent';
import { router as mockRouter } from 'expo-router';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) },
  Redirect: ({ href }: { href: string }) => {
    const { Text: T } = jest.requireActual('react-native');
    return <T testID="redirect">{href}</T>;
  },
}));
jest.mock('@/features/auth/session', () => ({ useSession: () => ({ status: 'signedOut' }) }));
jest.mock('@/features/auth/api', () => ({
  SignInFailure: class extends Error {},
  signInWithGoogle: jest.fn(),
  writeConsent: jest.fn(),
  currentFarmerId: jest.fn(),
  usesDevGoogleAccount: true,
}));

function ShowLang() {
  const { lang, chosen, ready } = useT();
  return <Text testID="lang">{ready ? `${lang}:${chosen}` : 'loading'}</Text>;
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe('F01 language', () => {
  it('puts the phone language first, then Hindi and English', () => {
    expect(orderLanguages('pa-IN').slice(0, 3)).toEqual(['pa', 'hi', 'en']);
    expect(orderLanguages('en-US').slice(0, 2)).toEqual(['en', 'hi']);
    expect(orderLanguages(undefined)).toHaveLength(LANGUAGES.length);
  });

  it('saves the choice and restores it on the next start', async () => {
    const first = await render(
      <I18nProvider>
        <LanguageScreen />
        <ShowLang />
      </I18nProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('lang')).toHaveTextContent('hi:false'));
    await fireEvent.press(screen.getByTestId('language-en'));
    await waitFor(async () => expect(await AsyncStorage.getItem(LANGUAGE_KEY)).toBe('en'));
    await first.unmount();

    // App restart: a fresh provider reads the saved language.
    await render(
      <I18nProvider>
        <ShowLang />
      </I18nProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('lang')).toHaveTextContent('en:true'));
  });
});

describe('F02 consent', () => {
  it('optional purposes start off; core is on and cannot be switched off', async () => {
    await render(<I18nProvider initial="en"><ConsentScreen /></I18nProvider>);
    expect(screen.getByTestId('purpose-core')).toBeChecked();
    expect(screen.getByTestId('purpose-core')).toBeDisabled();
    for (const p of ['whatsapp_alerts', 'research_pseudonymised', 'offers']) {
      expect(screen.getByTestId(`purpose-${p}`)).not.toBeChecked();
    }
    await fireEvent.press(screen.getByTestId('purpose-core'));
    expect(screen.getByTestId('purpose-core')).toBeChecked();
  });

  it('I agree saves core plus the switched-on purposes, then goes to sign-in', async () => {
    await render(<I18nProvider initial="hi"><ConsentScreen /></I18nProvider>);
    await fireEvent.press(screen.getByTestId('purpose-offers'));
    await fireEvent.press(screen.getByTestId('agree'));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/onboarding/sign-in'));
    expect(await loadPending()).toMatchObject({ purposes: ['core', 'offers'], language: 'hi' });
  });
});

describe('F03 sign in', () => {
  it('cannot be reached without agreeing on F02', async () => {
    await render(<I18nProvider initial="en"><SignInScreen /></I18nProvider>);
    await waitFor(() => expect(screen.getByTestId('redirect')).toHaveTextContent('/onboarding/consent'));
  });

  it('shows only Google once F02 is agreed (WhatsApp login parked by default)', async () => {
    await act(() => savePending(draftConsent([], 'en', new Date())));
    await render(<I18nProvider initial="en"><SignInScreen /></I18nProvider>);
    await waitFor(() => expect(screen.getByTestId('google')).toBeTruthy());
    expect(screen.getByText('Continue with Google')).toBeTruthy();
    expect(screen.queryByTestId('whatsapp')).toBeNull();
  });

  it('shows WhatsApp when EXPO_PUBLIC_WHATSAPP_LOGIN=1', async () => {
    process.env.EXPO_PUBLIC_WHATSAPP_LOGIN = '1';
    try {
      await act(() => savePending(draftConsent([], 'en', new Date())));
      await render(<I18nProvider initial="en"><SignInScreen /></I18nProvider>);
      await waitFor(() => expect(screen.getByTestId('whatsapp')).toBeTruthy());
      await fireEvent.press(screen.getByTestId('whatsapp'));
      expect(mockRouter.push).toHaveBeenCalledWith('/onboarding/whatsapp');
    } finally {
      delete process.env.EXPO_PUBLIC_WHATSAPP_LOGIN;
    }
  });
});
