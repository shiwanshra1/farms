import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText } from '@/components';
import { MenuList } from '@/features/nav/MenuList';
import { SoonRow } from '@/features/me/components/SoonRow';

/** U3 More tab: the menu list plus every Coming soon entry. Never a dev entry (U1). No reads. */
export default function MoreScreen() {
  const { t } = useT();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-background">
      <ScrollView testID="more" contentContainerClassName="gap-5 p-4 pb-12">
        <AppText variant="headline" weight="bold">
          {t('nav.tab_more')}
        </AppText>
        <MenuList />
        <SoonRow place="today" title={t('nav.soonTitle')} />
        <SoonRow place="farm" />
        <SoonRow place="mandi" />
        <SoonRow place="me" />
        <SoonRow place="about" />
      </ScrollView>
    </SafeAreaView>
  );
}
