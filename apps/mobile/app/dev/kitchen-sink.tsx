import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT, type AppLanguage } from '@/i18n/context';
import {
  AppText,
  Badge,
  BigButton,
  Card,
  BottomBar,
  ComingSoon,
  Countdown,
  CornerTag,
  Counter,
  CurvedHeader,
  EmptyState,
  ExploreLink,
  ForecastChart,
  IconTile,
  NumberTag,
  PagerDots,
  SkyScene,
  Sparkline,
  StatTile,
  WeatherChip,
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

/** A2 + U2: every design-system component in both languages. Developer builds only (app/dev guard). */
export default function KitchenSink() {
  const { t, lang, setLang } = useT();
  const [notify, setNotify] = useState(false);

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

        <Section title={t('kitchen.v11')}>
          <CurvedHeader greeting={t('kitchen.greeting')} place={t('kitchen.place')} unread={3} onMenu={() => undefined} onBell={() => undefined} onVoice={() => undefined} testID="ks-header" />
          <View className="flex-row items-center justify-between">
            <NumberTag n={1} testID="ks-number" />
            <CornerTag text={t('kitchen.corner')} testID="ks-corner" />
            <Counter index={0} count={5} label={t('kitchen.counterLabel')} testID="ks-counter" />
          </View>
          <PagerDots index={1} count={5} testID="ks-dots" />
          {(['sunny', 'cloudy', 'rain', 'storm', 'night'] as const).map((sky) => (
            <View key={sky} className="overflow-hidden rounded-card">
              <SkyScene sky={sky} height={140} testID={`ks-sky-${sky}`}>
                <View className="flex-row flex-wrap gap-2 p-3">
                  <WeatherChip icon="thermometer" value="24°" label={t('kitchen.temp')} testID={`ks-chip-temp-${sky}`} />
                  <WeatherChip icon="weather-windy" value="8 km/h" label={t('kitchen.wind')} />
                  <WeatherChip icon="water-percent" value="62%" label={t('kitchen.humidity')} />
                  <WeatherChip icon="weather-rainy" value="20%" label={t('kitchen.rainChance')} />
                </View>
              </SkyScene>
            </View>
          ))}
          <View className="flex-row gap-2">
            <Countdown icon="spray" text={`${t('kitchen.spray')} ${t('ui.inDays', { count: 3 })}`} daysLeft={3} interval={10} testID="ks-countdown-spray" />
            <Countdown icon="sack" text={`${t('kitchen.fertiliser')} ${t('ui.dueToday')}`} daysLeft={0} interval={14} testID="ks-countdown-feed" />
            <Countdown icon="water" text={`${t('kitchen.irrigation')} ${t('ui.inDays', { count: 6 })}`} daysLeft={6} interval={7} />
          </View>
          <View className="flex-row gap-2">
            <StatTile label={t('kitchen.statDays')} value="42" testID="ks-stat-days" />
            <StatTile label={t('kitchen.statPrice')} value="₹2,150" delta={{ dir: 'up', text: t('kitchen.statUp') }} testID="ks-stat-price" />
          </View>
          <Sparkline values={[2050, 2080, 2060, 2120, 2150, 2140, 2180]} testID="ks-sparkline" />
          <ForecastChart
            history={[2010, 2040, 2080, 2060, 2100, 2150]}
            forecast={[
              { mid: 2200, p10: 2100, p90: 2300 },
              { mid: 2300, p10: 2150, p90: 2450 },
              { mid: 2450, p10: 2250, p90: 2600 },
              { mid: 2380, p10: 2150, p90: 2600 },
            ]}
            bestIndex={2}
            bestLabel={t('kitchen.bestMonth')}
            floor={{ value: 2425, label: t('kitchen.msp') }}
            summary={t('kitchen.chartSummary')}
            testID="ks-forecast"
          />
          <ExploreLink label={t('ui.explore')} onPress={() => undefined} testID="ks-explore" />
          <IconTile icon="account-outline" label={t('kitchen.tileName')} value={t('kitchen.tileValue')} onPress={() => undefined} testID="ks-tile-row" />
          <View className="flex-row gap-3">
            <IconTile layout="card" icon="account-hard-hat-outline" label={t('kitchen.tileLabour')} description={t('kitchen.tileLabourBody')} onPress={() => undefined} testID="ks-tile-card" />
            <IconTile layout="card" icon="tractor-variant" label={t('kitchen.tileTractor')} description={t('kitchen.tileTractorBody')} onPress={() => undefined} />
          </View>
          <BottomBar
            items={[
              { key: 'home', icon: 'home-variant-outline', label: t('kitchen.tabHome'), selected: true },
              { key: 'mandi', icon: 'store-outline', label: t('kitchen.tabMandi') },
              { key: 'seva', icon: 'hand-heart-outline', label: t('kitchen.tabSeva') },
              { key: 'more', icon: 'dots-horizontal', label: t('kitchen.tabMore') },
            ]}
            centre={{ icon: 'camera-outline', label: t('kitchen.cropDoctor') }}
          />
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
