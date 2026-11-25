/**
 * Node contract test verifying `@migaia/part-plugin-studio` exports every part and hook declared in
 * `studioCodegenPlugin()`.
 */
import { createPartHost } from '@migaia/part-host/sdk'
import { describe, expect, it } from 'vitest'
import * as studioEntry from '../src/index.ts'
import * as studioRuntime from '../src/runtime-entry.ts'

describe('@migaia/part-plugin-studio public exports contract', () => {
  it('exports every declared studio component and hook from index and runtime-entry', async () => {
    /** Unified PartHost with studio plugin registered. */
    const host = await createPartHost({ plugins: [studioEntry.studioCodegenPlugin()] })
    try {
      /** Entry export lookup record. */
      const entryRecord = studioEntry as Record<string, unknown>
      /** Runtime-entry export lookup record. */
      const runtimeRecord = studioRuntime as Record<string, unknown>
      for (const def of host.definitions()) {
        if (def.config.kind === 'part') {
          expect(typeof entryRecord[def.config.component]).toBe('function')
          expect(typeof runtimeRecord[def.config.component]).toBe('function')
        } else if (def.config.kind === 'hook') {
          expect(typeof entryRecord[def.config.use]).toBe('function')
          expect(typeof runtimeRecord[def.config.use]).toBe('function')
        }
      }
    } finally {
      await host.dispose()
    }
  })
})
