import { View } from 'react-native';
import { router } from 'expo-router';
import { useT } from '@/i18n/context';
import { AppText, IconWord } from '@/components';
import { SOON, soonIn, type SoonPlace } from '@/features/me/soon';

/** A row of Coming soon tiles for one place (icon + word + "Coming soon"), each opening /soon/<key>. */
export function SoonRow({ place, title }: { place: SoonPlace; title?: string }) {
  const { t } = useT();
  return (
    <View className="gap-2" testID={`soon-row-${place}`}>
      {title ? <AppText weight="bold">{title}</AppText> : null}
      <View className="flex-row flex-wrap gap-3">
        {soonIn(place).map((k) => (
          <IconWord
            key={k}
            testID={`soon-tile-${k}`}
            icon={SOON[k].icon}
            word={t(`soon.${k}.name`)}
            note={t('ui.comingSoon')}
            onPress={() => router.push({ pathname: '/soon/[key]', params: { key: k } })}
          />
        ))}
      </View>
    </View>
  );
}
