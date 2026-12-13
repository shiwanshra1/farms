import AsyncStorage from '@react-native-async-storage/async-storage';
import { acresToLocal, SQ_M_PER_ACRE } from '@anvaddya/shared';
import { acceptFix, checkPlot, drawingGeoJSON, formatArea, liveArea, simplifyWalk } from '../draw';
import { addDraft, loadDrafts } from '../drafts';

// A rectangle near Ballia: 0.0006° north × 0.0008° east.
const LAT = 25.76;
const LNG = 84.15;
const rect = [
  { lat: LAT, lng: LNG },
  { lat: LAT, lng: LNG + 0.0008 },
  { lat: LAT + 0.0006, lng: LNG + 0.0008 },
  { lat: LAT + 0.0006, lng: LNG },
];
const M = 111_320;
const expectedAcres = (0.0006 * M * (0.0008 * M * Math.cos((LAT * Math.PI) / 180))) / SQ_M_PER_ACRE;

describe('F05 mark land: drawing', () => {
  it('a drawn plot gets the right area, in acres and the state unit', () => {
    const a = liveArea(rect, 'UP');
    expect(a.acres).toBeGreaterThan(0.9);
    expect(Math.abs(a.acres - expectedAcres) / expectedAcres).toBeLessThan(0.01);
    expect(a.unit).toBe('bigha');
    expect(a.local).toBeCloseTo(acresToLocal(a.acres, 'bigha', 'UP'), 6);
    const check = checkPlot(rect, 'UP');
    expect(check.ok).toBe(true);
    if (check.ok) {
      expect(check.geometry.h3Cell).toMatch(/^87/);
      expect(check.geometry.geohash).toHaveLength(7);
      expect(check.geometry.centroid.lat).toBeCloseTo(LAT + 0.0003, 5);
    }
  });

  it('rejects a self-intersecting boundary (corners in a bow-tie order)', () => {
    const bowTie = [rect[0]!, rect[2]!, rect[1]!, rect[3]!];
    expect(checkPlot(bowTie)).toEqual({ ok: false, problem: 'self_intersecting' });
  });

  it('needs at least 3 points, and refuses tiny plots', () => {
    expect(checkPlot(rect.slice(0, 2))).toEqual({ ok: false, problem: 'too_few_points' });
    const tiny = rect.map((p) => ({ lat: LAT + (p.lat - LAT) / 100, lng: LNG + (p.lng - LNG) / 100 }));
    expect(checkPlot(tiny)).toEqual({ ok: false, problem: 'too_small' });
  });

  it('walk mode drops fixes worse than 15 m, and fixes with no accuracy', () => {
    expect(acceptFix({ lat: LAT, lng: LNG, accuracy: 4 })).toBe(true);
    expect(acceptFix({ lat: LAT, lng: LNG, accuracy: 15 })).toBe(true);
    expect(acceptFix({ lat: LAT, lng: LNG, accuracy: 15.1 })).toBe(false);
    expect(acceptFix({ lat: LAT, lng: LNG, accuracy: null })).toBe(false);
  });

  it('simplifying a walk removes GPS wobble but keeps the corners', () => {
    const walked = [
      rect[0]!,
      { lat: LAT + 0.000005, lng: LNG + 0.0004 }, // ~0.5 m off the edge
      rect[1]!,
      rect[2]!,
      rect[3]!,
    ];
    expect(simplifyWalk(walked)).toEqual(rect);
    expect(simplifyWalk(rect.slice(0, 3))).toEqual(rect.slice(0, 3));
  });

  it('formats area and builds map shapes', () => {
    expect(formatArea(0.05)).toBe('0.05');
    expect(formatArea(2.46)).toBe('2.5');
    expect(formatArea(12.4)).toBe('12');
    expect(drawingGeoJSON(rect.slice(0, 1)).features).toHaveLength(1);
    expect(drawingGeoJSON(rect.slice(0, 2)).features[0]!.geometry.type).toBe('LineString');
    const full = drawingGeoJSON(rect).features;
    expect(full.map((x) => x.geometry.type)).toEqual(['Polygon', 'LineString', 'Point', 'Point', 'Point', 'Point']);
    // The outline is closed, so a crossing (bow-tie) shows even when the fill cannot be drawn.
    const line = full[1]!.geometry as GeoJSON.LineString;
    expect(line.coordinates[0]).toEqual(line.coordinates[4]);
  });

  it('keeps saved plots on the phone until soil and water are answered', async () => {
    await AsyncStorage.clear();
    const check = checkPlot(rect, 'UP');
    if (!check.ok) throw new Error('bad');
    const g = check.geometry;
    await addDraft('u1', { id: 'p1', name: 'Field 1', boundary: rect, mode: 'tap', ...g });
    expect(await loadDrafts('u1')).toEqual([expect.objectContaining({ id: 'p1', areaAcres: g.areaAcres })]);
    expect(await loadDrafts('u2')).toEqual([]);
  });
});

import { backAtStart, gpsSignal, isJump, metresBetween } from '../draw';

describe('walk the boundary (after A18)', () => {
  const at = (dLatM: number, dLngM: number) => ({ lat: 25.76 + dLatM / 111_320, lng: 84.15 + dLngM / (111_320 * Math.cos((25.76 * Math.PI) / 180)) });

  it('shows signal strength from accuracy', () => {
    expect(gpsSignal(3)).toBe('good');
    expect(gpsSignal(8)).toBe('ok');
    expect(gpsSignal(14)).toBe('weak');
    expect(gpsSignal(40)).toBe('none');
    expect(gpsSignal(null)).toBe('none');
  });

  it('measures metres between points', () => {
    expect(metresBetween(at(0, 0), at(30, 40))).toBeCloseTo(50, 0);
  });

  it('drops a GPS jump faster than walking', () => {
    const prev = { p: at(0, 0), at: 0 };
    expect(isJump(prev, at(5, 0), 3000)).toBe(false);
    expect(isJump(prev, at(60, 0), 3000)).toBe(true);
    expect(isJump(null, at(60, 0), 3000)).toBe(false);
  });

  it('closes the field only after going round and coming back near the start', () => {
    const square = [at(0, 0), at(0, 40), at(40, 40), at(40, 0)];
    expect(backAtStart(square, at(3, 2))).toBe(true);
    expect(backAtStart(square, at(20, 2))).toBe(false);
    const stillNearStart = [at(0, 0), at(2, 1), at(1, 3), at(3, 2)];
    expect(backAtStart(stillNearStart, at(1, 1))).toBe(false);
    expect(backAtStart(square.slice(0, 3), at(1, 1))).toBe(false);
  });
});
