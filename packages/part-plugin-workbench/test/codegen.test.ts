import { createPartHost } from '@migaia/part-host/sdk'
import { reactCodegenPlugin } from '@migaia/part-plugin-react/codegen'
import { describe, expect, it } from 'vitest'
import { workbenchCodegenPlugin } from '../src/codegen.ts'

describe('@migaia/part-plugin-workbench/codegen', () => {
  it('registers workbench console primitives without bleeding into studio:* namespace', async () => {
    /** Unified PartHost with configurable React target and workbench plugins. */
    const host = await createPartHost({
      plugins: [reactCodegenPlugin(), workbenchCodegenPlugin({ transport: 'fetch' })]
    })
    try {
      /** Registered definitions indexed by `<kind>:<id>`. */
      const defs = new Map(host.definitions().map((def) => [`${def.kind}:${def.id}`, def]))
      expect(defs.get('part:workbench:library-browser')?.moduleSpecifier).toBe(
        '@migaia/part-plugin-workbench'
      )
      expect(defs.get('resource:workbench:command-transport')?.moduleSpecifier).toBe(
        '@migaia/part-plugin-workbench'
      )
      expect(defs.get('context:workbench:session-context')?.moduleSpecifier).toBe(
        '@migaia/part-plugin-workbench'
      )
      expect(defs.get('part:studio:canvas')).toBeUndefined()
    } finally {
      await host.dispose()
    }
  })
})
