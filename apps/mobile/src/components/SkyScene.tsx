import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Rect, Stop } from 'react-native-svg';
import { pastel, skyColors } from '@/theme';
import { useReduceMotion } from './useReduceMotion';

export type SkyState = keyof typeof skyColors;

/** Loops a 0→1 value (native driver), or holds it at `still` when motion is reduced. */
function useLoop(ms: number, on: boolean, still = 0.5) {
  const v = useRef(new Animated.Value(still)).current;
  useEffect(() => {
    if (!on) {
      v.setValue(still);
      return;
    }
    v.setValue(0);
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }));
    a.start();
    return () => a.stop();
  }, [v, ms, on, still]);
  return v;
}

const Cloud = ({ w, tint }: { w: number; tint: string }) => (
  <Svg width={w} height={w * 0.45}>
    <Ellipse cx={w * 0.35} cy={w * 0.28} rx={w * 0.28} ry={w * 0.15} fill={tint} />
    <Ellipse cx={w * 0.6} cy={w * 0.22} rx={w * 0.25} ry={w * 0.2} fill={tint} />
    <Ellipse cx={w * 0.5} cy={w * 0.32} rx={w * 0.42} ry={w * 0.12} fill={tint} />
  </Svg>
);

/**
 * Pastel sky behind the plant (UX 1.1 §3.4): sunny (sun glow pulse), cloudy (clouds drift),
 * rain (streaks), storm (dark clouds + rain), night (moon + stars). Still frames with Reduce motion.
 */
export function SkyScene({ sky, height = 260, children, testID }: { sky: SkyState; height?: number; children?: ReactNode; testID?: string }) {
  const reduce = useReduceMotion();
  const moving = !reduce;
  const pulse = useLoop(3000, moving && sky === 'sunny');
  const drift = useLoop(24_000, moving && (sky === 'cloudy' || sky === 'storm' || sky === 'rain'));
  const fall = useLoop(900, moving && (sky === 'rain' || sky === 'storm'), 0.3);
  const twinkle = useLoop(4000, moving && sky === 'night');
  const [top, bottom] = skyColors[sky];
  const cloudTint = sky === 'storm' ? pastel.storm : pastel.cloud;
  return (
    <View testID={testID} style={{ height, overflow: 'hidden' }}>
      {/* Only the drawing is hidden from screen readers; chips and tags placed on the sky are read. */}
      <View
        testID={testID ? `${testID}-${moving ? 'moving' : 'still'}` : undefined}
        style={{ position: 'absolute', inset: 0 }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={top} />
              <Stop offset="1" stopColor={bottom} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#sky)" />
          {sky === 'night' ? (
            <>
              <Circle cx="78%" cy="22%" r={22} fill={pastel.star} />
              <Circle cx="74%" cy="19%" r={18} fill={pastel.night} />
            </>
          ) : null}
        </Svg>
        {sky === 'sunny' ? (
          <Animated.View
            style={{
              position: 'absolute',
              top: 18,
              right: 28,
              opacity: pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.75, 1, 0.75] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.95, 1.05, 0.95] }) }],
            }}
          >
            <Svg width={96} height={96}>
              <Circle cx={48} cy={48} r={46} fill={pastel.sunGlow} opacity={0.35} />
              <Circle cx={48} cy={48} r={28} fill={pastel.sunGlow} />
            </Svg>
          </Animated.View>
        ) : null}
        {sky === 'night'
          ? [
              [0.12, 0.15],
              [0.3, 0.3],
              [0.5, 0.12],
              [0.88, 0.4],
              [0.2, 0.45],
            ].map(([x, y], i) => (
              <Animated.View key={i} style={{ position: 'absolute', left: `${x! * 100}%`, top: `${y! * 100}%`, opacity: twinkle.interpolate({ inputRange: [0, 0.5, 1], outputRange: i % 2 ? [0.4, 1, 0.4] : [1, 0.4, 1] }) }}>
                <Svg width={6} height={6}>
                  <Circle cx={3} cy={3} r={2} fill={pastel.star} />
                </Svg>
              </Animated.View>
            ))
          : null}
        {sky !== 'sunny' && sky !== 'night' ? (
          <Animated.View style={{ position: 'absolute', top: 14, left: 0, right: 0, flexDirection: 'row', gap: 40, transform: [{ translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [-40, 40] }) }] }}>
            <Cloud w={120} tint={cloudTint} />
            <Cloud w={90} tint={cloudTint} />
            <Cloud w={110} tint={cloudTint} />
          </Animated.View>
        ) : null}
        {sky === 'rain' || sky === 'storm' ? (
          <Animated.View style={{ position: 'absolute', inset: 0, transform: [{ translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [-30, 30] }) }] }}>
            <Svg width="100%" height="100%">
              {Array.from({ length: 18 }, (_, i) => (
                <Rect key={i} x={`${(i * 37) % 100}%`} y={`${(i * 53) % 90}%`} width={2} height={14} rx={1} fill={pastel.rainStreak} opacity={0.8} />
              ))}
            </Svg>
          </Animated.View>
        ) : null}
      </View>
      {children}
    </View>
  );
}
