import { describe, expect, it } from 'vitest'
import { Imports, SelectorRegistry } from '@migaia/part-host/emit'
import tanstackPlugin from '../src/plugin.ts'

describe('@migaia/part-plugin-query-tanstack', () => {
  it('emits bare runtime specifier in wiring and read hook expression for tanstack resources', () => {
    /** Registered resource emitter under `'tanstack'`. */
    const emitter = tanstackPlugin.resourceEmitters?.tanstack
    expect(emitter).toBeDefined()
    expect(emitter?.appRootWrappers?.[0]?.modulePath).toBe(
      '@migaia/part-plugin-query-tanstack/runtime'
    )

    /** Wiring import collector. */
    const wiringImports = new Imports()
    /** Wiring lines collected by emitter. */
    const body: string[] = []
    emitter?.emitWiring({
      project: {} as never,
      unit: {
        id: 'orders',
        file: '/tmp/resources/orders.ts',
        path: 'resources/orders.ts'
      } as never,
      config: { kind: 'resource', operations: { list: 'list' }, reads: ['list'], emit: 'tanstack' },
      rid: 'orders',
      file: '/tmp/wiring.ts',
      imports: wiringImports,
      body
    })
    expect(wiringImports.print()).toContain('@migaia/part-plugin-query-tanstack/runtime')

    /** Import collector for emitted read. */
    const imports = new Imports()
    /** Emitted read expression. */
    const expr = emitter?.emitRead({
      project: {} as never,
      unit: {
        id: 'orders',
        file: '/tmp/resources/orders.ts',
        path: 'resources/orders.ts'
      } as never,
      config: { kind: 'resource', operations: { list: 'list' }, reads: ['list'], emit: 'tanstack' },
      resourceId: 'orders',
      op: 'list',
      file: '/tmp/pages/home.tsx',
      wiringFile: '/tmp/wiring.ts',
      imports,
      selectors: new SelectorRegistry()
    })
    expect(expr).toBe('useRead_orders_list()')
  })
})
