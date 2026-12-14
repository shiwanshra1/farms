import { useCallback, useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { serviceRequestType, type ServiceRequestType } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, SlideToConfirm, SwitchRow, TextField, useShake } from '@/components';
import Animated from 'react-native-reanimated';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { istToday } from '@/features/plan/plan';
import { loadPlots, type SavedPlot } from '@/features/plots/api';
import { farmerPlace, type FarmerPlace } from '@/features/profile/api';
import { LimitError, sendRequest } from '@/features/requests/api';
import {
  buildRequest,
  emptyLand,
  FORM_TYPES,
  isLand,
  LAND_TYPES,
  nextDays,
  offersLand,
  quantityKind,
  type FormError,
  type LandForm,
  type RequestForm,
} from '@/features/requests/requests';

const TEAM_PHONE = process.env.EXPO_PUBLIC_TEAM_PHONE ?? '';
const LOCATE_TIMEOUT_MS = 15_000;

type Where = NonNullable<RequestForm['where']> & { label: string };

/**
 * F25 Request a service (PRD §6.4A). Where = current GPS (default) or one of my fields; when =
 * a day chip or "any day"; contextual how-much; details; phone. Send = 1 write + notify call.
 * Cost: cached profile, plots (1 read each, usually cache), no listener.
 */
