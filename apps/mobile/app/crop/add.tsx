import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import type { ContentBundle } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, Skeleton } from '@/components';
import { localName } from '@/features/farm/farm';
import { loadContent } from '@/features/content/api';
import { usePlots } from '@/features/plots/usePlots';
import { saveRunningCrop } from '@/features/crops/api';
import { runningCropChoices, runningCropPlan } from '@/features/crops/crop';
import { addDays, istToday } from '@/features/plan/plan';
import { requestHomeRebuild } from '@/features/home/api';
import { requestReminderSync } from '@/features/alerts/RemindersSync';

const SAVE_WAIT_MS = 2500;

/**
 * F18 Add a running crop: crop, season variant when there are several, sowing date in the past,
 * whole field. Save → the timeline at the right day. Cost: 1 write.
 * Variety is not asked: cropPlans has no variety field yet (proposed in the status file).
 */
export default function AddRunningCropScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { plotId } = useLocalSearchParams<{ plotId: string }>();
  const { data, failed, reload } = usePlots();
  const [bundle, setBundle] = useState<ContentBundle | null>(null);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [cropId, setCropId] = useState<string | null>(null);
  const today = istToday();
  const [sowDate, setSowDate] = useState(today);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  useEffect(() => {
    void loadContent()
      .then((c) => setBundle(c.bundle))
      .catch(() => setBundle(null));
  }, []);

  const plot = data?.plots.find((p) => p.id === plotId);
  if (failed || (data && !plot)) {
    return (
      <SafeAreaView className="flex-1 justify-center gap-4 bg-background p-4">
        <AppText tone="danger">{t('plots.notFound')}</AppText>
        <BigButton testID="add-back" label={t('crop.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }
  if (!data || !plot || !bundle) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton />
      </SafeAreaView>
    );
  }

  const choices = runningCropChoices(bundle, plot.agroRegionId);
  const chosen = choices.find((c) => c.crop.id === cropId);
  const variant = chosen?.variants.find((v) => v.id === variantId) ?? chosen?.variants[0];
  const earliest = addDays(today, -(variant?.durationDays ?? 365));
  const move = (days: number) => {
    const next = addDays(sowDate, days);
    setSowDate(next > today ? today : next < earliest ? earliest : next);
  };

  const save = async () => {
    if (!variant) return;
    setSaving(true);
    setMessage(null);
    try {
      const { id, written } = saveRunningCrop(data.farmerId, runningCropPlan(plot.id, variant, sowDate, plot.areaAcres, bundle.version));
      written.then(() => requestHomeRebuild(data.farmerId), () => undefined);
      const how = await Promise.race([written.then(() => 'synced' as const), new Promise<'queued'>((r) => setTimeout(() => r('queued'), SAVE_WAIT_MS))]);
      setMessage({ text: how === 'queued' ? t('crop.savedOffline') : t('crop.saved') });
      requestReminderSync();
      setTimeout(() => router.replace({ pathname: '/crop/[planId]', params: { planId: id } }), 1000);
    } catch {
      setMessage({ text: t('crop.saveFailed'), bad: true });
      setSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="add-crop" contentContainerClassName="gap-5 p-4 pb-12">
        <Card title={t('crop.addTitle')} speak={`${t('crop.addTitle')}. ${t('crop.addHint')}`}>
          <AppText weight="medium">{plot.name}</AppText>
          <AppText tone="muted">{t('crop.addHint')}</AppText>
        </Card>

        <Card title={t('crop.pickCrop')} speak={t('crop.pickCrop')}>
          {choices.length ? (
            choices.map((c) => (
              <ChoiceRow
                key={c.crop.id}
                kind="radio"
                testID={`add-crop-${c.crop.id}`}
                label={localName(c.crop.name, chain)}
                selected={cropId === c.crop.id}
                onPress={() => {
                  setCropId(c.crop.id);
                  setVariantId(c.variants[0]?.id ?? null);
                }}
              />
            ))
          ) : (
            <AppText tone="muted">{t('crop.noCrops')}</AppText>
          )}
          {chosen && chosen.variants.length > 1
            ? chosen.variants.map((v) => (
                <ChoiceRow
                  key={v.id}
                  kind="radio"
                  testID={`add-variant-${v.id}`}
                  label={t(`farm.season_${v.season}`, { year: '' }).trim()}
                  selected={variant?.id === v.id}
                  onPress={() => setVariantId(v.id)}
                />
              ))
            : null}
        </Card>

        <Card title={t('crop.sowDate')} speak={`${t('crop.sowDate')}: ${sowDate}`}>
          <AppText variant="title" testID="add-date">
            {sowDate}
          </AppText>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <BigButton testID="add-week-earlier" label={t('crop.weekEarlier')} icon="chevron-double-left" variant="secondary" disabled={sowDate <= earliest} onPress={() => move(-7)} />
            </View>
            <View className="flex-1">
              <BigButton testID="add-earlier" label={t('crop.dayEarlier')} icon="chevron-left" variant="secondary" disabled={sowDate <= earliest} onPress={() => move(-1)} />
            </View>
          </View>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <BigButton testID="add-later" label={t('crop.dayLater')} icon="chevron-right" variant="secondary" disabled={sowDate >= today} onPress={() => move(1)} />
            </View>
            <View className="flex-1">
              <BigButton testID="add-week-later" label={t('crop.weekLater')} icon="chevron-double-right" variant="secondary" disabled={sowDate >= today} onPress={() => move(7)} />
            </View>
          </View>
        </Card>

        <Card title={t('crop.area')} speak={t('crop.areaWhole', { area: plot.areaAcres.toFixed(2) })}>
          <AppText>{t('crop.areaWhole', { area: plot.areaAcres.toFixed(2) })}</AppText>
        </Card>

        {message ? (
          <AppText tone={message.bad ? 'danger' : 'ink'} testID="add-message">
            {message.text}
          </AppText>
        ) : null}
        <BigButton testID="add-save" label={t('crop.save')} icon="content-save" loading={saving} disabled={!variant || saving} onPress={save} />
        <BigButton testID="add-cancel" label={t('crop.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
