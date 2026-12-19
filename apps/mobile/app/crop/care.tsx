import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Skeleton } from '@/components';
import { localName } from '@/features/farm/farm';
import { TaskCard } from '@/features/crops/TaskCard';
import { carePlan } from '@/features/crops/crop';
import { useCrop } from '@/features/crops/useCrop';
import { istToday } from '@/features/plan/plan';
import { loadContent } from '@/features/content/api';
import { loadPlotCached } from '@/features/plots/api';
import { organicCareTasks, type DatedOrganicTask } from '@/features/organic/organic';

/**
 * F20 Care plan: every task by stage, organic option first, quantities, mark done. Cost: as F19.
 * A26: when the plot is moving to organic, that plan's tasks due now come first, tagged Organic
 * (1 cached plot read; content from the cached bundle).
 */
export default function CarePlanScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const { data, failed, reload, markDone, saving, problem } = useCrop(planId);
  const [organic, setOrganic] = useState<DatedOrganicTask[]>([]);
  const farmerId = data?.farmerId;
  const plotId = data?.plan.plotId;
  useEffect(() => {
    if (!farmerId || !plotId) return;
    let live = true;
    void Promise.all([loadPlotCached(farmerId, plotId), loadContent()]).then(
      ([plot, c]) => live && setOrganic(organicCareTasks(c.bundle.organic?.plan ?? [], plot?.organicStartedOn, istToday())),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [farmerId, plotId]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  if (failed || !data) {
    return (
      <SafeAreaView className="flex-1 justify-center gap-4 bg-background p-4">
        {failed ? (
          <AppText tone="danger" testID="care-missing">
            {t('crop.notFound')}
          </AppText>
        ) : (
          <Skeleton />
        )}
      </SafeAreaView>
    );
  }
  const today = istToday();
  const groups = carePlan(data.plan.sowDate, data.variant, data.template, data.done);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="care" contentContainerClassName="gap-5 p-4 pb-12">
        <AppText variant="headline">{t('crop.careTitle', { crop: data.cropName })}</AppText>
        {organic.map((task) => {
          const title = localName(task.title, chain);
          return (
            <Card key={task.id} testID={`care-organic-${task.id}`} title={title} speak={[t('organic.tag'), title, task.due, localName(task.howTo, chain)].join('. ')}>
              <View className="flex-row flex-wrap gap-2">
                <Badge tone="success" icon="leaf" label={t('organic.tag')} />
                <Badge tone="todo" label={`${t('organic.due')} · ${task.due}`} />
              </View>
              <AppText>{localName(task.howTo, chain)}</AppText>
            </Card>
          );
        })}
        {groups.map((g, gi) => [
          <AppText key={`stage-${gi}`} variant="title" testID={`care-stage-${g.stage?.key ?? gi}`}>
            {g.stage ? localName(g.stage.name, chain) : ''}
          </AppText>,
          ...g.tasks.map((item) => (
            <TaskCard key={item.task.id} item={item} today={today} saving={saving === item.task.id} failed={problem === item.task.id} onDone={() => void markDone(item.task.id)} />
          )),
        ])}
        <BigButton testID="care-back" label={t('crop.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
