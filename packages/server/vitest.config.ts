import { defineConfig } from 'vitest/config';

// Unit tests only; `test-emulator/` needs the Firebase emulators (see vitest.emulator.config.ts).
export default defineConfig({ test: { include: ['test/**/*.test.ts'] } });
