import { useEffect, useState } from 'react';
import { Redirect, type Href } from 'expo-router';
import { useT } from '@/i18n/context';
import { useSession } from '@/features/auth/session';
import { bootstrap, currentFarmerId, hasCurrentConsent } from '@/features/auth/api';
import { isMarkedConsented, markConsented } from '@/features/onboarding/storage';
import { Skeleton } from '@/components';
import { View } from 'react-native';

/**
 * Start-up gate: language (F01) → consent (F02) → sign in (F03) → home.
 * A signed-in farmer is checked against the current notice: a flag on the device, otherwise
 * 1 read of their newest consent record.
 */
export default function Gate() {
  const { ready, chosen, lang } = useT();
  const session = useSession();
  const [target, setTarget] = useState<Href | null>(null);

  useEffect(() => {
    if (!ready || session.status === 'loading') return;
    if (!chosen) return setTarget('/onboarding/language');
    if (session.status === 'signedOut') return setTarget('/onboarding/consent');
    const user = session.user;
    let live = true;
    (async () => {
      if (await isMarkedConsented(user.uid)) return '/dev/home' as const;
      const farmerId = (await currentFarmerId(user)) ?? (await bootstrap(user, lang)).farmerId;
      if (farmerId && (await hasCurrentConsent(farmerId))) {
        await markConsented(user.uid);
        return '/dev/home' as const;
      }
      return '/onboarding/consent' as const;
    })()
      .catch(() => '/onboarding/consent' as const)
      .then((to) => live && setTarget(to));
    return () => {
      live = false;
    };
  }, [ready, chosen, session, lang]);

  if (target) return <Redirect href={target} />;
  return (
    <View className="flex-1 justify-center bg-background p-4">
      <Skeleton />
    </View>
  );
}
