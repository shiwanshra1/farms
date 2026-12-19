import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { harvestedPlans, loadHistory, loadPlotCached } from '@/features/plots/api';
import { istToday } from '@/features/plan/plan';
import { nextSeasonView, type NextSeasonView } from '@/features/plan/next';

/**
 * A25 Plan next season (§8.4): M-NEXT's rotation shortlist with soil reasons, then the same plan
 * flow as §7 with the plot, the season and (if picked) the crop filled in.
 * Cost: 1 cached plot read, 1 harvested-plans query, 1 history query; content from the cached bundle.
 */
export default function NextSeasonScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { plotId } = useLocalSearchParams<{ plotId: string }>();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [data, setData] = useState<{ view: NextSeasonView; plotName: string; name: (id: string) => string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const farmerId = await currentFarmerId(user);
      const plot = farmerId ? await loadPlotCached(farmerId, plotId) : null;
      if (!farmerId || !plot) throw new Error('no plot');
      const [{ bundle }, harvested, history] = await Promise.all([
        loadContent(),
        harvestedPlans(farmerId, plotId).catch(() => []),
        loadHistory(farmerId, plotId).catch(() => []),
      ]);
      const names = fallbackChain(lang);
      const name = (id: string) => {
        const c = bundle.crops.find((x) => x.id === id);
        return c ? localName(c.name, names) : id;
      };
      setData({ view: nextSeasonView(bundle, plot.agroRegionId, harvested, history, istToday()), plotName: plot.name, name });
    })().catch(() => setFailed(true));
  }, [user, plotId, lang]);

  if (failed) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <AppText tone="danger" testID="next-failed">
          {t('plots.loadFailed')}
        </AppText>
      </SafeAreaView>
    );
  }
  if (!data) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton />
      </SafeAreaView>
    );
  }

  const { view, plotName, name } = data;
  const season = `${t(`next.season_${view.season}`)} ${view.year}`;
  const last = view.lastCropId ? name(view.lastCropId) : null;
  const plan = (cropId?: string) =>
    router.push({ pathname: '/plan/[plotId]', params: { plotId, sow: view.sowDate, ...(cropId ? { named: cropId } : {}) } });

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="next" contentContainerClassName="gap-5 p-4 pb-12">
        <Card
          title={t('next.title')}
          speak={`${t('next.title')}. ${plotName}. ${t('next.seasonFrom', { date: view.sowDate })}. ${last ? t('next.last', { crop: last }) : t('next.noLast')}`}
        >
          <AppText weight="medium" testID="next-plot">
            {plotName}
          </AppText>
          <AppText testID="next-season">{`${season} · ${t('next.seasonFrom', { date: view.sowDate })}`}</AppText>
          <AppText tone="muted" testID="next-last">
            {last ? t('next.last', { crop: last }) : t('next.noLast')}
          </AppText>
        </Card>

        {view.picks.length ? null : (
          <AppText tone="muted" testID="next-empty">
            {t('next.empty')}
          </AppText>
        )}
        {view.picks.map((p, i) => {
          const crop = name(p.cropId);
          const reasons = p.rules.map((r) => localName(r.reason, chain));
          const tag = p.bonus > 0 ? t('next.good', { crop: last ?? '' }) : p.bonus < 0 ? t('next.avoid', { crop: last ?? '' }) : null;
          return (
            <Card key={p.cropId} testID={`next-pick-${p.cropId}`} title={`${i + 1}. ${crop}`} speak={[crop, tag, ...reasons].filter(Boolean).join('. ')}>
              {tag ? (
                <Badge testID={`next-tag-${p.cropId}`} tone={p.bonus > 0 ? 'success' : 'danger'} icon={p.bonus > 0 ? 'check-circle' : 'alert'} label={tag} />
              ) : null}
              {reasons.map((r) => (
                <AppText key={r}>{`• ${r}`}</AppText>
              ))}
              <View className="pt-1">
                <BigButton testID={`next-plan-${p.cropId}`} label={t('next.planWith', { crop })} icon="sprout" variant={p.bonus < 0 ? 'secondary' : 'primary'} onPress={() => plan(p.cropId)} />
              </View>
            </Card>
          );
        })}
        <BigButton testID="next-suggest" label={t('plan.suggestForMe')} icon="lightbulb-on-outline" variant="secondary" onPress={() => plan()} />
        <BigButton testID="next-back" label={t('plan.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
