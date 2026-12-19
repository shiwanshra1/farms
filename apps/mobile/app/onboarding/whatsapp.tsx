import { useCallback, useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { signInWithWhatsapp, writeConsent } from '@/features/auth/api';
import { WaVerify } from '@/features/auth/components/WaVerify';
import type { PendingConsent } from '@/features/onboarding/consent';
import { clearPending, loadPending, markConsented } from '@/features/onboarding/storage';

/** F03 Verify on WhatsApp: reverse OTP, then the consent record is written (as for Google). */
export default function WhatsappSignInScreen() {
  const { lang } = useT();
  const [pending, setPending] = useState<PendingConsent | null | 'loading'>('loading');

  useEffect(() => {
    void loadPending().then(setPending);
  }, []);

  const onVerified = useCallback(
    async (customToken: string) => {
      if (!pending || pending === 'loading') throw new Error('no consent');
      const { uid, farmerId } = await signInWithWhatsapp(customToken, lang);
      if (farmerId) {
        await writeConsent(farmerId, pending);
        await markConsented(uid);
      }
      // A39: a buyer's consent goes on their profile at sign-up, so keep it until then.
      if (farmerId) await clearPending();
      router.replace('/');
    },
    [pending, lang],
  );

  if (pending === 'loading') return null;
  if (!pending) return <Redirect href="/onboarding/consent" />;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="wa-sign-in" contentContainerClassName="gap-4 p-4 pb-12">
        <WaVerify mode="login" onVerified={onVerified} onCancel={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
