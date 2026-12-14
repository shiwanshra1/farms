import { View } from 'react-native';
import { PressScale } from './motion/PressScale';
import { feel } from '@/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { tap } from './tap';

export interface BottomBarItem {
  key: string;
  icon: IconName;
  label: string;
  selected?: boolean;
  onPress?: () => void;
}

function Tab({ item }: { item: BottomBarItem }) {
  return (
    // Tab squish: the tab presses down to 86% and springs back.
    <PressScale
      scale={feel.tabSquish}
      tick
      testID={`tab-${item.key}`}
      onPress={item.onPress}
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: !!item.selected }}
      style={tap}
      className="flex-1 items-center justify-center gap-1 py-1"
    >
      <Icon name={item.icon} size={26} color={item.selected ? color.primary : color.inkMuted} />
      <AppText variant="caption" weight={item.selected ? 'bold' : 'regular'} tone={item.selected ? 'primary' : 'muted'} numberOfLines={1}>
        {item.label}
      </AppText>
      <View className={item.selected ? 'h-1 w-6 rounded-chip bg-primary' : 'h-1 w-6'} />
    </PressScale>
  );
}

/** Bottom bar: 4 tabs (icon + word, selected = colour + bold + pill) and a raised 64 dp centre button. */
export function BottomBar({ items, centre }: { items: [BottomBarItem, BottomBarItem, BottomBarItem, BottomBarItem]; centre: { icon: IconName; label: string; onPress?: () => void } }) {
  const insets = useSafeAreaInsets();
  return (
    <View testID="bottom-bar" accessibilityRole="tablist" className="flex-row items-end border-t border-border bg-surface px-1" style={{ paddingBottom: Math.max(insets.bottom, 6) }}>
      <Tab item={items[0]} />
      <Tab item={items[1]} />
      <PressScale scale={feel.tabSquish} tick testID="tab-centre" onPress={centre.onPress} accessibilityRole="button" accessibilityLabel={centre.label} className="flex-1 items-center" style={[tap, { marginTop: -28 }]}>
        <View className="items-center justify-center rounded-chip border-4 border-background bg-primary" style={{ width: 64, height: 64 }}>
          <Icon name={centre.icon} size={30} color={color.onPrimary} />
        </View>
        <AppText variant="caption" weight="medium" tone="primary" numberOfLines={1} className="mt-1 text-center">
          {centre.label}
        </AppText>
      </PressScale>
      <Tab item={items[2]} />
      <Tab item={items[3]} />
    </View>
  );
}
