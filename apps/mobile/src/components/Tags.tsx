import { Pressable, View } from 'react-native';
import { AppText } from './AppText';
import { tap } from './tap';

/** Two-digit section number, e.g. "01" (UX 1.1 §3.1). */
export function NumberTag({ n, testID }: { n: number; testID?: string }) {
  return (
    <AppText testID={testID} variant="caption" weight="medium" tone="muted" style={{ letterSpacing: 1 }}>
      {String(n).padStart(2, '0')}
    </AppText>
  );
}

/** Tiny uppercase grey tag for card corners, e.g. "WHEAT · DAY 42". */
export function CornerTag({ text, testID }: { text: string; testID?: string }) {
  return (
    <AppText testID={testID} variant="caption" weight="medium" tone="muted" style={{ letterSpacing: 1, fontSize: 12 }}>
      {text.toUpperCase()}
    </AppText>
  );
}

/** "Explore →" text link with a full-size touch target. */
export function ExploreLink({ label, onPress, testID }: { label: string; onPress?: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="link" accessibilityLabel={label} style={tap} className="justify-center self-start">
      <AppText weight="bold" tone="primary">
        {label} →
      </AppText>
    </Pressable>
  );
}

/** "01 / 05" counter for the crop carousel. `index` starts at 0. */
export function Counter({ index, count, label, testID }: { index: number; count: number; label: string; testID?: string }) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <View testID={testID} accessible accessibilityLabel={label} className="rounded-chip bg-surface px-3 py-1">
      <AppText variant="caption" weight="bold">
        {pad(index + 1)} / {pad(count)}
      </AppText>
    </View>
  );
}

/** Pager dots; the current one is a longer pill, so it never depends on colour alone. */
export function PagerDots({ index, count, testID }: { index: number; count: number; testID?: string }) {
  return (
    <View testID={testID} className="flex-row items-center justify-center gap-2" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} testID={testID ? `${testID}-${i}${i === index ? '-on' : ''}` : undefined} className={i === index ? 'h-2 w-6 rounded-chip bg-primary' : 'h-2 w-2 rounded-chip bg-border'} />
      ))}
    </View>
  );
}
