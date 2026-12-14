import { View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import type { HomeDoc } from '@anvaddya/shared';
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText, Gradient, Icon, PressScale, SpeakerButton } from '@/components';
import { skyWeatherOf, STRIP_DAYS, weatherIcon } from './today';

type Day = HomeDoc['weather']['days'][number];

/**
 * Home's first card: today's weather big on the deep-blue gradient, then the next days as a strip.
 * The whole card opens the 10-day forecast. Data comes from the home doc (no extra read).
 */
export function WeatherHero({ days, today, speak }: { days: Day[]; today: string; speak: string }) {
  const { t } = useT();
  const { width } = useWindowDimensions();
  const big = width >= 400;
  const now = days[0];
  return (
    <Gradient kind="hero" radius={20} style={{ borderCurve: 'continuous' }}>
      <View testID="today-weather" className="gap-4 p-4">
        <View className="flex-row items-start gap-3">
          <PressScale testID="today-weather-more" disabled={!days.length} onPress={() => router.push('/weather')} accessibilityRole="button" accessibilityLabel={`${t('today.weatherTitle')}. ${t('today.allWeather')}`} className="flex-1 gap-1" scale={0.98}>
            <AppText tone="inverse" weight="bold" style={{ opacity: 0.85 }}>
              {t('today.weatherTitle')}
            </AppText>
            {now ? (
              <View className="flex-row items-center gap-3">
                <Icon name={weatherIcon(now.symbol)} size={big ? 52 : 44} color={color.onHeader} />
                <View>
                  <AppText tone="inverse" weight="bold" tabular style={{ fontSize: big ? 44 : 38, lineHeight: big ? 50 : 44 }}>
                    {`${Math.round(now.tMaxC)}°`}
                  </AppText>
                  <AppText tone="inverse" style={{ opacity: 0.9 }}>
                    {`${t(`weather.sky.${skyWeatherOf(now.symbol)}`)} · ${t('today.rainMm', { mm: Math.round(now.rainMm) })}`}
                  </AppText>
                </View>
              </View>
            ) : (
              <AppText tone="inverse">{t('today.noWeather')}</AppText>
            )}
          </PressScale>
          <View className="rounded-chip bg-surface">
            <SpeakerButton text={speak} testID="today-weather-speak" />
          </View>
        </View>
        {days.length ? (
          <View className="flex-row gap-2">
            {days.slice(0, STRIP_DAYS).map((d) => (
              <View key={d.date} testID={`today-day-${d.date}`} className="flex-1 items-center gap-1 rounded-tile py-2" style={{ backgroundColor: 'rgba(255,255,255,0.14)', borderCurve: 'continuous' }}>
                <AppText variant="caption" weight="bold" tone="inverse">
                  {d.date === today ? t('today.todayShort') : d.date.slice(8)}
                </AppText>
                <Icon name={weatherIcon(d.symbol)} size={26} color={color.onHeader} />
                <AppText variant="caption" tone="inverse" tabular>{`${Math.round(d.tMaxC)}°/${Math.round(d.tMinC)}°`}</AppText>
                <AppText variant="caption" tone="inverse" tabular style={{ opacity: 0.85 }}>{`${Math.round(d.rainMm)} mm`}</AppText>
              </View>
            ))}
          </View>
        ) : null}
        <View className="flex-row items-center justify-end gap-1">
          <AppText variant="caption" weight="bold" tone="inverse">
            {t('today.allWeather')}
          </AppText>
          <Icon name="chevron-right" size={18} color={color.onHeader} />
        </View>
      </View>
    </Gradient>
  );
}

/** "Farm health" chip under the weather: words + icon + colour (never colour alone). */
export function FarmHealthChip({ risk, alert }: { risk: boolean; alert: boolean }) {
  const { t } = useT();
  const bad = risk || alert;
  return (
    <View testID={risk ? 'today-risk' : 'today-health'} accessible accessibilityLabel={`${t('today.healthTitle')}: ${risk ? t('today.riskBadge') : alert ? t('today.healthWatch') : t('today.healthGood')}`} className={`min-h-11 flex-row items-center gap-2 self-start rounded-chip px-4 ${bad ? 'bg-warning-soft' : 'bg-success-soft'}`}>
      <Icon name={bad ? 'alert-circle' : 'check-circle'} size={20} color={bad ? color.warning : color.success} />
      <AppText weight="bold" style={{ color: bad ? color.warning : color.success }}>
        {`${t('today.healthTitle')}: `}
      </AppText>
      <AppText weight="medium" style={{ color: bad ? color.warning : color.success }}>
        {risk ? t('today.riskBadge') : alert ? t('today.healthWatch') : t('today.healthGood')}
      </AppText>
    </View>
  );
}
