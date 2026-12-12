#!/usr/bin/env node
// Runs `expo run:android` with a short Java temp folder for Unix-domain sockets.
// On some Windows PCs (8.3 short names in TEMP) Java's NIO selector fails with
// "Unable to establish loopback connection", which breaks Gradle. This avoids it.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const tmp = fileURLToPath(new URL('../.java-tmp', import.meta.url));
mkdirSync(tmp, { recursive: true });
const flag = `-Djdk.net.unixdomain.tmpdir=${tmp.replaceAll('\\', '/')}`;
const env = { ...process.env };
if (!env.JAVA_TOOL_OPTIONS?.includes('jdk.net.unixdomain.tmpdir')) {
  env.JAVA_TOOL_OPTIONS = [env.JAVA_TOOL_OPTIONS, flag].filter(Boolean).join(' ');
}
// The NDK breaks when the SDK path has spaces (CMake falls back to 8.3 names and clang++
// runs as C). Prefer a space-free junction such as C:\dev\android-sdk if one exists.
const sdk = env.ANDROID_HOME ?? env.ANDROID_SDK_ROOT ?? '';
if (!sdk || sdk.includes(' ')) {
  const alias = 'C:/dev/android-sdk';
  if (existsSync(alias)) {
    env.ANDROID_HOME = alias;
    env.ANDROID_SDK_ROOT = alias;
  } else if (sdk) {
    console.warn('Android SDK path has spaces; native builds may fail. See apps/mobile/README.md.');
  }
}
// android/ is generated once; expo run:android does not refresh google-services.json after that.
// Keep it in step with the config app.config.ts picks (real file if present, else the demo one),
// or Firestore ends up on a different project than Auth and the API.
const appDir = fileURLToPath(new URL('..', import.meta.url));
const gsSource = existsSync(`${appDir}/google-services.json`) ? 'google-services.json' : 'google-services.demo.json';
const gsTarget = `${appDir}/android/app/google-services.json`;
if (existsSync(`${appDir}/android/app`)) {
  const want = readFileSync(`${appDir}/${gsSource}`, 'utf8');
  if (!existsSync(gsTarget) || readFileSync(gsTarget, 'utf8') !== want) {
    copyFileSync(`${appDir}/${gsSource}`, gsTarget);
    process.stdout.write(`Updated android/app/google-services.json from ${gsSource}.\n`);
  }
}
// Pin the SDK and the newest CMake (3.31+ ships ninja 1.12, which handles Windows long paths;
// also turn on LongPathsEnabled). android/ is generated, so write local.properties every run.
const sdkDir = env.ANDROID_HOME ?? env.ANDROID_SDK_ROOT;
if (sdkDir && existsSync(new URL('../android', import.meta.url))) {
  const num = (v) => v.split('.').map(Number);
  const newer = (a, b) => { const [x, y] = [num(a), num(b)]; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] ?? 0) - (y[i] ?? 0); return 0; };
  const cmakeRoot = `${sdkDir}/cmake`;
  const versions = existsSync(cmakeRoot) ? readdirSync(cmakeRoot).filter((v) => /^\d+\.\d+\.\d+$/.test(v)) : [];
  const best = versions.sort(newer).at(-1);
  const lines = [`sdk.dir=${sdkDir.replaceAll('\\', '/')}`];
  if (best && newer(best, '3.31.0') >= 0) lines.push(`cmake.dir=${cmakeRoot.replaceAll('\\', '/')}/${best}`);
  else console.warn('CMake 3.31+ not found in the Android SDK; C++ builds may hit the 260-character path limit.');
  writeFileSync(new URL('../android/local.properties', import.meta.url), lines.join('\n') + '\n');
}
const args = process.argv.slice(2);
// Metro port 8081 (AGENTS.md), unless the caller builds without the bundler.
const port = args.includes('--no-bundler') ? [] : ['--port', '8081'];
const result = spawnSync('npx', ['expo', 'run:android', ...port, ...args], {
  stdio: 'inherit',
  env,
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
