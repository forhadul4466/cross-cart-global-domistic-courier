import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  // Inline PostCSS config so Vite never walks up to a parent directory and
  // picks up an unrelated postcss.config.* outside this repo.
  css: {
    postcss: { plugins: [] },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules', 'tests'],
    },
    setupFiles: ['./tests/setup.ts'],
    testTimeout: 30000,
    // In-memory MongoDB replica-set startup (binary launch + election) can
    // exceed 30s on cold Windows/CI hosts; the instance launch timeout in
    // src/infrastructure/database/mongoose.ts is 60s.
    hookTimeout: 120000,
    pool: 'forks',
    // Each integration file starts its own single-node Mongo replica set on
    // Windows/CI. Running many files at once starves the primary election and
    // produces random "waiting for a Primary" timeouts, so keep files serial.
    fileParallelism: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@core': path.resolve(__dirname, './src/core'),
      '@modules': path.resolve(__dirname, './src/modules'),
      '@config': path.resolve(__dirname, './src/config'),
      '@infra': path.resolve(__dirname, './src/core/infrastructure'),
      '@dbmodels': path.resolve(__dirname, './src/infrastructure/database'),
    },
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
  },
});
