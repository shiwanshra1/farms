import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR, type SetupItem } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { loadMyProjects, type MyProject } from '@/features/setup/api';
import { catalogue } from '@/features/setup/setup';

/**
 * A29 setup catalogue (§10.3): each team-built setup with a typical cost and subsidy hint, Ask for a
 * survey, and My setup projects. Cost: content from the cached bundle; my projects ≤ 20 reads.
 */
export default function SetupScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [items, setItems] = useState<SetupItem[] | null>(null);
  const [mine, setMine] = useState<MyProject[]>([]);

  useEffect(() => {
    loadContent().then(
      (c) => setItems(catalogue(c.bundle.setup)),
      () => setItems([]),
    );
  }, []);
  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      if (id) setMine(await loadMyProjects(id).catch(() => []));
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [user?.uid]);

  if (!items) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton lines={4} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="setup" contentContainerClassName="gap-5 p-4 pb-12">
        <AppText variant="headline" accessibilityRole="header">
          {t('setup.title')}
        </AppText>
        <AppText tone="muted">{t('setup.intro')}</AppText>

        <Card title={t('setup.mine')} speak={t('setup.mine')} testID="setup-mine">
          {mine.length ? null : <AppText tone="muted">{t('setup.none')}</AppText>}
          {mine.map((p) => (
            <BigButton
              key={p.id}
              testID={`setup-project-${p.id}`}
              label={`${t(`setup.kinds.${p.kind}`)} · ${p.quoteStatus === 'sent' ? t('setup.quoteStatus.sent') : t(`setup.stage.${p.stage}`)}`}
              icon={p.quoteStatus === 'sent' ? 'file-document-alert-outline' : 'file-document-outline'}
              variant={p.quoteStatus === 'sent' ? 'primary' : 'secondary'}
              onPress={() => router.push({ pathname: '/setup/project/[id]', params: { id: p.id } })}
            />
          ))}
        </Card>

        {items.map((it) => {
          const name = localName(it.title, chain);
          const cost = t('setup.cost', { min: formatINR(it.costRs.min), max: formatINR(it.costRs.max), unit: localName(it.unit, chain) });
          const hint = it.subsidyHint ? localName(it.subsidyHint, chain) : null;
          return (
            <Card key={it.kind} title={name} speak={`${name}. ${localName(it.what, chain)}. ${cost}. ${hint ?? ''}`} testID={`setup-item-${it.kind}`}>
              <AppText>{localName(it.what, chain)}</AppText>
              <AppText weight="bold" testID={`setup-cost-${it.kind}`}>
                {cost}
              </AppText>
              {hint ? (
                <View className="flex-row">
                  <Badge tone="neutral" icon="hand-coin-outline" label={hint} />
                </View>
              ) : null}
              <BigButton testID={`setup-ask-${it.kind}`} label={t('setup.askSurvey')} icon="clipboard-text-search-outline" onPress={() => router.push({ pathname: '/setup/new/[kind]', params: { kind: it.kind } })} />
            </Card>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
