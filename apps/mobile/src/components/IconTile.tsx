import { Pressable, View } from 'react-native';
import { color } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { tap } from './tap';

export interface IconTileProps {
  icon: IconName;
  label: string;
  /** Optional value on the right (profile rows), e.g. "Hindi". */
  value?: string;
  /** Optional line under the label (Seva cards). */
  description?: string;
  onPress?: () => void;
  /** Card only: a link-style line at the bottom, e.g. "Explore →". */
  cta?: string;
  /** `row` for lists (profile, menu), `card` for grids (Seva). */
  layout?: 'row' | 'card';
  testID?: string;
}

/** 56 dp pale icon tile + word (UX 1.1 §3.3), as a list row or a grid card. */
export function IconTile({ icon, label, value, description, cta, onPress, layout = 'row', testID }: IconTileProps) {
  const tile = (
    <View className="items-center justify-center rounded-tile bg-primary-soft" style={{ width: 56, height: 56 }}>
      <Icon name={icon} size={28} color={color.primary} />
    </View>
  );
  const a11y = [label, value, description].filter(Boolean).join(', ');
  if (layout === 'card') {
    return (
      <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={tap} className="flex-1 gap-2 rounded-card border border-border bg-surface p-4 active:bg-primary-soft">
        {tile}
        <AppText weight="bold">{label}</AppText>
        {description ? (
          <AppText variant="caption" tone="muted">
            {description}
          </AppText>
        ) : null}
        {cta ? (
          <AppText weight="bold" tone="primary">
            {cta}
          </AppText>
        ) : null}
      </Pressable>
    );
  }
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={tap} className="flex-row items-center gap-3 rounded-card bg-surface p-2 active:bg-primary-soft">
      {tile}
      <AppText weight="medium" className="flex-1">
        {label}
      </AppText>
      {value ? (
        <AppText variant="label" tone="muted">
          {value}
        </AppText>
      ) : null}
      {onPress ? <Icon name="chevron-right" size={24} color={color.inkMuted} /> : null}
    </Pressable>
  );
}
