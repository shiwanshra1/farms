import { View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { consoleChart, color } from '@/theme';
import type { LatLng, LayoutResult } from '@anvaddya/shared';
import { AppText, Icon } from '@/components';
import { useT } from '@/i18n/context';
import { boundsOf, mapStyle } from '@/features/plots/map';

/** Series colour for the i-th crop (tokens). Colour is never alone: every strip carries its name. */
export const layoutColor = (i: number) => consoleChart[i % consoleChart.length]!;

/**
 * A23 layout over the plot (§7.5): coloured strips per crop with the crop's name on each strip,
 * the plot outline and a north arrow. A still picture: no gestures.
 */
export function LayoutMap({
  boundary,
  layout,
  names,
  height,
  testID,
}: {
  boundary: LatLng[];
  layout: LayoutResult;
  /** Crop id → name in the farmer's language. */
  names: Record<string, string>;
  height: number;
  testID?: string;
}) {
  const { t } = useT();
  const data = {
    type: 'FeatureCollection' as const,
    features: layout.features.map((f, i) => ({
      ...f,
      properties: { ...f.properties, name: names[f.properties.cropId] ?? f.properties.cropId, fill: layoutColor(i) },
    })),
  };
  const outline = {
    type: 'Feature' as const,
    properties: {},
    geometry: {
      type: 'LineString' as const,
      coordinates: [...boundary, boundary[0]!].map((p) => [p.lng, p.lat]),
    },
  };
  return (
    <View className="gap-1">
      <View style={{ height }} className="overflow-hidden rounded-2xl" testID={testID} pointerEvents="none">
        <Map
          style={{ flex: 1 }}
          mapStyle={mapStyle()}
          dragPan={false}
          touchZoom={false}
          touchRotate={false}
          touchPitch={false}
          doubleTapZoom={false}
          compass={false}
          logo={false}
          attribution={false}
        >
          <Camera initialViewState={{ bounds: boundsOf(boundary) }} />
          <GeoJSONSource id="layout" data={data}>
            <Layer id="layout-fill" type="fill" paint={{ 'fill-color': ['get', 'fill'], 'fill-opacity': 0.55 }} />
            <Layer
              id="layout-label"
              type="symbol"
              layout={{ 'text-field': ['get', 'name'], 'text-size': 13 }}
              paint={{ 'text-color': color.ink, 'text-halo-color': color.surface, 'text-halo-width': 1.5 }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="layout-outline" data={outline}>
            <Layer id="layout-line" type="line" paint={{ 'line-color': color.ink, 'line-width': 2 }} />
          </GeoJSONSource>
        </Map>
        <View
          className="absolute right-2 top-2 items-center rounded-xl bg-surface px-2 py-1"
          testID={testID ? `${testID}-north` : undefined}
          accessible
          accessibilityLabel={t('layout.north')}
        >
          <Icon name="navigation" size={20} color={color.ink} />
          <AppText variant="caption" weight="bold">
            {t('layout.northShort')}
          </AppText>
        </View>
      </View>
      <AppText variant="caption" tone="muted">
        {t('land.attribution')}
      </AppText>
    </View>
  );
}
