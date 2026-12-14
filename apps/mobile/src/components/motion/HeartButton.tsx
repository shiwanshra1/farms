import { useState } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { color, springs } from '@/theme';
import { haptic } from '@/lib/haptics';
import { Icon } from '../Icon';
import { tap } from '../tap';
import { PressScale } from './PressScale';

/** Save / favourite: the heart pops with a little buzz. */
export function HeartButton({ on, onChange, label, testID }: { on: boolean; onChange: (on: boolean) => void; label: string; testID?: string }) {
  const s = useSharedValue(1);
  const [burst, setBurst] = useState(0);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <PressScale
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={() => {
        const next = !on;
        if (next) {
          haptic('tap');
          setBurst((b) => b + 1);
          s.value = withSequence(withTiming(0.7, { duration: 70 }), withSpring(1.25, springs.bounce), withSpring(1, springs.bounce));
        } else s.value = withSequence(withTiming(0.85, { duration: 70 }), withSpring(1, springs.press));
        onChange(next);
      }}
      style={tap}
      className="items-center justify-center"
    >
      <Animated.View key={burst} style={style}>
        <Icon name={on ? 'heart' : 'heart-outline'} size={26} color={on ? color.dangerFill : color.inkMuted} />
      </Animated.View>
    </PressScale>
  );
}
