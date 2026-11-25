import { describe, expect, it } from 'vitest'
import { Imports, SelectorRegistry } from '@migaia/part-host/emit'
import ahooksPlugin from '../src/plugin.ts'

describe('@migaia/part-plugin-query-ahooks', () => {
  it('emits bare runtime specifier in wiring and read hook expression for ahooks resources', () => {
    /** Registered resource emitter under `'ahooks'`. */
    const emitter = ahooksPlugin.resourceEmitters?.ahooks
    expect(emitter).toBeDefined()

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
      config: { kind: 'resource', operations: { list: 'list' }, reads: ['list'], emit: 'ahooks' },
      rid: 'orders',
      file: '/tmp/wiring.ts',
      imports: wiringImports,
      body
    })
    expect(wiringImports.print()).toContain('@migaia/part-plugin-query-ahooks/runtime')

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
      config: { kind: 'resource', operations: { list: 'list' }, reads: ['list'], emit: 'ahooks' },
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
