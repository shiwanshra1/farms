import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, SpeakerButton } from '@/components';
import { noticeFor, noticeMeta, NOTICE_VERSION } from '@/features/onboarding/consent';

/** F02 "Read in full": the whole privacy notice in the farmer's language (nearest available). */
export default function NoticeScreen() {
  const { lang, t } = useT();
  const notice = noticeFor(lang);
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="notice" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline" weight="bold" lang={notice.lang}>
          {notice.title}
        </AppText>
        <AppText variant="caption" tone="muted">
          {t('start.noticeVersion', { version: NOTICE_VERSION, date: noticeMeta.effectiveDate })}
        </AppText>
        {notice.sections.map((s) => (
          <View key={s.heading} className="gap-2 rounded-card bg-surface p-4">
            <View className="flex-row items-start gap-3">
              <AppText weight="bold" className="flex-1" lang={notice.lang}>
                {s.heading}
              </AppText>
              <SpeakerButton text={`${s.heading}. ${s.body}`} language={notice.lang} />
            </View>
            <AppText lang={notice.lang}>{s.body}</AppText>
          </View>
        ))}
        <AppText tone="muted">
          {t('start.grievance', { email: noticeMeta.grievance.email, days: noticeMeta.grievance.responseSlaDays })}
        </AppText>
        <BigButton label={t('start.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
