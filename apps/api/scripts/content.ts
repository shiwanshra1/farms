/**
 * Content bundle (B3).
 *   pnpm --filter @anvaddya/api content:build            validate + write dist/content-bundle.json
 *   pnpm --filter @anvaddya/api content:publish          same, then show what would be uploaded
 *   pnpm --filter @anvaddya/api content:publish --remote upload to the production KV namespace
 * Uploading needs `wrangler login` and the real KV id in wrangler.jsonc (founder's Cloudflare setup).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as data from '@anvaddya/content';
import { buildBundle, CONTENT_BUNDLE_KEY, CONTENT_VERSION_KEY, ContentError } from '../src/content/bundle';

export async function buildFromPackage(now = new Date()) {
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
    },
    now,
  );
}

function wrangler(args: string[]): void {
  const res = spawnSync('pnpm', ['exec', 'wrangler', ...args], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (res.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed`);
}

async function main() {
  const [cmd = 'build', ...flags] = process.argv.slice(2);
  let built;
  try {
    built = await buildFromPackage();
  } catch (e) {
    process.stderr.write(`Content is not valid:\n${e instanceof ContentError ? e.message : String(e)}\n`);
    process.exit(1);
  }
  const { bundle, json } = built;
  const dir = fileURLToPath(new URL('../dist/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const file = `${dir}content-bundle.json`;
  writeFileSync(file, json);
  process.stdout.write(
    `Content bundle ${bundle.version}: ${bundle.crops.length} crops, ${bundle.variants.length} variants, ` +
      `${bundle.schemes.length} schemes, ${bundle.commodities?.length ?? 0} commodities, ${bundle.msp?.length ?? 0} MSP rows, ${bundle.costs?.length ?? 0} cost rows, ${(json.length / 1024).toFixed(1)} KiB → ${file}\n`,
  );
  if (cmd !== 'publish') return;
  if (!flags.includes('--remote')) {
    process.stdout.write('Dry run. Add --remote to upload to the production KV namespace.\n');
    return;
  }
  // Bundle first, version last: a phone never sees a version whose bundle is missing.
  wrangler(['kv', 'key', 'put', CONTENT_BUNDLE_KEY, '--path', file, '--binding', 'KV', '--remote']);
  wrangler(['kv', 'key', 'put', CONTENT_VERSION_KEY, bundle.version, '--binding', 'KV', '--remote']);
  process.stdout.write(`Published ${bundle.version}.\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) void main();
