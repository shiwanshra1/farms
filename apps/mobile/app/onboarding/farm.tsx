import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { HISTORY_PROBLEMS, waterSource, type Channel, type Crop, type District, type SoilType } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, Skeleton, SwitchRow, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { clearDrafts, loadDrafts, type PlotDraft } from '@/features/plots/drafts';
import { markFarmDone } from '@/features/onboarding/storage';
import {
  ALERT_CHANNELS,
  SOILS,
  districtSoilTable,
  emptyAnswers,
  historyDocs,
  localName,
  agroRegionFor,
  plotDoc,
  regionCrops,
  soilGuess,
  toggle,
  type FarmerInfo,
  type PlotAnswers,
  type SeasonAnswer,
  type SoilGuess,
} from '@/features/farm/farm';
import { farmerInfo, saveFarm } from '@/features/farm/api';

type Stage = 'soil' | 'water' | 'history' | 'alerts';

interface Loaded {
  farmerId: string;
  farmer: FarmerInfo;
  drafts: PlotDraft[];
  districts: District[];
  byState?: Record<string, string>;
  crops: Crop[];
  guess: SoilGuess | null;
}

const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

/**
 * F06 Soil, F07 Water, F08 History (per marked plot), then F09 Alerts. Writes every plot, the
 * history and the channels in one batch that Firestore queues when offline.
 * Cost: 1 read (farmer doc, from cache offline), plots + history entries + 1 writes.
 */
