import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 30000,
    hookTimeout: 30000,
    // Run test files one at a time in a single worker: each suite boots its own embedded
    // PostgreSQL (PGlite/WASM), and parallel workers exhaust memory on 8 GB Windows machines.
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    fileParallelism: false,
  },
});
