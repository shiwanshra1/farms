import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { waterSource, type SoilType } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, Skeleton, SwitchRow } from '@/components';
import { formatArea } from '@/features/plots/draw';
import { PlotMap } from '@/features/plots/PlotMap';
import { usePlots } from '@/features/plots/usePlots';
import { loadHistory, saveSoilWater, type SavedHistory, type SoilWater } from '@/features/plots/api';
import { SOILS, localName, toggle } from '@/features/farm/farm';
import { useHome } from '@/features/today/api';
import { FieldWeather } from '@/features/weather/FieldWeather';

const SAVE_WAIT_MS = 2500;

/**
 * F14 Plot detail: map, soil, water, past seasons, running crops; Edit soil/water.
 * Cost: the F13 reads (plots, running crops) + one read per history entry; 1 write per edit.
 * A20 weather and risk: 0 reads when the plot shares the home cell, else 1 (loadPlotWeather).
 */
export default function PlotDetailScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { plotId } = useLocalSearchParams<{ plotId: string }>();
  const { data, failed, reload, setData } = usePlots();
  const [history, setHistory] = useState<SavedHistory[] | null>(null);
  const [edit, setEdit] = useState<SoilWater | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const plot = data?.plots.find((p) => p.id === plotId);
  const farmerId = data?.farmerId;
  const { home, loading: homeLoading } = useHome(farmerId ?? null);

  useFocusEffect(
    useCallback(() => {
      if (!farmerId || !plotId) return;
      void loadHistory(farmerId, plotId)
        .then(setHistory)
        .catch(() => setHistory([]));
    }, [farmerId, plotId]),
  );

  if (failed || (data && !plot)) {
    return (
      <SafeAreaView className="flex-1 justify-center gap-4 bg-background p-4">
        <AppText tone="danger" testID="plot-missing">
          {failed ? t('plots.loadFailed') : t('plots.notFound')}
        </AppText>
        <BigButton testID="plot-back" label={t('plots.back')} icon="arrow-left" variant="secondary" onPress={() => router.replace('/farm')} />
      </SafeAreaView>
    );
  }
  if (!data || !plot) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton />
      </SafeAreaView>
    );
  }

  const cropName = (id: string) => {
    const c = data.cropInfo.find((x) => x.id === id);
    return c ? localName(c.name, chain) : id;
  };
  const area = t('land.area', { acres: formatArea(plot.areaAcres), local: formatArea(plot.areaLocal), unit: t(`land.unit_${plot.localUnit}`) });
  const soil = t(`farm.soil_${plot.soilType}`);
  const water = plot.waterSources.map((w) => t(`farm.water_${w}`)).join(', ');
  const runningCrops = data.crops[plot.id] ?? [];
  const running = runningCrops.map((c) => cropName(c.cropId));

  const save = async () => {
    if (!edit || !farmerId) return;
    if (!edit.waterSources.length) return setProblem(t('farm.waterNeedOne'));
    setSaving(true);
    setProblem(null);
    const write = saveSoilWater(farmerId, plot.id, edit);
    // Firestore shows the change at once from the phone's cache and sends it when online.
    write.catch(() => setProblem(t('plots.saveFailed')));
    const how = await Promise.race([
      write.then(() => 'synced' as const),
      new Promise<'queued'>((r) => setTimeout(() => r('queued'), SAVE_WAIT_MS)),
    ]).catch(() => 'failed' as const);
    setSaving(false);
    if (how === 'failed') return;
    setData({
      ...data,
      plots: data.plots.map((p) =>
        p.id === plot.id ? { ...p, soilType: edit.soilType, soilSource: 'farmer', waterSources: edit.waterSources, floodProne: edit.floodProne } : p,
      ),
    });
    setEdit(null);
    setNotice(how === 'queued' ? t('plots.savedOffline') : t('plots.saved'));
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="plot" contentContainerClassName="gap-5 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <Card title={plot.name} speak={`${plot.name}. ${area}. ${t('plots.soil')}: ${soil}. ${t('plots.water')}: ${water}.`}>
          <PlotMap boundary={plot.boundary} height={220} testID="plot-map" />
          <AppText weight="medium" testID="plot-area">
            {area}
          </AppText>
        </Card>

        {edit ? (
          <Card title={t('plots.editSoilWater')} speak={t('plots.editSoilWater')} testID="plot-edit">
            <AppText weight="medium">{t('plots.soil')}</AppText>
            {[...SOILS, 'unknown' as SoilType].map((s) => (
              <ChoiceRow key={s} testID={`edit-soil-${s}`} label={t(`farm.soil_${s}`)} selected={edit.soilType === s} onPress={() => setEdit({ ...edit, soilType: s })} />
            ))}
            <AppText weight="medium">{t('plots.water')}</AppText>
            {waterSource.options.map((w) => (
              <ChoiceRow
                key={w}
                kind="checkbox"
                testID={`edit-water-${w}`}
                label={t(`farm.water_${w}`)}
                selected={edit.waterSources.includes(w)}
                onPress={() => setEdit({ ...edit, waterSources: toggle(edit.waterSources, w) })}
              />
            ))}
            <SwitchRow testID="edit-flood" icon="home-flood" label={t('farm.floodProne')} value={edit.floodProne} onChange={(v) => setEdit({ ...edit, floodProne: v })} />
            {problem ? (
              <AppText tone="danger" testID="plot-problem">
                {problem}
              </AppText>
            ) : null}
            <BigButton testID="edit-save" label={t('plots.saveChanges')} icon="content-save" loading={saving} disabled={saving} onPress={save} />
            <BigButton testID="edit-cancel" label={t('common.cancel')} icon="close" variant="secondary" onPress={() => setEdit(null)} />
          </Card>
        ) : (
          <Card title={`${t('plots.soil')} · ${t('plots.water')}`} speak={`${t('plots.soil')}: ${soil}. ${t('plots.water')}: ${water}.`}>
            <AppText testID="plot-soil">{`${t('plots.soil')}: ${soil}`}</AppText>
            <AppText testID="plot-water">{`${t('plots.water')}: ${water}`}</AppText>
            {plot.floodProne ? <AppText testID="plot-floods">{t('plots.floods')}</AppText> : null}
            {notice ? (
              <AppText tone="muted" testID="plot-notice">
                {notice}
              </AppText>
            ) : null}
            <View className="pt-2">
              <BigButton
                testID="plot-edit-open"
                label={t('plots.editSoilWater')}
                icon="pencil"
                variant="secondary"
                onPress={() => {
                  setNotice(null);
                  setProblem(null);
                  setEdit({ soilType: plot.soilType, waterSources: plot.waterSources, floodProne: plot.floodProne ?? false });
                }}
              />
            </View>
          </Card>
        )}

        <Card title={t('plots.history')} speak={t('plots.history')} testID="plot-history">
          {history === null ? (
            <Skeleton />
          ) : history.length === 0 ? (
            <AppText tone="muted">{t('plots.noHistory')}</AppText>
          ) : (
            history.map((h) => (
              <View key={`${h.season}${h.year}`} className="gap-1" testID={`history-${h.season}-${h.year}`}>
                <AppText weight="medium">{`${t(`farm.season_${h.season}`, { year: h.year })}: ${cropName(h.cropId)}`}</AppText>
                {h.yieldPerAcre !== undefined ? (
                  <AppText tone="muted">{t('plots.yieldLine', { amount: h.yieldPerAcre, unit: t(`farm.${h.unit}`) })}</AppText>
                ) : null}
                {h.problems.length ? (
                  <AppText tone="muted">{t('plots.problemsLine', { problems: h.problems.map((p) => t(`farm.problem_${p}`)).join(', ') })}</AppText>
                ) : null}
              </View>
            ))
          )}
        </Card>

        <FieldWeather
          mode="plot"
          testID="plot-weather"
          cell={plot.h3Cell}
          home={home}
          homeLoading={homeLoading}
          crops={runningCrops.map((c) => ({ planId: c.planId, name: cropName(c.cropId), ...(c.sowDate ? { sowDate: c.sowDate } : {}), ...(c.variantId ? { variantId: c.variantId } : {}) }))}
        />

        <Card title={t('plots.runningCrops')} speak={running.length ? running.join(', ') : t('plots.noCrop')}>
          <AppText tone={running.length ? 'ink' : 'muted'} testID="plot-crops">
            {running.length ? running.join(', ') : t('plots.noCrop')}
          </AppText>
          {runningCrops.map((c, i) => (
            <BigButton
              key={c.planId}
              testID={`plot-crop-${c.planId}`}
              label={t('crop.open', { crop: running[i] ?? c.cropId })}
              icon="sprout"
              variant="secondary"
              onPress={() => router.push({ pathname: '/crop/[planId]', params: { planId: c.planId } })}
            />
          ))}
          <BigButton
            testID="plot-add-crop"
            label={t('crop.addRunning')}
            icon="plus"
            variant="secondary"
            onPress={() => router.push({ pathname: '/crop/add', params: { plotId: plot.id } })}
          />
        </Card>

        <BigButton
          testID="plot-edit-boundary"
          label={t('plots.editBoundary')}
          icon="vector-polygon"
          variant="secondary"
          onPress={() => router.push({ pathname: '/onboarding/land', params: { edit: plot.id } })}
        />
        <BigButton
          testID="plot-organic"
          label={plot.organicStartedOn ? t('organic.movePlotStarted', { name: plot.name }) : t('organic.title')}
          icon="leaf"
          variant="secondary"
          onPress={() => router.push(plot.organicStartedOn ? { pathname: '/organic/move/[plotId]', params: { plotId: plot.id } } : '/organic')}
        />
        <BigButton
          testID="plot-next-season"
          label={t('next.title')}
          icon="calendar-arrow-right"
          variant="secondary"
          onPress={() => router.push({ pathname: '/plan/next/[plotId]', params: { plotId: plot.id } })}
        />
        <BigButton
          testID="plot-plan"
          label={t('plan.title')}
          icon="sprout"
          onPress={() => router.push({ pathname: '/plan/[plotId]', params: { plotId: plot.id } })}
        />
        <BigButton testID="plot-back" label={t('plots.back')} icon="arrow-left" variant="secondary" onPress={() => router.replace('/farm')} />
      </ScrollView>
    </SafeAreaView>
  );
}
