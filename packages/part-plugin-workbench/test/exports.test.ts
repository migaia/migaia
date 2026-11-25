/**
 * Node contract test verifying `@migaia/part-plugin-workbench` exports every part, store initial
 * state, and resource operation declared in `workbenchCodegenPlugin()`.
 */
import { createPartHost } from '@migaia/part-host/sdk'
import { describe, expect, it } from 'vitest'
import * as workbenchEntry from '../src/index.ts'
import * as workbenchRuntime from '../src/runtime-entry.ts'

describe('@migaia/part-plugin-workbench public exports contract', () => {
  it('exports every declared workbench component, store initial, and resource op', async () => {
    /** Unified PartHost with workbench plugin registered. */
    const host = await createPartHost({ plugins: [workbenchEntry.workbenchCodegenPlugin()] })
    try {
      /** Entry export lookup record. */
      const entryRecord = workbenchEntry as Record<string, unknown>
      /** Runtime-entry export lookup record. */
      const runtimeRecord = workbenchRuntime as Record<string, unknown>
      for (const def of host.definitions()) {
        if (def.config.kind === 'part') {
          expect(typeof entryRecord[def.config.component]).toBe('function')
          expect(typeof runtimeRecord[def.config.component]).toBe('function')
        } else if (def.config.kind === 'store') {
          expect(entryRecord[def.config.initial]).toBeDefined()
          expect(runtimeRecord[def.config.initial]).toBeDefined()
        } else if (def.config.kind === 'resource') {
          for (const opSymbol of Object.values(def.config.operations)) {
            expect(typeof entryRecord[opSymbol]).toBe('function')
            expect(typeof runtimeRecord[opSymbol]).toBe('function')
          }
        }
      }
    } finally {
      await host.dispose()
    }
  })
})
