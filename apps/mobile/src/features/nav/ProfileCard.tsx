import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText, CopyButton, Gradient, Icon, PressScale } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadDetails, type MyDetails } from '@/features/me/api';
import { farmerCode } from './menu';

/** The signed-in farmer's details from the phone's cache (usually 0 reads, else 1). */
export function useMe() {
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [me, setMe] = useState<(MyDetails & { farmerId: string }) | null>(null);
  useEffect(() => {
    if (!user) return;
    let live = true;
    void (async () => {
      const farmerId = await currentFarmerId(user);
      if (!farmerId) return;
      const d = await loadDetails(farmerId, { cacheFirst: true }).catch(() => null);
      if (live && d) setMe({ ...d, farmerId });
    })();
    return () => {
      live = false;
    };
  }, [user]);
  return me;
}

/**
 * Profile at the top of More and the menu: deep-blue card, initial in a circle, name, village and the
 * Farmer ID staff ask for on calls (tap it to copy). The whole card opens Edit profile.
 */
export function ProfileCard({ me }: { me: ReturnType<typeof useMe> }) {
  const { t } = useT();
  const name = me?.name || t('nav.you');
  return (
    <Gradient kind="hero" radius={20} style={{ borderCurve: 'continuous' }}>
      <View testID="menu-profile" className="gap-3 p-4">
        <PressScale testID="menu-edit" onPress={() => router.push('/profile-edit')} accessibilityRole="button" accessibilityLabel={`${name}. ${t('nav.editProfile')}`} className="min-h-14 flex-row items-center gap-3">
          <View className="h-14 w-14 items-center justify-center rounded-chip" style={{ backgroundColor: color.primarySoft }}>
            <AppText variant="title" weight="bold" tone="primary">
              {name.trim().charAt(0).toUpperCase()}
            </AppText>
          </View>
          <View className="flex-1">
            <AppText variant="title" weight="bold" tone="inverse" numberOfLines={1}>
              {name}
            </AppText>
            {me?.villageName ? (
              <AppText tone="inverse" testID="menu-place" numberOfLines={1} style={{ opacity: 0.85 }}>
                {me.villageName}
              </AppText>
            ) : null}
          </View>
          <Icon name="chevron-right" size={26} color={color.onHeader} />
        </PressScale>
        {me ? (
          <View className="flex-row items-center justify-between gap-2">
            <AppText variant="caption" tone="inverse" testID="menu-code" tabular style={{ opacity: 0.9 }}>
              {t('nav.farmerCode', { code: farmerCode(me.farmerId) })}
            </AppText>
            <CopyButton testID="menu-copy-code" text={farmerCode(me.farmerId)} label={t('ui.copy')} copiedLabel={t('ui.copied')} />
          </View>
        ) : null}
      </View>
    </Gradient>
  );
}
