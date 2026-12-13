import { useSettings } from '@/features/settings/settings';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { tapTarget } from '@/theme';
import { AppText } from './AppText';
import { SpeakerButton } from './SpeakerButton';

export interface CardProps {
  title?: string;
  /** What the speaker reads. Every card has one (PRD §5.3); defaults to the title. */
  speak?: string;
  children?: ReactNode;
  testID?: string;
}

/** Rounded surface with one idea on it and a speaker in the corner. */
export function Card({ title, speak, children, testID }: CardProps) {
  // "Voice read-out" off in App settings hides the speakers.
  const { settings } = useSettings();
  const spoken = settings.voice ? (speak ?? title) : undefined;
  return (
    <View
      testID={testID}
      className="gap-3 rounded-card border border-border bg-surface p-4 shadow-card"
    >
      {(title || spoken) && (
        <View className="flex-row items-start gap-3">
          <View className="flex-1 justify-center" style={{ minHeight: tapTarget }}>
            {title ? (
              <AppText variant="title" weight="bold">
                {title}
              </AppText>
            ) : null}
          </View>
          {spoken ? (
            <SpeakerButton text={spoken} testID={testID ? `${testID}-speak` : undefined} />
          ) : null}
        </View>
      )}
      {children}
    </View>
  );
}
