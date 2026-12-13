import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Link, router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR, type ContentBundle } from '@anvaddya/shared';
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import {
  AppText,
  Badge,
  BigButton,
  Card,
  CurvedHeader,
  Icon,
  IconWord,
  OfflineBanner,
  Skeleton,
} from '@/components';
import { useUnreadCount } from '@/features/alerts/unread';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { istToday } from '@/features/plan/plan';
import { loadReminderCrops } from '@/features/alerts/api';
import { inboxTasks, type InboxTask } from '@/features/alerts/reminders';
import { requestReminderSync } from '@/features/alerts/RemindersSync';
import { saveTaskDone } from '@/features/crops/api';
import { taskDoneLog } from '@/features/crops/crop';
import { TaskCard } from '@/features/crops/TaskCard';
import { CropCarousel } from '@/features/today/CropCarousel';
import {
  actedAlerts,
  cachedFirstName,
  markAlert,
  rememberActed,
  remindTomorrow,
  useHome,
} from '@/features/today/api';
import { istDayOf, skyWeatherOf, STRIP_DAYS, weatherIcon } from '@/features/today/today';
import { SoonRow } from '@/features/me/components/SoonRow';
import { SuggestionCard } from '@/features/suggest/SuggestionCard';
import { devToolsOn } from '@/lib/devTools';

const SAVE_WAIT_MS = 2500;

/**
 * F10 Today / U4 Home. Firestore: the farmer's `home` doc only (1 read, live while open); tasks and the
 * first name come from the phone's cache (no billed reads), content from the cached bundle.
 */
