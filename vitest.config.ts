import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // npm run test:engine narrows this to engine/__tests__/properties, the six
    // properties of requirement 10. npm test runs everything, loader and
    // boundary tests included.
    include: ['engine/__tests__/**/*.test.ts'],
    // Properties are CPU bound and the files run in parallel; the 5 s default
    // times out a full run of NUM_RUNS. This is time, not a weaker property.
    testTimeout: 120_000,
  },
})
