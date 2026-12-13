import { Share, ScrollView } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, IconTile } from '@/components';
import { PLAY_LINK } from '@/features/mandi/price';

/** P01 About (UX 1.1 §5.8): version, data licences, privacy notice, Share the app, Rate (Coming soon). */
export default function AboutScreen() {
  const { t } = useT();
  const version = Constants.expoConfig?.version ?? '—';
  const build = String(Constants.expoConfig?.android?.versionCode ?? '—');
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="about" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('aboutApp.title')}</AppText>
        <AppText testID="about-version">{t('aboutApp.version', { version, build })}</AppText>
        <Card
          testID="about-licences"
          title={t('aboutApp.licences')}
          speak={[
            t('aboutApp.licences'),
            t('aboutApp.osm'),
            t('aboutApp.gov'),
            t('aboutApp.metno'),
          ].join('. ')}
        >
          <AppText>{t('aboutApp.osm')}</AppText>
          <AppText>{t('aboutApp.gov')}</AppText>
          <AppText>{t('aboutApp.metno')}</AppText>
        </Card>
        <IconTile
          testID="about-notice"
          icon="file-document-outline"
          label={t('aboutApp.notice')}
          onPress={() => router.push('/onboarding/notice')}
        />
        <BigButton
          testID="about-share"
          label={t('aboutApp.share')}
          icon="share-variant"
          onPress={() =>
            void Share.share({ message: t('aboutApp.shareText', { link: PLAY_LINK }) })
          }
        />
        <IconTile
          testID="about-rate"
          icon="star-outline"
          label={t('aboutApp.rate')}
          value={t('ui.comingSoon')}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
