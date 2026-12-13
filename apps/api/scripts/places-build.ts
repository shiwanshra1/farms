/**
 * Pan-India places (UX 1.1 §6.2, §18) from the Local Government Directory, via the open Parquet
 * mirror's index. Runs on the founder's PC.
 *   pnpm --filter @anvaddya/api places:build              download + build + print counts (dry run)
 *   pnpm --filter @anvaddya/api places:build --remote     ... then upload changed keys to production KV
 * Files land in apps/api/.cache/ (git-ignored). The upload is resumable: `.cache/places/manifest.json`
 * remembers what is already in KV, so a re-run sends only changed keys, and the script refuses to
 * send more than 1,000 (the KV free tier's daily writes). Source: Local Government Directory, MoPR.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import * as data from '@anvaddya/content';
import { buildPlaces, type ContentDistrict, type LgdRows } from '../src/places/build';
import { PLACES_META_KEY } from '../src/places/store';

const INDEX_URL = 'https://ramseraph.github.io/opendata/lgd/data/metadata.json';
const MAX_WRITES = 1000;
/** wrangler `kv bulk put` takes up to 10,000 keys and 100 MB per call; stay well under. */
const BATCH_BYTES = 40 * 1024 * 1024;

const root = fileURLToPath(new URL('../.cache/', import.meta.url));
const lgdDir = `${root}lgd/`;
const outDir = `${root}places/`;
const manifestFile = `${outDir}manifest.json`;

interface IndexEntry {
  daily?: { file?: { url: string; size: number; sha256: string }; rows?: number; observed_on?: string };
}

async function download(url: string, sha256: string): Promise<string> {
  const file = `${lgdDir}${url.split('/').pop()}`;
  if (existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex') === sha256) return file;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed (${res.status}): ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (createHash('sha256').update(buf).digest('hex') !== sha256) throw new Error(`checksum mismatch: ${url}`);
  writeFileSync(file, buf);
  return file;
}

async function read<T>(file: string, columns: string[]): Promise<T[]> {
  const b = readFileSync(file);
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  return (await parquetReadObjects({ file: ab, columns, compressors })) as T[];
}

function wrangler(args: string[]): void {
  const res = spawnSync('pnpm', ['exec', 'wrangler', ...args], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (res.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed`);
}

async function main() {
  const flags = process.argv.slice(2);
  const remote = flags.includes('--remote');
  mkdirSync(lgdDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });

  const index = (await (await fetch(INDEX_URL)).json()) as { datasets: Record<string, IndexEntry> };
  const need = ['states', 'districts', 'subdistricts', 'villages', 'pincode_villages'] as const;
  const files: Record<string, string> = {};
  let observed = '';
  for (const k of need) {
    const f = index.datasets[k]?.daily?.file;
    if (!f) throw new Error(`index has no ${k}`);
    files[k] = await download(f.url, f.sha256);
    observed = index.datasets[k]?.daily?.observed_on ?? observed;
  }
  const version = `lgd-${observed}`;

  const rows: LgdRows = {
    states: await read(files.states!, ['state_code', 'state_name', 'state_name_local']),
    districts: await read(files.districts!, ['district_code', 'district_name', 'state_code']),
    subdistricts: await read(files.subdistricts!, ['subdistrict_code', 'subdistrict_name', 'district_code']),
    villages: await read(files.villages!, ['village_code', 'village_name', 'village_name_local', 'village_status', 'district_code', 'subdistrict_code']),
    pins: await read(files.pincode_villages!, ['village_code', 'pincode']),
  };
  const built = buildPlaces(rows, version, data.districts as unknown as ContentDistrict[], new Date().toISOString());
  const c = built.meta.counts;
  const idx = (k: string) => index.datasets[k]?.daily?.rows ?? '?';
  process.stdout.write(
    `${version}\n` +
      `  states        ${c.states} (index ${idx('states')})\n` +
      `  districts     ${c.districts} (index ${idx('districts')})\n` +
      `  sub-districts ${c.subDistricts} (index ${idx('subdistricts')})\n` +
      `  villages      ${c.villages} inhabited (index ${idx('villages')} incl. uninhabited; tlb_villages ${idx('tlb_villages')})\n` +
      `  PIN codes     ${c.pins}\n`,
  );
  for (const w of built.warnings) process.stdout.write(`  ! ${w}\n`);

  // Meta's build time changes every run; compare it without that, so an unchanged re-run writes nothing.
  const comparable = (k: string, v: string) => (k === PLACES_META_KEY ? JSON.stringify({ ...(JSON.parse(v) as object), builtAt: '' }) : v);
  const hash = (k: string, v: string) => createHash('sha256').update(comparable(k, v)).digest('hex').slice(0, 16);
  const manifest: Record<string, string> = existsSync(manifestFile) ? (JSON.parse(readFileSync(manifestFile, 'utf8')) as Record<string, string>) : {};
  const changed = built.entries.filter(([k, v]) => manifest[k] !== hash(k, v));
  const bytes = built.entries.reduce((n, [, v]) => n + Buffer.byteLength(v), 0);
  let biggest: [string, number] = ['', 0];
  for (const [k, v] of built.entries) if (Buffer.byteLength(v) > biggest[1]) biggest = [k, Buffer.byteLength(v)];
  process.stdout.write(
    `  KV keys       ${built.entries.length} (${(bytes / 1048576).toFixed(1)} MiB; largest ${biggest[0]} ${(biggest[1] / 1048576).toFixed(2)} MiB)\n` +
      `  to write      ${changed.length} changed key(s)\n`,
  );
  if (changed.length > MAX_WRITES) {
    process.stderr.write(`Refusing: ${changed.length} writes is over the ${MAX_WRITES}/day KV free limit.\n`);
    process.exit(1);
  }
  if (!remote) {
    process.stdout.write('Dry run. Add --remote to upload the changed keys to the production KV namespace.\n');
    return;
  }
  if (!changed.length) {
    process.stdout.write('Nothing to upload.\n');
    return;
  }

  // Batches in build order, so meta (last) goes in the last batch, after all the data it versions.
  const batches: [string, string][][] = [[]];
  let size = 0;
  for (const e of changed) {
    const n = Buffer.byteLength(e[1]);
    if (size + n > BATCH_BYTES && batches.at(-1)!.length) {
      batches.push([]);
      size = 0;
    }
    batches.at(-1)!.push(e);
    size += n;
  }
  for (const [i, batch] of batches.entries()) {
    const file = `${outDir}batch-${i}.json`;
    writeFileSync(file, JSON.stringify(batch.map(([key, value]) => ({ key, value }))));
    wrangler(['kv', 'bulk', 'put', file, '--binding', 'KV', '--remote']);
    for (const [k, v] of batch) manifest[k] = hash(k, v);
    writeFileSync(manifestFile, JSON.stringify(manifest, null, 1));
    process.stdout.write(`  batch ${i + 1}/${batches.length}: ${batch.length} key(s) uploaded\n`);
  }
  process.stdout.write(`Published ${version}.\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  });
}
