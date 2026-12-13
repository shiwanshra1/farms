import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, router } from 'expo-router';
import { doc, getDocFromServer, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import { EMULATOR_HOST, firestore, usingEmulators } from '@/lib/firebase';
import { useT } from '@/i18n/context';
import { BigButton } from '@/components';
import { useSession } from '@/features/auth/session';
import { signOut } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';

type Status = { kind: 'idle' } | { kind: 'checking' } | { kind: 'ok'; ms: number } | { kind: 'error'; message: string };

/**
 * Placeholder home after onboarding (A4 About you and A6 Today replace it). Also proves the dev
 * build talks to Firestore. Cost: 1 write + 1 read per Check tap, emulator only.
 */
export default function DevHome() {
  const { t } = useT();
  const session = useSession();
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [contentLine, setContentLine] = useState<string | null>(null);

  async function checkContent() {
    try {
      const { bundle, from } = await loadContent();
      setContentLine(t('dev.contentOk', { version: bundle.version, crops: bundle.crops.length, schemes: bundle.schemes.length, from }));
    } catch (e) {
      setContentLine(t('dev.contentFailed', { error: e instanceof Error ? e.message : String(e) }));
    }
  }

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
        <View className="gap-2 rounded-card bg-surface p-4">
          <BigButton testID="check-content" label={t('dev.checkContent')} icon="book-open-variant" variant="secondary" onPress={() => void checkContent()} />
          {contentLine ? (
            <Text testID="content-result" className="font-sans text-body text-ink">
              {contentLine}
            </Text>
          ) : null}
        </View>
        <Link href="/farm" asChild>
          <Pressable
            testID="open-farm"
            accessibilityRole="button"
            className="min-h-tap items-center justify-center rounded-pill bg-primary px-6"
          >
            <Text className="font-bold text-body text-ink-inverse">{t('tabs.farm')}</Text>
          </Pressable>
        </Link>
        <Link href="/inbox" asChild>
          <Pressable
            testID="open-inbox"
            accessibilityRole="button"
            className="min-h-tap items-center justify-center rounded-pill bg-primary px-6"
          >
            <Text className="font-bold text-body text-ink-inverse">{t('alerts.inboxTitle')}</Text>
          </Pressable>
        </Link>
        <Link href="/dev/kitchen-sink" asChild>
          <Pressable
            testID="open-kitchen-sink"
            accessibilityRole="button"
            className="min-h-tap items-center justify-center rounded-pill border-2 border-primary px-6"
          >
            <Text className="font-bold text-body text-primary">{t('dev.openKitchenSink')}</Text>
          </Pressable>
        </Link>
        {session.status === 'signedIn' && (
          <View className="gap-3 rounded-card bg-surface p-4">
            <Text testID="signed-in" className="font-medium text-body text-success">
              ✓ {t('start.signedIn')}: {session.user.email ?? session.user.uid}
            </Text>
            <BigButton
              testID="change-language"
              label={t('onboarding.chooseLanguage')}
              icon="translate"
              variant="secondary"
              onPress={() => router.push('/onboarding/language')}
            />
            <BigButton
              testID="sign-out"
              label={t('start.signOut')}
              icon="logout"
              variant="secondary"
              onPress={() => void signOut().then(() => router.replace('/'))}
            />
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}
