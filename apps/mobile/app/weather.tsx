import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { color } from '@anvaddya/tokens';
import { useT } from '@/i18n/context';
import { AppText, Badge, Card, Icon, Skeleton, tap } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { istToday } from '@/features/plan/plan';
import { useHome } from '@/features/today/api';
import { riskByDate, skyWeatherOf, weatherIcon } from '@/features/today/today';

/**
 * F12 Weather, 10 days, from the home doc (the shared listener: no extra read). Risk days are
 * highlighted with a badge (word + icon, not colour alone); tapping a day shows its detail.
 */
export default function WeatherScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { home, loading } = useHome(farmerId);
  const today = istToday();

  useEffect(() => {
    if (user) void currentFarmerId(user).then(setFarmerId);
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  const days = (home?.weather.days ?? []).filter((d) => d.date >= today);
  const risks = riskByDate(days);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="weather" contentContainerClassName="gap-3 p-4 pb-12">
        <AppText variant="headline">{t('weather.title')}</AppText>
        {loading ? (
          <Skeleton />
        ) : !days.length ? (
          <AppText tone="muted" testID="weather-none">
            {t('weather.none')}
          </AppText>
        ) : (
          days.map((d) => {
            const flags = risks.get(d.date) ?? [];
            const sky = t(`weather.sky.${skyWeatherOf(d.symbol)}`);
            const temps = t('today.tempRange', { min: Math.round(d.tMinC), max: Math.round(d.tMaxC) });
            const rain = t('today.rainMm', { mm: Math.round(d.rainMm) });
            const wind = t('weather.wind', { kmh: Math.round(d.windKmh) });
            const label = d.date === today ? t('today.todayShort') : d.date;
            const threats = flags.map((f) => t(`weather.threat.${f.threat}`));
            return (
              <Card key={d.date} testID={`weather-day-${d.date}`} speak={[label, sky, temps, rain, wind, ...threats].join('. ')}>
                <Pressable
                  testID={`weather-day-${d.date}-toggle`}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open === d.date }}
                  onPress={() => setOpen((o) => (o === d.date ? null : d.date))}
                  style={tap}
                  className={`flex-row items-center gap-3 rounded-lg ${flags.length ? 'bg-danger-soft' : ''} p-2`}
                >
                  <Icon name={weatherIcon(d.symbol)} size={32} color={color.primary} />
                  <View className="flex-1">
                    <AppText weight="medium">{label}</AppText>
                    <AppText variant="caption" tone="muted">{`${temps} · ${rain}`}</AppText>
                  </View>
                  {flags.length ? <Badge testID={`weather-day-${d.date}-risk`} tone="danger" icon="alert" label={t('weather.risk')} /> : null}
                </Pressable>
                {open === d.date ? (
                  <View testID={`weather-day-${d.date}-detail`} className="gap-1">
                    <AppText>{sky}</AppText>
                    <AppText>{d.gustKmh ? `${wind}, ${t('weather.gust', { kmh: Math.round(d.gustKmh) })}` : wind}</AppText>
                    {threats.map((x) => (
                      <AppText key={x} tone="danger">{`⚠ ${x}`}</AppText>
                    ))}
                  </View>
                ) : null}
              </Card>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
