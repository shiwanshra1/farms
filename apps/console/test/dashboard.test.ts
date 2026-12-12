import { describe, expect, it } from 'vitest';
import {
  FARMERS_MVP_TARGET,
  MAX_DASHBOARD_READS,
  getDemoDashboardMetrics,
} from '../src/features/dashboard/api';
import { buildMapStyleSpec, markerColorForFeature } from '../src/features/dashboard/mapStyle';

describe('C7 analytics dashboard (C02)', () => {
  it('computes KPI totals and plot features matching seeded launch-district data', () => {
    const metrics = getDemoDashboardMetrics('all');
    expect(metrics.farmersTarget).toBe(FARMERS_MVP_TARGET);
    expect(metrics.farmersOnboarded).toBeGreaterThanOrEqual(3);
    expect(metrics.plotsCount).toBeGreaterThanOrEqual(3);
    expect(metrics.totalAcres).toBeGreaterThanOrEqual(7.5);
    expect(metrics.cropsRunningCount).toBeGreaterThanOrEqual(3);
    expect(metrics.firestoreReadsUsed).toBeLessThanOrEqual(MAX_DASHBOARD_READS);
    expect(metrics.plotFeatures.length).toBeGreaterThanOrEqual(3);
  });

  it('filters metrics cleanly by selected zone', () => {
    const ballia = getDemoDashboardMetrics('zone-ballia-1');
    expect(ballia.farmersOnboarded).toBe(1);
    expect(ballia.plotFeatures).toHaveLength(1);
    expect(ballia.plotFeatures[0]?.cropId).toBe('wheat');
  });

  it('uses Esri imagery when API key is configured and OSM fallback otherwise', () => {
    const osm = buildMapStyleSpec('');
    expect(osm.isEsri).toBe(false);
    expect(osm.style.sources.basemap.tiles[0]).toContain('openstreetmap.org');

    const esri = buildMapStyleSpec('demo-esri-key');
    expect(esri.isEsri).toBe(true);
    expect(esri.style.sources.basemap.tiles[0]).toContain('arcgis.com');
  });

  it('colours plot markers deterministically by crop or risk using tokens', () => {
    const feature = getDemoDashboardMetrics('zone-ballia-1').plotFeatures[0]!;
    expect(markerColorForFeature(feature, 'risk')).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(markerColorForFeature(feature, 'crop')).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
});
