import { View } from 'react-native';
import { color } from '@anvaddya/tokens';
import { AppText } from './AppText';
import { BigButton } from './BigButton';
import { Icon, type IconName } from './Icon';

export interface EmptyStateProps {
  icon: IconName;
  title: string;
  body?: string;
  action?: { label: string; icon: IconName; onPress: () => void };
  testID?: string;
}

/** Friendly "nothing here yet" with one next step. */
export function EmptyState({ icon, title, body, action, testID }: EmptyStateProps) {
  return (
    <View testID={testID} className="items-center gap-3 px-6 py-8">
      <View className="h-20 w-20 items-center justify-center rounded-pill bg-primary-soft">
        <Icon name={icon} size={44} color={color.primary} />
      </View>
      <AppText variant="title" weight="bold" className="text-center">
        {title}
      </AppText>
      {body ? (
        <AppText tone="muted" className="text-center">
          {body}
        </AppText>
      ) : null}
      {action ? (
        <View className="self-stretch pt-2">
          <BigButton label={action.label} icon={action.icon} onPress={action.onPress} variant="secondary" />
        </View>
      ) : null}
    </View>
  );
}
