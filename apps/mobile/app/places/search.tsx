import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  District,
  PlaceDistrict,
  PlaceState,
  PlaceSubDistrict,
  PlaceVillage,
} from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, ChoiceRow, IconTile, Skeleton, TextField } from '@/components';
import { loadContent } from '@/features/content/api';
import {
  loadDistricts,
  loadStates,
  loadSubDistricts,
  loadVillages,
  lookupPin,
  nearestPlace,
  placeForContentDistrict,
} from '@/features/places/api';
import { contentDistrictFor, searchDistricts, searchVillages } from '@/features/places/search';
import { setPicked, type PickedPlace } from '@/features/places/pick';

type Mode = 'village' | 'district';
type Way = 'type' | 'pin';

const localOr = (n: { en: string; hi?: string }, lang: string) =>
  lang === 'en' ? n.en : (n.hi ?? n.en);

/**
 * U6 place search (UX 1.1 §6.4): state → district → village by name, by PIN code, or from the
 * farmer's field ("Use my location" picks the district until D3). Matching runs on the phone.
 * Params: `purpose` (who gets the result), `mode` (village | district), `state` (UP…), `near`
 * (content district id of the farmer's field). Cost: 0 Firestore reads.
 */
export default function PlaceSearchScreen() {
  const { t, lang } = useT();
  const params = useLocalSearchParams<{
    purpose?: string;
    mode?: string;
    state?: string;
    near?: string;
  }>();
  const purpose = params.purpose ?? 'about';
  const mode: Mode = params.mode === 'district' ? 'district' : 'village';
  const [states, setStates] = useState<PlaceState[] | null>(null);
  const [content, setContent] = useState<District[]>([]);
  const [state, setState] = useState<PlaceState | null>(null);
  const [districts, setDistricts] = useState<PlaceDistrict[]>([]);
  const [district, setDistrict] = useState<PlaceDistrict | null>(null);
  const [subs, setSubs] = useState<PlaceSubDistrict[]>([]);
  const [villages, setVillages] = useState<PlaceVillage[]>([]);
  const [way, setWay] = useState<Way>('type');
  const [query, setQuery] = useState('');
  const [pin, setPin] = useState('');
  const [pinMiss, setPinMiss] = useState(false);
  const [nearMiss, setNearMiss] = useState(false);
  const [nearby, setNearby] = useState<PlaceVillage[] | null>(null);
  const [locating, setLocating] = useState(false);
  // Offline and this list was never downloaded (UX 1.1 §6.4).
  const [offline, setOffline] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const fail = () => setOffline(true);

  useEffect(() => {
    setOffline(false);
    void loadStates().then((s) => {
      setStates(s);
      const pre = s.find((x) => x.code === params.state);
      if (pre) setState(pre);
    }, fail);
    void loadContent().then(
      (c) => setContent(c.bundle.districts),
      () => undefined,
    );
  }, [params.state, attempt]);

  useEffect(() => {
    if (!state) return;
    void loadDistricts(state.lgd).then(setDistricts, fail);
  }, [state, attempt]);

  useEffect(() => {
    if (!district) return;
    void loadVillages(district.lgd).then((v) => {
      // Builds the district's name index now, so the first letter typed is answered at once.
      searchVillages(v, 'a');
      setVillages(v);
    }, fail);
    void loadSubDistricts(district.lgd).then(setSubs, () => setSubs([]));
  }, [district, attempt]);

  const hits = useMemo(
    () => (district && query.trim() ? searchVillages(villages, query) : []),
    [villages, query, district],
  );
  const shownDistricts = useMemo(
    () => searchDistricts(districts, district ? '' : query),
    [districts, query, district],
  );

  const finish = (st: PlaceState, d: PlaceDistrict, v?: PlaceVillage) => {
    const c = contentDistrictFor(d, st.code, content);
    const place: PickedPlace = {
      stateLgd: st.lgd,
      stateId: st.code ?? st.lgd,
      districtLgd: d.lgd,
      districtId: c?.id ?? d.lgd,
      districtName: localOr(d.name, lang),
      ...(v
        ? {
            villageLgd: v[0],
            villageName: lang === 'en' || !v[2] ? v[1] : v[2],
            subDistrictLgd: v[3],
            ...(v[4] ? { pin: v[4] } : {}),
          }
        : {}),
    };
    setPicked(purpose, place);
    router.back();
  };

  /** D3: GPS → the Worker's OSM match (district + nearest villages); else the content district hint. */
  const gpsPlace = async () => {
    const perm = await Location.requestForegroundPermissionsAsync().catch(() => null);
    if (!perm?.granted) return null;
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 15_000)),
    ]).catch(() => null);
    return pos ? nearestPlace(pos.coords.latitude, pos.coords.longitude).catch(() => null) : null;
  };

  const useNear = async () => {
    setNearMiss(false);
    setNearby(null);
    setLocating(true);
    const gps = await gpsPlace();
    setLocating(false);
    if (gps) {
      setState(gps.state);
      setDistrict(gps.district);
      setQuery('');
      if (mode === 'district') return finish(gps.state, gps.district);
      setNearby(gps.villages);
      return;
    }
    const c = content.find((x) => x.id === params.near);
    const found = c ? await placeForContentDistrict(c.name.en, c.stateId).catch(() => null) : null;
    if (!found) {
      setNearMiss(true);
      return;
    }
    setState(found.state);
    setDistrict(found.district);
    setQuery('');
    if (mode === 'district') finish(found.state, found.district);
  };

  const searchPin = async () => {
    setPinMiss(false);
    let r;
    try {
      r = await lookupPin(pin.trim());
    } catch {
      fail();
      return;
    }
    if (!r) {
      setPinMiss(true);
      return;
    }
    setState(r.state);
    setDistrict(r.district);
    setVillages(r.villages);
    setQuery('');
    setWay('type');
  };

  const subName = (lgd: string) => {
    const s = subs.find((x) => x[0] === lgd);
    return s ? (lang === 'en' || !s[3] ? s[2] : s[3]) : '';
  };

  const offlineBox = offline ? (
    <View className="gap-2">
      <AppText tone="danger" testID="places-offline">
        {t('places.offline')}
      </AppText>
      <BigButton
        testID="places-retry"
        label={t('places.retry')}
        icon="refresh"
        variant="secondary"
        onPress={() => setAttempt((n) => n + 1)}
      />
    </View>
  ) : null;

  if (!states) {
    if (offline)
      return (
        <SafeAreaView className="flex-1 justify-center bg-background p-4">
          {offlineBox}
        </SafeAreaView>
      );
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView
        testID="places"
        contentContainerClassName="gap-4 p-4 pb-12"
        keyboardShouldPersistTaps="handled"
      >
        <AppText variant="headline" weight="bold">
          {t(mode === 'district' ? 'places.titleDistrict' : 'places.title')}
        </AppText>

        {offlineBox}
        <BigButton
          testID="places-near"
          label={t('places.useLocation')}
          icon="crosshairs-gps"
          variant="secondary"
          loading={locating}
          onPress={() => void useNear()}
        />
        {nearby?.length && state && district ? (
          <View className="gap-2" testID="places-nearby">
            <AppText weight="bold">{t('places.nearbyTitle')}</AppText>
            {nearby.map((v) => (
              <ChoiceRow
                key={v[0]}
                testID={`places-nearby-${v[0]}`}
                label={lang === 'en' || !v[2] ? v[1] : v[2]}
                selected={false}
                onPress={() => finish(state, district, v)}
              />
            ))}
          </View>
        ) : null}
        {nearMiss ? (
          <AppText tone="danger" testID="places-near-miss">
            {t('places.nearMiss')}
          </AppText>
        ) : null}

        {mode === 'village' ? (
          <View className="flex-row gap-2">
            <View className="flex-1">
              <ChoiceRow
                testID="places-way-type"
                label={t('places.byName')}
                selected={way === 'type'}
                onPress={() => setWay('type')}
              />
            </View>
            <View className="flex-1">
              <ChoiceRow
                testID="places-way-pin"
                label={t('places.byPin')}
                selected={way === 'pin'}
                onPress={() => setWay('pin')}
              />
            </View>
          </View>
        ) : null}

        {way === 'pin' && mode === 'village' ? (
          <View className="gap-2">
            <TextField
              testID="places-pin"
              label={t('places.pinLabel')}
              value={pin}
              onChangeText={(x) => setPin(x.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              maxLength={6}
            />
            <BigButton
              testID="places-pin-go"
              label={t('places.find')}
              icon="magnify"
              onPress={() => void searchPin()}
              disabled={pin.length !== 6}
            />
            {pinMiss ? (
              <AppText tone="danger" testID="places-pin-miss">
                {t('places.pinMiss')}
              </AppText>
            ) : null}
          </View>
        ) : (
          <>
            <View className="gap-2">
              <AppText weight="medium">{t('places.state')}</AppText>
              {state ? (
                <ChoiceRow
                  testID="places-state-chosen"
                  label={localOr(state.name, lang)}
                  selected
                  onPress={() => {
                    setState(null);
                    setDistrict(null);
                    setQuery('');
                  }}
                />
              ) : (
                states.map((s) => (
                  <ChoiceRow
                    key={s.lgd}
                    testID={`places-state-${s.lgd}`}
                    label={localOr(s.name, lang)}
                    selected={false}
                    onPress={() => setState(s)}
                  />
                ))
              )}
            </View>

            {state ? (
              <View className="gap-2">
                <AppText weight="medium">{t('places.district')}</AppText>
                {district ? (
                  <ChoiceRow
                    testID="places-district-chosen"
                    label={localOr(district.name, lang)}
                    selected
                    onPress={() => {
                      setDistrict(null);
                      setQuery('');
                    }}
                  />
                ) : (
                  <>
                    <TextField
                      testID="places-district-search"
                      label={t('places.searchDistrict')}
                      value={query}
                      onChangeText={setQuery}
                    />
                    {shownDistricts.map((d) => (
                      <ChoiceRow
                        key={d.lgd}
                        testID={`places-district-${d.lgd}`}
                        label={localOr(d.name, lang)}
                        selected={false}
                        onPress={() => {
                          setQuery('');
                          if (mode === 'district') finish(state, d);
                          else setDistrict(d);
                        }}
                      />
                    ))}
                    {!shownDistricts.length ? (
                      <AppText tone="muted">{t('places.noMatch')}</AppText>
                    ) : null}
                  </>
                )}
              </View>
            ) : null}

            {state && district && mode === 'village' ? (
              <View className="gap-2">
                <TextField
                  testID="places-village-search"
                  label={t('places.searchVillage')}
                  placeholder={t('places.villageHint')}
                  value={query}
                  onChangeText={setQuery}
                  autoCapitalize="words"
                />
                {(query.trim() ? hits.map((h) => h.village) : villages.slice(0, 30)).map((v) => (
                  <IconTile
                    key={v[0]}
                    testID={`places-village-${v[0]}`}
                    icon="home-group"
                    label={lang === 'en' || !v[2] ? v[1] : `${v[2]} (${v[1]})`}
                    value={v[4] ?? undefined}
                    description={[subName(v[3]), localOr(district.name, lang)]
                      .filter(Boolean)
                      .join(' · ')}
                    onPress={() => finish(state, district, v)}
                  />
                ))}
                {query.trim() && !hits.length ? (
                  <AppText tone="muted" testID="places-no-match">
                    {t('places.noMatch')}
                  </AppText>
                ) : null}
              </View>
            ) : null}
          </>
        )}
        <AppText variant="caption" tone="muted">
          {t('places.source')}
        </AppText>
        <AppText variant="caption" tone="muted" testID="places-osm-credit">
          {t('places.osmCredit')}
        </AppText>
      </ScrollView>
    </SafeAreaView>
  );
}
