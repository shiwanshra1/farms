/**
 * D3 GPS → village (UX 1.1 §6.5 A). Runs on the founder's PC after `places:build`.
 *   pnpm --filter @anvaddya/api places:osm             read the OSM extracts, match, print rates (dry run)
 *   pnpm --filter @anvaddya/api places:osm --remote    ... then upload the new keys to production KV
 * Inputs: Geofabrik India zone extracts in apps/api/.cache/osm/ (OpenStreetMap, ODbL) and the LGD
 * village lists `places:build` left in .cache/places/. Output: `places:v1:distpoly:index`,
 * `places:v1:distpoly:<stateLgd>` (simplified district outlines) and `places:v1:geo:<districtLgd>`
 * (`lgd,lat,lng` per matched village, 3 decimals, plus D8 district and sub-district centre lines).
 * Unmatched villages have no line of their own: locate falls back to their sub-district centre.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { PbfReader as Pbf } from 'pbf';
import simplify from '@turf/simplify';
import { polygon } from '@turf/helpers';
import type { PlaceDistrict, PlaceVillage } from '@anvaddya/shared';
import { matchDistricts } from '../src/mandi/districtMatch';
import { round3, inBox, inRings, geoLines, locLines, type BBox, type DistrictPolygons, type PolygonIndex } from '../src/places/geo';
import { matchVillages, stitchRings, type OsmPlace } from '../src/places/osm';
import { PLACES_DISTRICTS_KEY, PLACES_POLY_INDEX_KEY, PLACES_STATES_KEY, placesGeoKey, placesPolyKey, sliceDistrict } from '../src/places/store';

/** Launch states and the Geofabrik zone holding each (zonal councils). */
const TARGETS = [
  { zone: 'central-zone', state: 'Uttar Pradesh' },
  { zone: 'northern-zone', state: 'Haryana' },
  { zone: 'western-zone', state: 'Maharashtra' },
  // Phase 2 pilot states (D14); each needs its Geofabrik zone file in .cache/osm/.
  { zone: 'eastern-zone', state: 'Bihar' },
  { zone: 'central-zone', state: 'Madhya Pradesh' },
  { zone: 'northern-zone', state: 'Rajasthan' },
  { zone: 'northern-zone', state: 'Punjab' },
  { zone: 'western-zone', state: 'Gujarat' },
  { zone: 'southern-zone', state: 'Andhra Pradesh' },
  { zone: 'southern-zone', state: 'Karnataka' },
  { zone: 'southern-zone', state: 'Kerala' },
  { zone: 'north-eastern-zone', state: 'Assam' },
];
/** OSM district names that differ from LGD's beyond what the fuzzy matcher accepts (OSM → LGD). */
const DISTRICT_ALIASES: Record<string, string> = {
  Badaun: 'Budaun',
  'Lakhimpur Kheri': 'Kheri',
  Sharavasti: 'Shrawasti',
  'Sant Ravidas Nagar': 'Bhadohi',
  Gurgaon: 'Gurugram',
};
const PLACE_KINDS = new Set(['village', 'hamlet', 'town', 'isolated_dwelling', 'neighbourhood', 'suburb']);
/** ~100 m: keeps each state's outlines near 200 KB. */
const SIMPLIFY_DEG = 0.001;

/** Build output (the script's report; no personal data). */
const say = (line: string) => void process.stdout.write(`${line}\n`);

const root = fileURLToPath(new URL('../.cache/', import.meta.url));

// ---------- OSM PBF reading (format: osm.pbf fileformat / osmformat .proto) ----------
interface Block {
  strings: string[];
  gran: number;
  latOff: number;
  lonOff: number;
  groups: { start: number; end: number }[];
  pbf: Pbf;
}

