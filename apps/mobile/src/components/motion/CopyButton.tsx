import { useEffect, useRef, useState } from 'react';
import { Clipboard } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { color, feel } from '@/theme';
import { haptic } from '@/lib/haptics';
import { AppText } from '../AppText';
import { Icon } from '../Icon';
import { tap } from '../tap';
import { PressScale } from './PressScale';

/** Copies text; says "Copied" for a second, then goes back. */
export function CopyButton({ text, label, copiedLabel, testID }: { text: string; label: string; copiedLabel: string; testID?: string }) {
  const [copied, setCopied] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (t.current) clearTimeout(t.current);
  }, []);
  return (
    <PressScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={copied ? copiedLabel : label}
      onPress={() => {
        Clipboard.setString(text);
        haptic('tap');
        setCopied(true);
        if (t.current) clearTimeout(t.current);
        t.current = setTimeout(() => setCopied(false), feel.copiedMs);
      }}
      style={tap}
      className="flex-row items-center justify-center gap-2 rounded-chip bg-primary-soft px-4"
    >
      <Animated.View key={copied ? 'y' : 'n'} entering={FadeIn.duration(120)} exiting={FadeOut.duration(120)} className="flex-row items-center gap-2">
        <Icon name={copied ? 'check' : 'content-copy'} size={20} color={copied ? color.success : color.primary} />
        <AppText weight="bold" tone={copied ? 'success' : 'primary'}>
          {copied ? copiedLabel : label}
        </AppText>
      </Animated.View>
    </PressScale>
  );
}
