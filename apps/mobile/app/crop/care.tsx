import { useCallback } from 'react';
import { ScrollView } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Skeleton } from '@/components';
import { localName } from '@/features/farm/farm';
import { TaskCard } from '@/features/crops/TaskCard';
import { carePlan } from '@/features/crops/crop';
import { useCrop } from '@/features/crops/useCrop';
import { istToday } from '@/features/plan/plan';

/** F20 Care plan: every task by stage, organic option first, quantities, mark done. Cost: as F19. */
export default function CarePlanScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const { data, failed, reload, markDone, saving, problem } = useCrop(planId);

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
