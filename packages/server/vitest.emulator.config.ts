import { defineConfig } from 'vitest/config';

// Run through `pnpm test:rules`, which starts the Auth and Firestore emulators.
export default defineConfig({
  test: { include: ['test-emulator/**/*.test.ts'], testTimeout: 20_000, fileParallelism: false },
});
