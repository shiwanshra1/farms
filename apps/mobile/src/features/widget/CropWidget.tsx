import { FlexWidget, OverlapWidget, SvgWidget, TextWidget, type HexColor } from 'react-native-android-widget';
import { brand, color } from '@/theme';
import type { WidgetData } from './data';
import { widgetSceneSvg } from './scene';

/** The widget's registered name (app.config.ts plugin). */
export const WIDGET_NAME = 'CropCard';

const hex = (c: string) => c as HexColor;

/**
 * 2x2 home-screen widget: the top of the Home crop card. Crop and day, health, the temperature large
 * with wind / humidity / rain beside it, then the plant on its soil under the sky (solid colours).
 * With more than one crop, ‹ › buttons step through them. Tapping anywhere else opens the app.
 */
export function CropWidget({ data, index, now = new Date(), emptyText }: { data: WidgetData | null; index: number; now?: Date; emptyText: string }) {
  const crop = data?.crops[index] ?? data?.crops[0] ?? null;
  const night = (data?.sky ?? 'night') === 'night';
  const ink = hex(night ? color.onHeader : color.ink);
  const soft = hex(night ? brand.borderBlue : color.inkMuted);
  const scene = widgetSceneSvg({ sky: data?.sky ?? 'night', progress: (crop?.grownPct ?? 0) / 100, stageArt: crop?.stageArt, now });
  const count = data?.crops.length ?? 0;
  const arrow = (dir: 'PREV' | 'NEXT') => (
    <FlexWidget clickAction={dir} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: hex(color.surface), justifyContent: 'center', alignItems: 'center' }}>
      <TextWidget text={dir === 'PREV' ? '‹' : '›'} style={{ fontSize: 22, fontWeight: '700', color: hex(color.primary) }} />
    </FlexWidget>
  );
  return (
    <OverlapWidget clickAction="OPEN_APP" style={{ height: 'match_parent', width: 'match_parent', borderRadius: 20 }}>
      <SvgWidget svg={scene} style={{ height: 'match_parent', width: 'match_parent' }} />
      <FlexWidget style={{ height: 'match_parent', width: 'match_parent', flexDirection: 'column', padding: 10 }}>
        {crop ? (
          <>
            <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', alignItems: 'center' }}>
              <TextWidget text={crop.title} maxLines={1} truncate="END" style={{ fontSize: 12, fontWeight: '700', color: ink }} />
              <FlexWidget style={{ flex: 1 }} />
              {count > 1 ? <TextWidget text={`${index + 1}/${count}`} style={{ fontSize: 11, fontWeight: '700', color: ink }} /> : null}
            </FlexWidget>
            {data?.weather ? (
              <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', alignItems: 'center', marginTop: 2 }}>
                <TextWidget text={data.weather.temp} style={{ fontSize: 34, fontWeight: '700', color: ink }} />
                <FlexWidget style={{ flexDirection: 'column', marginLeft: 8 }}>
                  <TextWidget text={`≋ ${data.weather.wind}`} style={{ fontSize: 10, color: soft }} />
                  <TextWidget text={`💧 ${data.weather.humidity}`} style={{ fontSize: 10, color: soft }} />
                  <TextWidget text={`☂ ${data.weather.rain}`} style={{ fontSize: 10, color: soft }} />
                </FlexWidget>
              </FlexWidget>
            ) : null}
            {crop.health ? (
              <FlexWidget style={{ marginTop: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: hex(crop.healthBand === 'good' ? brand.greenSoft : brand.amberSoft) }}>
                <TextWidget text={`♥ ${crop.health}`} maxLines={1} style={{ fontSize: 10, fontWeight: '700', color: hex(crop.healthBand === 'good' ? brand.greenText : brand.amberText) }} />
              </FlexWidget>
            ) : null}
            <FlexWidget style={{ flex: 1 }} />
            {count > 1 ? (
              <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', alignItems: 'center', marginBottom: 30 }}>
                {arrow('PREV')}
                <FlexWidget style={{ flex: 1 }} />
                {arrow('NEXT')}
              </FlexWidget>
            ) : null}
          </>
        ) : (
          <TextWidget text={data?.words.empty ?? emptyText} maxLines={3} style={{ fontSize: 13, fontWeight: '700', color: ink }} />
        )}
      </FlexWidget>
    </OverlapWidget>
  );
}
