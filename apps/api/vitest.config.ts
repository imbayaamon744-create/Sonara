import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // SWC (not esbuild) so Nest's decorator metadata is emitted in tests.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  resolve: { conditions: ['@sonara/source'] },
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts', 'prisma/**/*.test.ts'],
    environment: 'node',
    globals: false,
    // Integration tests run a real Nest app on an embedded Postgres; under a full parallel
    // monorepo run (pnpm test) a handful of round trips can exceed the 5 s default.
    testTimeout: 20_000,
  },
});