function* blocks(file: string): Generator<Block> {
  const buf = readFileSync(file);
  let pos = 0;
  while (pos < buf.length) {
    const hlen = buf.readUInt32BE(pos);
    pos += 4;
    const h = new Pbf(buf.subarray(pos, pos + hlen)).readFields((tag: number, r: { type: string; size: number }, p: Pbf) => {
      if (tag === 1) r.type = p.readString();
      else if (tag === 3) r.size = p.readVarint();
    }, { type: '', size: 0 });
    pos += hlen;
    const blob = buf.subarray(pos, pos + h.size);
    pos += h.size;
    if (h.type !== 'OSMData') continue;
    const b = new Pbf(blob).readFields((tag: number, r: { raw?: Uint8Array; z?: Uint8Array }, p: Pbf) => {
      if (tag === 1) r.raw = p.readBytes();
      else if (tag === 3) r.z = p.readBytes();
    }, {} as { raw?: Uint8Array; z?: Uint8Array });
    const data = b.raw ?? (b.z ? inflateSync(b.z) : null);
    if (!data) continue;
    const pbf = new Pbf(data);
    const block: Block = { strings: [], gran: 100, latOff: 0, lonOff: 0, groups: [], pbf };
    pbf.readFields((tag: number, r: Block, p: Pbf) => {
      if (tag === 1) {
        const end = p.readVarint() + p.pos;
        const dec = new TextDecoder();
        while (p.pos < end) {
          p.readVarint(); // field key (1, bytes)
          r.strings.push(dec.decode(p.readBytes()));
        }
      } else if (tag === 2) {
        const len = p.readVarint();
        r.groups.push({ start: p.pos, end: p.pos + len });
        p.pos += len;
      } else if (tag === 17) r.gran = p.readVarint();
      else if (tag === 19) r.latOff = p.readVarint(true);
      else if (tag === 20) r.lonOff = p.readVarint(true);
    }, block);
    yield block;
  }
}

type Tags = Record<string, string>;
interface Visitor {
  node?: (id: number, lat: number, lng: number, tags: Tags | null) => void;
  way?: (id: number, refs: number[], tags: Tags) => void;
  relation?: (id: number, tags: Tags, members: { type: number; ref: number; role: string }[]) => void;
}

function tagsOf(keys: number[], vals: number[], s: string[]): Tags {
  const t: Tags = {};
  for (let i = 0; i < keys.length; i++) t[s[keys[i]!]!] = s[vals[i]!]!;
  return t;
}

function scan(file: string, v: Visitor): void {
  for (const b of blocks(file)) {
    const p = b.pbf;
    const deg = (off: number, raw: number) => (off + b.gran * raw) * 1e-9;
    for (const g of b.groups) {
      p.pos = g.start;
      while (p.pos < g.end) {
        const key = p.readVarint();
        const tag = key >> 3;
        const len = p.readVarint();
        const end = p.pos + len;
        if (tag === 2 && v.node) {
          // DenseNodes
          let ids: number[] = [], lats: number[] = [], lons: number[] = [], kv: number[] = [];
          while (p.pos < end) {
            const k = p.readVarint();
            const t = k >> 3;
            if (t === 1) ids = p.readPackedSVarint();
            else if (t === 8) lats = p.readPackedSVarint();
            else if (t === 9) lons = p.readPackedSVarint();
            else if (t === 10) kv = p.readPackedVarint();
            else p.skip(k);
          }
          let id = 0, lat = 0, lon = 0, j = 0;
          for (let i = 0; i < ids.length; i++) {
            id += ids[i]!;
            lat += lats[i]!;
            lon += lons[i]!;
            let tags: Tags | null = null;
            if (kv.length) {
              while (j < kv.length && kv[j] !== 0) {
                (tags ??= {})[b.strings[kv[j]!]!] = b.strings[kv[j + 1]!]!;
                j += 2;
              }
              j++;
            }
            v.node(id, deg(b.latOff, lat), deg(b.lonOff, lon), tags);
          }
        } else if (tag === 3 && v.way) {
          let id = 0, keys: number[] = [], vals: number[] = [], refs: number[] = [];
          while (p.pos < end) {
            const k = p.readVarint();
            const t = k >> 3;
            if (t === 1) id = p.readVarint();
            else if (t === 2) keys = p.readPackedVarint();
            else if (t === 3) vals = p.readPackedVarint();
            else if (t === 8) refs = p.readPackedSVarint();
            else p.skip(k);
          }
          let r = 0;
          v.way(id, refs.map((d) => (r += d)), tagsOf(keys, vals, b.strings));
        } else if (tag === 4 && v.relation) {
          let id = 0, keys: number[] = [], vals: number[] = [], roles: number[] = [], mem: number[] = [], types: number[] = [];
          while (p.pos < end) {
            const k = p.readVarint();
            const t = k >> 3;
            if (t === 1) id = p.readVarint();
            else if (t === 2) keys = p.readPackedVarint();
            else if (t === 3) vals = p.readPackedVarint();
            else if (t === 8) roles = p.readPackedVarint();
            else if (t === 9) mem = p.readPackedSVarint();
            else if (t === 10) types = p.readPackedVarint();
            else p.skip(k);
          }
          let r = 0;
          v.relation(id, tagsOf(keys, vals, b.strings), mem.map((d, i) => ({ type: types[i]!, ref: (r += d), role: b.strings[roles[i]!] ?? '' })));
        }
        p.pos = end;
      }
    }
  }
}

