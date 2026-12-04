import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['src/**/__tests__/**/*.test.ts', 'src/**/*.test.ts'], exclude: ['src/llm/**', 'node_modules/**'] },
})
