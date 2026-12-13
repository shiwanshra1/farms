import { useCallback } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { finishWhatsappLink } from '@/features/auth/api';
import { WaVerify } from '@/features/auth/components/WaVerify';

/** F36 Link WhatsApp: a signed-in (Google) user verifies a phone; it is attached to the same uid. */
export default function LinkWhatsappScreen() {
  const { lang } = useT();
  const onVerified = useCallback(
    async (customToken: string) => {
      await finishWhatsappLink(customToken, lang);
      router.replace({ pathname: '/profile', params: { linked: 'whatsapp' } });
    },
    [lang],
  );
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="wa-link" contentContainerClassName="gap-4 p-4 pb-12">
        <WaVerify mode="link" onVerified={onVerified} onCancel={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
