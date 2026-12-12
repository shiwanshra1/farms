import { Pressable, Switch, View } from 'react-native';
import { color } from '@anvaddya/tokens';
import { useT } from '@/i18n/context';
import { AppText } from './AppText';
import { Badge } from './Badge';
import { BigButton } from './BigButton';
import { Card } from './Card';
import { Icon, type IconName } from './Icon';
import { tap } from './tap';

export interface ComingSoonProps {
  icon: IconName;
  name: string;
  description: string;
  notify: boolean;
  /** Saved as users/{uid}.notifyMe[] by the screen that uses this (PRD §4A). */
  onNotifyChange: (on: boolean) => void;
  /** e.g. "Talk to an expert" (F41) or "Request a call-back" (F42). */
  action?: { label: string; icon: IconName; onPress: () => void };
  testID?: string;
}

/** The one shared Coming soon pattern (F41/F42): name, one line, Notify me, optional call-back. */
export function ComingSoon({ icon, name, description, notify, onNotifyChange, action, testID }: ComingSoonProps) {
  const { t } = useT();
  return (
    <Card title={name} speak={`${name}. ${t('ui.comingSoon')}. ${description}`} testID={testID}>
      <View className="items-center gap-3 py-2">
        <View className="h-24 w-24 items-center justify-center rounded-pill bg-primary-soft">
          <Icon name={icon} size={52} color={color.primary} />
        </View>
        <Badge label={t('ui.comingSoon')} tone="soon" center />
        <AppText tone="muted" className="text-center">
          {description}
        </AppText>
      </View>
      <Pressable
        testID={testID ? `${testID}-notify` : undefined}
        onPress={() => onNotifyChange(!notify)}
        accessibilityRole="switch"
        accessibilityLabel={t('ui.notifyMe')}
        accessibilityHint={t('ui.notifyMeHint')}
        accessibilityState={{ checked: notify }}
        style={tap}
        className="flex-row items-center gap-3 rounded-lg bg-surface-muted px-4"
      >
        <Icon name={notify ? 'bell-ring' : 'bell-outline'} size={24} color={color.primary} />
        <AppText weight="medium" className="flex-1">
          {t('ui.notifyMe')}
        </AppText>
        <Switch
          value={notify}
          onValueChange={onNotifyChange}
          trackColor={{ true: color.primary, false: color.borderStrong }}
          thumbColor={color.surface}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      </Pressable>
      {action ? <BigButton label={action.label} icon={action.icon} onPress={action.onPress} variant="secondary" /> : null}
    </Card>
  );
}
