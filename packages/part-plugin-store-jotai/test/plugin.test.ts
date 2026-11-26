import { describe, expect, it } from 'vitest'
import jotaiPlugin from '../src/plugin.ts'

describe('@migaia/part-plugin-store-jotai', () => {
  it('registers the jotai store emitter importing its runtime by package specifier', () => {
    /** Emitter contributed under the `jotai` emit name. */
    const emitter = jotaiPlugin.storeEmitters?.jotai
    expect(emitter).toBeDefined()
    /** Generated `wiring.ts` lines collected from the emitter. */
    const body: string[] = []
    /** Import registry stub recording specifier → names. */
    const added: string[] = []
    emitter?.emitWiring({
      project: {} as never,
      unit: { id: 'dialog-state', file: '/p/stores/dialog-state.ts' } as never,
      config: { kind: 'store', initial: 'initialDialogState', emit: 'jotai' } as never,
      sid: 'dialog_state',
      file: '/p/.generated/wiring.ts',
      imports: { add: (from: string, name: string) => added.push(`${from}#${name}`) } as never,
      body
    })
    expect(
      added.some((entry) => entry.startsWith('@migaia/part-plugin-store-jotai/runtime#'))
    ).toBe(true)
    expect(body.join('\n')).toContain('dialog_state')
  })
})
