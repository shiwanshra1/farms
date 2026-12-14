import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR, type ContentBundle } from '@anvaddya/shared';
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, CurvedHeader, Icon, OfflineBanner, PressScale, PullRefresh, SpeakerButton, useToast } from '@/components';
import type { IconName } from '@/components/Icon';
import { useUnreadCount } from '@/features/alerts/unread';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { istToday } from '@/features/plan/plan';
import { loadReminderCrops } from '@/features/alerts/api';
import { inboxTasks, type InboxTask } from '@/features/alerts/reminders';
import { requestReminderSync } from '@/features/alerts/RemindersSync';
import { saveTaskDone, undoTaskDone } from '@/features/crops/api';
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
import { istDayOf, skyWeatherOf, STRIP_DAYS } from '@/features/today/today';
import { FarmHealthChip, WeatherHero } from '@/features/today/WeatherHero';
import { HomeSkeleton } from '@/features/today/HomeSkeleton';
import { SoonRow } from '@/features/me/components/SoonRow';
import { SuggestionCard } from '@/features/suggest/SuggestionCard';
import { devToolsOn } from '@/lib/devTools';


/** The 4 shortcuts under Today's work (icon + word, 2 or 4 across by screen width). */
const QUICK: { id: string; icon: IconName; word: string; href: string }[] = [
  { id: 'today-farm', icon: 'sprout', word: 'nav.farms', href: '/farm' },
  { id: 'today-mandi', icon: 'chart-bar', word: 'today.mandiPrice', href: '/mandi' },
  { id: 'today-insurance', icon: 'shield-check-outline', word: 'today.insurance', href: '/insurance' },
  { id: 'today-schemes', icon: 'file-document-multiple-outline', word: 'today.schemes', href: '/schemes' },
];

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

  // Optimistic: the task leaves the list at once and the write runs in the background (the local cache
  // has it immediately). The toast offers Undo for 4 s, which soft-deletes the log (one more write).
  const toast = useToast();
  const didTask = (x: InboxTask) => {
    if (!farmerId || !home) return;
    const crop = home.crops.find((c) => c.planId === x.planId);
    if (!crop) return;
    const key = `${x.planId}:${x.task.id}`;
    try {
      const { id, written } = saveTaskDone(farmerId, taskDoneLog({ id: x.planId, plotId: crop.plotId }, x.task.id, today));
      written.then(requestReminderSync, () => setNote({ text: t('today.savedFailed'), bad: true }));
      setTasks((list) => list.filter((y) => `${y.planId}:${y.task.id}` !== key));
      toast({
        message: t('today.markedDone'),
        icon: 'check-circle',
        onUndo: () => {
          setTasks((list) => [...list, x].sort((p, q) => p.due.localeCompare(q.due)));
          undoTaskDone(farmerId, id).then(requestReminderSync, () => undefined);
        },
      });
    } catch {
      setNote({ text: t('today.savedFailed'), bad: true });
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

  const { width } = useWindowDimensions();
  const quickWide = width >= 360;
  const weatherSpeak = [
    t('today.weatherTitle'),
    home?.weather.risk ? t('today.riskBadge') : '',
    ...days.slice(0, STRIP_DAYS).map(
      (d) =>
        `${d.date === today ? t('today.todayShort') : d.date}: ${t(`weather.sky.${skyWeatherOf(d.symbol)}`)}, ${t('today.tempRange', { min: Math.round(d.tMinC), max: Math.round(d.tMaxC) })}, ${t('today.rainMm', { mm: Math.round(d.rainMm) })}`,
    ),
  ]
    .filter(Boolean)
    .join('. ');
  const refresh = async () => {
    loadTasks();
    requestReminderSync();
    await new Promise((r) => setTimeout(r, 600));
  };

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
      <PullRefresh testID="today" onRefresh={refresh} contentContainerStyle={{ gap: 20, padding: 16, paddingBottom: 128 }}>
        <View className="gap-5">
          <OfflineBanner testID="today-offline" />
          {home && builtDay < today ? (
            <AppText tone="muted" testID="today-stale">
              {t('today.stale', { date: builtDay })}
            </AppText>
          ) : null}

          {loading || !bundle ? (
            <HomeSkeleton />
          ) : !home ? (
            <Card testID="today-not-ready" title={t('today.title')} speak={t('today.notReady')}>
              <AppText>{t('today.notReady')}</AppText>
            </Card>
          ) : (
            <>
              <WeatherHero days={days} today={today} speak={weatherSpeak} />
              <FarmHealthChip risk={!!home.weather.risk} alert={!!top} />
              <View className="-mx-4">
                <CropCarousel home={home} bundle={bundle} today={today} />
              </View>

              {top ? (
                <Card testID="today-alert" title={localName(top.title, chain)} speak={`${localName(top.title, chain)}. ${localName(top.body, chain)}`}>
                  <AppText>{localName(top.body, chain)}</AppText>
                  <BigButton testID="today-alert-done" label={t('today.done')} icon="check" onPress={() => void alertDone()} />
                  {/* The other three answers sit in one quiet row of icon + word buttons. */}
                  <View className="flex-row gap-2">
                    {(
                      [
                        { id: 'today-alert-help', icon: 'account-hard-hat', label: t('today.bookHelp'), go: () => help('expert_visit') },
                        { id: 'today-alert-remind', icon: 'alarm', label: t('today.remind'), go: () => void alertTomorrow() },
                        { id: 'today-alert-open', icon: 'information-outline', label: t('today.details'), go: () => router.push({ pathname: '/alert/[id]', params: { id: top.alertId } }) },
                      ] as const
                    ).map((b) => (
                      <PressScale key={b.id} testID={b.id} onPress={b.go} accessibilityRole="button" accessibilityLabel={b.label} className="min-h-16 flex-1 items-center justify-center gap-1 rounded-tile bg-surface-muted px-1 py-2" style={{ borderCurve: 'continuous' }}>
                        <Icon name={b.icon} size={22} color={color.primary} />
                        <AppText variant="caption" weight="bold" tone="primary" className="text-center" numberOfLines={2}>
                          {b.label}
                        </AppText>
                      </PressScale>
                    ))}
                  </View>
                </Card>
              ) : null}
              {note ? (
                <AppText testID="today-note" tone={note.bad ? 'danger' : 'success'}>
                  {note.text}
                </AppText>
              ) : null}

              <View className="flex-row items-center justify-between">
                <AppText variant="title" weight="bold" accessibilityRole="header">
                  {t('today.tasksTitle')}
                </AppText>
                {home.crops[0] ? (
                  <PressScale testID="today-view-plan" onPress={() => router.push({ pathname: '/crop/[planId]', params: { planId: home.crops[0]!.planId } })} accessibilityRole="button" accessibilityLabel={t('today.viewPlan')} className="min-h-11 flex-row items-center gap-1 px-1">
                    <AppText weight="bold" tone="primary">
                      {t('today.viewPlan')}
                    </AppText>
                    <Icon name="chevron-right" size={18} color={color.primary} />
                  </PressScale>
                ) : null}
              </View>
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
                      saving={false}
                      failed={false}
                      onDone={() => didTask(x)}
                      onHelp={() => help('labour')}
                    />
                  </View>
                ))
              ) : (
                <View testID="today-no-tasks" className="min-h-12 flex-row items-center gap-3 rounded-tile bg-primary-soft px-4 py-2" style={{ borderCurve: 'continuous' }}>
                  <Icon name="check" size={20} color={color.ink} />
                  <AppText weight="medium" className="flex-1">
                    {t('today.noTasks')}
                  </AppText>
                </View>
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
                    const move = p.changePct > 0 ? t('today.priceUp', { pct }) : p.changePct < 0 ? t('today.priceDown', { pct }) : t('today.priceSame');
                    const up = p.changePct > 0;
                    const down = p.changePct < 0;
                    return (
                      <View testID="today-price" className="flex-row items-center gap-3 rounded-tile border border-border bg-surface px-3 py-3" style={{ borderCurve: 'continuous' }}>
                        <View className="rounded-tile bg-primary-soft">
                          <SpeakerButton testID="today-price-speak" text={`${line}. ${move}`} icon="store" className="h-14 w-14 items-center justify-center rounded-tile" />
                        </View>
                        <View className="flex-1 gap-1">
                          <AppText weight="bold" numberOfLines={2} tabular>
                            {line}
                          </AppText>
                          <View testID="today-price-move" className="flex-row items-center gap-1">
                            <Icon name={up ? 'arrow-up-bold' : down ? 'arrow-down-bold' : 'equal'} size={14} color={up ? color.success : down ? color.danger : color.inkMuted} />
                            <AppText variant="caption" weight="bold" style={{ color: up ? color.success : down ? color.danger : color.inkMuted }}>
                              {move}
                            </AppText>
                          </View>
                        </View>
                        <PressScale testID="today-price-open" onPress={() => router.push({ pathname: '/mandi', params: { crop: p.cropId } })} accessibilityRole="button" accessibilityLabel={t('today.mandi')} className="min-h-11 flex-row items-center gap-1 rounded-chip border border-primary px-3">
                          <AppText variant="caption" weight="bold" tone="primary">
                            {t('today.mandi')}
                          </AppText>
                          <Icon name="chevron-right" size={16} color={color.primary} />
                        </PressScale>
                      </View>
                    );
                  })()
                : null}
            </>
          )}

          <View className="flex-row flex-wrap justify-between gap-y-3">
            {[...QUICK, ...(devToolsOn() ? [{ id: 'today-dev', icon: 'tools' as IconName, word: 'today.developer', href: '/dev/home' }] : [])].map((q) => (
              <PressScale
                key={q.id}
                testID={q.id}
                onPress={() => router.push(q.href as never)}
                accessibilityRole="button"
                accessibilityLabel={t(q.word)}
                className="min-h-20 items-center justify-center gap-1 rounded-tile border border-border bg-surface px-1 py-2"
                style={{ width: quickWide ? '23.5%' : '48.5%', borderCurve: 'continuous' }}
              >
                <Icon name={q.icon} size={28} color={color.primary} />
                <AppText variant="caption" weight="bold" className="text-center" numberOfLines={2}>
                  {t(q.word)}
                </AppText>
              </PressScale>
            ))}
          </View>

          {/* UX 1.1 §5.1: the top 3 suggestions, built daily with the home doc (no extra read). */}
          {home && bundle && home.suggestions?.length ? (
            <View className="gap-2" testID="today-suggestions">
              <AppText variant="title" weight="bold" accessibilityRole="header">
                {t('suggest.title')}
              </AppText>
              {home.suggestions.slice(0, 3).map((x, i) => (
                <SuggestionCard
                  key={x.id}
                  lead={i === 0}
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
          <SoonRow place="today" look="chip" />
        </View>
      </PullRefresh>
    </SafeAreaView>
  );
}
