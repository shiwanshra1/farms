/**
 * UX 1.1 §8.3 with the §18 fast path: 5 years of monthly mandi prices (from 2021-12) into D1
 * `mandi_series`, from Agmarknet's history (dataset 2). Runs on the founder's PC.
 *   pnpm --filter @anvaddya/api mandi:backfill fetch [--states "Uttar Pradesh,Haryana"]
 *       page the history per state × Phase 1 commodity (1 request/second, retries), launch states
 *       first, one result file per pair in .cache/mandi-backfill/ (a re-run skips finished pairs)
 *   pnpm --filter @anvaddya/api mandi:backfill sql      write part_N.sql files, ≤ 30,000 rows each, with
 *       series of pilot data districts only (D14); after changing the pilot list, delete loaded.json's
 *       entries for parts not yet run before writing the files again
 *   pnpm --filter @anvaddya/api mandi:backfill load     run the next unloaded file on remote D1
 *       (one a day: each row costs ~3 written rows with the indexes, D1 Free allows 100k a day);
 *       once every launch-state pair is loaded it sets KV `mandi:history:v1`, which lets the daily
 *       job prune daily rows older than 120 days.
 * The key is read from .dev.vars and never printed. Prices are public data.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AGMARKNET_HISTORY, CROP_COMMODITIES, fetchAgmarknet, redactApiKey, STATE_NAMES } from '@anvaddya/server';
import { MANDI_HISTORY_READY_KEY } from '../src/jobs/mandiImport';
import { AGMARK_DISTRICTS } from '../src/mandi/districtMap';
import { matchDistricts, pairKey } from '../src/mandi/districtMatch';
import { planFiles, rollUp, seriesUpsertSql, type PriceObs, type SeriesUpdate } from '../src/mandi/series';
import { isPilotDataDistrict } from '../src/pilot';
import { dataGovKey, sleep } from './lgd';
import { lgdNames, writeDistrictMap } from './mandi-district-map';

export const BACKFILL = {
  from: '2021-12-01',
  pageSize: 1000,
  rowsPerFile: 30_000,
  /** Launch states first (UX 1.1: history where farmers are, the rest after). */
  launchStates: ['UP', 'HR', 'MH'],
} as const;

const DIR = fileURLToPath(new URL('../.cache/mandi-backfill/', import.meta.url));
const TASKS = `${DIR}tasks/`;
const LOADED = `${DIR}loaded.json`;

interface TaskFile {
  state: string;
  commodity: string;
  pages: number;
  rows: number;
  unmatched: string[];
  series: SeriesUpdate[];
}

const taskFile = (state: string, commodity: string) => `${TASKS}${encodeURIComponent(state)}__${encodeURIComponent(commodity)}.json`;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

export function backfillStates(): string[] {
  const all = [...new Set(Object.keys(AGMARK_DISTRICTS.map).map((k) => k.split('|')[0]!))];
  const launch = BACKFILL.launchStates.map((id) => STATE_NAMES[id]!).filter((s) => all.includes(s));
  return [...launch, ...all.filter((s) => !launch.includes(s)).sort()];
}
export const backfillCommodities = () => [...new Set(Object.values(CROP_COMMODITIES).flat())];

async function page(key: string, state: string, commodity: string, offset: number) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchAgmarknet(key, {
        resource: AGMARKNET_HISTORY,
        filters: { State: state, Commodity: commodity },
        limit: BACKFILL.pageSize,
        offset,
        sortDesc: 'Arrival_Date',
      });
    } catch (e) {
      // eslint-disable-next-line preserve-caught-error -- the original error may quote the URL, which holds the key
      if (attempt >= 4) throw new Error(redactApiKey(e instanceof Error ? e.message : String(e), key));
      await sleep(5000 * 3 ** attempt);
    }
  }
}