export default function TodayScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<ContentBundle | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [tasks, setTasks] = useState<InboxTask[]>([]);
  const [acted, setActed] = useState<Set<string>>(new Set());
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const { home, loading } = useHome(farmerId);
  const today = istToday();

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      setFarmerId(id);
      if (id) setName(await cachedFirstName(id));
    })();
    void loadContent().then(
      (c) => setBundle(c.bundle),
      () => undefined,
    );
    void actedAlerts().then(setActed);
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  // Today's tasks from the cache, refreshed when Today comes back into view (after I did it elsewhere).
  const loadTasks = useCallback(() => {
    if (!farmerId || !bundle) return;
    void loadReminderCrops(farmerId, bundle, lang, { cacheOnly: true }).then(
      (crops) => setTasks(inboxTasks(crops, today).filter((x) => x.due <= today)),
      () => setTasks([]),
    );
  }, [farmerId, bundle, lang, today]);
  useFocusEffect(loadTasks);

  const days = useMemo(
    () => (home?.weather.days ?? []).filter((d) => d.date >= today),
    [home, today],
  );
  const help = (type: string) => router.push({ pathname: '/request', params: { type } });

  const didTask = async (x: InboxTask) => {
    if (!farmerId || !home) return;
    const crop = home.crops.find((c) => c.planId === x.planId);
    if (!crop) return;
    const key = `${x.planId}:${x.task.id}`;
    setSaving(key);
    try {
      const { written } = saveTaskDone(
        farmerId,
        taskDoneLog({ id: x.planId, plotId: crop.plotId }, x.task.id, today),
      );
      written.catch(() => undefined);
      await Promise.race([written, new Promise((r) => setTimeout(r, SAVE_WAIT_MS))]);
      setTasks((list) => list.filter((y) => `${y.planId}:${y.task.id}` !== key));
      requestReminderSync();
    } catch {
      setNote({ text: t('today.savedFailed'), bad: true });
    } finally {
      setSaving(null);
    }
  };

  const top = home?.topAlert && !acted.has(home.topAlert.alertId) ? home.topAlert : null;
  const alertDone = async () => {
    if (!farmerId || !top) return;
    setActed((s) => new Set([...s, top.alertId]));
    await rememberActed(top.alertId);
    markAlert(farmerId, top.alertId, 'done').catch(() => undefined);
  };
  const alertTomorrow = async () => {
    if (!top) return;
    try {
      await remindTomorrow(
        top.alertId,
        localName(top.title, chain),
        localName(top.body, chain),
        today,
      );
      setNote({ text: t('today.reminded') });
    } catch {
      setNote({ text: t('today.savedFailed'), bad: true });
    }
  };

  const greeting = name ? t('today.greeting', { name }) : t('today.greetingNoName');
  const unread = useUnreadCount(home?.topAlert?.alertId);
  const builtDay = home ? istDayOf(home.builtAt) : today;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-background">
      <CurvedHeader
        testID="today-header"
        greeting={greeting}
        unread={unread}
        onMenu={() => router.push('/menu')}
        onBell={() => router.push('/inbox')}
        onVoice={() => router.push('/voice')}
      />
      <ScrollView testID="today" contentContainerClassName="gap-5 p-4 pb-12">
        <OfflineBanner testID="today-offline" />
        {home && builtDay < today ? (
          <AppText tone="muted" testID="today-stale">
            {t('today.stale', { date: builtDay })}
          </AppText>
        ) : null}

        {loading || !bundle ? (
          <Skeleton />
        ) : !home ? (
          <Card testID="today-not-ready" title={t('today.title')} speak={t('today.notReady')}>
            <AppText>{t('today.notReady')}</AppText>
          </Card>
        ) : (
          <>
            <View className="-mx-4">
              <CropCarousel home={home} bundle={bundle} today={today} />
            </View>
            {/* UX 1.1 §5.1: the top 3 suggestions, built daily with the home doc (no extra read). */}
            {home.suggestions?.length ? (
              <View className="gap-3" testID="today-suggestions">
                <AppText variant="title">{t('suggest.title')}</AppText>
                {home.suggestions.slice(0, 3).map((x) => (
                  <SuggestionCard
                    key={x.id}
                    s={x}
                    testID={`today-suggestion-${x.kind}`}
                    names={{
                      crop: (id) => {
                        const c = bundle.crops.find((b) => b.id === id);
                        return c ? localName(c.name, chain) : id;
                      },
                      scheme: (id) => {
                        const sc = bundle.schemes.find((b) => b.id === id);
                        return sc ? localName(sc.name, chain) : id;
                      },
                    }}
                  />
                ))}
              </View>
            ) : null}
            <Card
              testID="today-weather"
              title={t('today.weatherTitle')}
              speak={[
                t('today.weatherTitle'),
                home.weather.risk ? t('today.riskBadge') : '',
                ...days
                  .slice(0, STRIP_DAYS)
                  .map(
                    (d) =>
                      `${d.date === today ? t('today.todayShort') : d.date}: ${t(`weather.sky.${skyWeatherOf(d.symbol)}`)}, ${t('today.tempRange', { min: Math.round(d.tMinC), max: Math.round(d.tMaxC) })}, ${t('today.rainMm', { mm: Math.round(d.rainMm) })}`,
                  ),
              ]
                .filter(Boolean)
                .join('. ')}
            >
              {home.weather.risk ? (
                <Badge
                  testID="today-risk"
                  tone="danger"
                  icon="alert"
                  label={t('today.riskBadge')}
                />
              ) : null}
              {days.length ? (
                <View className="flex-row justify-between gap-2">
                  {days.slice(0, STRIP_DAYS).map((d) => (
                    <View
                      key={d.date}
                      testID={`today-day-${d.date}`}
                      className="flex-1 items-center gap-1 rounded-lg bg-background p-2"
                    >
                      <AppText variant="caption" weight="medium">
                        {d.date === today ? t('today.todayShort') : d.date.slice(8)}
                      </AppText>
                      <Icon name={weatherIcon(d.symbol)} size={30} color={color.primary} />
                      <AppText variant="caption">{`${Math.round(d.tMaxC)}°/${Math.round(d.tMinC)}°`}</AppText>
                      <AppText
                        variant="caption"
                        tone="muted"
                      >{`${Math.round(d.rainMm)} mm`}</AppText>
                    </View>
                  ))}
                </View>
              ) : (
                <AppText tone="muted">{t('today.noWeather')}</AppText>
              )}
              {days.length ? (
                <BigButton
                  testID="today-weather-more"
                  label={t('today.allWeather')}
                  icon="calendar-range"
                  variant="secondary"
                  onPress={() => router.push('/weather')}
                />
              ) : null}
            </Card>

            {top ? (
              <Card
                testID="today-alert"
                title={localName(top.title, chain)}
                speak={`${localName(top.title, chain)}. ${localName(top.body, chain)}`}
              >
                <AppText>{localName(top.body, chain)}</AppText>
                <View className="flex-row flex-wrap gap-3">
                  <View className="min-w-[45%] flex-1">
                    <BigButton
                      testID="today-alert-done"
                      label={t('today.done')}
                      icon="check"
                      onPress={() => void alertDone()}
                    />
                  </View>
                  <View className="min-w-[45%] flex-1">
                    <BigButton
                      testID="today-alert-help"
                      label={t('today.bookHelp')}
                      icon="account-hard-hat"
                      variant="secondary"
                      onPress={() => help('expert_visit')}
                    />
                  </View>
                  <View className="min-w-[45%] flex-1">
                    <BigButton
                      testID="today-alert-remind"
                      label={t('today.remind')}
                      icon="alarm"
                      variant="secondary"
                      onPress={() => void alertTomorrow()}
                    />
                  </View>
                  <View className="min-w-[45%] flex-1">
                    <BigButton
                      testID="today-alert-open"
                      label={t('today.details')}
                      icon="information-outline"
                      variant="secondary"
                      onPress={() =>
                        router.push({ pathname: '/alert/[id]', params: { id: top.alertId } })
                      }
                    />
                  </View>
                </View>
              </Card>
            ) : null}
            {note ? (
              <AppText testID="today-note" tone={note.bad ? 'danger' : 'success'}>
                {note.text}
              </AppText>
            ) : null}

            <AppText variant="title">{t('today.tasksTitle')}</AppText>
            {tasks.length ? (
              tasks.map((x) => (
                <View key={`${x.planId}-${x.task.id}`} className="gap-1">
                  <AppText variant="caption" tone="muted">
                    {x.cropName}
                  </AppText>
                  <TaskCard
                    idPrefix={`today-task-${x.planId}`}
                    item={{ task: x.task, due: x.due, done: false, shiftedForRain: false }}
                    today={today}
                    saving={saving === `${x.planId}:${x.task.id}`}
                    failed={false}
                    onDone={() => void didTask(x)}
                    onHelp={() => help('labour')}
                  />
                </View>
              ))
            ) : (
              <AppText tone="muted" testID="today-no-tasks">
                {t('today.noTasks')}
              </AppText>
            )}

            {home.priceNudge
              ? (() => {
                  const p = home.priceNudge;
                  const crop = bundle.crops.find((x) => x.id === p.cropId);
                  const line = t('today.priceLine', {
                    crop: crop ? localName(crop.name, chain) : p.cropId,
                    mandi: p.mandi,
                    price: formatINR(p.priceRsPerQtl).replace('₹', ''),
                  });
                  const pct = Math.abs(p.changePct);
                  const move =
                    p.changePct > 0
                      ? t('today.priceUp', { pct })
                      : p.changePct < 0
                        ? t('today.priceDown', { pct })
                        : t('today.priceSame');
                  return (
                    <Card
                      testID="today-price"
                      title={t('today.priceTitle')}
                      speak={`${line}. ${move}`}
                    >
                      <AppText>{line}</AppText>
                      <Badge
                        testID="today-price-move"
                        tone={p.changePct > 0 ? 'success' : p.changePct < 0 ? 'danger' : 'weather'}
                        icon={
                          p.changePct > 0
                            ? 'arrow-up-bold'
                            : p.changePct < 0
                              ? 'arrow-down-bold'
                              : 'equal'
                        }
                        label={move}
                      />
                      <BigButton
                        testID="today-price-open"
                        label={t('today.mandi')}
                        icon="store"
                        variant="secondary"
                        onPress={() =>
                          router.push({ pathname: '/mandi', params: { crop: p.cropId } })
                        }
                      />
                    </Card>
                  );
                })()
              : null}
          </>
        )}

        <View className="flex-row flex-wrap gap-3">
          <Link href="/farm" asChild>
            <IconWord testID="today-farm" icon="sprout" word={t('nav.farms')} />
          </Link>
          <Link href="/schemes" asChild>
            <IconWord
              testID="today-schemes"
              icon="file-document-multiple-outline"
              word={t('today.schemes')}
            />
          </Link>
          <Link href="/insurance" asChild>
            <IconWord
              testID="today-insurance"
              icon="shield-check-outline"
              word={t('today.insurance')}
            />
          </Link>
          <Link href="/requests" asChild>
            <IconWord
              testID="today-requests"
              icon="clipboard-list-outline"
              word={t('today.myRequests')}
            />
          </Link>
          {devToolsOn() ? (
            <Link href="/dev/home" asChild>
              <IconWord testID="today-dev" icon="tools" word={t('today.developer')} />
            </Link>
          ) : null}
        </View>
        <SoonRow place="today" />
      </ScrollView>
    </SafeAreaView>
  );
}
