import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import type { PlaceDistrict, PlacesLocateQuery, PlacesLocateRes, PlaceState, PlaceVillage } from '@anvaddya/shared';
import { AppText, Badge, ChoiceRow, TextField } from '@/components';
import { useT } from '@/i18n/context';
import { loadDistricts, loadStates, loadVillages, locatePlace, lookupPin, PlacesOfflineError } from './api';
import { rankPlace, searchDistricts, searchVillages } from './search';

/** Where the map should go: a point and zoom, or a box to fit. */
export type MapTarget = { center: [lng: number, lat: number]; zoom: number } | { bounds: [number, number, number, number] };

export const toMapTarget = (r: PlacesLocateRes): MapTarget => (r.bbox ? { bounds: r.bbox } : { center: [r.lng, r.lat], zoom: r.zoom });

const MAX_ROWS = 6;
const localOr = (n: { en: string; hi?: string }, lang: string) => (lang === 'en' ? n.en : (n.hi ?? n.en));

type Hit =
  | { kind: 'state'; state: PlaceState }
  | { kind: 'district'; district: PlaceDistrict }
  | { kind: 'village'; village: PlaceVillage; district: PlaceDistrict }
  | { kind: 'pin'; pin: string };

/**
 * A21 map search (PHASE_2_SPEC §5 step 3): type a state, district, village or PIN and the map
 * flies there. Matching runs on the phone (same matcher as the place picker: Hindi or English,
 * up to 2 typing mistakes). Districts come from the farmer's state (or a state picked here);
 * villages from a district picked here, kept on the phone so search works offline afterwards.
 * Search text is never logged or stored; the place is not saved unless a plot is.
 */
