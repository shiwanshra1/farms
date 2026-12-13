import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, IconWord } from '@/components';
import { SEVA_TILES } from '@/features/requests/requests';
import { SoonRow } from '@/features/me/components/SoonRow';

/** F24 Seva: one tile per service (icon + word); each opens F25 with the type preselected. No reads. */
export default function SevaScreen() {
  const { t } = useT();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-background">
      <ScrollView testID="seva" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('seva.title')}</AppText>
        <AppText tone="muted">{t('seva.intro')}</AppText>
        <View className="flex-row flex-wrap gap-3">
          {SEVA_TILES.map(({ type, icon }) => (
            <View key={type} className="w-[47%]">
              <IconWord testID={`seva-${type}`} icon={icon} word={t(`request.types.${type}`)} onPress={() => router.push({ pathname: '/request', params: { type } })} />
            </View>
          ))}
        </View>
        <IconWord testID="seva-my-requests" icon="clipboard-list-outline" word={t('seva.myRequests')} onPress={() => router.push('/requests')} />
        <SoonRow place="seva" title={t('seva.soonTitle')} />
      </ScrollView>
    </SafeAreaView>
  );
}
