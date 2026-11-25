/**
 * Node contract test verifying `@migaia/part-layouts` public entry exports every component declared
 * in `layoutsCodegenPlugin()`.
 */
import { createPartHost } from '@migaia/part-host/sdk'
import { describe, expect, it } from 'vitest'
import * as layoutsEntry from '../src/index.ts'
import * as layoutsRuntime from '../src/runtime-entry.ts'

describe('@migaia/part-layouts public exports contract', () => {
  it('exports every declared layout component from index and runtime-entry', async () => {
    /** Unified PartHost with layouts plugin registered. */
    const host = await createPartHost({ plugins: [layoutsEntry.layoutsCodegenPlugin()] })
    try {
      /** Entry export record. */
      const entryRecord = layoutsEntry as Record<string, unknown>
      /** Runtime entry export record. */
      const runtimeRecord = layoutsRuntime as Record<string, unknown>
      for (const def of host.definitions()) {
        if (def.config.kind !== 'part') continue
        expect(typeof entryRecord[def.config.component]).toBe('function')
        expect(typeof runtimeRecord[def.config.component]).toBe('function')
      }
    } finally {
      await host.dispose()
    }
  })
})
