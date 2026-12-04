import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
// Runs the tests of the language model path and of the offline cache:
//   npx vitest run --config server/vitest.config.ts
export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  test: {
    include: ['server/__tests__/**/*.test.ts', 'service-worker/__tests__/**/*.test.ts', 'ui/src/llm/__tests__/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
  },
})
