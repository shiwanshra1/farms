import { useCallback, useState } from 'react';
import { Linking, ScrollView } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatINR, type LandContact } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { answerInterest, loadLandContact, loadMyLand, withdrawLand, type LiveInterest, type MyLand } from '@/features/land/api';

/**
 * A33 Land (§11): sell or lease out my land, browse verified land, my listings with their check
 * status, requests about my land (accept / decline) and requests I sent. Contact after accept.
 * Cost on open: 3 queries (≤ 20 each); 1 contact read per accepted request shown.
 */
export default function LandScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [mine, setMine] = useState<{ listings: MyLand[]; received: LiveInterest[]; sent: LiveInterest[] }>({ listings: [], received: [], sent: [] });
  const [contacts, setContacts] = useState<Record<string, LandContact>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(() => {
    if (!user) return;
    void (async () => {
      const fid = await currentFarmerId(user);
      if (!fid) return;
      const m = await loadMyLand(fid, user.uid).catch(() => null);
      if (!m) return;
      setMine(m);
      const accepted = [...m.received, ...m.sent].filter((i) => i.status === 'accepted');
      const got = await Promise.all(accepted.map(async (i) => [i.id, await loadLandContact(i.id).catch(() => null)] as const));
      setContacts(Object.fromEntries(got.filter((x): x is readonly [string, LandContact] => !!x[1])));
    })();
    // Reload on focus and for a new sign-in only.
  }, [user?.uid]);
  useFocusEffect(reload);

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    await fn().catch(() => null);
    setBusy(null);
    reload();
  };
  const price = (l: { priceRs: number; priceUnit: string }) => t(`landMkt.unit.${l.priceUnit}`, { price: formatINR(l.priceRs) });
  const interestCard = (i: LiveInterest, side: 'received' | 'sent') => {
    const c = contacts[i.id];
    const other = side === 'received' ? { name: c?.interestedName, phone: c?.interestedPhone } : { name: c?.ownerName, phone: c?.ownerPhone };
    return (
      <Card key={i.id} title={t(`landMkt.want.${i.kind}`)} speak={`${t(`landMkt.want.${i.kind}`)}. ${t(`landMkt.ist.${i.status}`)}`} testID={`land-${side}-${i.id}`}>
        <Badge label={t(`landMkt.ist.${i.status}`)} tone={i.status === 'accepted' ? 'success' : i.status === 'declined' ? 'danger' : 'todo'} icon="account-question-outline" />
        {i.message ? <AppText>{i.message}</AppText> : null}
        {side === 'received' && i.status === 'sent' ? (
          <>
            <BigButton testID={`land-accept-${i.id}`} label={t('landMkt.accept')} icon="check" loading={busy === `a${i.id}`} disabled={!!busy} onPress={() => void act(`a${i.id}`, () => answerInterest(i.id, true))} />
            <BigButton testID={`land-decline-${i.id}`} label={t('landMkt.decline')} icon="close" variant="secondary" disabled={!!busy} onPress={() => void act(`d${i.id}`, () => answerInterest(i.id, false))} />
          </>
        ) : null}
        {c && other.phone ? (
          <>
            <BigButton testID={`land-call-${i.id}`} label={t('landMkt.call', { name: other.name ?? '' })} icon="phone" onPress={() => void Linking.openURL(`tel:${other.phone}`)} />
            {side === 'sent' ? <AppText tone="muted">{t('landMkt.boundaryShared', { count: c.boundary.length })}</AppText> : null}
          </>
        ) : i.status === 'sent' && side === 'sent' ? (
          <AppText tone="muted">{t('landMkt.waitOwner')}</AppText>
        ) : null}
      </Card>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="land-hub" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline" accessibilityRole="header">
          {t('landMkt.title')}
        </AppText>
        <AppText tone="muted">{t('landMkt.intro')}</AppText>
        <BigButton testID="land-sell" label={t('landMkt.sell')} icon="sign-real-estate" onPress={() => router.push({ pathname: '/land/new', params: { kind: 'sell' } })} />
        <BigButton testID="land-lease" label={t('landMkt.leaseOut')} icon="file-sign" variant="secondary" onPress={() => router.push({ pathname: '/land/new', params: { kind: 'lease_out' } })} />
        <BigButton testID="land-browse" label={t('landMkt.browse')} icon="map-search-outline" variant="secondary" onPress={() => router.push('/land/browse')} />

        {mine.received.length ? (
          <Card title={t('landMkt.received')} speak={t('landMkt.received')} testID="land-received">
            {mine.received.map((i) => interestCard(i, 'received'))}
          </Card>
        ) : null}
        <Card title={t('landMkt.mine')} speak={t('landMkt.mine')} testID="land-mine">
          {mine.listings.length ? null : <AppText tone="muted">{t('landMkt.noListings')}</AppText>}
          {mine.listings.map((l) => (
            <Card key={l.id} title={t(`landMkt.kind.${l.kind}`)} speak={`${t(`landMkt.kind.${l.kind}`)}. ${t(`landMkt.st.${l.status}`)}`} testID={`land-listing-${l.id}`}>
              <Badge label={t(`landMkt.st.${l.status}`)} tone={l.status === 'verified' ? 'success' : l.status === 'rejected' ? 'danger' : l.status === 'pending_verification' ? 'todo' : 'neutral'} icon={l.status === 'verified' ? 'check-decagram-outline' : 'clock-outline'} />
              <AppText>{`${t('landMkt.acres', { count: l.areaAcres })} · ${price(l)}`}</AppText>
              {l.status === 'pending_verification' ? <AppText tone="muted">{t('landMkt.pendingNote')}</AppText> : null}
              {l.status === 'rejected' && l.verifyNote ? <AppText tone="muted">{l.verifyNote}</AppText> : null}
              {l.status === 'verified' || l.status === 'pending_verification' ? (
                <BigButton testID={`land-withdraw-${l.id}`} label={t('landMkt.withdraw')} icon="close-circle-outline" variant="secondary" disabled={!!busy} onPress={() => void act(`w${l.id}`, () => withdrawLand(l.id))} />
              ) : null}
            </Card>
          ))}
        </Card>
        {mine.sent.length ? (
          <Card title={t('landMkt.sent')} speak={t('landMkt.sent')} testID="land-sent">
            {mine.sent.map((i) => interestCard(i, 'sent'))}
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
