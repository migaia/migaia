import { defineConfig } from 'vitest/config'

/** Node test runner for React TSX codegen target and runtime tests. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.{ts,tsx}']
  }
})
