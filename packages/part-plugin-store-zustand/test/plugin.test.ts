import { describe, expect, it } from 'vitest'
import { Imports } from '@migaia/part-host/emit'
import zustandPlugin from '../src/plugin.ts'
import { createZustandPartStore, setZustandField } from '../src/runtime.ts'

describe('@migaia/part-plugin-store-zustand', () => {
  it('emits bare runtime specifier and executes Zustand vanilla store mutations', () => {
    /** Registered store emitter under `'zustand'`. */
    const emitter = zustandPlugin.storeEmitters?.zustand
    expect(emitter).toBeDefined()
    /** Import collector for emitted store wiring. */
    const imports = new Imports()
    /** Wiring lines collected by emitter. */
    const body: string[] = []
    emitter?.emitWiring({
      project: {} as never,
      unit: { id: 'cart', file: '/tmp/stores/cart.ts', path: 'stores/cart.ts' } as never,
      config: { kind: 'store', initial: 'initial', emit: 'zustand' },
      sid: 'cart',
      file: '/tmp/wiring.ts',
      imports,
      body
    })
    expect(imports.print()).toContain('@migaia/part-plugin-store-zustand/runtime')

    /** Live Zustand vanilla store. */
    const store = createZustandPartStore({ count: 0 })
    setZustandField(store, 'count', 5)
    expect(store.getState().count).toBe(5)
  })
})
