import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { Redirect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT, type AppLanguage } from '@/i18n/context';
import {
  AppText,
  Badge,
  BigButton,
  Card,
  ComingSoon,
  EmptyState,
  IconWord,
  OfflineBanner,
  Skeleton,
  StatusTimeline,
} from '@/components';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3">
      <AppText variant="label" weight="bold" tone="muted">
        {title}
      </AppText>
      {children}
    </View>
  );
}

/** A2: every design-system component in both languages. Developer builds only. */
export default function KitchenSink() {
  const { t, lang, setLang } = useT();
  const [notify, setNotify] = useState(false);
  if (!__DEV__) return <Redirect href="/" />;

  const langButton = (code: AppLanguage, label: string) => (
    <View className="flex-1">
      <BigButton
        testID={`lang-${code}`}
        label={label}
        icon={lang === code ? 'check-circle' : 'translate'}
        variant={lang === code ? 'primary' : 'secondary'}
        onPress={() => setLang(code)}
      />
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="kitchen-sink" contentContainerClassName="gap-6 p-4 pb-16">
        <AppText variant="headline" weight="bold">
          {t('kitchen.title')}
        </AppText>

        <Section title={t('kitchen.language')}>
          <View className="flex-row gap-3">
            {langButton('hi', t('kitchen.hindi'))}
            {langButton('en', t('kitchen.english'))}
          </View>
        </Section>

        <OfflineBanner force testID="offline-banner" />

        <Section title={t('kitchen.buttons')}>
          <BigButton testID="btn-primary" label={t('kitchen.primary')} icon="calendar-check" />
          <BigButton label={t('kitchen.secondary')} icon="phone" variant="secondary" />
          <BigButton label={t('kitchen.todoAction')} icon="check-bold" variant="todo" />
          <BigButton label={t('kitchen.danger')} icon="close-circle-outline" variant="danger" />
          <BigButton label={t('kitchen.disabled')} icon="timer-sand" disabled />
          <BigButton label={t('kitchen.loadingLabel')} icon="send" loading />
        </Section>

        <Section title={t('kitchen.tiles')}>
          <View className="flex-row flex-wrap gap-3">
            <IconWord testID="tile-labour" icon="account-hard-hat" word={t('kitchen.tileLabour')} />
            <IconWord icon="tractor" word={t('kitchen.tileTractor')} />
            <IconWord icon="water" word={t('kitchen.tileWater')} />
            <IconWord icon="account-tie" word={t('kitchen.tileExpert')} note={t('ui.comingSoon')} />
          </View>
        </Section>

        <Section title={t('kitchen.badges')}>
          <View className="flex-row flex-wrap gap-2">
            <Badge label={t('kitchen.badgeTodo')} tone="todo" />
            <Badge label={t('kitchen.badgeDone')} tone="success" />
            <Badge label={t('kitchen.badgeRain')} tone="weather" />
            <Badge label={t('kitchen.badgeDanger')} tone="danger" />
            <Badge label={t('kitchen.badgeInfo')} />
            <Badge label={t('ui.comingSoon')} tone="soon" />
          </View>
        </Section>

        <Card testID="sample-card" title={t('kitchen.cardTitle')} speak={`${t('kitchen.cardTitle')}. ${t('kitchen.cardBody')}`}>
          <AppText tone="muted">{t('kitchen.cardBody')}</AppText>
          <BigButton label={t('kitchen.todoAction')} icon="check-bold" variant="todo" />
        </Card>

        <Card title={t('kitchen.timeline')}>
          <StatusTimeline
            testID="timeline"
            current={2}
            steps={[
              { key: 'sent', label: t('kitchen.stepSent'), when: '12 Dec, 10:30' },
              { key: 'seen', label: t('kitchen.stepSeen'), when: '12 Dec, 11:05' },
              { key: 'assigned', label: t('kitchen.stepAssigned') },
              { key: 'done', label: t('kitchen.stepDone') },
            ]}
          />
        </Card>

        <Card speak={`${t('kitchen.emptyTitle')}. ${t('kitchen.emptyBody')}`}>
          <EmptyState
            icon="tray-arrow-down"
            title={t('kitchen.emptyTitle')}
            body={t('kitchen.emptyBody')}
            action={{ label: t('kitchen.emptyAction'), icon: 'hand-heart', onPress: () => undefined }}
          />
        </Card>

        <Section title={t('kitchen.skeleton')}>
          <Skeleton testID="skeleton" />
        </Section>

        <ComingSoon
          testID="coming-soon"
          icon="leaf-circle-outline"
          name={t('kitchen.comingSoonName')}
          description={t('kitchen.comingSoonBody')}
          notify={notify}
          onNotifyChange={setNotify}
          action={{ label: t('kitchen.talkToExpert'), icon: 'phone-in-talk', onPress: () => undefined }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