// ---------- build ----------
const bboxOf = (rings: number[][]): BBox => {
  const b: BBox = [180, 90, -180, -90];
  for (const r of rings)
    for (let i = 0; i < r.length; i += 2) {
      b[0] = Math.min(b[0], r[i]!);
      b[1] = Math.min(b[1], r[i + 1]!);
      b[2] = Math.max(b[2], r[i]!);
      b[3] = Math.max(b[3], r[i + 1]!);
    }
  return b;
};

/** Closed rings of node ids → simplified flat [lng,lat,…] rings at 3 decimals. */
function flatRings(rings: number[][], coords: Map<number, [number, number]>): number[][] {
  const out: number[][] = [];
  for (const ring of rings) {
    const pts = ring.map((n) => coords.get(n)).filter((c): c is [number, number] => !!c);
    if (pts.length < 4) continue;
    const closed = pts[0]![0] === pts[pts.length - 1]![0] && pts[0]![1] === pts[pts.length - 1]![1] ? pts : [...pts, pts[0]!];
    let ll = closed.map(([lat, lng]) => [lng, lat]);
    try {
      ll = simplify(polygon([ll]), { tolerance: SIMPLIFY_DEG, highQuality: false }).geometry.coordinates[0]!;
    } catch {
      // A ring simplify cannot handle stays as it is.
    }
    if (ll.length >= 4) out.push(ll.flatMap(([x, y]) => [round3(x!), round3(y!)]));
  }
  return out;
}

function lgdData() {
  const entries = JSON.parse(readFileSync(`${root}places/batch-0.json`, 'utf8')) as { key: string; value: string }[];
  const get = (k: string) => entries.find((e) => e.key === k)?.value;
  const states = JSON.parse(get(PLACES_STATES_KEY) ?? '[]') as { lgd: string; name: { en: string } }[];
  const districts = JSON.parse(get(PLACES_DISTRICTS_KEY) ?? '[]') as PlaceDistrict[];
  const parts = entries.filter((e) => e.key.startsWith('places:v1:vil:'));
  const villages = new Map<string, PlaceVillage[]>();
  for (const d of districts) {
    for (const p of parts.filter((x) => x.key.startsWith(`places:v1:vil:${d.stateLgd}:`))) {
      const list = sliceDistrict(p.value, d.lgd);
      if (list) villages.set(d.lgd, list);
    }
  }
  return { states, districts, villages };
}

