import { defineConfig } from 'vitest/config'

/** Vitest configuration for the product-admin end-to-end acceptance suite. */
export default defineConfig({
  test: {
    testTimeout: 60000
  }
})
