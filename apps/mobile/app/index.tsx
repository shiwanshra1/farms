import { useEffect, useState } from 'react';
import { Redirect, type Href } from 'expo-router';
import { useT } from '@/i18n/context';
import { useSession } from '@/features/auth/session';
import {
  agentZones,
  bootstrap,
  currentFarmerId,
  hasCurrentConsent,
  loginRole,
} from '@/features/auth/api';
import { loadBuyerProfile } from '@/features/buyer/api';
import {
  isFarmDone,
  isMarkedConsented,
  isMarkedProfiled,
  loadMyRoles,
  markConsented,
  markFarmDone,
  markProfiled,
} from '@/features/onboarding/storage';
import { farmerState } from '@/features/profile/api';
import { hasSavedPlots } from '@/features/plots/api';
import { loadDrafts } from '@/features/plots/drafts';
import { Skeleton } from '@/components';
import { View } from 'react-native';

/**
 * Start-up gate: language (F01) → consent (F02) → sign in (F03) → who are you (0.3.1: farmer,
 * buyer and/or worker, asked once after sign-in; switch later in More → My roles) → about you (F04) → mark land (F05)
 * → soil, water, history, alerts (F06–F09) → home. A signed-in farmer is checked against the current notice, for a profile and for land:
 * flags or drafts on the device, otherwise 1 read each (newest consent, farmer doc, one plot).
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
      // 0.3.1: a new login chooses its roles once, after sign-in and consent. Kept on the phone after
      // that, so this costs one bootstrap call only when the phone has never seen this login's roles.
      if (!(await loadMyRoles(user.uid))?.length) {
        const boot = await bootstrap(user, lang);
        if (!boot.roles.length && boot.role === 'farmer') return '/onboarding/role' as const;
      }
      // The role in use decides the home: a field agent (A36), a buyer or a farm worker (A39).
      const role = await loginRole(user);
      if (role === 'agent' && (await agentZones(user))) return '/agent' as const;
      if (role === 'buyer')
        return (await loadBuyerProfile(user.uid)) ? ('/buyer' as const) : ('/buyer/setup' as const);
      if (role === 'partner') return '/partner' as const;
      const consented = await isMarkedConsented(user.uid);
      const profiled = await isMarkedProfiled(user.uid);
      const farmDone = await isFarmDone(user.uid);
      const hasDrafts = (await loadDrafts(user.uid)).length > 0;
      if (consented && profiled && farmDone) return '/today' as const;
      if (consented && profiled && hasDrafts) return '/onboarding/farm' as const;
      const farmerId = (await currentFarmerId(user)) ?? (await bootstrap(user, lang)).farmerId;
      if (!farmerId) return '/onboarding/consent' as const;
      if (!consented) {
        if (!(await hasCurrentConsent(farmerId))) return '/onboarding/consent' as const;
        await markConsented(user.uid);
      }
      if (!profiled) {
        const state = await farmerState(farmerId);
        if (state === null) return '/onboarding/about' as const;
        await markProfiled(user.uid, state);
      }
      if (farmDone) return '/today' as const;
      if (hasDrafts) return '/onboarding/farm' as const;
      if (!(await hasSavedPlots(farmerId))) return '/onboarding/land' as const;
      await markFarmDone(user.uid);
      return '/today' as const;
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
