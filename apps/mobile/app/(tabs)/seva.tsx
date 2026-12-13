import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, IconTile, IconWord } from '@/components';
import { SEVA_SECTIONS } from '@/features/requests/requests';
import { SoonRow } from '@/features/me/components/SoonRow';

/**
 * S01 Seva (UX 1.1 §5.6): a 2-column card grid in sections; each card opens Request a service with
 * its type preset (land types show the land fields, §5.7). No reads.
 */
export default function SevaScreen() {
  const { t } = useT();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-background">
      <ScrollView testID="seva" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('seva.title')}</AppText>
        <AppText tone="muted">{t('seva.intro')}</AppText>
        {SEVA_SECTIONS.map((sec) => (
          <View key={sec.key} className="gap-3" testID={`seva-section-${sec.key}`}>
            <AppText variant="title">{t(`seva.section.${sec.key}`)}</AppText>
            <View className="flex-row flex-wrap gap-3">
              {sec.tiles.map(({ type, icon }) => (
                <View key={type} className="w-[47%]">
                  <IconTile
                    layout="card"
                    testID={`seva-${type}`}
                    icon={icon}
                    label={t(`request.types.${type}`)}
                    description={t(`seva.desc.${type}`)}
                    cta={t('seva.explore')}
                    onPress={() => router.push({ pathname: '/request', params: { type } })}
                  />
                </View>
              ))}
            </View>
          </View>
        ))}
        <IconWord
          testID="seva-my-requests"
          icon="clipboard-list-outline"
          word={t('seva.myRequests')}
          onPress={() => router.push('/requests')}
        />
        <SoonRow place="seva" title={t('seva.soonTitle')} />
      </ScrollView>
    </SafeAreaView>
  );
}
