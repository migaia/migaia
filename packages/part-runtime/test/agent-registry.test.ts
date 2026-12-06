/**
 * `AgentRegistry` keeps one target per address and row: a later registration replaces an earlier
 * one, the earlier unregister function no longer removes the replacement, and unregistering twice
 * does nothing.
 */
import { describe, expect, it } from 'vitest'
import { AgentRegistry, type IAgentTarget } from '../src/index.ts'

/** Target at `address` row `itemIndex` whose `press` is a write. */
function target(address: string, itemIndex?: number, part = 'button'): IAgentTarget {
  return {
    address,
    ...(itemIndex === undefined ? {} : { itemIndex }),
    part,
    events: { press: { kind: 'write', run: () => undefined } },
    element: () => null
  }
}

describe('AgentRegistry', () => {
  it('lists targets in registration order and finds one by address and row', () => {
    /** Registry under test. */
    const registry = new AgentRegistry()
    registry.register(target('node:orders/advance', 0))
    registry.register(target('node:orders/advance', 1))
    registry.register(target('node:orders/search'))
    expect(registry.list().map((t) => [t.address, t.itemIndex])).toEqual([
      ['node:orders/advance', 0],
      ['node:orders/advance', 1],
      ['node:orders/search', undefined]
    ])
    expect(registry.find('node:orders/advance', 1)?.itemIndex).toBe(1)
    expect(registry.find('node:orders/advance')).toBeUndefined()
    expect(registry.find('node:orders/search')?.address).toBe('node:orders/search')
  })

  it('replace a target at the same address and row; the old unregister keeps the new one', () => {
    /** Registry under test. */
    const registry = new AgentRegistry()
    /** Unregister of the first registration. */
    const offOld = registry.register(target('node:orders/search', undefined, 'old'))
    /** Unregister of the replacement. */
    const offNew = registry.register(target('node:orders/search', undefined, 'new'))
    expect(registry.find('node:orders/search')?.part).toBe('new')
    offOld()
    expect(registry.find('node:orders/search')?.part).toBe('new')
    offNew()
    offNew()
    expect(registry.find('node:orders/search')).toBeUndefined()
    expect(registry.list()).toEqual([])
  })
})
