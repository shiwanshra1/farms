import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatINR, type LandPublic } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, ChoiceRow, EmptyState, Skeleton, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { browseLand, LandCallError, loadMeForLand, sendInterest, type MeForLand } from '@/features/land/api';

/**
 * A33 Buy or take on lease (§11.2): verified land in my district from the Worker (D1, 0 Firestore
 * reads), public fields only, place shown by village. I'm interested → the owner is asked; names
 * and phones are shared only if they accept.
 */
export default function BrowseLandScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [me, setMe] = useState<MeForLand | null | undefined>(undefined);
  const [kind, setKind] = useState<LandPublic['kind'] | undefined>(undefined);
  const [items, setItems] = useState<LandPublic[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [note, setNote] = useState<{ id: string; text: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const fid = await currentFarmerId(user);
      setMe(fid ? await loadMeForLand(fid).catch(() => null) : null);
    })();
  }, [user?.uid]);
  useEffect(() => {
    if (!me) return;
    setItems(null);
    browseLand(me.districtId, kind).then(setItems, () => setItems([]));
  }, [me?.districtId, kind]);

  const ask = async (l: LandPublic) => {
    if (!me?.phone) return setNote({ id: l.id, text: t('landMkt.noPhone'), ok: false });
    try {
      await sendInterest(l.id, { kind: l.kind === 'sell' ? 'buy' : 'lease_in', ...(message.trim() ? { message: message.trim() } : {}), name: me.name || '—', phone: me.phone });
      setNote({ id: l.id, text: t('landMkt.asked'), ok: true });
      setOpen(null);
      setMessage('');
    } catch (e) {
      setNote({ id: l.id, text: e instanceof LandCallError && e.code === 'already' ? t('landMkt.already') : e instanceof LandCallError && e.code === 'own_listing' ? t('landMkt.own') : t('landMkt.err.save'), ok: false });
    }
  };

  if (me === undefined || (me && items === null)) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton lines={4} />
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="land-browse-screen" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t('landMkt.browse')}
        </AppText>
        <Card title={t('landMkt.show')} speak={t('landMkt.show')}>
          <ChoiceRow testID="land-filter-all" label={t('landMkt.all')} selected={kind === undefined} onPress={() => setKind(undefined)} />
          <ChoiceRow testID="land-filter-sell" label={t('landMkt.kind.sell')} selected={kind === 'sell'} onPress={() => setKind('sell')} />
          <ChoiceRow testID="land-filter-lease_out" label={t('landMkt.kind.lease_out')} selected={kind === 'lease_out'} onPress={() => setKind('lease_out')} />
        </Card>
        {!items?.length ? <EmptyState testID="land-browse-none" icon="map-marker-off-outline" title={t('landMkt.browse')} body={t('landMkt.none')} /> : null}
        {items?.map((l) => {
          const price = t(`landMkt.unit.${l.priceUnit}`, { price: formatINR(l.priceRs) });
          const title = `${t(`landMkt.kind.${l.kind}`)} · ${l.villageName}`;
          return (
            <Card key={l.id} title={title} speak={`${title}. ${t('landMkt.acres', { count: l.areaAcres })}. ${price}`} testID={`land-item-${l.id}`}>
              <Badge label={t('landMkt.verified')} tone="success" icon="check-decagram-outline" />
              <AppText weight="bold">{price}</AppText>
              <AppText>{t('landMkt.acres', { count: l.areaAcres })}</AppText>
              {l.leaseYears ? <AppText>{t('landMkt.forYears', { count: l.leaseYears })}</AppText> : null}
              {l.waterSources.length ? <AppText tone="muted">{l.waterSources.map((w) => t(`landMkt.water.${w}`)).join(', ')}</AppText> : null}
              {l.roadAccess ? <AppText tone="muted">{t('landMkt.roadYes')}</AppText> : null}
              {note?.id === l.id ? (
                <AppText tone={note.ok ? 'success' : 'danger'} testID={`land-item-${l.id}-note`}>
                  {note.text}
                </AppText>
              ) : null}
              {open === l.id ? (
                <>
                  <TextField testID={`land-item-${l.id}-message`} label={t('landMkt.message')} value={message} maxLength={300} onChangeText={setMessage} />
                  <BigButton testID={`land-item-${l.id}-send`} label={t('landMkt.send')} icon="send" onPress={() => void ask(l)} />
                </>
              ) : (
                <BigButton testID={`land-item-${l.id}-interest`} label={t('landMkt.interested')} icon="hand-wave-outline" variant="secondary" onPress={() => setOpen(l.id)} />
              )}
            </Card>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
