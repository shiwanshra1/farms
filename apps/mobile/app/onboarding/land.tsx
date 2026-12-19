import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { color } from '@/theme';
import type { LatLng } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, ChoiceRow, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { markProfiled, profileState } from '@/features/onboarding/storage';
import { currentFarmerId } from '@/features/auth/api';
import { farmerState } from '@/features/profile/api';
import { acceptFix, backAtStart, boundaryPatch, checkPlot, drawingGeoJSON, formatArea, gpsSignal, isJump, liveArea, simplifyWalk, toPoint } from '@/features/plots/draw';
import { addDraft, loadDrafts, type PlotDraft } from '@/features/plots/drafts';
import { INDIA_CENTER, mapStyle } from '@/features/plots/map';
import { loadPlotCached, savePlotBoundary } from '@/features/plots/api';
import { MapSearchBar, type MapTarget } from '@/features/places/MapSearchBar';

type Mode = 'tap' | 'walk';

/** Signal bars as text, so the meaning never rests on colour alone. */
const SIGNAL_ICON = { good: '▂▄▆█', ok: '▂▄▆', weak: '▂▄', none: '▂' } as const;

const LOCATE_TIMEOUT_MS = 15_000;

/**
 * F05 Mark land: tap corners or walk the boundary, undo/clear, live area in acre and the state's
 * unit, checks on Save. Saved plots wait on the phone for F06/F07 (see drafts.ts).
 * Cost: 0 Firestore reads or writes. Map tiles only.
 * A34 Edit boundary (`?edit=<plotId>`): starts from the plot's saved corners; Save recomputes area,
 * centroid, H3 cell and geohash and writes them to the plot (1 cached read, 1 write).
 */
