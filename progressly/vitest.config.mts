import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // Components are compiled with the automatic JSX runtime (as Next does) so tests can render them.
  // (tsconfig has jsx: preserve for Next, so tell the test transformer explicitly.)
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: {
      '@': r('./src'),
      // `server-only` throws when imported outside a React Server environment.
      'server-only': r('./tests/stubs/server-only.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
