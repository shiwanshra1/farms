#!/usr/bin/env node
// Checks that the current track branch only changed files in its own lane.
// Usage: pnpm check:lane            (compares with origin/main)
//        node scripts/check-lane.mjs --branch track/app --base origin/main
// Rules live in coordination/lanes.json. No dependencies on purpose.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const sh = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();

const branch =
  arg('--branch') ?? process.env.GITHUB_HEAD_REF ?? sh('git rev-parse --abbrev-ref HEAD');
const base = arg('--base') ?? 'origin/main';
const lanes = JSON.parse(readFileSync(new URL('../coordination/lanes.json', import.meta.url)));

const track = Object.entries(lanes.tracks).find(([, t]) => t.branch === branch)?.[0];
if (!track) {
  console.log(`Branch "${branch}" is not a track branch. Lane check skipped.`);
  process.exit(0);
}

let changed;
try {
  const mergeBase = sh(`git merge-base ${base} HEAD`);
  changed = sh(`git diff --name-only ${mergeBase} HEAD`).split('\n').filter(Boolean);
} catch {
  console.error(`Could not compare with ${base}. Run "git fetch origin" first.`);
  process.exit(1);
}

const inList = (file, list = []) => list.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p));
const own = lanes.tracks[track].owns;
const warnOnly = lanes.founderGatedWarnOnly?.[track] ?? [];
const owner = (file) =>
  Object.entries(lanes.tracks).find(([, t]) => inList(file, t.owns))?.[0] ?? 'founder';

const errors = [];
const warnings = [];
for (const file of changed) {
  if (inList(file, own) || inList(file, lanes.anyTrack)) continue;
  if (inList(file, warnOnly)) warnings.push(file);
  else errors.push(`${file}  (owned by: ${owner(file)})`);
}

console.log(`Lane check for ${branch} (${lanes.tracks[track].agent}): ${changed.length} changed file(s).`);
if (warnings.length) {
  console.log('\nFOUNDER CHECK NEEDED — shared or root files changed (allowed for this track only with your OK):');
  for (const w of warnings) console.log(`  ! ${w}`);
}
if (errors.length) {
  console.error('\nOUTSIDE THIS LANE — undo these changes or ask the owning track:');
  for (const e of errors) console.error(`  x ${e}`);
  process.exit(1);
}
console.log('\nLane check passed.');
