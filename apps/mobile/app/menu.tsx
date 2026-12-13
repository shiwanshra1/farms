import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Icon, IconTile, tap } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId, signOut } from '@/features/auth/api';
import { loadDetails, type MyDetails } from '@/features/me/api';
import { MenuList } from '@/features/nav/MenuList';
import { farmerCode } from '@/features/nav/menu';

/**
 * U3 hamburger menu (modal): profile card + the shared menu list + sign out (UX 1.1 §4).
 * Cost: the farmer doc from the phone's cache (usually 0 reads, else 1).
 */
export default function MenuScreen() {
  const { t } = useT();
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

  const close = () => (router.canGoBack() ? router.back() : router.replace('/today'));

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between px-2 pt-2">
        <AppText variant="title" weight="bold" className="px-2">
          {t('nav.menu')}
        </AppText>
        <Pressable testID="menu-close" onPress={close} accessibilityRole="button" accessibilityLabel={t('nav.close')} style={tap} className="items-center justify-center">
          <Icon name="close" size={28} color={color.ink} />
        </Pressable>
      </View>
      <ScrollView testID="menu" contentContainerClassName="gap-4 p-4 pb-12">
        <View testID="menu-profile" className="gap-1 rounded-card border border-border bg-surface p-4">
          <AppText variant="title" weight="bold">
            {me?.name || t('nav.you')}
          </AppText>
          {me?.villageName ? (
            <AppText tone="muted" testID="menu-place">
              {me.villageName}
            </AppText>
          ) : null}
          {me ? (
            <AppText variant="caption" tone="muted" testID="menu-code">
              {t('nav.farmerCode', { code: farmerCode(me.farmerId) })}
            </AppText>
          ) : null}
          <IconTile icon="account-edit-outline" label={t('nav.editProfile')} testID="menu-edit" onPress={() => router.push('/profile-edit')} />
        </View>
        <MenuList />
        <BigButton testID="menu-signout" label={t('nav.signOut')} icon="logout" variant="secondary" onPress={() => void signOut().then(() => router.replace('/'))} />
      </ScrollView>
    </SafeAreaView>
  );
}
