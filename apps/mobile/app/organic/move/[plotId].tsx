import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import type { Crop, OrganicContent } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { harvestedPlans, loadHistory, loadPlotCached, saveOrganicStart, type SavedPlot } from '@/features/plots/api';
import { istToday } from '@/features/plan/plan';
import { emptyOrganic, organicTasks, soilActionsFor } from '@/features/organic/organic';

/**
 * A26 My move to organic (3-year plan per plot) + Soil health for this plot.
 * Start = 1 write (`organicStartedOn`); the plan's tasks then show here and, when due, in the
 * crop's care plan with an "Organic" tag. Cost to open: 1 cached plot read, 2 small queries.
 */
export default function OrganicMoveScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { plotId } = useLocalSearchParams<{ plotId: string }>();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [data, setData] = useState<{ farmerId: string; plot: SavedPlot; organic: OrganicContent; lastFamily: string | null; crops: Crop[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [started, setStarted] = useState<string | undefined>();
  const [message, setMessage] = useState<string | null>(null);
  const today = istToday();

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
      const lastCrop = harvested[0]?.cropId ?? history[0]?.cropId;
      const lastFamily = bundle.crops.find((c) => c.id === lastCrop)?.family ?? null;
      setStarted(plot.organicStartedOn);
      setData({ farmerId, plot, organic: bundle.organic ?? emptyOrganic, lastFamily, crops: bundle.crops });
    })().catch(() => setFailed(true));
  }, [user, plotId]);

  if (failed) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <AppText tone="danger" testID="move-failed">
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

  const { farmerId, plot, organic, lastFamily } = data;
  const tasks = started ? organicTasks(organic.plan, started, today) : [];
  const soil = soilActionsFor(organic.soilActions, plot, lastFamily);
  const recipeName = (id?: string) => {
    const r = id ? organic.recipes.find((x) => x.id === id) : undefined;
    return r ? localName(r.title, chain) : null;
  };
  const start = () => {
    setStarted(today);
    setMessage(t('organic.startedMsg'));
    // Queued offline like every write; the plan shows at once.
    saveOrganicStart(farmerId, plot.id, today).catch(() => {
      setStarted(undefined);
      setMessage(t('organic.startFailed'));
    });
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="move" contentContainerClassName="gap-5 p-4 pb-12">
        <Card title={t('organic.moveFor', { name: plot.name })} speak={`${t('organic.moveFor', { name: plot.name })}. ${started ? t('organic.startedOn', { date: started }) : t('organic.moveIntro')}`}>
          <AppText testID="move-status">{started ? t('organic.startedOn', { date: started }) : t('organic.moveIntro')}</AppText>
          {!started ? <BigButton testID="move-start" label={t('organic.start')} icon="leaf" onPress={start} /> : null}
          {message ? <AppText testID="move-message">{message}</AppText> : null}
        </Card>

        {tasks.map((task) => {
          const title = localName(task.title, chain);
          const recipe = recipeName(task.recipeId);
          const when = t(`organic.when_${task.when}`);
          return (
            <Card key={task.id} testID={`move-task-${task.id}`} title={title} speak={[title, `${t('organic.due')}: ${task.due}`, localName(task.howTo, chain)].join('. ')}>
              <View className="flex-row flex-wrap gap-2">
                <Badge tone="success" icon="leaf" label={t('organic.tag')} />
                <Badge tone={task.when === 'now' ? 'todo' : 'neutral'} label={`${when} · ${task.due}`} />
              </View>
              <AppText>{localName(task.howTo, chain)}</AppText>
              {recipe && task.recipeId ? (
                <BigButton testID={`move-recipe-${task.id}`} label={recipe} icon="pot-mix-outline" variant="secondary" onPress={() => router.push({ pathname: '/organic/[recipeId]', params: { recipeId: task.recipeId! } })} />
              ) : null}
            </Card>
          );
        })}

        <Card title={t('organic.soil')} speak={[t('organic.soil'), ...soil.map((a) => localName(a.text, chain))].join('. ')}>
          {soil.length ? null : <AppText tone="muted">{t('organic.noSoil')}</AppText>}
          {soil.map((a) => (
            <AppText key={a.id} testID={`move-soil-${a.id}`}>{`• ${localName(a.text, chain)}`}</AppText>
          ))}
        </Card>
        <AppText tone="muted">{t('organic.placeholder')}</AppText>
        <BigButton testID="move-back" label={t('plan.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
