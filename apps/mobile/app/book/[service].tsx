import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { bookingService, groupIndian, type RateCard } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, TextField, useShake } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { istToday } from '@/features/plan/plan';
import { loadPlots, type SavedPlot } from '@/features/plots/api';
import { farmerPlace, type FarmerPlace } from '@/features/profile/api';
import { nextDays } from '@/features/requests/requests';
import { createBooking, loadRateCards } from '@/features/bookings/api';
import { buildBooking, emptyBooking, estimate, MACHINES, SLOTS, WORK_TYPES, type BookingError, type BookingForm } from '@/features/bookings/bookings';

const LOCATE_TIMEOUT_MS = 15_000;

/**
 * A27 Book a service (§10.1 steps 1–3): where (a field or here), work, day and slot, how much,
 * phone; the estimate from the zone rate card with the fee line; Confirm = 1 write + broadcast call.
 * Cost: cached profile and plots, rate cards (1 read each, a handful). No listener.
 */
export default function BookScreen() {
  const { t } = useT();
  const params = useLocalSearchParams<{ service?: string }>();
  const service = bookingService.safeParse(params.service).data ?? 'labour';
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const today = istToday();

  const [form, setForm] = useState<BookingForm>(() => emptyBooking(service));
  const set = (patch: Partial<BookingForm>) => setForm((f) => ({ ...f, ...patch }));
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [profile, setProfile] = useState<FarmerPlace | null>(null);
  const [plots, setPlots] = useState<SavedPlot[]>([]);
  const [cards, setCards] = useState<RateCard[]>([]);
  const [locating, setLocating] = useState(false);
  const [gpsFailed, setGpsFailed] = useState(false);
  const [error, setError] = useState<BookingError | 'send' | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      setFarmerId(id);
      if (!id) return;
      const [p, list] = await Promise.all([farmerPlace(id).catch(() => null), loadPlots(id).catch(() => [])]);
      setProfile(p);
      setPlots(list);
      if (p?.phone) setForm((f) => ({ ...f, phone: f.phone || p.phone!.replace(/^\+91/, '') }));
      const first = list[0];
      if (first) setForm((f) => (f.where ? f : { ...f, where: { lat: first.centroid.lat, lng: first.centroid.lng, plotId: first.id } }));
      setCards(await loadRateCards(p?.zoneId, service).catch(() => []));
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid, service]);

  const locate = useCallback(async () => {
    setLocating(true);
    setGpsFailed(false);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error('denied');
      const pos = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), LOCATE_TIMEOUT_MS)),
      ]);
      set({ where: { lat: pos.coords.latitude, lng: pos.coords.longitude } });
    } catch {
      setGpsFailed(true);
    } finally {
      setLocating(false);
    }
  }, []);

  const est = useMemo(() => estimate(cards, form), [cards, form]);
  const { style: shakeStyle, shake } = useShake();
  const confirm = async () => {
    if (!farmerId) return;
    const built = buildBooking(form, { farmerId, zoneId: profile?.zoneId, districtId: profile?.districtId, estimate: est });
    if (!built.ok) {
      shake();
      return setError(built.error);
    }
    setError(null);
    setSending(true);
    try {
      const r = await createBooking(built.data);
      router.replace({ pathname: '/booking/[id]', params: { id: r.id } });
    } catch {
      setError('send');
    } finally {
      setSending(false);
    }
  };

  const days = nextDays(today);
  const errText = error ? (error === 'send' ? t('book.failed') : t(`book.errors.${error}`)) : null;
  const work = form.workType ? t(`book.work_types.${form.workType}`) : '';
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="book" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <View className="gap-1">
          <AppText variant="headline" accessibilityRole="header">
            {t(`book.title.${service}`)}
          </AppText>
          <AppText tone="muted">{t('book.intro')}</AppText>
        </View>

        <Card title={t('book.where')} speak={t('book.where')}>
          {plots.map((p) => (
            <ChoiceRow
              key={p.id}
              testID={`book-where-${p.id}`}
              label={p.name}
              selected={form.where?.plotId === p.id}
              onPress={() => set({ where: { lat: p.centroid.lat, lng: p.centroid.lng, plotId: p.id }, acres: form.acres || (service === 'labour' || service === 'expert_visit' ? '' : String(p.areaAcres)) })}
            />
          ))}
          <ChoiceRow
            testID="book-where-gps"
            label={locating ? t('book.locating') : t('book.hereNow')}
            selected={!!form.where && !form.where.plotId}
            onPress={() => void locate()}
          />
          {gpsFailed && !form.where ? <AppText tone="muted">{t('book.noPlace')}</AppText> : null}
        </Card>

        {WORK_TYPES[service].length > 1 ? (
          <Card title={t('book.work')} speak={`${t('book.work')}. ${work}`}>
            <View className="flex-row flex-wrap gap-2">
              {WORK_TYPES[service].map((w) => (
                <View key={w} className="min-w-[45%] flex-1">
                  <ChoiceRow testID={`book-work-${w}`} label={t(`book.work_types.${w}`)} selected={form.workType === w} onPress={() => set({ workType: w })} />
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        {service === 'equipment' ? (
          <Card title={t('book.machine')} speak={t('book.machine')}>
            <View className="flex-row flex-wrap gap-2">
              {MACHINES.map((m) => (
                <View key={m} className="min-w-[45%] flex-1">
                  <ChoiceRow testID={`book-machine-${m}`} label={t(`book.machines.${m}`)} selected={form.machineType === m} onPress={() => set({ machineType: m })} />
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        <Card title={t('book.when')} speak={t('book.when')}>
          <View className="flex-row flex-wrap gap-2">
            {days.map((d, i) => (
              <View key={d} className="min-w-[30%] flex-1">
                <ChoiceRow
                  testID={`book-date-${d}`}
                  label={i === 0 ? t('request.todayChip') : i === 1 ? t('request.tomorrowChip') : d.slice(5).split('-').reverse().join('/')}
                  selected={form.date === d}
                  onPress={() => set({ date: d })}
                />
              </View>
            ))}
          </View>
          <AppText weight="bold">{t('book.slot')}</AppText>
          <View className="flex-row flex-wrap gap-2">
            {SLOTS.map((s) => (
              <View key={s} className="min-w-[45%] flex-1">
                <ChoiceRow testID={`book-slot-${s}`} label={t(`book.slots.${s}`)} selected={form.slot === s} onPress={() => set({ slot: s })} />
              </View>
            ))}
          </View>
        </Card>

        {service === 'expert_visit' ? null : (
          <Card title={service === 'labour' ? t('book.workers') : t('book.acres')} speak={service === 'labour' ? t('book.workers') : t('book.acres')}>
            {service === 'labour' ? (
              <TextField testID="book-workers" label={t('book.workers')} value={form.workers} onChangeText={(v) => set({ workers: v })} keyboardType="number-pad" maxLength={3} />
            ) : (
              <TextField testID="book-acres" label={t('book.acres')} value={form.acres} onChangeText={(v) => set({ acres: v })} keyboardType="decimal-pad" maxLength={6} />
            )}
            {service === 'equipment' ? (
              <TextField testID="book-hours" label={t('book.hours')} value={form.hours} onChangeText={(v) => set({ hours: v })} keyboardType="decimal-pad" maxLength={5} />
            ) : null}
          </Card>
        )}

        {service === 'drone' || service === 'expert_visit' ? (
          <Card title={t('book.problem')} speak={t('book.problem')}>
            <TextField testID="book-problem" label={t('book.problem')} value={form.problem} onChangeText={(v) => set({ problem: v })} maxLength={300} />
          </Card>
        ) : null}

        <Card title={t('book.phone')} speak={t('book.phone')}>
          <TextField testID="book-phone" label={t('book.phone')} value={form.phone} onChangeText={(v) => set({ phone: v })} keyboardType="number-pad" maxLength={10} />
        </Card>

        <Card
          testID="book-estimate"
          title={t('book.estimate')}
          speak={est ? `${t('book.estimate')}: ${t('book.estimateRange', { min: groupIndian(est.minRs), max: groupIndian(est.maxRs) })}. ${t('book.fee', { fee: groupIndian(est.feeRs) })}. ${t('book.payNote')}` : `${t('book.estimate')}. ${t('book.noEstimate')}`}
        >
          {est ? (
            <>
              <AppText variant="title" weight="bold" testID="book-estimate-range">
                {t('book.estimateRange', { min: groupIndian(est.minRs), max: groupIndian(est.maxRs) })}
              </AppText>
              <AppText tone="muted" testID="book-estimate-fee">
                {t('book.fee', { fee: groupIndian(est.feeRs) })}
              </AppText>
            </>
          ) : (
            <AppText tone="muted" testID="book-estimate-none">
              {t('book.noEstimate')}
            </AppText>
          )}
          <AppText tone="muted">{t('book.payNote')}</AppText>
        </Card>

        {errText ? (
          <AppText tone="danger" testID="book-error" accessibilityLiveRegion="polite">
            {errText}
          </AppText>
        ) : null}
        <Animated.View style={shakeStyle}>
          <BigButton testID="book-confirm" label={sending ? t('book.sending') : t('book.confirm')} icon="check-circle-outline" loading={sending} disabled={sending || !farmerId} onPress={() => void confirm()} />
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}
