import { View } from 'react-native';
import { color } from '@anvaddya/tokens';
import { useT } from '@/i18n/context';
import { AppText } from './AppText';
import { Icon } from './Icon';

export interface TimelineStep {
  key: string;
  label: string;
  /** Optional when-text, e.g. "12 Dec, 10:30". */
  when?: string;
}

/**
 * Vertical status steps for requests (PRD §5.2: the farmer always sees a clear status).
 * Each step has an icon and a word for its state, so colour is never the only signal.
 */
export function StatusTimeline({ steps, current, testID }: { steps: TimelineStep[]; current: number; testID?: string }) {
  const { t } = useT();
  return (
    <View testID={testID} className="gap-0">
      {steps.map((step, i) => {
        const state = i < current ? 'done' : i === current ? 'now' : 'next';
        const last = i === steps.length - 1;
        return (
          <View key={step.key} className="flex-row gap-3" accessible accessibilityLabel={`${step.label}: ${t(`ui.status${state === 'done' ? 'Done' : state === 'now' ? 'Now' : 'Next'}`)}`}>
            <View className="items-center">
              <Icon
                name={state === 'done' ? 'check-circle' : state === 'now' ? 'progress-clock' : 'circle-outline'}
                size={28}
                color={state === 'next' ? color.inkSubtle : state === 'now' ? color.todo : color.success}
              />
              {!last && <View className={`w-0.5 flex-1 ${i < current ? 'bg-success' : 'bg-border'}`} style={{ minHeight: 24 }} />}
            </View>
            <View className="flex-1 pb-4">
              <AppText weight={state === 'now' ? 'bold' : 'regular'} tone={state === 'next' ? 'muted' : 'ink'}>
                {step.label}
              </AppText>
              <AppText variant="caption" tone="muted">
                {[t(`ui.status${state === 'done' ? 'Done' : state === 'now' ? 'Now' : 'Next'}`), step.when].filter(Boolean).join(' · ')}
              </AppText>
            </View>
          </View>
        );
      })}
    </View>
  );
}
