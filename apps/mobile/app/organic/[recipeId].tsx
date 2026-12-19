import { useEffect, useState } from 'react';
import { ScrollView, Share } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import type { OrganicRecipe } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, Skeleton } from '@/components';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { recipeText } from '@/features/organic/organic';

/** A26 recipe: ingredients and numbered steps, Listen (card speaker) and Share on WhatsApp (text). 0 reads. */
export default function RecipeScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { recipeId } = useLocalSearchParams<{ recipeId: string }>();
  const [recipe, setRecipe] = useState<OrganicRecipe | null | undefined>(undefined);

  useEffect(() => {
    loadContent().then(
      (c) => setRecipe(c.bundle.organic?.recipes.find((r) => r.id === recipeId) ?? null),
      () => setRecipe(null),
    );
  }, [recipeId]);

  if (recipe === undefined) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton />
      </SafeAreaView>
    );
  }
  if (recipe === null) {
    return (
      <SafeAreaView className="flex-1 justify-center gap-4 bg-background p-4">
        <AppText tone="danger" testID="recipe-missing">
          {t('organic.noRecipe')}
        </AppText>
        <BigButton testID="recipe-back" label={t('plan.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  const labels = { ingredients: t('organic.ingredients'), steps: t('organic.steps') };
  const text = recipeText(recipe, chain, labels);
  const n = (x: OrganicRecipe['title']) => localName(x, chain);
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="recipe" contentContainerClassName="gap-5 p-4 pb-12">
        <Card title={n(recipe.title)} speak={text}>
          <AppText testID="recipe-use">{n(recipe.use)}</AppText>
          {recipe.readyInDays ? <AppText tone="muted">{t('organic.readyIn', { count: recipe.readyInDays })}</AppText> : null}
        </Card>
        {recipe.ingredients.length ? (
          <Card title={labels.ingredients} speak={recipe.ingredients.map(n).join('. ')}>
            {recipe.ingredients.map((i, k) => (
              <AppText key={k}>{`• ${n(i)}`}</AppText>
            ))}
          </Card>
        ) : null}
        <Card title={labels.steps} speak={recipe.steps.map((s, k) => `${k + 1}. ${n(s)}`).join(' ')}>
          {recipe.steps.map((s, k) => (
            <AppText key={k} testID={`recipe-step-${k + 1}`}>{`${k + 1}. ${n(s)}`}</AppText>
          ))}
        </Card>
        <AppText tone="muted">{t('organic.placeholder')}</AppText>
        <BigButton testID="recipe-share" label={t('organic.share')} icon="whatsapp" onPress={() => void Share.share({ message: text })} />
        <BigButton testID="recipe-back" label={t('plan.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
