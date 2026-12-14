import { useState, type ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { color, feel, springs } from '@/theme';
import { haptic } from '@/lib/haptics';
import { Icon } from '../Icon';

/**
 * A scroll view with "hold to refresh": at the top, pulling down moves the list only 35% of the
 * finger's travel (the resistance makes it feel physical). Past the trigger a tick confirms; letting
 * go refreshes and the list springs back once done.
 */
export function PullRefresh({ children, onRefresh, contentContainerStyle, className, testID }: { children: ReactNode; onRefresh: () => Promise<unknown> | void; contentContainerStyle?: object; className?: string; testID?: string }) {
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollY = useSharedValue(0);
  const pull = useSharedValue(0);
  const armed = useSharedValue(false);
  const [busy, setBusy] = useState(false);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const run = async () => {
    setBusy(true);
    try {
      await onRefresh();
    } finally {
      setBusy(false);
      pull.value = withSpring(0, springs.sheet);
    }
  };
  const tickArmed = () => haptic('tick');
  const pan = Gesture.Pan()
    .activeOffsetY([-1000, 6])
    .failOffsetX([-20, 20])
    .onUpdate((e) => {
      if (scrollY.value > 0 || e.translationY <= 0) return;
      pull.value = e.translationY * feel.pullResistance;
      const now = pull.value >= feel.pullTrigger;
      if (now && !armed.value) scheduleOnRN(tickArmed);
      armed.value = now;
    })
    .onEnd(() => {
      if (armed.value) {
        armed.value = false;
        pull.value = withSpring(feel.pullTrigger * 0.75, springs.sheet);
        scheduleOnRN(run);
      } else pull.value = withSpring(0, springs.sheet);
    });
  const native = Gesture.Native();
  const content = useAnimatedStyle(() => ({ transform: [{ translateY: pull.value }] }));
  const spinner = useAnimatedStyle(() => ({
    opacity: interpolate(pull.value, [0, feel.pullTrigger * 0.6], [0, 1]),
    transform: [{ rotate: `${interpolate(pull.value, [0, feel.pullTrigger], [0, 270])}deg` }],
  }));
  return (
    <View className="flex-1">
      <Animated.View style={[{ position: 'absolute', top: 18, left: 0, right: 0, alignItems: 'center' }, spinner]} pointerEvents="none">
        {busy ? <ActivityIndicator color={color.primary} /> : <Icon name="arrow-down" size={22} color={color.primary} />}
      </Animated.View>
      <GestureDetector gesture={Gesture.Simultaneous(pan, native)}>
        <Animated.ScrollView ref={scrollRef} testID={testID} onScroll={onScroll} scrollEventThrottle={16} overScrollMode="never" className={className} contentContainerStyle={contentContainerStyle}>
          <Animated.View style={content}>{children}</Animated.View>
        </Animated.ScrollView>
      </GestureDetector>
    </View>
  );
}