export default function FarmScreen() {
  const { t, lang } = useT();
  // Plots added later from My Farm: no alerts step, and the alert channels stay as they are.
  const adding = useLocalSearchParams<{ add?: string }>().add === '1';
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid ?? null;
  const userRef = useRef(user);
  userRef.current = user;

  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<Stage>('soil');
  const [answers, setAnswers] = useState<PlotAnswers[]>([]);
  const [floodProne, setFloodProne] = useState<boolean[]>([]);
  const [showOthers, setShowOthers] = useState(false);
  const [channels, setChannels] = useState<Channel[]>(['app']);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const chain = fallbackChain(lang);

  const load = useCallback(async () => {
    const u = userRef.current;
    if (!u) return;
    setFailed(false);
    try {
      const farmerId = await currentFarmerId(u);
      const [drafts, content, farmer] = await Promise.all([
        loadDrafts(u.uid),
        loadContent(),
        farmerId ? farmerInfo(farmerId) : Promise.resolve(null),
      ]);
      if (!farmerId || !farmer) throw new Error('no profile');
      if (!drafts.length) return router.replace('/');
      const raw: unknown = JSON.parse(content.raw);
      const table = districtSoilTable.safeParse((raw as { districtSoil?: unknown }).districtSoil);
      const guess = soilGuess(table.success ? table.data : null, farmer.districtId, farmer.stateId);
      const agro = agroRegionFor(content.bundle.districts, content.bundle.stateDefaultRegion, farmer.districtId, farmer.stateId);
      const today = istToday();
      setAnswers(drafts.map(() => emptyAnswers(guess, today)));
      setFloodProne(drafts.map(() => false));
      setShowOthers(!guess);
      setData({
        farmerId,
        farmer,
        drafts,
        districts: content.bundle.districts,
        byState: content.bundle.stateDefaultRegion,
        crops: regionCrops(content.bundle.crops, content.bundle.variants, agro),
        guess,
      });
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [uid, load]);

  if (!data) {
    return (
      <SafeAreaView className="flex-1 justify-center gap-4 bg-background p-4">
        {failed ? (
          <>
            <AppText tone="danger" testID="farm-failed">
              {t('farm.missingProfile')}
            </AppText>
            <BigButton testID="farm-retry" label={t('common.retry')} icon="refresh" variant="secondary" onPress={load} />
          </>
        ) : (
          <Skeleton />
        )}
      </SafeAreaView>
    );
  }

  const draft = data.drafts[index]!;
  const a = answers[index]!;
  const setA = (patch: Partial<PlotAnswers>) => setAnswers((all) => all.map((x, i) => (i === index ? { ...x, ...patch } : x)));
  const setSeason = (si: number, patch: Partial<SeasonAnswer>) =>
    setA({ history: a.history.map((h, i) => (i === si ? { ...h, ...patch } : h)) });
  const soilName = (s: SoilType) => t(`farm.soil_${s}`);
  const header = t('farm.plotOf', { n: index + 1, total: data.drafts.length, name: draft.name });

  /** `latest`: answers changed in the same tap (Skip), which state does not show yet. */
  const nextPlotOrAlerts = (latest: PlotAnswers[] = answers) => {
    setProblem(null);
    if (index + 1 < data.drafts.length) {
      setIndex(index + 1);
      setShowOthers(!data.guess);
      setStage('soil');
    } else if (adding) void finish(latest);
    else setStage('alerts');
  };

  const pickSoil = (soil: SoilType, source: PlotAnswers['soilSource']) => {
    setA({ soil, soilSource: source });
    setStage('water');
  };

  const finish = async (all: PlotAnswers[] = answers) => {
    if (!channels.length) return setProblem(t('farm.channelNeedOne'));
    if (!uid) return;
    setSaving(true);
    setProblem(null);
    try {
      const plots = data.drafts.map((d, i) => ({
        id: d.id,
        data: { ...plotDoc(d, all[i]!, data.farmer, data.districts, data.byState), ...(floodProne[i] ? { floodProne: true } : {}) },
      }));
      const history = data.drafts.flatMap((d, i) => historyDocs(d.id, all[i]!.history));
      const { synced, settled } = saveFarm(data.farmerId, { plots, history, ...(adding ? {} : { channels }) });
      // The drafts stay until the server confirms, so nothing is lost if the write is refused.
      synced.then(() => clearDrafts(uid)).catch(() => undefined);
      const how = await settled;
      await markFarmDone(uid);
      if (how === 'queued') {
        setNotice(t('farm.savedOffline'));
        await new Promise((r) => setTimeout(r, 1500));
      }
      router.replace(adding ? '/farm' : '/');
    } catch {
      setProblem(t('farm.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="farm" contentContainerClassName="gap-5 p-4 pb-12" keyboardShouldPersistTaps="handled">
        {stage !== 'alerts' ? (
          <AppText variant="caption" tone="muted" testID="farm-plot">
            {header}
          </AppText>
        ) : null}

        {stage === 'soil' ? (
          <>
            <Card
              title={t('onboarding.soil')}
              speak={`${t('onboarding.soil')} ${data.guess ? soilName(data.guess.soil) : t('farm.soilNoGuess')}`}
            >
              {data.guess ? (
                <>
                  <AppText testID="soil-guess" weight="medium">
                    {soilName(data.guess.soil)}
                  </AppText>
                  {data.guess.note ? <AppText tone="muted">{localName(data.guess.note, chain)}</AppText> : null}
                  <AppText tone="muted">{t('farm.soilGuessHint')}</AppText>
                </>
              ) : (
                <AppText tone="muted">{t('farm.soilNoGuess')}</AppText>
              )}
            </Card>
            {data.guess && !showOthers ? (
              <View className="gap-3">
                <BigButton testID="soil-yes" label={t('farm.yesLikeThis')} icon="check" onPress={() => pickSoil(data.guess!.soil, 'guess')} />
                <BigButton testID="soil-others" label={t('farm.showOthers')} icon="view-list" variant="secondary" onPress={() => setShowOthers(true)} />
                <BigButton testID="soil-unsure" label={t('farm.notSure')} icon="help-circle-outline" variant="secondary" onPress={() => pickSoil('unknown', 'farmer')} />
              </View>
            ) : (
              <View className="gap-2">
                <AppText weight="medium">{t('farm.pickSoil')}</AppText>
                {(data.guess ? [data.guess.soil, ...data.guess.others] : SOILS).map((s) => (
                  <ChoiceRow key={s} testID={`soil-${s}`} label={soilName(s)} selected={false} onPress={() => pickSoil(s, 'farmer')} />
                ))}
                <ChoiceRow testID="soil-unknown" label={t('farm.notSure')} selected={false} onPress={() => pickSoil('unknown', 'farmer')} />
              </View>
            )}
          </>
        ) : null}

        {stage === 'water' ? (
          <>
            <Card title={t('onboarding.water')} speak={`${t('onboarding.water')} ${t('farm.waterHint')}`}>
              <AppText tone="muted">{t('farm.waterHint')}</AppText>
              <AppText variant="caption" tone="muted" testID="farm-soil-chosen">
                {t('farm.soilChosen', { soil: soilName(a.soil) })}
              </AppText>
            </Card>
            <View className="gap-2">
              {waterSource.options.map((w) => (
                <ChoiceRow
                  key={w}
                  kind="checkbox"
                  testID={`water-${w}`}
                  label={t(`farm.water_${w}`)}
                  selected={a.water.includes(w)}
                  onPress={() => setA({ water: toggle(a.water, w) })}
                />
              ))}
            </View>
            <SwitchRow
              testID="flood-prone"
              icon="home-flood"
              label={t('farm.floodProne')}
              value={floodProne[index] ?? false}
              onChange={(v) => setFloodProne((all) => all.map((x, i) => (i === index ? v : x)))}
            />
            {problem ? (
              <AppText tone="danger" testID="farm-problem">
                {problem}
              </AppText>
            ) : null}
            <BigButton
              testID="water-next"
              label={t('common.next')}
              icon="arrow-right"
              onPress={() => {
                if (!a.water.length) return setProblem(t('farm.waterNeedOne'));
                setProblem(null);
                setStage('history');
              }}
            />
          </>
        ) : null}

        {stage === 'history' ? (
          <>
            <Card title={t('onboarding.history')} speak={`${t('onboarding.history')}. ${t('farm.historyHint')}`}>
              <AppText tone="muted">{t('farm.historyHint')}</AppText>
            </Card>
            {a.history.map((h, si) => (
              <View key={`${h.season}${h.year}`} className="gap-2" testID={`season-${si}`}>
                <AppText weight="medium">{t(`farm.season_${h.season}`, { year: h.year })}</AppText>
                <AppText variant="caption" tone="muted">
                  {t('farm.crop')}
                </AppText>
                {data.crops.map((c) => (
                  <ChoiceRow
                    key={c.id}
                    testID={`season-${si}-crop-${c.id}`}
                    label={localName(c.name, chain)}
                    selected={h.cropId === c.id}
                    onPress={() => setSeason(si, { cropId: h.cropId === c.id ? '' : c.id })}
                  />
                ))}
                {h.cropId ? (
                  <>
                    <TextField
                      testID={`season-${si}-yield`}
                      label={t('farm.yield')}
                      value={h.yieldText}
                      onChangeText={(yieldText) => setSeason(si, { yieldText })}
                      keyboardType="decimal-pad"
                      maxLength={6}
                    />
                    <View className="flex-row gap-2">
                      {(['quintal', 'bags'] as const).map((u) => (
                        <View key={u} className="flex-1">
                          <ChoiceRow testID={`season-${si}-unit-${u}`} label={t(`farm.${u}`)} selected={h.unit === u} onPress={() => setSeason(si, { unit: u })} />
                        </View>
                      ))}
                    </View>
                    <AppText variant="caption" tone="muted">
                      {t('farm.problems')}
                    </AppText>
                    {HISTORY_PROBLEMS.map((p) => (
                      <ChoiceRow
                        key={p}
                        kind="checkbox"
                        testID={`season-${si}-problem-${p}`}
                        label={t(`farm.problem_${p}`)}
                        selected={h.problems.includes(p)}
                        onPress={() => setSeason(si, { problems: toggle(h.problems, p) })}
                      />
                    ))}
                  </>
                ) : null}
              </View>
            ))}
            <View className="gap-3">
              {adding && problem ? (
                <AppText tone="danger" testID="farm-problem">
                  {problem}
                </AppText>
              ) : null}
              {adding && notice ? <AppText testID="farm-notice">{notice}</AppText> : null}
              <BigButton testID="history-save" label={t('common.save')} icon="content-save" loading={saving} disabled={saving} onPress={() => nextPlotOrAlerts()} />
              <BigButton
                testID="history-skip"
                label={t('common.skip')}
                icon="skip-next"
                variant="secondary"
                onPress={() => {
                  const cleared = { ...a, history: a.history.map((h) => ({ ...h, cropId: '' })) };
                  const all = answers.map((x, i) => (i === index ? cleared : x));
                  setAnswers(all);
                  nextPlotOrAlerts(all);
                }}
              />
            </View>
          </>
        ) : null}

        {stage === 'alerts' ? (
          <>
            <Card title={t('onboarding.alerts')} speak={`${t('onboarding.alerts')} ${t('farm.alertsHint')}`}>
              <AppText tone="muted">{t('farm.alertsHint')}</AppText>
            </Card>
            <View className="gap-2">
              {ALERT_CHANNELS.map((ch) => (
                <ChoiceRow
                  key={ch}
                  kind="checkbox"
                  testID={`channel-${ch}`}
                  label={t(`farm.channel_${ch}`)}
                  selected={channels.includes(ch)}
                  onPress={() => setChannels((all) => toggle(all, ch))}
                />
              ))}
            </View>
            {channels.includes('whatsapp') ? (
              <AppText variant="caption" tone="muted" testID="whatsapp-note">
                {t('farm.whatsappConsent')}
              </AppText>
            ) : null}
            {problem ? (
              <AppText tone="danger" testID="farm-problem">
                {problem}
              </AppText>
            ) : null}
            {notice ? <AppText testID="farm-notice">{notice}</AppText> : null}
            <BigButton testID="farm-finish" label={saving ? t('farm.saving') : t('onboarding.finish')} icon="check-circle" loading={saving} disabled={saving} onPress={() => void finish()} />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
