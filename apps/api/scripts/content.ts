/**
 * Content bundle (B3).
 *   pnpm --filter @anvaddya/api content:build            validate + write dist/content-bundle.json
 *   pnpm --filter @anvaddya/api content:publish          same, then show what would be uploaded
 *   pnpm --filter @anvaddya/api content:publish --remote upload to the production KV namespace
 * Uploading needs `wrangler login` and the real KV id in wrangler.jsonc (founder's Cloudflare setup).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as data from '@anvaddya/content';
import { loadModel, type ModelFile } from '@anvaddya/shared';
import {
  buildBundle,
  CONTENT_BUNDLE_KEY,
  CONTENT_VERSION_KEY,
  ContentError,
} from '../src/content/bundle';
import {
  MAX_MODEL_NODES,
  ML_ACTIVE_KEY,
  ML_REGISTRY_KEY,
  SERVED_MODELS,
  mlModelKey,
  nodeCount,
} from '../src/ml/models';

export async function buildFromPackage(now = new Date(), models: unknown[] = []) {
  return buildBundle(
    {
      crops: data.crops,
      variants: data.variants,
      careTemplates: data.careTemplates,
      playbooks: data.playbooks,
      riskCalendar: data.riskCalendar,
      schemes: data.schemes,
      agroRegions: data.agroRegions,
      districts: data.districts,
      thresholds: data.thresholds,
      districtSoil: data.districtSoil,
      mandiPlaceholders: data.mandiPlaceholders,
      commodities: data.commodities,
      msp: data.msp,
      costs: data.costs,
      stateDefaultRegion: data.stateDefaultRegion,
      thresholds11: data.thresholds11,
      pilotRegions: data.pilotRegions,
      compatibility: data.compatibility,
      combos: data.combos,
      livestock: data.livestock,
      rotations: data.rotations,
      organic: data.organic,
      setup: data.setup,
      exports: data.exportsData,
      payTo: data.payTo,
      models,
    },
    now,
  );
}

/** Worker-only models may be this big (docs/PHASE_2_SPEC.md §6.8 stage 5). */
const MAX_MODEL_BYTES = 5 * 1024 * 1024;

/**
 * Trained model files (M6): every `packages/content/data/ml/*.json` except `active.json` must be a
 * valid model within the CPU and size budget; `active.json` ({ model id → modelVersion }) may only
 * name those files, for a model the Worker serves. Throws a readable error otherwise.
 */
export function readMlFiles(
  dir = fileURLToPath(new URL('../../../packages/content/data/ml/', import.meta.url)),
) {
  const files: { model: ModelFile; json: string }[] = [];
  const problems: string[] = [];
  let active: Record<string, string> = {};
  for (const name of readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    const json = readFileSync(`${dir}${name}`, 'utf8');
    if (name === 'active.json') {
      active = JSON.parse(json) as Record<string, string>;
      continue;
    }
    const model = loadModel(JSON.parse(json));
    if (!model) problems.push(`${name}: not a valid model file`);
    else if (json.length > MAX_MODEL_BYTES)
      problems.push(`${name}: ${(json.length / 1048576).toFixed(1)} MB, over 5 MB`);
    else if (nodeCount(model) > MAX_MODEL_NODES)
      problems.push(`${name}: ${nodeCount(model)} tree nodes, over ${MAX_MODEL_NODES}`);
    else files.push({ model, json });
  }
  for (const [id, version] of Object.entries(active)) {
    const f = files.find((x) => x.model.modelVersion === version);
    if (!(SERVED_MODELS as readonly string[]).includes(id))
      problems.push(`active.json: the Worker does not serve "${id}" yet`);
    else if (!f) problems.push(`active.json: no valid model file has modelVersion "${version}"`);
    else if (f.model.model !== id)
      problems.push(`active.json: "${version}" is a ${f.model.model} model, not ${id}`);
  }
  if (problems.length) throw new ContentError(problems.join('\n'));
  return { files, active };
}

