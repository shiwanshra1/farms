import { useCallback, useState } from 'react';
import { Alert, ScrollView, Share } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, EmptyState } from '@/components';
import { useSession } from '@/features/auth/session';
import { signOut } from '@/features/auth/api';
import { loadMyOrders, type LiveOrder } from '@/features/market/api';
import { itemName } from '@/features/market/market';
import { useCropNames } from '@/features/market/useCropNames';
import { eraseMe, exportMyData, loadBuyerProfile } from '@/features/buyer/api';
import { RoleSwitcher } from '@/features/roles/RoleSwitcher';

/**
 * A39 buyer home: Buy near me (the A31 catalogue), My orders, My data (download, delete) and Sign
 * out. Cost on open: 1 read (my profile) + 1 orders query (≤ 20 reads). No listener.
 */
export default function BuyerHome() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const { cropName } = useCropNames();
  const [name, setName] = useState('');
  const [orders, setOrders] = useState<LiveOrder[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const reload = useCallback(() => {
    if (!user) return;
    void (async () => {
      const p = await loadBuyerProfile(user.uid).catch(() => null);
      if (!p) return router.replace('/buyer/setup');
      setName(p.name);
      setOrders((await loadMyOrders(user.uid, null).catch(() => null))?.bought ?? []);
    })();
    // Reload on focus and on a new sign-in only.
  }, [user?.uid]);
  useFocusEffect(reload);

  const download = async () => {
    setMsg(null);
    try {
      await Share.share({ message: await exportMyData() });
    } catch {
      setMsg(t('buyer.failed'));
    }
  };
  const erase = () =>
    Alert.alert(t('buyer.deleteTitle'), t('buyer.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('buyer.deleteYes'),
        style: 'destructive',
        onPress: () =>
          void (async () => {
            try {
              await eraseMe();
              await signOut();
              router.replace('/');
            } catch {
              setMsg(t('buyer.failed'));
            }
          })(),
      },
    ]);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="buyer-home" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline" weight="bold" accessibilityRole="header">
          {name ? t('buyer.hello', { name }) : t('buyer.helloNoName')}
        </AppText>
        <BigButton
          testID="buyer-buy"
          label={t('buyer.buy')}
          icon="basket-outline"
          onPress={() => router.push('/market/buy')}
        />
        <Card title={t('buyer.orders')} speak={t('buyer.orders')} testID="buyer-orders">
          {orders && orders.length === 0 ? (
            <EmptyState
              testID="buyer-no-orders"
              icon="receipt-text-outline"
              title={t('buyer.orders')}
              body={t('buyer.noOrders')}
            />
          ) : null}
          {(orders ?? []).map((o) => (
            <BigButton
              key={o.id}
              testID={`buyer-order-${o.id}`}
              label={`${o.items.map((i) => itemName(i.itemKey, t, cropName)).join(', ')} · ${t(`market.st.${o.status}`)}`}
              icon="receipt-text-outline"
              variant="secondary"
              onPress={() => router.push({ pathname: '/market/order/[id]', params: { id: o.id } })}
            />
          ))}
        </Card>
        <RoleSwitcher />
        <Card
          title={t('buyer.myData')}
          speak={`${t('buyer.myData')}. ${t('buyer.myDataBody')}`}
          testID="buyer-data"
        >
          <AppText tone="muted">{t('buyer.myDataBody')}</AppText>
          <BigButton
            testID="buyer-download"
            label={t('buyer.download')}
            icon="download"
            variant="secondary"
            onPress={() => void download()}
          />
          <BigButton
            testID="buyer-delete"
            label={t('buyer.delete')}
            icon="delete-outline"
            variant="secondary"
            onPress={erase}
          />
          <BigButton
            testID="buyer-edit"
            label={t('buyer.edit')}
            icon="account-edit-outline"
            variant="secondary"
            onPress={() => router.push('/buyer/setup')}
          />
        </Card>
        {msg ? <AppText tone="danger">{msg}</AppText> : null}
        <BigButton
          testID="buyer-signout"
          label={t('nav.signOut')}
          icon="logout"
          variant="secondary"
          onPress={() => void signOut().then(() => router.replace('/'))}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
