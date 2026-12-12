import { useEffect, useState } from 'react';
import { Redirect, type Href } from 'expo-router';
import { useT } from '@/i18n/context';
import { useSession } from '@/features/auth/session';
import { bootstrap, currentFarmerId, hasCurrentConsent } from '@/features/auth/api';
import { isMarkedConsented, isMarkedProfiled, markConsented, markProfiled } from '@/features/onboarding/storage';
import { hasFarmerProfile } from '@/features/profile/api';
import { Skeleton } from '@/components';
import { View } from 'react-native';

/**
 * Start-up gate: language (F01) → consent (F02) → sign in (F03) → about you (F04) → home.
 * A signed-in farmer is checked against the current notice and for a profile: flags on the
 * device, otherwise 1 read each (newest consent record, farmer document).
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
      const consented = await isMarkedConsented(user.uid);
      const profiled = await isMarkedProfiled(user.uid);
      if (consented && profiled) return '/dev/home' as const;
      const farmerId = (await currentFarmerId(user)) ?? (await bootstrap(user, lang)).farmerId;
      if (!farmerId) return '/onboarding/consent' as const;
      if (!consented) {
        if (!(await hasCurrentConsent(farmerId))) return '/onboarding/consent' as const;
        await markConsented(user.uid);
      }
      if (!profiled) {
        if (!(await hasFarmerProfile(farmerId))) return '/onboarding/about' as const;
        await markProfiled(user.uid);
      }
      return '/dev/home' as const;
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
