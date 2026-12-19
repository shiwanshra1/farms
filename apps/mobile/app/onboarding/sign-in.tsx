import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton } from '@/components';
import { SignInFailure, signInWithGoogle, usesDevGoogleAccount, writeConsent, type SignInError } from '@/features/auth/api';
import type { PendingConsent } from '@/features/onboarding/consent';
import { whatsappLoginOn } from '@/features/auth/whatsapp';
import { clearPending, loadPending, markConsented } from '@/features/onboarding/storage';

/** F03: Continue with Google · Verify on WhatsApp. Then the consent record is written. */
export default function SignInScreen() {
  const { lang, t } = useT();
  const [pending, setPending] = useState<PendingConsent | null | 'loading'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SignInError | null>(null);

  useEffect(() => {
    void loadPending().then(setPending);
  }, []);

  if (pending === 'loading') return null;
  // No agreement to the core purpose yet: back to F02.
  if (!pending) return <Redirect href="/onboarding/consent" />;
  const agreed = pending;

  async function google() {
    setBusy(true);
    setError(null);
    try {
      const { uid, farmerId } = await signInWithGoogle(lang);
      // A36: a field agent has no farm of their own; the gate opens agent mode.
      if (farmerId) {
        await writeConsent(farmerId, agreed);
        await markConsented(uid);
      }
      // A39: a buyer's consent goes on their profile at sign-up, so keep it until then.
      if (farmerId) await clearPending();
      router.replace('/');
    } catch (e) {
      setError(e instanceof SignInFailure ? e.reason : 'failed');
    } finally {
      setBusy(false);
    }
  }

  const message: Record<SignInError, string> = {
    cancelled: t('start.cancelled'),
    noPlayServices: t('start.noPlayServices'),
    staffAccount: t('start.staffAccount'),
    failed: t('start.signInFailed'),
    inUse: t('start.signInFailed'),
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-1 justify-center gap-4 p-4">
        <AppText variant="headline" weight="bold">
          {t('onboarding.signInTitle')}
        </AppText>
        <BigButton testID="google" label={busy ? t('start.signingIn') : t('onboarding.continueGoogle')} icon="google" loading={busy} onPress={() => void google()} />
        {usesDevGoogleAccount ? (
          <AppText variant="caption" tone="muted" testID="dev-account">
            {t('start.devAccount')}
          </AppText>
        ) : null}
        {whatsappLoginOn() ? (
          <BigButton
            testID="whatsapp"
            label={t('onboarding.verifyWhatsapp')}
            icon="whatsapp"
            variant="secondary"
            disabled={busy}
            onPress={() => router.push('/onboarding/whatsapp')}
          />
        ) : null}
        {error ? (
          <AppText tone="danger" testID="sign-in-error">
            {message[error]}
          </AppText>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
