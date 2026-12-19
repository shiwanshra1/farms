import { useEffect, useState } from 'react';
import { Alert, Share } from 'react-native';
import { router } from 'expo-router';
import { useT } from '@/i18n/context';
import { BigButton, Card } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId, signOut } from '@/features/auth/api';
import { eraseMe, exportMyData } from './api';

/**
 * A39: a farm worker who signed up without a farm has no menu, so the partner screen shows their
 * account here: download or delete my data, sign out. Hidden for farmers who are also partners.
 */
export function WorkerAccount() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [noFarm, setNoFarm] = useState(false);
  useEffect(() => {
    if (user) void currentFarmerId(user).then((f) => setNoFarm(!f), () => setNoFarm(false));
  }, [user?.uid]);
  if (!noFarm) return null;
  const erase = () =>
    Alert.alert(t('buyer.deleteTitle'), t('buyer.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('buyer.deleteYes'), style: 'destructive', onPress: () => void eraseMe().then(signOut).then(() => router.replace('/'), () => null) },
    ]);
  return (
    <Card testID="worker-account" title={t('buyer.myData')} speak={`${t('buyer.myData')}. ${t('buyer.myDataBody')}`}>
      <BigButton testID="worker-download" label={t('buyer.download')} icon="download" variant="secondary" onPress={() => void exportMyData().then((m) => Share.share({ message: m }), () => null)} />
      <BigButton testID="worker-delete" label={t('buyer.delete')} icon="delete-outline" variant="secondary" onPress={erase} />
      <BigButton testID="worker-signout" label={t('nav.signOut')} icon="logout" variant="secondary" onPress={() => void signOut().then(() => router.replace('/'))} />
    </Card>
  );
}
