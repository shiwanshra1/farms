import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withSpring, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { color, springs } from '@/theme';
import { haptic } from '@/lib/haptics';
import { AppText } from '../AppText';
import { Icon, type IconName } from '../Icon';
import { PressScale } from './PressScale';

export interface FabAction {
  key: string;
  icon: IconName;
  label: string;
  onPress: () => void;
}

/** A plus button that opens up to 3 actions; the plus turns into a cross. */
export function FabMenu({ actions, label, closeLabel, testID }: { actions: FabAction[]; label: string; closeLabel: string; testID?: string }) {
  const [open, setOpen] = useState(false);
  const r = useSharedValue(0);
  const plus = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value * 45}deg` }] }));
  const toggle = (next: boolean) => {
    haptic('tick');
    setOpen(next);
    r.value = withSpring(next ? 1 : 0, springs.bounce);
  };
  return (
    <>
      {open ? (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(16,24,40,0.25)' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} style={{ flex: 1 }} onPress={() => toggle(false)} />
        </Animated.View>
      ) : null}
      <View style={{ position: 'absolute', right: 20, bottom: 24 }} className="items-end gap-3" pointerEvents="box-none">
        {open
          ? actions.slice(0, 3).map((a, i) => (
              <Animated.View key={a.key} entering={ZoomIn.delay((actions.length - 1 - i) * 40).springify().damping(14)} exiting={ZoomOut.duration(120)}>
                <PressScale
                  accessibilityRole="button"
                  accessibilityLabel={a.label}
                  onPress={() => {
                    toggle(false);
                    a.onPress();
                  }}
                  style={{ minHeight: 56, elevation: 4 }}
                  className="flex-row items-center gap-3 rounded-chip bg-surface px-5"
                >
                  <Icon name={a.icon} size={22} color={color.primary} />
                  <AppText weight="bold">{a.label}</AppText>
                </PressScale>
              </Animated.View>
            ))
          : null}
        <PressScale
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={open ? closeLabel : label}
          accessibilityState={{ expanded: open }}
          onPress={() => toggle(!open)}
          style={{ width: 60, height: 60, elevation: 6 }}
          className="items-center justify-center rounded-chip bg-primary"
        >
          <Animated.View style={plus}>
            <Icon name="plus" size={30} color={color.onPrimary} />
          </Animated.View>
        </PressScale>
      </View>
    </>
  );
}
