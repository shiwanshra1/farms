import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText, Icon, IconWord, PressScale, Sheet } from '@/components';
import { SOON, soonGrouped, type SoonKey, type SoonPlace } from '@/features/me/soon';

/**
 * Coming soon, uncluttered: one quiet row ("Coming soon · 7") that opens a swipe-down sheet with the
 * features grouped under short headings. `chip` is the small pill for inline use (Mandi).
 * Nothing is removed: every later-phase entry still opens its /soon/<key> screen.
 */
export function SoonRow({ place, title, look = 'row' }: { place: SoonPlace | readonly SoonPlace[] | 'all'; title?: string; look?: 'row' | 'chip' }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const groups = soonGrouped(place === 'all' ? 'all' : typeof place === 'string' ? [place] : place);
  const count = groups.reduce((n, g) => n + g.keys.length, 0);
  if (!count) return null;
  const id = place === 'all' ? 'all' : typeof place === 'string' ? place : place.join('-');
  const label = title ?? t('ui.comingSoon');
  const go = (k: SoonKey) => {
    setOpen(false);
    router.push({ pathname: '/soon/[key]', params: { key: k } });
  };
  return (
    <>
      {look === 'chip' ? (
        <PressScale testID={`soon-row-${id}`} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={t('ui.soonOpen', { label, count })} className="min-h-14 flex-row items-center gap-2 self-start rounded-chip border border-border bg-surface px-4">
          <Icon name="rocket-launch-outline" size={20} color={color.primary} />
          <AppText weight="bold" tone="primary">{label}</AppText>
          <AppText tone="muted">{`· ${t('ui.soonShort')}`}</AppText>
        </PressScale>
      ) : (
        <PressScale testID={`soon-row-${id}`} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={t('ui.soonOpen', { label, count })} className="min-h-16 flex-row items-center gap-3 rounded-card border border-border bg-surface px-4 py-3" style={{ borderCurve: 'continuous' }}>
          <View className="h-11 w-11 items-center justify-center rounded-tile bg-primary-soft">
            <Icon name="rocket-launch-outline" size={24} color={color.primary} />
          </View>
          <View className="flex-1">
            <AppText weight="bold">{label}</AppText>
            <AppText variant="caption" tone="muted" tabular>{t('ui.soonCount', { count })}</AppText>
          </View>
          <Icon name="chevron-right" size={24} color={color.inkSubtle} />
        </PressScale>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title={label} testID={`soon-sheet-${id}`}>
        <View className="gap-5">
          {groups.map(({ group, keys }) => (
            <View key={group} className="gap-2">
              <AppText variant="caption" weight="bold" tone="muted">{t(`ui.soonGroup_${group}`).toUpperCase()}</AppText>
              <View className="flex-row flex-wrap gap-3">
                {keys.map((k) => (
                  <IconWord key={k} testID={`soon-tile-${k}`} icon={SOON[k].icon} word={t(`soon.${k}.name`)} note={t('ui.comingSoon')} onPress={() => go(k)} />
                ))}
              </View>
            </View>
          ))}
        </View>
      </Sheet>
    </>
  );
}
