import { useCallback } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Skeleton } from '@/components';
import { localName } from '@/features/farm/farm';
import { PlantView } from '@/features/crops/PlantView';
import { TaskCard } from '@/features/crops/TaskCard';
import { timeline, upcomingTasks } from '@/features/crops/crop';
import { useCrop } from '@/features/crops/useCrop';
import { istToday } from '@/features/plan/plan';

/**
 * F19 Crop timeline: plant at its stage, day X of Y, tasks for the next 7 days with I did it.
 * Cost: 1 plan read + 1 logs query; each I did it is 1 write. Weather input waits for B8.
 */
export default function CropTimelineScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const { data, failed, reload, markDone, saving, problem } = useCrop(planId);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  if (failed) {
    return (
      <SafeAreaView className="flex-1 justify-center gap-4 bg-background p-4">
        <AppText tone="danger" testID="crop-missing">
          {t('crop.notFound')}
        </AppText>
        <BigButton testID="crop-back" label={t('crop.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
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

  const today = istToday();
  const tl = timeline(data.plan.sowDate, data.variant, today);
  const stageName = tl.stage ? localName(tl.stage.name, chain) : '';
  const status = tl.notStarted ? t('crop.notStarted', { date: data.plan.sowDate }) : tl.finished ? t('crop.finished') : t('crop.dayOf', { day: tl.day, total: tl.totalDays });
  const tasks = upcomingTasks(data.plan.sowDate, data.template, data.done, today);
  // The picture hints at the most pressing undone task due today or late.
  const pressing = tasks.find((x) => !x.done && x.due <= today);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="crop" contentContainerClassName="gap-5 p-4 pb-12">
        <Card title={data.cropName} speak={`${data.cropName}. ${status}. ${stageName ? t('crop.stage', { stage: stageName }) : ''}`}>
          <PlantView
            testID="crop-plant"
            progress={tl.progress}
            stageArt={tl.stage?.art}
            taskKind={pressing?.task.kind}
            label={t('crop.plantArt', { crop: data.cropName, pct: Math.round(tl.progress * 100) })} />
          <AppText variant="title" testID="crop-day">
            {status}
          </AppText>
          {stageName ? <AppText testID="crop-stage">{t('crop.stage', { stage: stageName })}</AppText> : null}
        </Card>

        <AppText variant="title">{t('crop.upcoming')}</AppText>
        {tasks.length ? (
          tasks.map((item) => (
            <TaskCard key={item.task.id} item={item} today={today} saving={saving === item.task.id} failed={problem === item.task.id} onDone={() => void markDone(item.task.id)} />
          ))
        ) : (
          <AppText tone="muted" testID="crop-no-tasks">
            {t('crop.noTasks')}
          </AppText>
        )}

        <BigButton testID="crop-care" label={t('crop.carePlan')} icon="clipboard-list-outline" onPress={() => router.push({ pathname: '/crop/care', params: { planId: data.plan.id } })} />
        <View className="flex-row flex-wrap gap-2">
          {(['logAction', 'logProblem', 'logHarvest'] as const).map((k) => (
            <Badge key={k} testID={`crop-${k}`} tone="soon" icon="clock-outline" label={`${t(`crop.${k}`)} · ${t('crop.soon')}`} />
          ))}
        </View>
        <BigButton testID="crop-back" label={t('crop.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
