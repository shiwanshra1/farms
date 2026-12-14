import { Pressable, View } from 'react-native';
import { BounceSwitch } from './motion/BounceSwitch';
import { haptic } from '@/lib/haptics';
import { color } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { tap } from './tap';

export interface SwitchRowProps {
  icon: IconName;
  label: string;
  value: boolean;
  onChange?: (on: boolean) => void;
  /** Small text under the label, e.g. "Optional" or "Needed". */
  note?: string;
  hint?: string;
  /** Shown on but cannot be switched off (the core purpose). */
  locked?: boolean;
  testID?: string;
}

/** A whole-row switch: icon, words, and the switch; the row is the tap target. */
export function SwitchRow({ icon, label, value, onChange, note, hint, locked, testID }: SwitchRowProps) {
  return (
    <Pressable
      testID={testID}
      onPress={
        locked
          ? undefined
          : () => {
              haptic('tick');
              onChange?.(!value);
            }
      }
      disabled={locked}
      accessibilityRole="switch"
      accessibilityLabel={note ? `${label}, ${note}` : label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled: !!locked }}
      style={tap}
      className="flex-row items-center gap-3 rounded-tile bg-surface-muted px-4 py-2"
    >
      <Icon name={locked ? 'lock-check' : icon} size={24} color={color.primary} />
      <View className="flex-1">
        <AppText weight="medium">{label}</AppText>
        {note ? (
          <AppText variant="caption" tone="muted">
            {note}
          </AppText>
        ) : null}
      </View>
      {/* The switch slides with a small bounce; the whole row is the control. */}
      <BounceSwitch value={value} disabled={locked} />
    </Pressable>
  );
}
