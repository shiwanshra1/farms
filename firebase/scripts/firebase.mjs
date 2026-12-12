// Runs the pinned firebase-tools CLI from this folder (where firebase.json lives).
// - Project: `--project` if given, else FIREBASE_PROJECT, else the default in the git-ignored
//   .firebaserc, else `demo-anvaddya` (a demo project never touches real Firebase).
// - Windows: Java's NIO needs a short temp dir for its loopback pipe, or the Firestore
//   emulator fails with "Unable to establish loopback connection" when TEMP has an 8.3 name.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);

if (!args.includes('--project')) {
  let project = process.env.FIREBASE_PROJECT;
  const rc = `${here}/.firebaserc`;
  if (!project && existsSync(rc)) {
    project = JSON.parse(readFileSync(rc, 'utf8'))?.projects?.default;
  }
  args.push('--project', project || 'demo-anvaddya');
}

const env = { ...process.env };
if (process.platform === 'win32' && !env.JAVA_TOOL_OPTIONS?.includes('jdk.net.unixdomain.tmpdir')) {
  const tmp = fileURLToPath(new URL('../.java-tmp', import.meta.url)).replaceAll('\\', '/');
  mkdirSync(tmp, { recursive: true });
  env.JAVA_TOOL_OPTIONS = [env.JAVA_TOOL_OPTIONS, `-Djdk.net.unixdomain.tmpdir=${tmp}`]
    .filter(Boolean)
    .join(' ');
}

const cli = createRequire(import.meta.url).resolve('firebase-tools/lib/bin/firebase.js');
const child = spawn(process.execPath, [cli, ...args], { cwd: here, env, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 1));
