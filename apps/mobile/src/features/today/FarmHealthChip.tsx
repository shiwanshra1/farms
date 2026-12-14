import { View } from 'react-native';
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText, Icon } from '@/components';

/** "Farm health" chip under the weather: words + icon + colour (never colour alone). */
export function FarmHealthChip({ risk, alert }: { risk: boolean; alert: boolean }) {
  const { t } = useT();
  const bad = risk || alert;
  return (
    <View testID={risk ? 'today-risk' : 'today-health'} accessible accessibilityLabel={`${t('today.healthTitle')}: ${risk ? t('today.riskBadge') : alert ? t('today.healthWatch') : t('today.healthGood')}`} className={`min-h-11 flex-row items-center gap-2 self-start rounded-chip px-4 ${bad ? 'bg-warning-soft' : 'bg-success-soft'}`}>
      <Icon name={bad ? 'alert-circle' : 'check-circle'} size={20} color={bad ? color.warning : color.success} />
      <AppText weight="bold" style={{ color: bad ? color.warning : color.success }}>
        {`${t('today.healthTitle')}: `}
      </AppText>
      <AppText weight="medium" style={{ color: bad ? color.warning : color.success }}>
        {risk ? t('today.riskBadge') : alert ? t('today.healthWatch') : t('today.healthGood')}
      </AppText>
    </View>
  );
}
