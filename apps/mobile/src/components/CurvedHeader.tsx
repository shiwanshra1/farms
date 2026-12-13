import { Pressable, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { tap } from './tap';

function HeaderButton({ icon, label, onPress, badge, testID }: { icon: IconName; label: string; onPress?: () => void; badge?: number; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={tap} className="items-center justify-center rounded-chip active:bg-surface">
      <Icon name={icon} size={28} color={color.ink} />
      {badge ? (
        <View testID={testID ? `${testID}-badge` : undefined} className="absolute right-1 top-1 min-w-5 items-center rounded-chip bg-danger px-1">
          <AppText variant="caption" weight="bold" tone="inverse" style={{ fontSize: 11, lineHeight: 16 }}>
            {badge > 9 ? '9+' : badge}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * Curved top header (UX 1.1 §3.3): menu · greeting + place · voice · bell with unread badge.
 * Pale blue → mint gradient with a curved bottom edge.
 */
export function CurvedHeader({
  greeting,
  place,
  unread = 0,
  onMenu,
  onBell,
  onVoice,
  testID = 'header',
}: {
  greeting: string;
  place?: string;
  unread?: number;
  onMenu?: () => void;
  onBell?: () => void;
  onVoice?: () => void;
  testID?: string;
}) {
  const { t } = useT();
  return (
    <View testID={testID}>
      <View style={{ position: 'absolute', inset: 0 }}>
        <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id="hdr" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color.primarySoft} />
              <Stop offset="1" stopColor={color.background} />
            </LinearGradient>
          </Defs>
          <Rect width="100" height="100" fill={color.background} />
          <Path d="M0,0 H100 V82 Q50,104 0,82 Z" fill="url(#hdr)" />
        </Svg>
      </View>
      <View className="flex-row items-center gap-1 px-2 pb-6 pt-2">
        <HeaderButton icon="menu" label={t('ui.menu')} onPress={onMenu} testID={`${testID}-menu`} />
        <View className="flex-1 px-1">
          <AppText testID={`${testID}-greeting`} variant="title" weight="bold" numberOfLines={1}>
            {greeting}
          </AppText>
          {place ? (
            <View className="flex-row items-center gap-1">
              <Icon name="map-marker-outline" size={16} color={color.primary} />
              <AppText testID={`${testID}-place`} variant="caption" tone="muted" numberOfLines={1}>
                {place}
              </AppText>
            </View>
          ) : null}
        </View>
        {onVoice ? <HeaderButton icon="microphone-outline" label={t('ui.voice')} onPress={onVoice} testID={`${testID}-voice`} /> : null}
        <HeaderButton icon="bell-outline" label={unread ? t('ui.alertsUnread', { count: unread }) : t('ui.alerts')} onPress={onBell} badge={unread} testID={`${testID}-bell`} />
      </View>
    </View>
  );
}
