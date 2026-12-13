import { useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, EmptyState, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { farmerPlace } from '@/features/profile/api';
import { schemesFor, schemesFromRaw, type SchemeEntry } from '@/features/schemes/schemes';

/**
 * F34 Schemes for me: central schemes plus those of the farmer's state, each with who can apply,
 * documents needed and the official link; Help me apply opens F25 prefilled. Cost: the cached
 * profile (1 read only if not cached) and the cached bundle.
 */
export default function SchemesScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [data, setData] = useState<{ list: SchemeEntry[]; stateId: string | null } | null>(null);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const farmerId = await currentFarmerId(user);
      const [{ raw }, place] = await Promise.all([loadContent(), farmerId ? farmerPlace(farmerId).catch(() => ({ stateId: null, districtId: null })) : Promise.resolve({ stateId: null, districtId: null })]);
      setData({ list: schemesFor(schemesFromRaw(raw), place.stateId), stateId: place.stateId });
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="schemes" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('schemes.title')}</AppText>
        <AppText tone="muted">{t('schemes.intro')}</AppText>
        {!data ? (
          <Skeleton />
        ) : (
          <>
            {data.stateId ? null : (
              <AppText tone="muted" testID="schemes-no-state">
                {t('schemes.noState')}
              </AppText>
            )}
            {data.list.length ? (
              data.list.map((s) => {
                const name = localName(s.name, chain);
                const summary = localName(s.summary, chain);
                const who = s.eligibilitySummary ? localName(s.eligibilitySummary, chain) : '';
                const docs = s.documentsNeeded.map((d) => localName(d, chain));
                const speak = [name, summary, who ? `${t('schemes.who')}: ${who}` : '', docs.length ? `${t('schemes.docs')}: ${docs.join(', ')}` : ''].filter(Boolean).join('. ');
                return (
                  <Card key={s.id} testID={`scheme-${s.id}`} title={name} speak={speak}>
                    <Badge tone="weather" icon={s.states.length ? 'map-marker' : 'flag'} label={s.states.length ? t('schemes.state') : t('schemes.central')} />
                    <AppText>{summary}</AppText>
                    {who ? (
                      <View>
                        <AppText variant="caption" tone="muted">
                          {t('schemes.who')}
                        </AppText>
                        <AppText>{who}</AppText>
                      </View>
                    ) : null}
                    {docs.length ? (
                      <View testID={`scheme-${s.id}-docs`}>
                        <AppText variant="caption" tone="muted">
                          {t('schemes.docs')}
                        </AppText>
                        {docs.map((d) => (
                          <AppText key={d}>{`• ${d}`}</AppText>
                        ))}
                      </View>
                    ) : null}
                    <BigButton
                      testID={`scheme-${s.id}-apply`}
                      label={t('schemes.apply')}
                      icon="hand-heart"
                      onPress={() => router.push({ pathname: '/request', params: { type: s.kind === 'insurance' ? 'insurance_help' : 'scheme_help', refId: s.id } })}
                    />
                    {s.officialUrl ? (
                      <BigButton testID={`scheme-${s.id}-link`} label={t('schemes.official')} icon="open-in-new" variant="secondary" onPress={() => void Linking.openURL(s.officialUrl!)} />
                    ) : null}
                  </Card>
                );
              })
            ) : (
              <EmptyState testID="schemes-none" icon="file-search-outline" title={t('schemes.title')} body={t('schemes.none')} />
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
