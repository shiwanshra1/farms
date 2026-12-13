import { View } from 'react-native';
import { fallbackChain } from '@anvaddya/i18n';
import type { ScheduledTask } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card } from '@/components';
import { localName } from '@/features/farm/farm';

/** One care task: due, organic option first, quantity, how-to, and I did it / Done. */
export function TaskCard({
  item,
  today,
  saving,
  failed,
  onDone,
  onHelp,
  idPrefix = 'task',
}: {
  item: ScheduledTask;
  today: string;
  saving: boolean;
  failed: boolean;
  onDone: () => void;
  /** Today's task row adds Book help (PRD F10). */
  onHelp?: () => void;
  /** Test id prefix, so Today can show the same task id for two crops. */
  idPrefix?: string;
}) {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { task } = item;
  const title = localName(task.title, chain);
  const howTo = localName(task.howTo, chain);
  const organic = task.organicOption ? localName(task.organicOption, chain) : null;
  const quantity = task.quantity ? localName(task.quantity, chain) : null;
  const when = item.due === today ? t('crop.dueToday') : item.due < today ? t('crop.overdue', { date: item.due }) : t('crop.due', { date: item.due });
  const id = `${idPrefix}-${task.id}`;
  return (
    <Card testID={id} title={title} speak={[title, when, organic ? `${t('crop.organic')}: ${organic}` : '', quantity ?? '', howTo].filter(Boolean).join('. ')}>
      <Badge testID={`${id}-due`} tone={item.done ? 'success' : item.due < today ? 'danger' : 'todo'} icon={item.done ? 'check-circle' : 'calendar'} label={item.done ? t('crop.done') : when} />
      {item.shiftedForRain ? <AppText tone="muted">{t('crop.rainShift')}</AppText> : null}
      {organic ? (
        <View>
          <AppText variant="caption" tone="muted">
            {t('crop.organic')}
          </AppText>
          <AppText testID={`${id}-organic`}>{organic}</AppText>
        </View>
      ) : null}
      {quantity ? (
        <View>
          <AppText variant="caption" tone="muted">
            {t('crop.quantity')}
          </AppText>
          <AppText>{quantity}</AppText>
        </View>
      ) : null}
      <AppText tone="muted">{howTo}</AppText>
      {failed ? <AppText tone="danger">{t('crop.doneFailed')}</AppText> : null}
      {item.done ? null : <BigButton testID={`${id}-done`} label={t('crop.didIt')} icon="check" loading={saving} disabled={saving} onPress={onDone} />}
      {onHelp && !item.done ? <BigButton testID={`${id}-help`} label={t('today.bookHelp')} icon="account-hard-hat" variant="secondary" onPress={onHelp} /> : null}
    </Card>
  );
}
