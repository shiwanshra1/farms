import { View } from 'react-native';
import { color, sky, type SkyCondition } from '@anvaddya/tokens';

/** Weather input as in TRD §11 (`plant.riv`): 0 clear, 1 cloudy, 2 rain, 3 storm. */
export type PlantWeather = 0 | 1 | 2 | 3;
const SKY: SkyCondition[] = ['clear', 'cloudy', 'rain', 'storm'];

/**
 * PLACEHOLDER for the Rive plant (`assets/rive/plant.riv`, inputs `progress` 0–1 and `weather`).
 * Same inputs, drawn with views, until the illustrator delivers the file; then this swaps to
 * rive-react-native without touching the screens.
 */
export function PlantView({ progress, weather = 0, label, testID }: { progress: number; weather?: PlantWeather; label: string; testID?: string }) {
  const p = Math.min(1, Math.max(0, progress));
  const [top, bottom] = sky[SKY[weather] ?? 'clear'];
  const stem = 12 + Math.round(p * 108);
  const leaves = Math.min(6, 1 + Math.floor(p * 6));
  const flowering = p >= 0.45;
  const ripe = p >= 0.75;
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ height: 180, borderRadius: 16, overflow: 'hidden', backgroundColor: bottom }}
    >
      <View style={{ height: 70, backgroundColor: top }} />
      <View style={{ position: 'absolute', bottom: 28, left: 0, right: 0, alignItems: 'center' }}>
        {flowering ? (
          <View style={{ width: 22, height: 22, borderRadius: 11, marginBottom: -4, backgroundColor: ripe ? color.todo : color.surface, borderWidth: 3, borderColor: color.todo }} />
        ) : null}
        <View style={{ width: 6, height: stem, borderRadius: 3, backgroundColor: color.primary }} />
        {Array.from({ length: leaves }, (_, i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              bottom: 8 + (i * stem) / (leaves + 1),
              left: i % 2 ? undefined : '50%',
              right: i % 2 ? '50%' : undefined,
              marginLeft: i % 2 ? 0 : 3,
              marginRight: i % 2 ? 3 : 0,
              width: 26,
              height: 12,
              borderRadius: 8,
              backgroundColor: i % 2 ? color.success : color.primary,
            }}
          />
        ))}
      </View>
      <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 30, backgroundColor: color.borderStrong }} />
    </View>
  );
}
