import { Fragment } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText, Icon, PressScale } from '@/components';
import { MENU, MENU_GROUPS } from './menu';

/**
 * The shared list of the hamburger menu and the More tab, grouped like a phone's Settings: a short
 * heading, then one rounded card whose rows are split by hairlines (fewer boxes, less clutter).
 */
export function MenuList({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useT();
  return (
    <View className="gap-5">
      {MENU_GROUPS.map((g) => {
        const rows = MENU.filter((m) => m.group === g);
        return (
          <View key={g} className="gap-2" testID={`menu-group-${g}`}>
            <AppText variant="caption" weight="bold" tone="muted" className="px-1" accessibilityRole="header">
              {t(`nav.group_${g}`).toUpperCase()}
            </AppText>
            <View className="overflow-hidden rounded-card border border-border bg-surface" style={{ borderCurve: 'continuous' }}>
              {rows.map((m, i) => (
                <Fragment key={m.key}>
                  {i ? <View className="ml-16 h-px bg-border" /> : null}
                  <PressScale
                    testID={`menu-${m.key}`}
                    scale={0.98}
                    accessibilityRole="button"
                    accessibilityLabel={t(`nav.${m.key}`)}
                    onPress={() => {
                      onNavigate?.();
                      router.push(m.href);
                    }}
                    className="min-h-14 flex-row items-center gap-3 px-3 py-2"
                  >
                    <View className="h-10 w-10 items-center justify-center rounded-tile bg-primary-soft">
                      <Icon name={m.icon} size={22} color={color.primary} />
                    </View>
                    <AppText weight="medium" className="flex-1">
                      {t(`nav.${m.key}`)}
                    </AppText>
                    <Icon name="chevron-right" size={22} color={color.inkSubtle} />
                  </PressScale>
                </Fragment>
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}
