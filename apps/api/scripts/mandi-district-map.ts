/**
 * UX 1.1 §7.4: builds `apps/api/data/agmark-district-map.json` (Agmarknet state|district → LGD).
 *   pnpm --filter @anvaddya/api mandi:district-map
 * Reads today's all-India prices (dataset 1, ~10 pages, 1 request a second) for the names in use,
 * keeps every pair already in the file, applies `overrides`, and prints what did not match so it
 * can be fixed by hand in `overrides`. Needs `places:build` to have cached the LGD files.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as data from '@anvaddya/content';
import { AGMARKNET_CURRENT, fetchAgmarknet, redactApiKey } from '@anvaddya/server';
import { matchDistricts, normaliseDistrict } from '../src/mandi/districtMatch';
import type { AgmarkDistrictMap } from '../src/mandi/districtMap';
import { stateIdOf } from '../src/places/build';
import { dataGovKey, readLgd, sleep } from './lgd';

const FILE = fileURLToPath(new URL('../data/agmark-district-map.json', import.meta.url));

export async function lgdNames() {
  const states = (await readLgd<{ state_code: string; state_name: string }>('states', ['state_code', 'state_name'])).map((s) => ({
    lgd: String(s.state_code),
    name: s.state_name.trim(),
  }));
  const districts = (await readLgd<{ district_code: string; district_name: string; state_code: string }>('districts', ['district_code', 'district_name', 'state_code'])).map(
    (d) => ({ lgd: String(d.district_code), name: d.district_name.trim(), stateLgd: String(d.state_code) }),
  );
  return { states, districts };
}

/** Rebuilds the map from `pairs` plus every pair already in the file. */
export async function writeDistrictMap(pairs: [string, string][]): Promise<AgmarkDistrictMap> {
  const old = JSON.parse(readFileSync(FILE, 'utf8')) as AgmarkDistrictMap;
  const all = new Map<string, [string, string]>();
  for (const k of [...Object.keys(old.map), ...old.unmatched, ...Object.keys(old.overrides)]) {
    const [s, d] = k.split('|');
    if (s && d) all.set(k, [s, d]);
  }
  for (const p of pairs) all.set(`${p[0]}|${p[1]}`, p);
  const { states, districts } = await lgdNames();
  const { map, unmatched } = matchDistricts([...all.values()], states, districts, old.overrides);

  const content: Record<string, string> = {};
  for (const c of data.districts as unknown as { id: string; stateId: string; name: { en: string } }[]) {
    const st = states.find((s) => stateIdOf(s.name) === c.stateId);
    const d = st && districts.find((x) => x.stateLgd === st.lgd && normaliseDistrict(x.name) === normaliseDistrict(c.name.en));
    if (d) content[c.id] = d.lgd;
  }
  const out: AgmarkDistrictMap = {
    version: new Date().toISOString().slice(0, 10),
    map: Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b))),
    overrides: old.overrides,
    content,
    unmatched,
  };
  writeFileSync(FILE, `${JSON.stringify(out, null, 1)}\n`);
  return out;
}

async function main() {
  const key = dataGovKey();
  const pairs: [string, string][] = [];
  for (let page = 0; page < 30; page++) {
    let r;
    try {
      r = await fetchAgmarknet(key, { resource: AGMARKNET_CURRENT, filters: {}, limit: 1000, offset: page * 1000 });
    } catch (e) {
      // eslint-disable-next-line preserve-caught-error -- the original error may quote the URL, which holds the key
      throw new Error(redactApiKey(e instanceof Error ? e.message : String(e), key));
    }
    for (const row of r.rows) pairs.push([row.state, row.district]);
    process.stdout.write(`page ${page + 1}: ${r.count} rows\n`);
    if (r.count < 1000) break;
    await sleep(1000);
  }
  const out = await writeDistrictMap(pairs);
  process.stdout.write(
    `Matched ${Object.keys(out.map).length} Agmarknet districts; ${out.unmatched.length} unmatched; content ${JSON.stringify(out.content)}\n`,
  );
  for (const u of out.unmatched) process.stdout.write(`  ? ${u}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  });
}
