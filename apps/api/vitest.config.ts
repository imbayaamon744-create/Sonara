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
  },
});