export default function RequestScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const params = useLocalSearchParams<{ type?: string; refId?: string }>();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const today = istToday();

  const [type, setType] = useState<ServiceRequestType>(
    () => serviceRequestType.safeParse(params.type).data ?? 'other',
  );
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [profile, setProfile] = useState<FarmerPlace | null>(null);
  const [plots, setPlots] = useState<SavedPlot[]>([]);
  const [refName, setRefName] = useState<string | null>(null);
  const [gps, setGps] = useState<Where | null>(null);
  const [locating, setLocating] = useState(false);
  const [gpsFailed, setGpsFailed] = useState(false);
  const [where, setWhere] = useState<Where | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [flexible, setFlexible] = useState(true);
  const [hours, setHours] = useState('');
  const [workers, setWorkers] = useState('');
  const [acres, setAcres] = useState('');
  const [details, setDetails] = useState('');
  const [phone, setPhone] = useState('');
  const [land, setLand] = useState<LandForm>(emptyLand);
  const setL = (patch: Partial<LandForm>) => setLand((cur) => ({ ...cur, ...patch }));
  const [error, setError] = useState<FormError | 'send' | 'limit' | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<'sent' | 'later' | null>(null);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      setFarmerId(id);
      if (!id) return;
      const [p, list] = await Promise.all([
        farmerPlace(id).catch(() => null),
        loadPlots(id).catch(() => []),
      ]);
      setProfile(p);
      if (p?.phone) setPhone((cur) => cur || p.phone!.replace(/^\+91/, ''));
      setPlots(list);
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  useEffect(() => {
    if (!params.refId) return;
    void loadContent().then(({ bundle }) => {
      const s = bundle.schemes.find((x) => x.id === params.refId);
      setRefName(s ? localName(s.name, chain) : params.refId!);
    });
  }, [params.refId, lang]);

  const locate = useCallback(async () => {
    setLocating(true);
    setGpsFailed(false);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error('denied');
      const pos = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), LOCATE_TIMEOUT_MS),
        ),
      ]);
      const m = Math.round(pos.coords.accuracy ?? 0);
      const w = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyM: m,
        label: t('request.located', { m }),
      };
      setGps(w);
      setWhere((cur) => cur ?? w);
    } catch {
      setGpsFailed(true);
    } finally {
      setLocating(false);
    }
  }, [t]);

  useEffect(() => {
    void locate();
  }, [locate]);

  const kind = quantityKind(type);
  const pickPlot = (p: SavedPlot) => {
    setWhere({
      lat: p.centroid.lat,
      lng: p.centroid.lng,
      accuracyM: 0,
      plotId: p.id,
      label: t('request.plot', { name: p.name }),
    });
    if (kind === 'acres' && !acres) setAcres(String(p.areaAcres));
  };

  const { style: shakeStyle, shake } = useShake();
  const send = async () => {
    if (!farmerId) return;
    const built = buildRequest(
      {
        type,
        where,
        date,
        flexible,
        hours,
        workers,
        acres,
        details,
        phone,
        refId: params.refId,
        land,
      },
      {
        farmerId,
        zoneId: profile?.zoneId,
        districtId: profile?.districtId,
        stateId: profile?.stateId,
      },
    );
    if (!built.ok) {
      shake();
      return setError(built.error);
    }
    setError(null);
    setSending(true);
    try {
      const r = await sendRequest(farmerId, today, built.data);
      if (r.email === 'limit') setError('limit');
      else setSent(r.email);
    } catch (e) {
      setError(e instanceof LimitError ? 'limit' : 'send');
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <ScrollView testID="request-sent" contentContainerClassName="gap-4 p-4 pb-12">
          <Card
            title={t('request.sentTitle')}
            speak={`${t('request.sentTitle')}. ${t('request.sentBody')}`}
          >
            <AppText>{t('request.sentBody')}</AppText>
            {sent === 'later' ? <AppText tone="muted">{t('request.sentLater')}</AppText> : null}
            {TEAM_PHONE ? (
              <BigButton
                testID="request-call"
                label={t('request.callNow')}
                icon="phone"
                variant="secondary"
                onPress={() => void Linking.openURL(`tel:${TEAM_PHONE}`)}
              />
            ) : null}
            <BigButton
              testID="request-done"
              label={t('request.done')}
              icon="check"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/today'))}
            />
          </Card>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const errText = error
    ? {
        where: t('request.errWhere'),
        phone: t('request.errPhone'),
        details: t('request.errDetails'),
        send: t('request.errSend'),
        limit: t('request.limit'),
      }[error]
    : null;
  const days = nextDays(today);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView
        testID="request"
        contentContainerClassName="gap-4 p-4 pb-12"
        keyboardShouldPersistTaps="handled"
      >
        <AppText variant="headline">{t('request.title')}</AppText>

        <Card
          title={t('request.service')}
          speak={`${t('request.service')}: ${t(`request.types.${type}`)}`}
        >
          {refName ? (
            <AppText testID="request-about">{t('request.about', { name: refName })}</AppText>
          ) : null}
          <View className="flex-row flex-wrap gap-2">
            {(isLand(type) ? LAND_TYPES : FORM_TYPES).map((ty) => (
              <View key={ty} className="min-w-[45%] flex-1">
                <ChoiceRow
                  testID={`request-type-${ty}`}
                  label={t(`request.types.${ty}`)}
                  selected={type === ty}
                  onPress={() => setType(ty)}
                />
              </View>
            ))}
          </View>
        </Card>

        <Card title={t('request.where')} speak={`${t('request.where')}. ${where?.label ?? ''}`}>
          <ChoiceRow
            testID="request-where-gps"
            label={
              locating
                ? t('request.locating')
                : gps
                  ? `${t('request.useLocation')} · ${gps.label}`
                  : t('request.useLocation')
            }
            selected={!!where && !where.plotId}
            onPress={() => (gps ? setWhere(gps) : void locate())}
          />
          {gpsFailed && !where ? (
            <AppText tone="muted" testID="request-gps-failed">
              {t('request.noLocation')}
            </AppText>
          ) : null}
          {plots.map((p) => (
            <ChoiceRow
              key={p.id}
              testID={`request-where-${p.id}`}
              label={t('request.plot', { name: p.name })}
              selected={where?.plotId === p.id}
              onPress={() => pickPlot(p)}
            />
          ))}
        </Card>

        {isLand(type) ? (
          <Card
            testID="request-land"
            title={t('landReq.title')}
            speak={`${t('landReq.title')}. ${t('landReq.note')}`}
          >
            <AppText tone="muted" testID="request-land-note">
              {t('landReq.note')}
            </AppText>
            {offersLand(type) ? (
              <>
                <TextField
                  testID="land-area"
                  label={t('landReq.area')}
                  value={land.area}
                  onChangeText={(v) => setL({ area: v })}
                  keyboardType="decimal-pad"
                  maxLength={7}
                />
                <TextField
                  testID="land-price"
                  label={type === 'land_lease_out' ? t('landReq.priceLease') : t('landReq.priceTotal')}
                  value={land.price}
                  onChangeText={(v) => setL({ price: v })}
                  keyboardType="number-pad"
                  maxLength={11}
                />
                <AppText weight="medium">{t('landReq.water')}</AppText>
                <View className="flex-row flex-wrap gap-2">
                  {(['canal', 'tubewell', 'borewell', 'pond', 'rainfed'] as const).map((w) => (
                    <View key={w} className="min-w-[45%] flex-1">
                      <ChoiceRow
                        testID={`land-water-${w}`}
                        label={t(`landReq.waters.${w}`)}
                        selected={land.waterSource === w}
                        onPress={() => setL({ waterSource: w })}
                      />
                    </View>
                  ))}
                </View>
                <AppText weight="medium">{t('landReq.road')}</AppText>
                <View className="flex-row gap-2">
                  {([true, false] as const).map((v) => (
                    <View key={String(v)} className="flex-1">
                      <ChoiceRow
                        testID={`land-road-${v ? 'yes' : 'no'}`}
                        label={v ? t('landReq.yes') : t('landReq.no')}
                        selected={land.roadAccess === v}
                        onPress={() => setL({ roadAccess: v })}
                      />
                    </View>
                  ))}
                </View>
                <AppText weight="medium">{t('landReq.docs')}</AppText>
                <View className="flex-row flex-wrap gap-2">
                  {(['yes', 'no', 'not_sure'] as const).map((v) => (
                    <View key={v} className="min-w-[30%] flex-1">
                      <ChoiceRow
                        testID={`land-docs-${v}`}
                        label={t(
                          v === 'yes' ? 'landReq.yes' : v === 'no' ? 'landReq.no' : 'landReq.notSure',
                        )}
                        selected={land.docsReady === v}
                        onPress={() => setL({ docsReady: v })}
                      />
                    </View>
                  ))}
                </View>
              </>
            ) : (
              <>
                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <TextField
                      testID="land-area-min"
                      label={t('landReq.areaMin')}
                      value={land.areaMin}
                      onChangeText={(v) => setL({ areaMin: v })}
                      keyboardType="decimal-pad"
                      maxLength={7}
                    />
                  </View>
                  <View className="flex-1">
                    <TextField
                      testID="land-area-max"
                      label={t('landReq.areaMax')}
                      value={land.areaMax}
                      onChangeText={(v) => setL({ areaMax: v })}
                      keyboardType="decimal-pad"
                      maxLength={7}
                    />
                  </View>
                </View>
                <TextField
                  testID="land-price"
                  label={type === 'land_lease_in' ? t('landReq.budgetLease') : t('landReq.budget')}
                  value={land.price}
                  onChangeText={(v) => setL({ price: v })}
                  keyboardType="number-pad"
                  maxLength={11}
                />
                <AppText weight="medium">{t('landReq.purpose')}</AppText>
                <View className="flex-row flex-wrap gap-2">
                  {(['farming', 'farmhouse', 'other'] as const).map((v) => (
                    <View key={v} className="min-w-[30%] flex-1">
                      <ChoiceRow
                        testID={`land-purpose-${v}`}
                        label={t(`landReq.purposes.${v}`)}
                        selected={land.purpose === v}
                        onPress={() => setL({ purpose: v })}
                      />
                    </View>
                  ))}
                </View>
              </>
            )}
          </Card>
        ) : null}

        {isLand(type) ? null : (
          <Card title={t('request.when')} speak={t('request.when')}>
            <SwitchRow
              testID="request-flexible"
              icon="calendar-blank-outline"
              label={t('request.flexible')}
              value={flexible}
              onChange={setFlexible}
            />
            {flexible ? null : (
              <View className="flex-row flex-wrap gap-2">
                {days.map((d, i) => (
                  <View key={d} className="min-w-[30%] flex-1">
                    <ChoiceRow
                      testID={`request-date-${d}`}
                      label={
                        i === 0
                          ? t('request.todayChip')
                          : i === 1
                            ? t('request.tomorrowChip')
                            : d.slice(5).split('-').reverse().join('/')
                      }
                      selected={date === d}
                      onPress={() => setDate(d)}
                    />
                  </View>
                ))}
              </View>
            )}
          </Card>
        )}

        {kind === 'none' ? null : (
          <Card title={t('request.howMuch')} speak={t('request.howMuch')}>
            {kind === 'labour' ? (
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <TextField
                    testID="request-workers"
                    label={t('request.workers')}
                    value={workers}
                    onChangeText={setWorkers}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                </View>
                <View className="flex-1">
                  <TextField
                    testID="request-hours"
                    label={t('request.hours')}
                    value={hours}
                    onChangeText={setHours}
                    keyboardType="decimal-pad"
                    maxLength={4}
                  />
                </View>
              </View>
            ) : (
              <TextField
                testID="request-acres"
                label={t('request.acres')}
                value={acres}
                onChangeText={setAcres}
                keyboardType="decimal-pad"
                maxLength={6}
              />
            )}
          </Card>
        )}

        <Card
          title={t('request.details')}
          speak={`${t('request.details')}. ${t('request.detailsHint')}`}
        >
          <TextField
            testID="request-details"
            label={t('request.details')}
            value={details}
            onChangeText={setDetails}
            maxLength={500}
          />
          <AppText variant="caption" tone="muted">
            {t('request.detailsHint')}
          </AppText>
        </Card>

        <Card title={t('request.phone')} speak={t('request.phone')}>
          <TextField
            testID="request-phone"
            label={t('request.phone')}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            maxLength={16}
            error={error === 'phone' ? t('request.errPhone') : undefined}
          />
          <AppText tone="muted">{t('request.consent')}</AppText>
        </Card>

        {errText && error !== 'phone' ? (
          <AppText testID="request-error" tone="danger">
            {errText}
          </AppText>
        ) : null}
        {/* Slide to send (no accidental requests); while sending or blocked it is a plain button that
            says why. A form error shakes the slider. */}
        {sending || !farmerId || error === 'limit' ? (
          <BigButton
            testID={sending ? 'request-send' : 'request-send-blocked'}
            label={sending ? t('request.sending') : t('request.send')}
            icon="send"
            loading={sending}
            disabled={!sending}
            disabledReason={error === 'limit' ? t('request.errLimitShort') : undefined}
          />
        ) : (
          <Animated.View style={shakeStyle}>
            <SlideToConfirm testID="request-send" label={t('request.slideSend')} onConfirm={() => void send()} />
          </Animated.View>
        )}
        <BigButton
          testID="request-cancel"
          label={t('request.cancel')}
          icon="close"
          variant="secondary"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/today'))}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
