import { pastel, skyColors } from '@/theme';
import type { SkyState } from '@/components/SkyScene';
import { layers, plantScene } from '@/features/crops/art/scene';

/** Inner markup of one 200x240 art layer (its outer <svg> tag removed). */
const inner = (svg: string) => svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

/**
 * The widget's picture as one SVG (200x200, solid colours only): the sky colour, stars and moon at
 * night, the season's soil edge to edge along the bottom, and the plant at its stage standing on it.
 * Text is laid over it by the widget, so this stays a pure function of the data.
 */
export function widgetSceneSvg(o: { sky: SkyState; progress: number; stageArt?: string; now: Date }): string {
  const s = plantScene({ progress: o.progress, stageArt: o.stageArt, now: o.now });
  const bg = skyColors[o.sky][0];
  const night = o.sky === 'night';
  const stars = night
    ? [
        [24, 70],
        [150, 58],
        [96, 104],
        [180, 96],
        [40, 126],
      ]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${pastel.star}"/>`)
        .join('')
    : '';
  // Moon low on the right, clear of the text rows above and the plant beside it.
  const moon = night ? `<circle cx="168" cy="132" r="13" fill="${pastel.star}"/><circle cx="162" cy="128" r="11" fill="${bg}"/>` : '';
  // Soil: the art's band y 200-240, scaled to the full width, cropped (never stretched).
  const ground = `<svg x="0" y="172" width="200" height="28" viewBox="0 200 200 40" preserveAspectRatio="xMidYMin slice">${inner(layers.ground[s.ground])}</svg>`;
  // Plant: 60 wide x 72 tall; its soil line (200/240 of its height = 60) sits on y 172.
  const plant = `<svg x="70" y="112" width="60" height="72" viewBox="0 0 200 240">${inner(layers.plant[s.plant])}</svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200"><rect width="200" height="200" fill="${bg}"/>${stars}${moon}${ground}${plant}</svg>`;
}