function main() {
  const remote = process.argv.includes('--remote');
  if (!existsSync(`${root}places/batch-0.json`)) throw new Error('Run places:build first (needs .cache/places/batch-0.json).');
  const lgd = lgdData();
  const out: [string, string][] = [];
  const index: PolygonIndex = [];

  // `--zone=central-zone` builds one zone only (a quick check; the upload needs all of them).
  const only = process.argv.find((a) => a.startsWith('--zone='))?.slice(7);
  if (remote && only) throw new Error('Upload needs every zone: drop --zone.');
  for (const t of TARGETS.filter((x) => !only || x.zone === only)) {
    const file = `${root}osm/${t.zone}-latest.osm.pbf`;
    if (!existsSync(file)) {
      // M1 needs only the pilot states: a dry run skips a missing zone; an upload needs every zone.
      if (remote) throw new Error(`Missing ${file}`);
      say(`\n== ${t.state}: skipped, no ${file}`);
      continue;
    }
    const state = lgd.states.find((s) => s.name.en.toLowerCase() === t.state.toLowerCase());
    if (!state) throw new Error(`No LGD state ${t.state}`);
    const stateDistricts = lgd.districts.filter((d) => d.stateLgd === state.lgd);
    say(`\n== ${t.state} (${t.zone}): ${stateDistricts.length} LGD districts`);

    // Pass 1: district relations (admin_level 5).
    const rels: { name: string; level: string; ways: number[] }[] = [];
    scan(file, {
      relation: (_id, tags, members) => {
        if (tags.boundary !== 'administrative' || tags.admin_level !== '5') return;
        const raw = tags['name:en'] ?? tags.name ?? '';
        const plain = raw.replace(/ District$/i, '');
        const name = DISTRICT_ALIASES[plain] ?? plain;
        rels.push({ name, level: tags.admin_level, ways: members.filter((m) => m.type === 1 && m.role !== 'subarea' && m.role !== 'admin_centre').map((m) => m.ref) });
      },
    });
    const wantWays = new Set(rels.flatMap((r) => r.ways));
    // Pass 2: those ways' node lists.
    const ways = new Map<number, number[]>();
    scan(file, { way: (id, refs) => void (wantWays.has(id) && ways.set(id, refs)) });
    const wantNodes = new Set<number>();
    for (const refs of ways.values()) for (const n of refs) wantNodes.add(n);
    // Pass 3: their coordinates, and every named place node.
    const coords = new Map<number, [number, number]>();
    const places: OsmPlace[] = [];
    scan(file, {
      node: (id, lat, lng, tags) => {
        if (wantNodes.has(id)) coords.set(id, [lat, lng]);
        if (tags?.place && PLACE_KINDS.has(tags.place)) {
          const names = Object.entries(tags)
            .filter(([k]) => k === 'name' || k.startsWith('name:') || k === 'alt_name' || k === 'old_name')
            .map(([, v]) => v);
          if (names.length) places.push({ lat, lng, names });
        }
      },
    });

    const districtRels = rels.filter((r) => r.level === '5');
    // OSM district names → LGD, only among this state's districts.
    const match = matchDistricts(
      districtRels.map((r) => [t.state, r.name] as [string, string]),
      [{ lgd: state.lgd, name: t.state }],
      stateDistricts.map((d) => ({ lgd: d.lgd, stateLgd: d.stateLgd, name: d.name.en })),
    );
    // Every outline whose name matches one of this state's LGD districts is a candidate. A
    // same-named district of a neighbouring state is the one far from this state's other districts.
    const candidates = new Map<string, { bbox: BBox; rings: number[][] }[]>();
    const missed: string[] = [];
    for (const r of districtRels) {
      const rings = flatRings(stitchRings(r.ways.map((w) => ways.get(w) ?? [])), coords);
      if (!rings.length) continue;
      const m = match.map[`${t.state}|${r.name}`];
      if (!m) {
        missed.push(r.name);
        continue;
      }
      (candidates.get(m[1]) ?? candidates.set(m[1], []).get(m[1])!).push({ bbox: bboxOf(rings), rings });
    }
    const centre = (b: BBox) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] as const;
    const sure = [...candidates.values()].filter((c) => c.length === 1).map((c) => centre(c[0]!.bbox));
    const core = sure.length ? [sure.reduce((a, c) => a + c[0], 0) / sure.length, sure.reduce((a, c) => a + c[1], 0) / sure.length] : [0, 0];
    const far = (b: BBox) => Math.hypot(centre(b)[0] - core[0]!, centre(b)[1] - core[1]!);
    const polys: DistrictPolygons['districts'] = [...candidates].map(([lgdCode, list]) => {
      const best = list.reduce((a, c) => (far(c.bbox) < far(a.bbox) ? c : a));
      return { lgd: lgdCode, bbox: best.bbox, rings: best.rings };
    });
    const covered = new Set(polys.map((p) => p.lgd));
    const noOutline = stateDistricts.filter((d) => !covered.has(d.lgd)).map((d) => d.name.en);
    say(`district outlines: ${polys.length}/${stateDistricts.length}${missed.length ? ` (${missed.length} OSM districts of other states in this extract skipped)` : ''}${noOutline.length ? `; LGD districts without outline: ${noOutline.join(', ')}` : ''}`);

    const sb = bboxOf(polys.flatMap((p) => p.rings));
    const dp: DistrictPolygons = { stateLgd: state.lgd, bbox: sb, districts: polys };
    index.push({ stateLgd: state.lgd, bbox: sb });
    out.push([placesPolyKey(state.lgd), JSON.stringify(dp)]);

    const districtOf = (lng: number, lat: number) => {
      for (const d of polys) if (inBox(d.bbox, lng, lat) && inRings(d.rings, lng, lat)) return d.lgd;
      return null;
    };
    const vm = matchVillages(places, districtOf, new Map(stateDistricts.map((d) => [d.lgd, lgd.villages.get(d.lgd) ?? []])));
    const total = stateDistricts.reduce((n, d) => n + (lgd.villages.get(d.lgd)?.length ?? 0), 0);
    for (const d of stateDistricts) {
      const vills = lgd.villages.get(d.lgd) ?? [];
      const rows = vills.filter((v) => vm.coords.has(v[0])).map((v) => [v[0], ...vm.coords.get(v[0])!] as [string, number, number]);
      // D8: district centre + box and sub-district centres, so locate needs this one key.
      const loc = locLines(
        polys.find((p) => p.lgd === d.lgd)?.bbox,
        new Map(vills.map((v) => [v[0], v[3]])),
        new Map(rows.map(([l, a, b]) => [l, [a, b] as [number, number]])),
        vills.map((v) => v[3]),
      );
      const text = [geoLines(rows), loc].filter(Boolean).join('\n');
      if (text) out.push([placesGeoKey(d.lgd), text]);
    }
    const pct = total ? Math.round((vm.coords.size / total) * 1000) / 10 : 0;
    say(
      `OSM place nodes: ${places.length} (${vm.placesInDistricts} inside matched districts) · LGD villages matched: ${vm.coords.size}/${total} = ${pct}% · ambiguous ${vm.ambiguous} · conflicts ${vm.conflicts} · outlines ${Math.round(JSON.stringify(dp).length / 1024)} KB`,
    );
  }
  out.push([PLACES_POLY_INDEX_KEY, JSON.stringify(index)]);

  const file = `${root}places/osm-batch.json`;
  writeFileSync(file, JSON.stringify(out.map(([key, value]) => ({ key, value }))));
  say(`\n${out.length} KV keys written to ${file}`);
  if (remote) {
    if (out.length > 1000) throw new Error('More than 1,000 keys (the KV free tier daily writes).');
    const res = spawnSync('pnpm', ['exec', 'wrangler', 'kv', 'bulk', 'put', file, '--binding', 'KV', '--remote'], { stdio: 'inherit', shell: process.platform === 'win32' });
    if (res.status !== 0) throw new Error('wrangler kv bulk put failed');
  }
}

main();
