import { useEffect, useState } from 'react';
import { Linking, ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatINR, ORDER_SELLER_NEXT, buyerCanCancel, buyerCanRate, type OrderContact } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, ChoiceRow, EmptyState, Skeleton, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { acceptOrder, loadContact, MarketCallError, moveOrder, useOrder } from '@/features/market/api';
import { contactOpen, itemName, myRole } from '@/features/market/market';
import { useCropNames } from '@/features/market/useCropNames';

/**
 * A31 order (§9.1): live status (1 listener on this order), Accept for a rung seller (first wins),
 * then both see first names, phones and the pickup point (contact doc, 1 read, rules-gated).
 */
export default function OrderScreen() {
  const { t } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const { cropName } = useCropNames();
  const { order, loading } = useOrder(id);
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [contact, setContact] = useState<OrderContact | null>(null);
  const [note, setNote] = useState('');
  const [rating, setRating] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) void currentFarmerId(user).then(setFarmerId, () => setFarmerId(null));
  }, [user?.uid]);
  const open = order ? contactOpen(order.status) : false;
  useEffect(() => {
    if (id && open) void loadContact(id).then(setContact, () => setContact(null));
  }, [id, open]);

  if (loading) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton lines={4} />
      </SafeAreaView>
    );
  }
  if (!order || !user) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <EmptyState testID="market-order-missing" icon="receipt-text-remove-outline" title={t('market.order.title')} body={t('market.order.missing')} />
      </SafeAreaView>
    );
  }

  const role = myRole(order, { uid: user.uid, farmerId });
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof MarketCallError && e.code === 'taken' ? t('market.order.taken') : t('market.err.generic'));
    } finally {
      setBusy(false);
    }
  };
  const next = ORDER_SELLER_NEXT[order.status];
  const other = role === 'buyer' ? { name: contact?.sellerName, phone: contact?.sellerPhone } : { name: contact?.buyerName, phone: contact?.buyerPhone };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="market-order" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t('market.order.title')}
        </AppText>
        <Badge testID="market-order-status" label={t(`market.st.${order.status}`)} tone={order.status === 'cancelled' ? 'danger' : order.status === 'placed' || order.status === 'team' ? 'todo' : 'success'} icon="receipt-text-outline" />
        <Card title={t('market.order.title')} speak={order.items.map((i) => t('market.order.line', { qty: i.qty, unit: t(`market.units.${i.unit}`), item: itemName(i.itemKey, t, cropName) })).join('. ')}>
          {order.items.map((i, n) => (
            <AppText key={n}>{t('market.order.line', { qty: i.qty, unit: t(`market.units.${i.unit}`), item: itemName(i.itemKey, t, cropName) })}</AppText>
          ))}
          <AppText weight="bold" testID="market-order-total">
            {t('market.order.total', { total: formatINR(order.totalRs ?? 0) })}
          </AppText>
          {order.pickupNote ? <AppText>{`${t('market.order.pickup')}: ${order.pickupNote}`}</AppText> : null}
        </Card>

        {order.status === 'placed' && role === 'buyer' ? <AppText tone="muted">{t('market.order.waiting')}</AppText> : null}
        {order.status === 'team' && role === 'buyer' ? <AppText tone="muted">{t('market.order.team')}</AppText> : null}

        {open && contact && other.phone ? (
          <Card title={t('market.order.contact')} speak={`${other.name ?? ''}`} testID="market-order-contact">
            <BigButton testID="market-order-call" label={t('market.order.call', { name: other.name ?? '' })} icon="phone" onPress={() => void Linking.openURL(`tel:${other.phone}`)} />
            {role === 'buyer' ? <AppText tone="muted">{t('market.order.payNote')}</AppText> : null}
          </Card>
        ) : role === 'buyer' || role === 'offered' ? (
          <AppText tone="muted" testID="market-order-hidden">
            {t('market.order.hidden')}
          </AppText>
        ) : null}

        {role === 'offered' ? (
          <>
            <TextField testID="market-order-note" label={t('market.order.pickup')} value={note} maxLength={200} onChangeText={setNote} />
            <BigButton testID="market-order-accept" label={t('market.order.accept')} icon="check" loading={busy} disabled={busy} onPress={() => void run(() => acceptOrder(order.id, note.trim() || undefined))} />
          </>
        ) : null}
        {role === 'seller' && next ? (
          <BigButton testID="market-order-next" label={t(`market.order.${next}`)} icon="arrow-right-bold" loading={busy} disabled={busy} onPress={() => void run(() => moveOrder(order.id, { status: next as 'ready' | 'handed_over' | 'paid' }))} />
        ) : null}
        {role === 'buyer' && buyerCanCancel(order.status) ? (
          <BigButton testID="market-order-cancel" label={t('market.order.cancel')} icon="close" variant="secondary" disabled={busy} onPress={() => void run(() => moveOrder(order.id, { status: 'cancelled' }))} />
        ) : null}
        {role === 'buyer' && buyerCanRate(order.status) ? (
          <Card title={t('market.order.rate')} speak={t('market.order.rate')} testID="market-order-rating">
            {[5, 4, 3, 2, 1].map((r) => (
              <ChoiceRow key={r} testID={`market-order-rate-${r}`} label={'★'.repeat(r)} selected={rating === r} onPress={() => setRating(r)} />
            ))}
            <BigButton testID="market-order-rate" label={t('market.order.rate')} icon="star-outline" disabled={busy} onPress={() => void run(() => moveOrder(order.id, { status: 'rated', rating }))} />
          </Card>
        ) : null}
        {role === 'other' ? <AppText tone="muted">{t('market.order.taken')}</AppText> : null}
        {error ? (
          <AppText tone="danger" testID="market-order-error">
            {error}
          </AppText>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
