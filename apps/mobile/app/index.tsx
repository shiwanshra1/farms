import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { doc, getDocFromServer, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import { EMULATOR_HOST, firestore, usingEmulators } from '@/lib/firebase';
import { t } from '@/i18n';

type Status = { kind: 'idle' } | { kind: 'checking' } | { kind: 'ok'; ms: number } | { kind: 'error'; message: string };

/**
 * A1 placeholder home: proves the dev build talks to Firestore.
 * Cost: 1 write + 1 read per tap, emulator only. Onboarding replaces this screen in A3.
 */
export default function DevHome() {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  async function check() {
    setStatus({ kind: 'checking' });
    const started = Date.now();
    try {
      const ref = doc(firestore(), '_dev', 'ping');
      await setDoc(ref, { at: serverTimestamp() });
      await getDocFromServer(ref);
      setStatus({ kind: 'ok', ms: Date.now() - started });
    } catch (e) {
      setStatus({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-1 gap-4 p-6">
        <Text className="font-bold text-headline text-ink">{t('dev.title')}</Text>
        <Text className="font-sans text-body text-ink-muted">{t('dev.subtitle')}</Text>
        <Text style={{ fontFamily: 'NotoSansDevanagari' }} className="text-body-lg text-ink">
          {t('dev.hindiSample')}
        </Text>

        <View className="gap-2 rounded-card bg-surface p-4 shadow-card">
          <Text className="font-medium text-title text-ink">{t('dev.firestore')}</Text>
          <Text testID="firestore-target" className="font-sans text-body text-ink-muted">
            {usingEmulators ? t('dev.emulator', { host: EMULATOR_HOST }) : t('dev.production')}
          </Text>
          <Pressable
            testID="check-connection"
            accessibilityRole="button"
            onPress={check}
            disabled={status.kind === 'checking'}
            className="min-h-tap items-center justify-center rounded-pill bg-primary px-6 active:bg-primary-pressed"
          >
            <Text className="font-bold text-body text-primary-fg">
              {status.kind === 'checking' ? t('dev.checking') : t('dev.check')}
            </Text>
          </Pressable>
          {status.kind === 'ok' && (
            <Text testID="connection-result" className="font-medium text-body text-success">
              ✓ {t('dev.connected', { ms: status.ms })}
            </Text>
          )}
          {status.kind === 'error' && (
            <Text testID="connection-result" className="font-medium text-body text-danger">
              ✕ {t('dev.failed', { error: status.message })}
            </Text>
          )}
        </View>
        <Link href="/dev/kitchen-sink" asChild>
          <Pressable
            testID="open-kitchen-sink"
            accessibilityRole="button"
            className="min-h-tap items-center justify-center rounded-pill border-2 border-primary px-6"
          >
            <Text className="font-bold text-body text-primary">{t('dev.openKitchenSink')}</Text>
          </Pressable>
        </Link>
      </View>
    </SafeAreaView>
  );
}
