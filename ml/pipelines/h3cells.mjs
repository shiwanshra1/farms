// M1: H3 res-7 cells for the pilot districts plus one neighbour ring, and res-9 sample points per cell.
// Node + h3-js (the same H3 library the Worker and the app use), because the compiled Python h3 package
// can be blocked by Windows application control. Called by cells.py:
//   node ml/pipelines/h3cells.mjs <in.json> <out.json>
// in:  { pilots: [{ district_lgd, state_lgd }], outlines: { lgd: { state_lgd, bbox, rings } } }
// out: { cells: [{ cell, district_lgd, state_lgd, ring, lat, lng }], points: { cell_index: [], lat: [], lng: [] } }
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { polygonToCells, gridDisk, cellToLatLng, cellToChildren } = require('h3-js');

const RES = 7;
const SAMPLE_RES = 9;

/** Even-odd test on flat [lng, lat, ...] rings, the same rule as the Worker's inRings. */
function inRings(rings, lng, lat) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
      if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
const inBox = (b, lng, lat) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3];

const [, , inFile, outFile] = process.argv;
const { pilots, outlines } = JSON.parse(readFileSync(inFile, 'utf8'));
const rows = new Map(); // cell -> [district, ring]
for (const p of pilots) {
  const o = outlines[p.district_lgd];
  const [w, s, e, n] = o.bbox;
  const cand = new Set(polygonToCells([[s, w], [s, e], [n, e], [n, w]], RES));
  for (const c of [...cand]) for (const nb of gridDisk(c, 1)) cand.add(nb);
  for (const c of cand) {
    const [lat, lng] = cellToLatLng(c);
    if (inRings(o.rings, lng, lat)) rows.set(c, [p.district_lgd, 0]);
  }
}
const all = Object.entries(outlines);
const districtAt = (lng, lat) => all.find(([, o]) => inBox(o.bbox, lng, lat) && inRings(o.rings, lng, lat))?.[0];
for (const [c, [lgd, ring]] of [...rows]) {
  if (ring !== 0) continue;
  for (const nb of gridDisk(c, 1)) {
    if (rows.has(nb)) continue;
    const [lat, lng] = cellToLatLng(nb);
    rows.set(nb, [districtAt(lng, lat) ?? lgd, 1]);
  }
}
const stateOf = (lgd) => outlines[lgd]?.state_lgd ?? pilots.find((p) => p.district_lgd === lgd)?.state_lgd;
const cells = [...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([cell, [district_lgd, ring]]) => {
  const [lat, lng] = cellToLatLng(cell);
  return { cell, district_lgd, state_lgd: stateOf(district_lgd), ring, lat, lng };
});
const points = { cell_index: [], lat: [], lng: [] };
cells.forEach((c, i) => {
  for (const ch of cellToChildren(c.cell, SAMPLE_RES)) {
    const [lat, lng] = cellToLatLng(ch);
    points.cell_index.push(i);
    points.lat.push(lat);
    points.lng.push(lng);
  }
});
writeFileSync(outFile, JSON.stringify({ cells, points }));
process.stdout.write(`h3cells: ${cells.length} cells, ${points.lat.length} sample points\n`);
