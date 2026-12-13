import { normalisePlaceName, type PlaceVillage } from '@anvaddya/shared';
import { haversineKm } from './geo';

/**
 * D3 build helpers (run by scripts/places-osm.ts on the founder's PC, never in the Worker):
 * stitch OSM boundary ways into closed rings, and match OSM place nodes to LGD villages.
 */

/**
 * Joins ways (lists of node ids) end to end into closed rings. A long chain that stays open (a way
 * cut off at the edge of the extract) is closed straight across the gap; short open bits are dropped.
 */
/** Node count above which an open chain is a real border with a gap, not a stray piece. */
export const MIN_OPEN_CHAIN = 50;

export function stitchRings(ways: number[][]): number[][] {
  const pool = ways.filter((w) => w.length >= 2).map((w) => [...w]);
  const rings: number[][] = [];
  while (pool.length) {
    let ring = pool.shift()!;
    let grew = true;
    while (ring[0] !== ring[ring.length - 1] && grew) {
      grew = false;
      const end = ring[ring.length - 1];
      for (let i = 0; i < pool.length; i++) {
        const w = pool[i]!;
        if (w[0] === end) ring = ring.concat(w.slice(1));
        else if (w[w.length - 1] === end) ring = ring.concat([...w].reverse().slice(1));
        else continue;
        pool.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (ring[0] !== ring[ring.length - 1] && ring.length >= MIN_OPEN_CHAIN) ring.push(ring[0]!);
    if (ring.length >= 4 && ring[0] === ring[ring.length - 1]) rings.push(ring);
  }
  return rings;
}

export interface OsmPlace {
  lat: number;
  lng: number;
  /** name, name:en, name:hi, alt_name … as tagged. */
  names: string[];
}

export interface VillageMatch {
  coords: Map<string, [lat: number, lng: number]>;
  placesInDistricts: number;
  ambiguous: number;
  conflicts: number;
}

/**
 * An OSM place matches an LGD village when one of its names, normalised, equals exactly one LGD
 * village's English or local name in the district the point falls in. Two OSM places claiming one
 * village more than 3 km apart cancel each other (we would rather have no coordinate than a wrong one).
 */
export function matchVillages(places: OsmPlace[], districtOf: (lng: number, lat: number) => string | null, villages: Map<string, PlaceVillage[]>): VillageMatch {
  const index = new Map<string, Map<string, string[]>>();
  const indexOf = (d: string) => {
    let m = index.get(d);
    if (m) return m;
    m = new Map();
    for (const v of villages.get(d) ?? []) {
      for (const n of new Set([normalisePlaceName(v[1]), normalisePlaceName(v[2])])) {
        if (!n) continue;
        (m.get(n) ?? m.set(n, []).get(n)!).push(v[0]);
      }
    }
    index.set(d, m);
    return m;
  };
  const coords = new Map<string, [number, number]>();
  const bad = new Set<string>();
  let placesInDistricts = 0;
  let ambiguous = 0;
  let conflicts = 0;
  for (const p of places) {
    const d = districtOf(p.lng, p.lat);
    if (!d || !villages.has(d)) continue;
    placesInDistricts++;
    const m = indexOf(d);
    const hits = new Set<string>();
    for (const n of p.names) for (const code of m.get(normalisePlaceName(n)) ?? []) hits.add(code);
    if (hits.size !== 1) {
      if (hits.size > 1) ambiguous++;
      continue;
    }
    const code = [...hits][0]!;
    if (bad.has(code)) continue;
    const had = coords.get(code);
    if (had && haversineKm(had[0], had[1], p.lat, p.lng) > 3) {
      coords.delete(code);
      bad.add(code);
      conflicts++;
      continue;
    }
    if (!had) coords.set(code, [p.lat, p.lng]);
  }
  return { coords, placesInDistricts, ambiguous, conflicts };
}
