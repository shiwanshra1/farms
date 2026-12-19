import { describe, expect, it } from 'vitest';
import {
  acresToLocal,
  areaAcres,
  centroidOf,
  defaultLocalUnit,
  geohashFor,
  h3CellFor,
  localToAcres,
  plotGeometry,
  plotProblem,
  roundCoord,
  type LatLng,
} from '../src';

/** Independent spherical area of a lat/lng box, m² (R = mean Earth radius). */
function boxAreaSqM(south: number, west: number, north: number, east: number): number {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  return R * R * (east - west) * rad * Math.abs(Math.sin(north * rad) - Math.sin(south * rad));
}

const box = (s: number, w: number, n: number, e: number): LatLng[] => [
  { lat: s, lng: w },
  { lat: s, lng: e },
  { lat: n, lng: e },
  { lat: n, lng: w },
];

describe('area', () => {
  it('matches an independent calculation within 1% for a field-sized plot', () => {
    const [s, w, n, e] = [25.758, 84.148, 25.759, 84.1492]; // about 1.3 ha near Ballia
    const expectedAcres = boxAreaSqM(s, w, n, e) / 4046.8564224;
    expect(areaAcres(box(s, w, n, e))).toBeGreaterThan(expectedAcres * 0.99);
    expect(areaAcres(box(s, w, n, e))).toBeLessThan(expectedAcres * 1.01);
  });

  it('gives about 2.47 acres for a 100 m square', () => {
    const lat = 30.9;
    const dLat = 100 / 111_195; // metres per degree on a 6371 km sphere
    const dLng = dLat / Math.cos((lat * Math.PI) / 180);
    const acres = areaAcres(box(lat, 75.8, lat + dLat, 75.8 + dLng));
    expect(Math.abs(acres - 2.4711) / 2.4711).toBeLessThan(0.01);
  });

  it('is the same whichever way the boundary is walked', () => {
    const b = box(25.758, 84.148, 25.759, 84.1492);
    expect(areaAcres([...b].reverse())).toBeCloseTo(areaAcres(b), 6);
  });
});

describe('centroid, H3 and geohash', () => {
  it('puts the centroid in the middle of a box', () => {
    const c = centroidOf(box(25.758, 84.148, 25.76, 84.15));
    expect(c.lat).toBeCloseTo(25.759, 6);
    expect(c.lng).toBeCloseTo(84.149, 6);
  });

  it('finds the H3 res-7 cell of a fixed point (h3-js reference value)', () => {
    expect(h3CellFor({ lat: 37.3615593, lng: -122.0553238 })).toBe('87283472bffffff');
  });

  it('encodes a 7-character geohash (reference value)', () => {
    expect(geohashFor({ lat: 57.64911, lng: 10.40744 })).toBe('u4pruyd');
  });

  it('derives every plot field from the boundary', () => {
    const g = plotGeometry(box(25.758, 84.148, 25.759, 84.1492), 'UP');
    expect(g.localUnit).toBe('bigha');
    expect(g.areaLocal).toBeCloseTo(g.areaAcres / 0.625, 6);
    expect(g.h3Cell).toMatch(/^87[0-9a-f]{13}$/);
    expect(g.geohash).toHaveLength(7);
  });

  it('A34: an edited boundary recomputes area, centroid, H3 cell and geohash together', () => {
    const before = plotGeometry(box(25.758, 84.148, 25.759, 84.1492), 'UP');
    // Move the plot ~5 km north-east and make it twice as tall.
    const after = plotGeometry(box(25.8, 84.2, 25.802, 84.2012), 'UP');
    expect(after.areaAcres).toBeCloseTo(before.areaAcres * 2, 1);
    expect(after.areaLocal).toBeCloseTo(after.areaAcres / 0.625, 6);
    expect(after.centroid).toEqual(centroidOf(box(25.8, 84.2, 25.802, 84.2012)));
    expect(after.h3Cell).toBe(h3CellFor(after.centroid));
    expect(after.h3Cell).not.toBe(before.h3Cell);
    expect(after.geohash).toBe(geohashFor(after.centroid));
    expect(after.geohash).not.toBe(before.geohash);
  });
});

describe('plot validity', () => {
  it('needs at least 3 points', () => {
    expect(plotProblem(box(25, 84, 25.001, 84.001).slice(0, 2))).toBe('too_few_points');
  });
  it('rejects a self-intersecting (bow-tie) boundary', () => {
    const bowTie = [
      { lat: 25.758, lng: 84.148 },
      { lat: 25.759, lng: 84.1492 },
      { lat: 25.758, lng: 84.1492 },
      { lat: 25.759, lng: 84.148 },
    ];
    expect(plotProblem(bowTie)).toBe('self_intersecting');
  });
  it('rejects plots under 0.01 acre and over 500 acres', () => {
    expect(plotProblem(box(25.758, 84.148, 25.75801, 84.14801))).toBe('too_small');
    expect(plotProblem(box(25.7, 84.1, 25.8, 84.2))).toBe('too_large');
  });
  it('accepts a normal field', () => {
    expect(plotProblem(box(25.758, 84.148, 25.759, 84.1492))).toBeNull();
  });
});

describe('local units', () => {
  it('converts guntha exactly (40 per acre)', () => {
    expect(acresToLocal(1, 'guntha')).toBeCloseTo(40, 10);
    expect(localToAcres(20, 'guntha')).toBeCloseTo(0.5, 10);
  });
  it('round-trips state-specific bigha', () => {
    expect(localToAcres(acresToLocal(3.3, 'bigha', 'AS'), 'bigha', 'AS')).toBeCloseTo(3.3, 10);
    expect(acresToLocal(1, 'bigha', 'AS')).not.toBeCloseTo(acresToLocal(1, 'bigha', 'UP'), 3);
  });
  it('picks the state default unit, acre otherwise', () => {
    expect(defaultLocalUnit('PB')).toBe('killa');
    expect(defaultLocalUnit('MH')).toBe('guntha');
    expect(defaultLocalUnit('KA')).toBe('acre');
    expect(defaultLocalUnit(undefined)).toBe('acre');
  });
  it('rounds request coordinates to 5 decimals', () => {
    expect(roundCoord(25.7584123)).toBe(25.75841);
  });
});
