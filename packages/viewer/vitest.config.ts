import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react() as unknown as { name: string }],
  resolve: {
    alias: {
      '@scorelabs/core': path.resolve(__dirname, '../core/src'),
      '@magenta/music': path.resolve(__dirname, 'test/__mocks__/magenta-music.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './test/setup.ts',
    include: ['**/*.test.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    exclude: ['tests/visual/**', 'node_modules/**', 'dist/**'],
    // The engraving tests lay out and render whole scores in jsdom. Alone they take a few
    // seconds; with every worker busy they ran past the 5s default (and the 15–20s per-test
    // overrides) and failed at random. One generous limit for all of them.
    testTimeout: 60_000,
  },
});
