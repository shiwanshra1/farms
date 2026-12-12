import { View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { color } from '@anvaddya/tokens';
import type { LatLng } from '@anvaddya/shared';
import { AppText } from '@/components';
import { useT } from '@/i18n/context';
import { drawingGeoJSON } from './draw';
import { boundsOf, mapStyle } from './map';

/** A still map of one plot's boundary (F13 card, F14 header). No gestures: it is a picture. */
export function PlotMap({
  boundary,
  height,
  testID,
}: {
  boundary: LatLng[];
  height: number;
  testID?: string;
}) {
  const { t } = useT();
  return (
    <View className="gap-1">
      <View
        style={{ height }}
        className="overflow-hidden rounded-2xl"
        testID={testID}
        pointerEvents="none"
      >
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
          <GeoJSONSource id="plot" data={drawingGeoJSON(boundary)}>
            <Layer
              id="plot-fill"
              type="fill"
              filter={['==', ['get', 'kind'], 'area']}
              paint={{ 'fill-color': color.primary, 'fill-opacity': 0.25 }}
            />
            <Layer
              id="plot-line"
              type="line"
              filter={['==', ['get', 'kind'], 'line']}
              paint={{ 'line-color': color.primary, 'line-width': 3 }}
            />
          </GeoJSONSource>
        </Map>
      </View>
      <AppText variant="caption" tone="muted">
        {t('land.attribution')}
      </AppText>
    </View>
  );
}
