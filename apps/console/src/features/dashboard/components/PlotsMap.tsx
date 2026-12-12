'use client';

import { crops } from '@anvaddya/content';
import Link from 'next/link';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import Map, { Marker, NavigationControl, Popup } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { buildMapStyleSpec, markerColorForFeature } from '../mapStyle';
import type { PlotMapFeature } from '../types';

export function PlotsMap({ features }: { features: PlotMapFeature[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'hi' ? 'hi' : 'en';
  const [colorMode, setColorMode] = React.useState<'crop' | 'risk'>('crop');
  const [selected, setSelected] = React.useState<PlotMapFeature | null>(null);

  const basemap = React.useMemo(() => buildMapStyleSpec(process.env.NEXT_PUBLIC_ESRI_API_KEY), []);

  const initialCenter = React.useMemo(() => {
    const first = features[0];
    return first
      ? { longitude: first.lng, latitude: first.lat, zoom: 5 }
      : { longitude: 79.0882, latitude: 23.5, zoom: 4.5 };
  }, [features]);

  const cropName = (cropId: string) => crops.find((c) => c.id === cropId)?.name[lang] ?? cropId;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={colorMode === 'crop' ? 'default' : 'outline'}
            onClick={() => setColorMode('crop')}
          >
            {t('dashboard.mapColorByCrop')}
          </Button>
          <Button
            size="sm"
            variant={colorMode === 'risk' ? 'default' : 'outline'}
            onClick={() => setColorMode('risk')}
          >
            {t('dashboard.mapColorByRisk')}
          </Button>
        </div>
        <Badge variant={basemap.isEsri ? 'default' : 'secondary'}>
          {basemap.isEsri ? t('dashboard.mapEsriActive') : t('dashboard.mapOsmFallback')}
        </Badge>
      </div>

      <div className="h-80 w-full overflow-hidden rounded-lg border border-border">
        <Map
          initialViewState={initialCenter}
          mapStyle={basemap.style}
          style={{ width: '100%', height: '100%' }}
        >
          <NavigationControl position="top-right" />
          {features.map((f) => (
            <Marker
              key={f.id}
              longitude={f.lng}
              latitude={f.lat}
              anchor="center"
              onClick={(e) => {
                e.originalEvent.stopPropagation();
                setSelected(f);
              }}
            >
              <button
                type="button"
                aria-label={`${f.plotName} (${cropName(f.cropId)})`}
                className="h-4 w-4 cursor-pointer rounded-pill border-2 border-surface shadow-card"
                style={{ backgroundColor: markerColorForFeature(f, colorMode) }}
              />
            </Marker>
          ))}

          {selected && (
            <Popup
              longitude={selected.lng}
              latitude={selected.lat}
              anchor="bottom"
              onClose={() => setSelected(null)}
            >
              <div className="space-y-1 p-1 text-xs text-ink">
                <div className="font-semibold">{selected.plotName}</div>
                <div className="text-ink-muted">
                  {selected.farmerName} · {selected.areaAcres} acre
                </div>
                <div>
                  {cropName(selected.cropId)} · risk: {selected.riskLevel}
                </div>
                <Link
                  href={`/farmers/detail?id=${encodeURIComponent(selected.farmerId)}`}
                  className="inline-block font-medium text-primary underline"
                >
                  {t('farmers.openProfile')}
                </Link>
              </div>
            </Popup>
          )}
        </Map>
      </div>
    </div>
  );
}