async function fetchAll(only?: string[]) {
  const key = dataGovKey();
  mkdirSync(TASKS, { recursive: true });
  const states = backfillStates().filter((s) => !only || only.includes(s));
  const commodities = backfillCommodities();
  const newPairs: [string, string][] = [];
  // Older history uses district names that today's prices (the committed map) never saw:
  // match those on the fly against LGD, with the same rule and overrides.
  const known = new Map(Object.entries(AGMARK_DISTRICTS.map));
  const misses = new Set<string>();
  const lgd = await lgdNames();
  const lookup = (state: string, district: string): [string, string] | null => {
    const k = pairKey(state, district);
    const hit = known.get(k);
    if (hit) return hit;
    if (misses.has(k)) return null;
    const r = matchDistricts([[state, district]], lgd.states, lgd.districts, AGMARK_DISTRICTS.overrides);
    const m = r.map[k];
    if (m) {
      known.set(k, m);
      newPairs.push([state, district]);
    } else misses.add(k);
    return m ?? null;
  };
  for (const state of states) {
    for (const commodity of commodities) {
      const file = taskFile(state, commodity);
      if (existsSync(file)) continue;
      const obs: PriceObs[] = [];
      const unmatched = new Set<string>();
      let pages = 0;
      let rows = 0;
      for (let offset = 0; ; offset += BACKFILL.pageSize) {
        const r = await page(key, state, commodity, offset);
        pages++;
        rows += r.rows.length;
        let older = false;
        for (const row of r.rows) {
          if (row.date < BACKFILL.from) {
            older = true;
            continue;
          }
          const at = lookup(row.state, row.district);
          if (!at) {
            unmatched.add(`${row.state}|${row.district}`);
            continue;
          }
          obs.push({ district: at[1], market: row.market, commodity: row.commodity, date: row.date, modal: row.modal });
        }
        await sleep(1000);
        if (r.count < BACKFILL.pageSize || older) break;
      }
      // The current month is the daily roll-up's job.
      const thisMonth = ymd(new Date()).slice(0, 7);
      const series = rollUp(obs.filter((o) => o.date.slice(0, 7) < thisMonth));
      const out: TaskFile = { state, commodity, pages, rows, unmatched: [...unmatched].sort(), series };
      writeFileSync(file, JSON.stringify(out));
      for (const u of unmatched) newPairs.push(u.split('|') as [string, string]);
      process.stdout.write(`${state} · ${commodity}: ${pages} pages, ${obs.length} rows kept, ${series.length} series${unmatched.size ? `, ${unmatched.size} unmatched districts` : ''}\n`);
    }
  }
  if (newPairs.length) {
    const m = await writeDistrictMap(newPairs);
    process.stdout.write(`District map updated: ${Object.keys(m.map).length} matched, unmatched: ${m.unmatched.join('; ') || 'none'}.\nAdd overrides for any unmatched names, delete those pairs' task files and re-run "fetch".\n`);
  }
}

function tasksInOrder(): TaskFile[] {
  if (!existsSync(TASKS)) return [];
  const order = backfillStates();
  return readdirSync(TASKS)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(TASKS + f, 'utf8')) as TaskFile)
    .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || a.commodity.localeCompare(b.commodity));
}

function writeSql() {
  const tasks = tasksInOrder().map((t) => ({ ...t, series: t.series.filter((s) => isPilotDataDistrict(s.district)) }));
  const files = planFiles(tasks, BACKFILL.rowsPerFile);
  const today = ymd(new Date());
  files.forEach((f, i) => {
    writeFileSync(`${DIR}part_${i}.sql`, f.series.map((s) => seriesUpsertSql(s, today)).join('\n'));
    writeFileSync(`${DIR}part_${i}.json`, JSON.stringify({ rows: f.series.length, pairs: f.pairs }));
  });
  process.stdout.write(`${files.length} file(s), ${files.reduce((n, f) => n + f.series.length, 0)} rows (≤ ${BACKFILL.rowsPerFile} per file) in ${DIR}\n`);
}

function wrangler(args: string[]) {
  const res = spawnSync('pnpm', ['exec', 'wrangler', ...args], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (res.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed`);
}

function load() {
  const loaded: string[] = existsSync(LOADED) ? (JSON.parse(readFileSync(LOADED, 'utf8')) as string[]) : [];
  const parts = readdirSync(DIR).filter((f) => /^part_\d+\.sql$/.test(f)).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  const next = parts.find((p) => !loaded.includes(p));
  if (next) {
    wrangler(['d1', 'execute', 'DB', '--remote', '-y', `--file=${DIR}${next}`]);
    loaded.push(next);
    writeFileSync(LOADED, JSON.stringify(loaded));
    process.stdout.write(`Loaded ${next}. ${parts.length - loaded.length} file(s) left (one a day).\n`);
  } else process.stdout.write('Every file is loaded.\n');
  // History is ready for pruning once every launch-state pair is loaded.
  const launch = BACKFILL.launchStates.map((id) => STATE_NAMES[id]!);
  const loadedPairs = new Set(loaded.flatMap((p) => (JSON.parse(readFileSync(`${DIR}${p.replace('.sql', '.json')}`, 'utf8')) as { pairs: string[] }).pairs));
  const launchDone = launch.every((s) => backfillCommodities().every((c) => !existsSync(taskFile(s, c)) || loadedPairs.has(`${s}|${c}`)));
  const allFetched = launch.every((s) => backfillCommodities().every((c) => existsSync(taskFile(s, c))));
  if (launchDone && allFetched) {
    wrangler(['kv', 'key', 'put', MANDI_HISTORY_READY_KEY, ymd(new Date()), '--binding', 'KV', '--remote']);
    process.stdout.write('Launch-state history loaded: daily pruning is on.\n');
  }
}

async function main() {
  const [cmd = 'fetch', ...rest] = process.argv.slice(2);
  mkdirSync(DIR, { recursive: true });
  const i = rest.indexOf('--states');
  const only = i >= 0 ? rest[i + 1]?.split(',').map((s) => s.trim()) : undefined;
  if (cmd === 'fetch') await fetchAll(only);
  else if (cmd === 'sql') writeSql();
  else if (cmd === 'load') load();
  else throw new Error(`Unknown command ${cmd}: fetch | sql | load`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  });
}
