import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { CareTaskKind } from '@anvaddya/shared';
import { layers, plantScene, type SkyWeather } from './art/scene';

/**
 * The crop picture: SVG layers (sky by time and weather, ground by season, plant by stage, and a
 * hint for today's task), all 200×240 and stacked. Weather stays clear until B8 gives a forecast.
 */
export function PlantView({
  progress,
  stageArt,
  taskKind,
  weather,
  now = new Date(),
  label,
  noSky = false,
  noGround = false,
  testID,
}: {
  progress: number;
  stageArt?: string;
  taskKind?: CareTaskKind;
  weather?: SkyWeather;
  now?: Date;
  label: string;
  /** U4: on a card that draws its own `SkyScene`, leave the plant's sky out. */
  noSky?: boolean;
  /** On the Home card the soil is drawn edge to edge by `GroundStrip`, so leave it out here. */
  noGround?: boolean;
  testID?: string;
}) {
  const s = plantScene({ progress, stageArt, now, weather, taskKind });
  const xml = [noSky ? null : layers.sky[s.sky], noGround ? null : layers.ground[s.ground], layers.plant[s.plant], s.task ? layers.task[s.task] : null];
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ width: '100%', maxWidth: 300, aspectRatio: 200 / 240, alignSelf: 'center', borderRadius: 16, overflow: 'hidden' }}
    >
      {xml.map((x, i) =>
        x ? (
          <View key={i} testID={testID ? `${testID}-${['sky', 'ground', 'plant', 'task'][i]}-${[s.sky, s.ground, s.plant, s.task][i]}` : undefined} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
            <SvgXml xml={x} width="100%" height="100%" />
          </View>
        ) : null,
      )}
    </View>
  );
}

/**
 * The season's soil as a full-width strip (Home card): the 200x240 art's soil band (y 200-240) is
 * scaled to the card's width and cropped at the bottom, never stretched, so stones and puddles keep
 * their shape. The plant's own soil line sits on the strip's top edge.
 */
export function GroundStrip({ height, now = new Date(), progress, stageArt }: { height: number; now?: Date; progress: number; stageArt?: string }) {
  const s = plantScene({ progress, stageArt, now });
  const xml = layers.ground[s.ground].replace('viewBox="0 0 200 240"', 'viewBox="0 200 200 40" preserveAspectRatio="xMidYMin slice"');
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height }}>
      <SvgXml xml={xml} width="100%" height="100%" />
    </View>
  );
}
