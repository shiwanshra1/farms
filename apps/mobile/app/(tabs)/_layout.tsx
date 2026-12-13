import { router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useT } from '@/i18n/context';
import { BottomBar, type BottomBarItem } from '@/components';
import { CROP_DOCTOR, type TabName } from '@/features/nav/menu';

const ICONS: Record<TabName, BottomBarItem['icon']> = {
  today: 'home-variant-outline',
  mandi: 'store-outline',
  seva: 'hand-heart-outline',
  more: 'dots-horizontal',
};

/**
 * U3: Home · Mandi · [Crop doctor] · Seva · More (UX 1.1 §4). The tab routes keep their old paths
 * (/today, /mandi, /seva), so deep links from push and WhatsApp still open them. Android back on a
 * tab goes to Home first, then leaves the app.
 */
/** Home is the first tab and where Android back returns to. */
export const unstable_settings = { initialRouteName: 'today' };

export default function TabsLayout() {
  const { t } = useT();
  const bar = ({ state, navigateToTab }: BottomTabBarProps) => {
    const current = state.routes[state.index]?.name;
    const item = (name: TabName): BottomBarItem => ({
      key: name,
      icon: ICONS[name],
      label: t(`nav.tab_${name}`),
      selected: current === name,
      onPress: () => {
        const route = state.routes.find((r) => r.name === name);
        if (route) navigateToTab(route.key);
      },
    });
    return (
      <BottomBar items={[item('today'), item('mandi'), item('seva'), item('more')]} centre={{ icon: 'camera-outline', label: t('nav.cropDoctor'), onPress: () => router.push(CROP_DOCTOR) }} />
    );
  };
  return (
    <Tabs backBehavior="initialRoute" screenOptions={{ headerShown: false }} tabBar={bar}>
      <Tabs.Screen name="today" />
      <Tabs.Screen name="mandi" />
      <Tabs.Screen name="seva" />
      <Tabs.Screen name="more" />
    </Tabs>
  );
}
