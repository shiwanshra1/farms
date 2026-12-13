import { useCallback, useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { linkedLogins, linkGoogle, signOut, SignInFailure } from '@/features/auth/api';

type Logins = { google: boolean; whatsapp: boolean };

/**
 * F36 Profile & settings, A15 part: linked logins (Link Google · Link WhatsApp) and Sign out.
 * A16 adds the rest. Cost: 1 read (users/{uid}).
 */
export default function ProfileScreen() {
  const { lang, t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const params = useLocalSearchParams<{ linked?: string }>();
  const [logins, setLogins] = useState<Logins | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'danger' | 'muted'; text: string } | null>(
    params.linked === 'whatsapp' ? { tone: 'muted', text: t('profile.linkedWhatsapp') } : null,
  );

  const load = useCallback(async () => {
    if (user) setLogins(await linkedLogins(user));
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  useEffect(() => {
    void load();
  }, [load]);

  async function addGoogle() {
    if (!user) return;
    setBusy(true);
    setNote(null);
    try {
      await linkGoogle(user, lang);
      setNote({ tone: 'muted', text: t('profile.linkedGoogle') });
      // The cached users doc is older than this link; show what just happened.
      setLogins((l) => (l ? { ...l, google: true } : l));
    } catch (e) {
      const reason = e instanceof SignInFailure ? e.reason : 'failed';
      setNote({
        tone: 'danger',
        text: reason === 'inUse' ? t('profile.googleInUse') : reason === 'cancelled' ? t('start.cancelled') : t('profile.linkFailed'),
      });
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    await signOut();
    router.replace('/');
  }

  const row = (testID: string, name: string, on: boolean) => (
    <Badge
      testID={testID}
      tone={on ? 'success' : 'neutral'}
      icon={on ? 'check-circle' : 'minus-circle-outline'}
      label={`${name}: ${on ? t('profile.linked') : t('profile.notLinked')}`}
    />
  );

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="profile" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('profile.title')}</AppText>
        {!logins ? (
          <Skeleton />
        ) : (
          <Card
            title={t('profile.logins')}
            speak={[
              t('profile.logins'),
              `Google: ${logins.google ? t('profile.linked') : t('profile.notLinked')}`,
              `WhatsApp: ${logins.whatsapp ? t('profile.linked') : t('profile.notLinked')}`,
            ].join('. ')}
          >
            {row('login-google', 'Google', logins.google)}
            {row('login-whatsapp', 'WhatsApp', logins.whatsapp)}
          </Card>
        )}
        {logins && !logins.google ? (
          <BigButton testID="link-google" label={t('profile.linkGoogle')} icon="google" loading={busy} onPress={() => void addGoogle()} />
        ) : null}
        {logins && !logins.whatsapp ? (
          <BigButton testID="link-whatsapp" label={t('profile.linkWhatsapp')} icon="whatsapp" onPress={() => router.push('/link-whatsapp')} />
        ) : null}
        {note ? (
          <AppText testID="profile-note" tone={note.tone}>
            {note.text}
          </AppText>
        ) : null}
        <BigButton testID="sign-out" label={t('start.signOut')} icon="logout" variant="secondary" onPress={() => void leave()} />
      </ScrollView>
    </SafeAreaView>
  );
}
