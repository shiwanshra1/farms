import { View } from 'react-native';
import { router } from 'expo-router';
import { useT } from '@/i18n/context';
import { IconTile } from '@/components';
import { MENU } from './menu';

/** The shared list of the hamburger menu and the More tab. */
export function MenuList({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useT();
  return (
    <View className="gap-1">
      {MENU.map((m) => (
        <IconTile
          key={m.key}
          testID={`menu-${m.key}`}
          icon={m.icon}
          label={t(`nav.${m.key}`)}
          onPress={() => {
            onNavigate?.();
            router.push(m.href);
          }}
        />
      ))}
    </View>
  );
}
