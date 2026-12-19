import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import type { OrganicContent } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Skeleton } from '@/components';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { usePlots } from '@/features/plots/usePlots';
import { emptyOrganic } from '@/features/organic/organic';

/**
 * A26 Organic toolkit (§8.5): recipes, My move to organic per plot, soil health (on the plot's
 * page), talk to our team, certification (Coming soon). Cost: the plots the farm page reads; content
 * from the cached bundle.
 */
export default function OrganicScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { data } = usePlots();
  const [organic, setOrganic] = useState<OrganicContent | null>(null);

  useEffect(() => {
    loadContent().then(
      (c) => setOrganic(c.bundle.organic ?? emptyOrganic),
      () => setOrganic(emptyOrganic),
    );
  }, []);

  if (!organic) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="organic" contentContainerClassName="gap-5 p-4 pb-12">
        <AppText variant="title">{t('organic.title')}</AppText>

        <Card title={t('organic.recipes')} speak={t('organic.recipes')}>
          {organic.recipes.length ? null : <AppText tone="muted">{t('organic.noRecipes')}</AppText>}
          {organic.recipes.map((r) => (
            <BigButton
              key={r.id}
              testID={`organic-recipe-${r.id}`}
              label={localName(r.title, chain)}
              icon="pot-mix-outline"
              variant="secondary"
              onPress={() => router.push({ pathname: '/organic/[recipeId]', params: { recipeId: r.id } })}
            />
          ))}
        </Card>

        <Card title={t('organic.move')} speak={`${t('organic.move')}. ${t('organic.moveIntro')}`}>
          <AppText>{t('organic.moveIntro')}</AppText>
          {(data?.plots ?? []).map((p) => (
            <BigButton
              key={p.id}
              testID={`organic-move-${p.id}`}
              label={p.organicStartedOn ? t('organic.movePlotStarted', { name: p.name }) : t('organic.movePlot', { name: p.name })}
              icon="leaf"
              variant={p.organicStartedOn ? 'primary' : 'secondary'}
              onPress={() => router.push({ pathname: '/organic/move/[plotId]', params: { plotId: p.id } })}
            />
          ))}
        </Card>

        <Card title={t('organic.team')} speak={`${t('organic.team')}. ${t('organic.teamIntro')}`}>
          <AppText>{t('organic.teamIntro')}</AppText>
          <BigButton testID="organic-help" label={t('organic.talk')} icon="account-voice" onPress={() => router.push({ pathname: '/request', params: { type: 'organic_help' } })} />
        </Card>

        <Card title={t('organic.certification')} speak={t('organic.certification')}>
          <Badge tone="soon" icon="clock-outline" label={t('crop.soon')} />
          <BigButton testID="organic-cert" label={t('organic.certification')} icon="certificate-outline" variant="secondary" onPress={() => router.push({ pathname: '/soon/[key]', params: { key: 'certification' } })} />
        </Card>
        <BigButton testID="organic-back" label={t('plan.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
