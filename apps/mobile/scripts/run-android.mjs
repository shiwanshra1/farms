#!/usr/bin/env node
// Runs `expo run:android` with a short Java temp folder for Unix-domain sockets.
// On some Windows PCs (8.3 short names in TEMP) Java's NIO selector fails with
// "Unable to establish loopback connection", which breaks Gradle. This avoids it.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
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
const args = process.argv.slice(2);
// Metro port 8081 (AGENTS.md), unless the caller builds without the bundler.
const port = args.includes('--no-bundler') ? [] : ['--port', '8081'];
const result = spawnSync('npx', ['expo', 'run:android', ...port, ...args], {
  stdio: 'inherit',
  env,
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
