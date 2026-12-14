import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Modal, Pressable, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, feel, springs } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText } from '../AppText';

/**
 * Bottom sheet: slides up, follows the finger down, and closes when dragged past 30% of its height
 * or flicked; otherwise springs back. Tapping the dim area or Android back closes it.
 */
export function Sheet({ open, onClose, title, children, testID }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; testID?: string }) {
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const [mounted, setMounted] = useState(open);
  const [h, setH] = useState(600);
  const y = useSharedValue(800);
  useEffect(() => {
    if (open) {
      setMounted(true);
      y.value = withSpring(0, springs.sheet);
    } else if (mounted) {
      y.value = withTiming(h + 40, { duration: 200 }, () => scheduleOnRN(setMounted, false));
    }
  }, [open, h, mounted, y]);
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [open, onClose]);
  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate((e) => {
      // Down follows the finger; up resists (a sheet doesn't grow).
      y.value = e.translationY > 0 ? e.translationY : e.translationY * 0.15;
    })
    .onEnd((e) => {
      if (y.value > h * feel.sheetDismiss || e.velocityY > feel.flickVelocity) scheduleOnRN(onClose);
      else y.value = withSpring(0, springs.sheet);
    });
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const dim = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, h], [0.45, 0]) }));
  if (!mounted) return null;
  return (
    <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[{ position: 'absolute', inset: 0, backgroundColor: color.ink }, dim]}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('nav.close')} onPress={onClose} style={{ flex: 1 }} />
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View
            testID={testID}
            onLayout={(e) => setH(e.nativeEvent.layout.height)}
            style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 16, borderCurve: 'continuous' }, sheet]}
            className="rounded-t-[28px] bg-surface px-5 pt-3"
          >
            <View className="mb-3 items-center">
              <View className="h-1.5 w-10 rounded-chip bg-border" />
            </View>
            {title ? (
              <AppText variant="title" weight="bold" className="mb-3" accessibilityRole="header">
                {title}
              </AppText>
            ) : null}
            {children}
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}