export default function LandScreen() {
  const { t } = useT();
  // From My Farm (F13 Add plot): name after the saved plots, then soil and water only.
  const params = useLocalSearchParams<{ add?: string; count?: string; edit?: string }>();
  const adding = params.add === '1';
  const editId = params.edit;
  const [editing, setEditing] = useState<{ farmerId: string; name: string } | null>(null);
  const savedBefore = Number(params.count ?? 0) || 0;
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid ?? null;
  const userRef = useRef(user);
  userRef.current = user;
  const watch = useRef<Location.LocationSubscription | null>(null);

  const [stateId, setStateId] = useState<string | undefined>();
  /** Where the camera should be; set as props so it applies even before the map has loaded. */
  const [view, setView] = useState<MapTarget | null>(null);
  const [mode, setMode] = useState<Mode>('tap');
  const [points, setPoints] = useState<LatLng[]>([]);
  const [walking, setWalking] = useState(false);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<PlotDraft[]>([]);
  const [name, setName] = useState('');

  useEffect(() => {
    if (!uid) return;
    // The state picks the local land unit. Phones set up before A5 do not have it: 1 read, once.
    void (async () => {
      const known = await profileState(uid);
      const u = userRef.current;
      if (known || !u) return known;
      const farmerId = await currentFarmerId(u);
      const state = farmerId ? await farmerState(farmerId) : null;
      if (state) await markProfiled(uid, state);
      return state ?? undefined;
    })()
      .catch(() => undefined)
      .then(setStateId);
    void loadDrafts(uid).then(setSaved);
  }, [uid]);
  useEffect(() => {
    const u = userRef.current;
    if (!editId || !u) return;
    void (async () => {
      const farmerId = await currentFarmerId(u);
      const p = farmerId ? await loadPlotCached(farmerId, editId) : null;
      if (!farmerId || !p) return setNotice(t('plots.loadFailed'));
      setEditing({ farmerId, name: p.name });
      setName(p.name);
      setStateId(p.stateId);
      setPoints(p.boundary);
      setView({ center: [p.centroid.lng, p.centroid.lat], zoom: 17 });
    })().catch(() => setNotice(t('plots.loadFailed')));
  }, [editId, uid, t]);
  useEffect(() => () => watch.current?.remove(), []);

  const area = liveArea(points, stateId);
  const defaultName = t('land.defaultName', { n: savedBefore + saved.length + 1 });

  const centerOnMe = useCallback(async () => {
    setNotice(null);
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return setNotice(t('land.noPermission'));
    const go = (pos: Location.LocationObject) => {
      setAccuracy(pos.coords.accuracy ?? null);
      setView({ center: [pos.coords.longitude, pos.coords.latitude], zoom: 17 });
    };
    // Show the last known place at once, then a fresh fix; give up after 15 s with a message.
    const last = await Location.getLastKnownPositionAsync().catch(() => null);
    if (last) go(last);
    try {
      go(
        await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), LOCATE_TIMEOUT_MS)),
        ]),
      );
    } catch {
      if (!last) setNotice(t('land.locationFailed'));
    }
  }, [t]);

  useEffect(() => {
    if (!editId) void centerOnMe();
  }, [centerOnMe, editId]);

  const edit = (next: LatLng[]) => {
    setPoints(next);
    setProblem(null);
  };

  const lastFix = useRef<{ p: ReturnType<typeof toPoint>; at: number } | null>(null);
  /** The points of this walk, kept outside state so each GPS fix sees the latest ones. */
  const walked = useRef<ReturnType<typeof toPoint>[]>([]);

  async function startWalk() {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return setNotice(t('land.noPermission'));
    edit([]);
    lastFix.current = null;
    walked.current = [];
    setWalking(true);
    // TRD §10.4: a point every 5 m or 3 s; fixes worse than 15 m are dropped.
    watch.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 3000 },
      (loc) => {
        const fix = { lat: loc.coords.latitude, lng: loc.coords.longitude, accuracy: loc.coords.accuracy ?? null };
        setAccuracy(fix.accuracy);
        if (!acceptFix(fix)) return;
        const p = toPoint(fix);
        const at = loc.timestamp || Date.now();
        // A sudden jump (faster than walking) is GPS noise: skip it.
        if (isJump(lastFix.current, p, at)) return;
        lastFix.current = { p, at };
        if (backAtStart(walked.current, p)) {
          // Back where the walk began: the field is closed, stop recording.
          stopWalk();
          setNotice(t('land.walkClosed'));
          return;
        }
        walked.current = [...walked.current, p];
        setPoints(walked.current);
      },
    );
  }

  function stopWalk() {
    watch.current?.remove();
    watch.current = null;
    setWalking(false);
    setPoints((cur) => simplifyWalk(cur));
  }

  async function save() {
    if (!uid) return;
    const check = checkPlot(points, stateId);
    if (!check.ok) return setProblem(t(`land.problem_${check.problem}`));
    if (editId) {
      if (!editing) return;
      const plotName = name.trim() || editing.name;
      try {
        await savePlotBoundary(editing.farmerId, editId, { ...boundaryPatch(points, check.geometry), name: plotName });
      } catch {
        return setProblem(t('land.editFailed'));
      }
      setNotice(t('land.editSaved', { name: plotName, acres: formatArea(check.geometry.areaAcres) }));
      router.back();
      return;
    }
    const plotName = name.trim() || defaultName;
    const all = await addDraft(uid, { id: `p${Date.now().toString(36)}`, name: plotName, boundary: points, mode, ...check.geometry });
    setSaved(all);
    setNotice(t('land.saved', { name: plotName, acres: formatArea(check.geometry.areaAcres) }));
    setName('');
    edit([]);
  }

  const poorGps = accuracy !== null && accuracy > 15;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="h-[45%]">
        <Map
          testID="land-map"
          style={{ flex: 1 }}
          mapStyle={mapStyle()}
          attribution
          logo={false}
          onPress={(e) => {
            if (mode === 'tap') {
              const [lng, lat] = e.nativeEvent.lngLat;
              edit([...points, toPoint({ lat, lng })]);
            }
          }}
        >
          <Camera initialViewState={{ center: INDIA_CENTER, zoom: 4 }} {...(view ? { ...view, duration: 800 } : {})} />
          <GeoJSONSource id="drawing" data={drawingGeoJSON(points)}>
            <Layer id="area-fill" type="fill" filter={['==', ['get', 'kind'], 'area']} paint={{ 'fill-color': color.primary, 'fill-opacity': 0.25 }} />
            <Layer id="area-line" type="line" filter={['==', ['get', 'kind'], 'line']} paint={{ 'line-color': color.primary, 'line-width': 3 }} />
            <Layer
              id="corners"
              type="circle"
              filter={['==', ['get', 'kind'], 'corner']}
              paint={{ 'circle-radius': 7, 'circle-color': color.surface, 'circle-stroke-color': color.primary, 'circle-stroke-width': 3 }}
            />
          </GeoJSONSource>
        </Map>
      </View>

      <ScrollView testID="land" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <MapSearchBar testID="land-search" stateCode={stateId} onTarget={setView} />
        <Card title={t('land.title')} speak={`${t('land.title')}. ${t('land.hint')}`}>
          <AppText tone="muted">{mode === 'tap' ? t('land.tapHint') : t('land.walkHint')}</AppText>
          <AppText variant="caption" tone="muted">
            {t('land.attribution')}
          </AppText>
        </Card>

        <View className="flex-row flex-wrap items-center gap-2">
          <Badge testID="land-points" tone="neutral" icon="map-marker" label={t('land.points', { count: points.length })} />
          <AppText testID="land-area" weight="bold">
            {t('land.area', { acres: formatArea(area.acres), local: formatArea(area.local), unit: t(`land.unit_${area.unit}`) })}
          </AppText>
        </View>
        {mode === 'walk' && accuracy !== null ? (
          <AppText testID="land-accuracy" tone={poorGps ? 'danger' : 'muted'} variant="caption">
            {`${SIGNAL_ICON[gpsSignal(accuracy)]} ${t(`land.signal.${gpsSignal(accuracy)}`)} · `}
            {poorGps ? t('land.accuracyPoor', { m: Math.round(accuracy) }) : t('land.accuracy', { m: Math.round(accuracy) })}
          </AppText>
        ) : null}

        <View className="gap-2">
          <ChoiceRow testID="mode-tap" label={t('land.tapMode')} selected={mode === 'tap'} onPress={() => !walking && setMode('tap')} />
          <ChoiceRow testID="mode-walk" label={t('land.walkMode')} selected={mode === 'walk'} onPress={() => !walking && setMode('walk')} />
        </View>

        {mode === 'walk' ? (
          walking ? (
            <BigButton testID="walk-stop" label={t('land.stopWalk')} icon="stop" variant="danger" onPress={stopWalk} />
          ) : (
            <BigButton testID="walk-start" label={t('land.startWalk')} icon="walk" variant="secondary" onPress={() => void startWalk()} />
          )
        ) : null}
        {walking ? <AppText testID="land-walking">{t('land.walking', { count: points.length })}</AppText> : null}

        <View className="flex-row gap-2">
          <View className="flex-1">
            <BigButton testID="land-undo" label={t('land.undo')} icon="undo" variant="secondary" disabled={!points.length || walking} onPress={() => edit(points.slice(0, -1))} />
          </View>
          <View className="flex-1">
            <BigButton testID="land-clear" label={t('land.clear')} icon="eraser" variant="secondary" disabled={!points.length || walking} onPress={() => edit([])} />
          </View>
        </View>
        <BigButton testID="land-locate" label={t('land.useLocation')} icon="crosshairs-gps" variant="secondary" onPress={() => void centerOnMe()} />

        {notice ? <AppText testID="land-notice">{notice}</AppText> : null}

        <TextField testID="land-name" label={t('land.fieldName')} placeholder={editing?.name ?? defaultName} value={name} onChangeText={setName} maxLength={60} />
        {problem ? (
          <AppText testID="land-problem" tone="danger">
            {problem}
          </AppText>
        ) : null}
        <BigButton testID="land-save" label={t('land.save')} icon="content-save" disabled={walking} onPress={() => void save()} />

        {saved.length && !editId ? (
          <>
            <AppText testID="land-saved-count" tone="success">
              {t('land.savedCount', { count: saved.length })}
            </AppText>
            <BigButton testID="land-next" label={t('land.next')} icon="arrow-right" onPress={() => router.replace(adding ? { pathname: '/onboarding/farm', params: { add: '1' } } : '/')} />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