export function MapSearchBar({ stateCode, onTarget, testID = 'map-search' }: { stateCode?: string; onTarget: (t: MapTarget) => void; testID?: string }) {
  const { t, lang } = useT();
  const [query, setQuery] = useState('');
  const [states, setStates] = useState<PlaceState[]>([]);
  const [scope, setScope] = useState<PlaceState | null>(null);
  const [districts, setDistricts] = useState<PlaceDistrict[]>([]);
  const [district, setDistrict] = useState<PlaceDistrict | null>(null);
  const [villages, setVillages] = useState<PlaceVillage[]>([]);
  const [approx, setApprox] = useState(false);
  const [problem, setProblem] = useState<'offline' | 'missing' | null>(null);

  useEffect(() => {
    void loadStates().then(setStates, () => setStates([]));
  }, []);
  useEffect(() => {
    if (!scope && stateCode) setScope(states.find((s) => s.code === stateCode) ?? null);
  }, [states, stateCode, scope]);
  useEffect(() => {
    if (!scope) return;
    void loadDistricts(scope.lgd).then(setDistricts, () => setDistricts([]));
  }, [scope]);
  useEffect(() => {
    if (!district) return;
    void loadVillages(district.lgd).then(setVillages, () => setVillages([]));
  }, [district]);

  const hits = useMemo<Hit[]>(() => {
    const q = query.trim();
    if (!q) return [];
    if (/^\d{6}$/.test(q)) return [{ kind: 'pin', pin: q }];
    const vs: Hit[] = district ? searchVillages(villages, q, MAX_ROWS).map((h) => ({ kind: 'village', village: h.village, district })) : [];
    const ds: Hit[] = searchDistricts(districts, q).slice(0, MAX_ROWS).map((d) => ({ kind: 'district', district: d }));
    const ss: Hit[] = states
      .flatMap((s) => {
        const r = rankPlace(q, s.name.en, s.name.hi ?? s.local ?? '');
        return r === null ? [] : [{ s, r }];
      })
      .sort((a, b) => a.r - b.r)
      .slice(0, 3)
      .map((x) => ({ kind: 'state', state: x.s }));
    return [...ds, ...vs, ...ss].slice(0, MAX_ROWS);
  }, [query, district, villages, districts, states]);

  async function fly(q: PlacesLocateQuery, fallback?: PlacesLocateQuery) {
    setProblem(null);
    let r: PlacesLocateRes | null;
    try {
      r = await locatePlace(q);
    } catch (e) {
      if (!(e instanceof PlacesOfflineError) || !fallback) return setProblem('offline');
      // Offline and this village was never located: its district (kept when it was picked), as a near point.
      const d = await locatePlace(fallback).catch(() => null);
      r = d && { lat: d.lat, lng: d.lng, zoom: d.zoom, approx: true };
      if (!r) return setProblem('offline');
    }
    if (!r) return setProblem('missing');
    setApprox(r.approx && q.kind !== 'state' && q.kind !== 'district');
    onTarget(toMapTarget(r));
  }

  async function pick(h: Hit) {
    setQuery('');
    if (h.kind === 'state') {
      setScope(h.state);
      setDistrict(null);
      return fly({ kind: 'state', lgd: h.state.lgd });
    }
    if (h.kind === 'district') {
      setDistrict(h.district);
      return fly({ kind: 'district', lgd: h.district.lgd, state: h.district.stateLgd });
    }
    if (h.kind === 'village') {
      const v = h.village;
      return fly(
        { kind: 'village', lgd: v[0], district: h.district.lgd, sub: v[3], state: h.district.stateLgd },
        { kind: 'district', lgd: h.district.lgd, state: h.district.stateLgd },
      );
    }
    // PIN: its district, then the first village with that PIN.
    const r = await lookupPin(h.pin).catch((e: unknown) => (e instanceof PlacesOfflineError ? undefined : null));
    if (r === undefined) return setProblem('offline');
    if (!r?.villages[0]) return setProblem('missing');
    setScope(r.state);
    setDistrict(r.district);
    const v = r.villages[0];
    return fly(
      { kind: 'village', lgd: v[0], district: r.district.lgd, sub: v[3], state: r.state.lgd },
      { kind: 'district', lgd: r.district.lgd, state: r.state.lgd },
    );
  }

  const label = (h: Hit) => {
    if (h.kind === 'pin') return t('mapSearch.pinRow', { pin: h.pin });
    if (h.kind === 'state') return t('mapSearch.stateRow', { name: localOr(h.state.name, lang) });
    if (h.kind === 'district') return t('mapSearch.districtRow', { name: localOr(h.district.name, lang) });
    const v = h.village;
    return t('mapSearch.villageRow', { name: lang === 'en' || !v[2] ? v[1] : v[2], district: localOr(h.district.name, lang) });
  };
  const key = (h: Hit) => (h.kind === 'pin' ? h.pin : h.kind === 'state' ? h.state.lgd : h.kind === 'district' ? h.district.lgd : h.village[0]);

  return (
    <View className="gap-2" testID={testID}>
      <TextField
        testID={`${testID}-input`}
        label={t('mapSearch.label')}
        placeholder={t('mapSearch.placeholder')}
        value={query}
        onChangeText={(x) => {
          setQuery(x);
          setProblem(null);
        }}
      />
      {hits.map((h) => (
        <ChoiceRow key={`${h.kind}-${key(h)}`} testID={`${testID}-${h.kind}-${key(h)}`} label={label(h)} selected={false} onPress={() => void pick(h)} />
      ))}
      {query.trim().length >= 3 && !hits.length ? (
        <AppText tone="muted" testID={`${testID}-none`}>
          {t(district ? 'mapSearch.none' : 'mapSearch.noneTip')}
        </AppText>
      ) : null}
      {approx ? <Badge testID={`${testID}-approx`} tone="weather" icon="map-marker-question-outline" label={t('mapSearch.approx')} /> : null}
      {problem ? (
        <AppText tone="danger" testID={`${testID}-${problem}`}>
          {t(`mapSearch.${problem}`)}
        </AppText>
      ) : null}
    </View>
  );
}
