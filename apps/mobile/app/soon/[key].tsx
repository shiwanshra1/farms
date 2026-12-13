import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, ComingSoon } from '@/components';
import { useSession } from '@/features/auth/session';
import { loadNotifyMe, setNotifyMe } from '@/features/me/api';
import { isSoonKey, SOON } from '@/features/me/soon';

/**
 * The one shared Coming soon screen (F41 pattern, PRD §4A) for every later-phase entry.
 * Notify me is saved as users/{uid}.notifyMe[]. Cost: 1 read; 1 API call per switch.
 */
export default function SoonScreen() {
  const { t } = useT();
  const { key } = useLocalSearchParams<{ key: string }>();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [notify, setNotify] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!user || !isSoonKey(key)) return;
    loadNotifyMe(user)
      .then((list) => setNotify(list.includes(key)))
      .catch(() => undefined);
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid, key]);

  if (!isSoonKey(key)) return <Redirect href="/today" />;

  async function change(on: boolean) {
    if (!isSoonKey(key)) return;
    setNotify(on);
    setFailed(false);
    try {
      await setNotifyMe(key, on);
    } catch {
      setNotify(!on);
      setFailed(true);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="soon" contentContainerClassName="gap-4 p-4 pb-12">
        <ComingSoon
          testID={`soon-${key}`}
          icon={SOON[key].icon}
          name={t(`soon.${key}.name`)}
          description={t(`soon.${key}.description`)}
          notify={notify}
          onNotifyChange={(on) => void change(on)}
        />
        {failed ? (
          <AppText testID="soon-failed" tone="danger">
            {t('soon.failed')}
          </AppText>
        ) : null}
        <BigButton testID="soon-back" label={t('soon.back')} icon="arrow-left" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/today'))} />
      </ScrollView>
    </SafeAreaView>
  );
}
