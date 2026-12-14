import { color, consoleChart } from '@anvaddya/tokens';
import type { PlotMapFeature } from './types';

export function buildMapStyleSpec(esriApiKey?: string) {
  const key = esriApiKey?.trim();
  const tileUrl = key
    ? `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(key)}`
    : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const attribution = key ? 'Esri, Maxar, Earthstar Geographics' : '© OpenStreetMap contributors';

  return {
    isEsri: Boolean(key),
    style: {
      version: 8 as const,
      sources: {
        basemap: {
          type: 'raster' as const,
          tiles: [tileUrl],
          tileSize: 256,
          attribution,
        },
      },
      layers: [
        {
          id: 'basemap-layer',
          type: 'raster' as const,
          source: 'basemap',
          minzoom: 0,
          maxzoom: 19,
        },
      ],
    },
  };
}

export function markerColorForFeature(feature: PlotMapFeature, mode: 'crop' | 'risk'): string {
  if (mode === 'risk') {
    if (feature.riskLevel === 'danger') return color.danger;
    if (feature.riskLevel === 'warning') return color.warning;
    return color.primary;
  }
  let hash = 0;
  for (let i = 0; i < feature.cropId.length; i++) {
    hash = (hash * 31 + feature.cropId.charCodeAt(i)) >>> 0;
  }
  return consoleChart[hash % consoleChart.length] ?? color.primary;
}