function wrangler(args: string[]): void {
  const res = spawnSync('pnpm', ['exec', 'wrangler', ...args], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed`);
}

async function main() {
  const [cmd = 'build', ...flags] = process.argv.slice(2);
  let ml: ReturnType<typeof readMlFiles>;
  try {
    ml = readMlFiles();
  } catch (e) {
    process.stderr.write(
      `Model files are not valid:\n${e instanceof Error ? e.message : String(e)}\n`,
    );
    process.exit(1);
  }
  // M7: every model not marked serverOnly rides in the bundle for the phone.
  const phoneModels = ml.files.filter((f) => !f.model.serverOnly).map((f) => f.model);
  let built;
  try {
    built = await buildFromPackage(new Date(), phoneModels);
  } catch (e) {
    process.stderr.write(
      `Content is not valid:\n${e instanceof ContentError ? e.message : String(e)}\n`,
    );
    process.exit(1);
  }
  const { bundle, json } = built;
  const dir = fileURLToPath(new URL('../dist/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const file = `${dir}content-bundle.json`;
  writeFileSync(file, json);
  process.stdout.write(
    `Content bundle ${bundle.version}: ${bundle.crops.length} crops, ${bundle.variants.length} variants, ` +
      `${bundle.schemes.length} schemes, ${bundle.commodities?.length ?? 0} commodities, ${bundle.msp?.length ?? 0} MSP rows, ${bundle.costs?.length ?? 0} cost rows, ${bundle.combos?.length ?? 0} combos, ${bundle.livestock?.length ?? 0} livestock units, ${(json.length / 1024).toFixed(1)} KiB → ${file}\n`,
  );
  process.stdout.write(
    `Models: ${ml.files.length} file(s), ${phoneModels.length} for the phone, active ${JSON.stringify(ml.active)}.\n`,
  );
  if (cmd !== 'publish') return;
  if (!flags.includes('--remote')) {
    process.stdout.write('Dry run. Add --remote to upload to the production KV namespace.\n');
    return;
  }
  // Bundle first, version last: a phone never sees a version whose bundle is missing.
  wrangler(['kv', 'key', 'put', CONTENT_BUNDLE_KEY, '--path', file, '--binding', 'KV', '--remote']);
  wrangler([
    'kv',
    'key',
    'put',
    CONTENT_VERSION_KEY,
    bundle.version,
    '--binding',
    'KV',
    '--remote',
  ]);
  process.stdout.write(`Published ${bundle.version}.\n`);
  // Models first, the active list last: the Worker never points at a missing model.
  for (const f of ml.files) {
    const path = `${dir}${f.model.modelVersion.replace(/[^A-Za-z0-9._@-]/g, '_')}.model.json`;
    writeFileSync(path, f.json);
    wrangler([
      'kv',
      'key',
      'put',
      mlModelKey(f.model.modelVersion),
      '--path',
      path,
      '--binding',
      'KV',
      '--remote',
    ]);
  }
  // Registry (console ML page) before the active list.
  const registry = ml.files.map((f) => ({
    model: f.model.model,
    modelVersion: f.model.modelVersion,
    trainedAt: f.model.trainedAt,
    dataVersion: f.model.dataVersion,
    serverOnly: f.model.serverOnly,
    metrics: f.model.metrics,
    nodes: nodeCount(f.model),
    bytes: f.json.length,
  }));
  const regPath = `${dir}ml-registry.json`;
  writeFileSync(regPath, JSON.stringify(registry));
  wrangler(['kv', 'key', 'put', ML_REGISTRY_KEY, '--path', regPath, '--binding', 'KV', '--remote']);
  wrangler([
    'kv',
    'key',
    'put',
    ML_ACTIVE_KEY,
    JSON.stringify(ml.active),
    '--binding',
    'KV',
    '--remote',
  ]);
  process.stdout.write(
    `Models: ${ml.files.length} uploaded, active ${JSON.stringify(ml.active)}.\n`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) void main();
