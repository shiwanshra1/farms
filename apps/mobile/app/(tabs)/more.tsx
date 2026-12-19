import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText } from '@/components';
import { MenuList } from '@/features/nav/MenuList';
import { ProfileCard, useMe } from '@/features/nav/ProfileCard';
import { SoonRow } from '@/features/me/components/SoonRow';
import { RoleSwitcher } from '@/features/roles/RoleSwitcher';

/**
 * U3 More tab: profile, then the grouped list (My farm · Farm services · Account and app · Help and
 * about), then every Coming soon feature behind one row. Never a dev entry (U1). Reads: the farmer
 * doc from the phone's cache (usually 0).
 */
export default function MoreScreen() {
  const { t } = useT();
  const me = useMe();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-background">
      <ScrollView testID="more" contentContainerClassName="gap-5 p-4 pb-32">
        <AppText variant="headline" weight="bold" accessibilityRole="header">
          {t('nav.tab_more')}
        </AppText>
        <ProfileCard me={me} />
        <RoleSwitcher />
        <MenuList />
        <SoonRow place="all" />
      </ScrollView>
    </SafeAreaView>
  );
}
