import { defineConfig } from 'vitest/config'

// Unit tests cover the pure geometry and label helpers only: no DOM, no
// network, no snapshots. Kept separate from vite.config.ts so the dev server
// and the production build are untouched.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
