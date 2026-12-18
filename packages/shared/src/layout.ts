/**
 * Plot layout (Phase 2 spec §7.5): cuts the plot outline into strips so each crop gets its share
 * of the area, as GeoJSON the map draws. Pure; Turf only for the final geodesic areas.
 *
 * Patterns:
 * - rows / alley: the crops' strips repeat `cycles` times across the plot (alley: the tree crop first);
 * - grid / beds: one block per crop;
 * - border: border crops take the two outer strips, the rest fills the middle.
 * Strips run across the longer side. Cuts are found by bisection on the clipped area, so the
 * areas match the shares within a hair; plant counts come from the crop's row × plant spacing.
 */
import { area as turfArea } from '@turf/area';
import type { LatLng } from './primitives';
import type { LayoutPattern } from './ml/types';
import { SQ_M_PER_ACRE } from './geo';

export interface LayoutPart {
  cropId: string;
  /** 0..1; the parts' shares add up to 1. */
  share: number;
  role?: 'main' | 'intercrop' | 'border' | 'trap' | 'understorey';
  spacingM?: { row: number; plant: number };
}

export interface LayoutFeature {
  type: 'Feature';
  geometry: { type: 'MultiPolygon'; coordinates: number[][][][] };
  properties: {
    cropId: string;
    share: number;
    areaSqm: number;
    areaAcres: number;
    /** Null when the crop has no spacing in content. */
    plantCount: number | null;
    strips: number;
  };
}

export interface LayoutResult {
  type: 'FeatureCollection';
  features: LayoutFeature[];
  /** Whole plot, m² (geodesic). */
  plotSqm: number;
}

/** PLACEHOLDER — founder to verify: how many repeats a rows/alley pattern draws. */
export const LAYOUT = { cycles: 3 } as const;

type Pt = [number, number];

/** Local metres around the plot's first point (equirectangular; fine at plot scale). */
function projector(boundary: LatLng[]) {
  const lat0 = boundary[0]!.lat;
  const lng0 = boundary[0]!.lng;
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110_540;
  return {
    fwd: (p: LatLng): Pt => [(p.lng - lng0) * kx, (p.lat - lat0) * ky],
    back: ([x, y]: Pt): Pt => [lng0 + x / kx, lat0 + y / ky],
  };
}

function shoelace(ring: Pt[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

/** Sutherland–Hodgman against one half-plane: keep points with sign·(coord[axis] − t) ≤ 0. */
function clipHalf(ring: Pt[], axis: 0 | 1, t: number, sign: 1 | -1): Pt[] {
  const inside = (p: Pt) => sign * (p[axis] - t) <= 0;
  const out: Pt[] = [];
  for (let i = 0; i < ring.length; i++) {
    const cur = ring[i]!;
    const prev = ring[(i + ring.length - 1) % ring.length]!;
    const cin = inside(cur);
    const pin = inside(prev);
    if (cin !== pin) {
      const f = (t - prev[axis]) / (cur[axis] - prev[axis]);
      out.push([prev[0] + f * (cur[0] - prev[0]), prev[1] + f * (cur[1] - prev[1])]);
    }
    if (cin) out.push(cur);
  }
  return out;
}

const slab = (ring: Pt[], axis: 0 | 1, lo: number, hi: number) =>
  clipHalf(clipHalf(ring, axis, lo, -1), axis, hi, 1);

/** The bands along the cut axis, in order: crop and share of the plot. */
function bands(pattern: LayoutPattern, parts: LayoutPart[], cycles: number) {
  if (pattern === 'border') {
    const edge = parts.filter((p) => p.role === 'border');
    const inner = parts.filter((p) => p.role !== 'border');
    if (edge.length && inner.length) {
      const half = edge.map((p) => ({ cropId: p.cropId, share: p.share / 2 }));
      return [
        ...half,
        ...inner.map((p) => ({ cropId: p.cropId, share: p.share })),
        ...[...half].reverse(),
      ];
    }
  }
  const order =
    pattern === 'alley'
      ? [...parts].sort((a, b) => Number(b.role === 'main') - Number(a.role === 'main'))
      : parts;
  const n = pattern === 'rows' || pattern === 'alley' ? Math.max(1, cycles) : 1;
  const out: { cropId: string; share: number }[] = [];
  for (let c = 0; c < n; c++)
    for (const p of order) out.push({ cropId: p.cropId, share: p.share / n });
  return out;
}

export function layoutPlot(
  boundary: LatLng[],
  pattern: LayoutPattern,
  parts: LayoutPart[],
  opts: { cycles?: number } = {},
): LayoutResult {
  const { fwd, back } = projector(boundary);
  const ring = boundary.map(fwd);
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  // Cut across the longer side, so strips are long and thin like real rows.
  const axis: 0 | 1 = maxX - minX >= maxY - minY ? 0 : 1;
  const lo = axis === 0 ? minX : minY;
  const hi = axis === 0 ? maxX : maxY;
  const total = shoelace(ring);
  const sum = parts.reduce((a, p) => a + p.share, 0) || 1;
  const list = bands(pattern, parts, opts.cycles ?? LAYOUT.cycles);

  const below = (t: number) => shoelace(clipHalf(ring, axis, t, 1));
  const cutAt = (target: number) => {
    let a = lo;
    let b = hi;
    for (let i = 0; i < 60; i++) {
      const m = (a + b) / 2;
      if (below(m) < target) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };

  const byCrop = new Map<string, number[][][][]>();
  let acc = 0;
  let start = lo;
  list.forEach((band, i) => {
    acc += band.share / sum;
    const end = i === list.length - 1 ? hi : cutAt(acc * total);
    const piece = slab(ring, axis, start, end);
    start = end;
    if (piece.length < 3 || shoelace(piece) <= 0) return;
    const coords = piece.map(back);
    coords.push(coords[0]!);
    byCrop.set(band.cropId, [...(byCrop.get(band.cropId) ?? []), [coords]]);
  });

  const features: LayoutFeature[] = parts.map((p) => {
    const polys = byCrop.get(p.cropId) ?? [];
    const geometry = { type: 'MultiPolygon' as const, coordinates: polys };
    const raw = polys.length ? turfArea({ type: 'Feature', geometry, properties: {} }) : 0;
    // One rounded figure for both the label and the plant count, so they always agree.
    const areaSqm = Math.round(raw * 10) / 10;
    return {
      type: 'Feature',
      geometry,
      properties: {
        cropId: p.cropId,
        share: p.share,
        areaSqm,
        areaAcres: Math.round((areaSqm / SQ_M_PER_ACRE) * 1000) / 1000,
        plantCount: p.spacingM ? Math.floor(areaSqm / (p.spacingM.row * p.spacingM.plant)) : null,
        strips: polys.length,
      },
    };
  });
  const closed = boundary.map((b) => [b.lng, b.lat]);
  closed.push(closed[0]!);
  const plotSqm = turfArea({
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [closed] },
    properties: {},
  });
  return { type: 'FeatureCollection', features, plotSqm };
}
