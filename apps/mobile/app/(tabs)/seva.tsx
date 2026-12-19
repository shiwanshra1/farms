import { useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BOOKING_SERVICES, type BookingService, type ServiceRequestType } from '@anvaddya/shared';

const isBookable = (t: ServiceRequestType): t is BookingService => (BOOKING_SERVICES as readonly string[]).includes(t);
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Icon, PressScale, Sheet, SpeakerButton } from '@/components';
import type { IconName } from '@/components/Icon';
import { SEVA_SECTIONS } from '@/features/requests/requests';
import { SoonRow } from '@/features/me/components/SoonRow';

/**
 * S01 Seva (UX 1.1 §5.6), uncluttered: each section is a grid of small icon + word tiles (4 across,
 * 3 on narrow phones). Tapping one opens a sheet with its line and "Request this", which opens Request
 * a service with its type preset (land types show the land fields, §5.7). No reads.
 */
export default function SevaScreen() {
  const { t } = useT();
  const { width } = useWindowDimensions();
  const cols = width < 360 ? 3 : 4;
  const [open, setOpen] = useState<{ type: ServiceRequestType; icon: IconName } | null>(null);
  const request = (type: ServiceRequestType) => {
    setOpen(null);
    router.push({ pathname: '/request', params: { type } });
  };
  // A27: the four help services book a partner directly; the team request stays as the fallback.
  const book = (type: ServiceRequestType) => {
    setOpen(null);
    router.push({ pathname: '/book/[service]', params: { service: type } });
  };
  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-background">
      <ScrollView testID="seva" contentContainerClassName="gap-5 p-4 pb-32">
        <View className="gap-1">
          <AppText variant="headline" weight="bold" accessibilityRole="header">
            {t('seva.title')}
          </AppText>
          <AppText tone="muted">{t('seva.intro')}</AppText>
        </View>
        {SEVA_SECTIONS.map((sec) => (
          <View key={sec.key} className="gap-2" testID={`seva-section-${sec.key}`}>
            <AppText variant="caption" weight="bold" tone="muted" accessibilityRole="header">
              {t(`seva.section.${sec.key}`).toUpperCase()}
            </AppText>
            <View className="flex-row flex-wrap gap-y-2" style={{ columnGap: 8 }}>
              {sec.tiles.map(({ type, icon }) => (
                <PressScale
                  key={type}
                  testID={`seva-${type}`}
                  onPress={() => setOpen({ type, icon })}
                  accessibilityRole="button"
                  accessibilityLabel={`${t(`request.types.${type}`)}. ${t(`seva.desc.${type}`)}`}
                  className="min-h-24 items-center justify-center gap-1 rounded-tile border border-border bg-surface px-1 py-2"
                  style={{ width: `${(100 - (cols - 1) * 2.4) / cols}%`, borderCurve: 'continuous' }}
                >
                  <View className="h-11 w-11 items-center justify-center rounded-chip bg-primary-soft">
                    <Icon name={icon} size={24} color={color.primary} />
                  </View>
                  <AppText variant="caption" weight="bold" className="text-center" numberOfLines={2}>
                    {t(`request.types.${type}`)}
                  </AppText>
                </PressScale>
              ))}
            </View>
          </View>
        ))}
        <PressScale testID="seva-my-requests" onPress={() => router.push('/requests')} accessibilityRole="button" accessibilityLabel={t('seva.myRequests')} className="min-h-14 flex-row items-center gap-3 rounded-tile border border-border bg-surface px-4" style={{ borderCurve: 'continuous' }}>
          <Icon name="clipboard-list-outline" size={24} color={color.primary} />
          <AppText weight="bold" className="flex-1">
            {t('seva.myRequests')}
          </AppText>
          <Icon name="chevron-right" size={22} color={color.inkSubtle} />
        </PressScale>
        <PressScale testID="seva-my-bookings" onPress={() => router.push('/bookings')} accessibilityRole="button" accessibilityLabel={t('book.mine')} className="min-h-14 flex-row items-center gap-3 rounded-tile border border-border bg-surface px-4" style={{ borderCurve: 'continuous' }}>
          <Icon name="calendar-check-outline" size={24} color={color.primary} />
          <AppText weight="bold" className="flex-1">
            {t('book.mine')}
          </AppText>
          <Icon name="chevron-right" size={22} color={color.inkSubtle} />
        </PressScale>
        <PressScale testID="seva-setup" onPress={() => router.push('/setup')} accessibilityRole="button" accessibilityLabel={t('setup.open')} className="min-h-14 flex-row items-center gap-3 rounded-tile border border-border bg-surface px-4" style={{ borderCurve: 'continuous' }}>
          <Icon name="file-document-edit-outline" size={24} color={color.primary} />
          <AppText weight="bold" className="flex-1">
            {t('setup.open')}
          </AppText>
          <Icon name="chevron-right" size={22} color={color.inkSubtle} />
        </PressScale>
        <PressScale testID="seva-land" onPress={() => router.push('/land')} accessibilityRole="button" accessibilityLabel={t('landMkt.open')} className="min-h-14 flex-row items-center gap-3 rounded-tile border border-border bg-surface px-4" style={{ borderCurve: 'continuous' }}>
          <Icon name="sign-real-estate" size={24} color={color.primary} />
          <AppText weight="bold" className="flex-1">
            {t('landMkt.open')}
          </AppText>
          <Icon name="chevron-right" size={22} color={color.inkSubtle} />
        </PressScale>
        <SoonRow place="seva" title={t('seva.soonTitle')} />
      </ScrollView>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? t(`request.types.${open.type}`) : undefined} testID="seva-sheet">
        {open ? (
          <View className="gap-4">
            <View className="flex-row items-center gap-3">
              <View className="h-14 w-14 items-center justify-center rounded-tile bg-primary-soft">
                <Icon name={open.icon} size={30} color={color.primary} />
              </View>
              <AppText className="flex-1" testID="seva-sheet-desc">
                {t(`seva.desc.${open.type}`)}
              </AppText>
              <SpeakerButton text={`${t(`request.types.${open.type}`)}. ${t(`seva.desc.${open.type}`)}`} testID="seva-sheet-speak" />
            </View>
            <AppText variant="caption" tone="muted">
              {t('seva.intro')}
            </AppText>
            {isBookable(open.type) ? (
              <>
                <BigButton testID="seva-book" label={t('book.bookNow')} icon="calendar-check-outline" onPress={() => book(open.type)} />
                <BigButton testID="seva-go" label={t('book.askTeam')} icon="send" variant="secondary" onPress={() => request(open.type)} />
              </>
            ) : (
              <BigButton testID="seva-go" label={t('seva.requestThis')} icon="send" onPress={() => request(open.type)} />
            )}
          </View>
        ) : null}
      </Sheet>
    </SafeAreaView>
  );
}
