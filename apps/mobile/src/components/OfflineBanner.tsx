import { useEffect, useState } from 'react';
import { View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { color } from '@anvaddya/tokens';
import { useT } from '@/i18n/context';
import { AppText } from './AppText';
import { Icon } from './Icon';

/** True when the phone has no usable connection. */
export function useOffline(): boolean {
  const [offline, setOffline] = useState(false);
  useEffect(
    () => NetInfo.addEventListener((s) => setOffline(s.isConnected === false || s.isInternetReachable === false)),
    [],
  );
  return offline;
}

/** Tells the farmer they are offline and what still works (PRD §6.11). `force` is for previews. */
export function OfflineBanner({ force, testID }: { force?: boolean; testID?: string }) {
  const { t } = useT();
  const offline = useOffline();
  if (!(force ?? offline)) return null;
  return (
    <View testID={testID} accessibilityRole="alert" className="flex-row items-start gap-3 rounded-lg bg-todo-soft p-3">
      <Icon name="wifi-off" size={24} color={color.onTodo} />
      <AppText className="flex-1" tone="onTodo">
        {t('ui.offline')}
      </AppText>
    </View>
  );
}
