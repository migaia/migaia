/**
 * A resource step calls one operation (`<resource>.<operation>`): its select offers each declared
 * operation of each resource, and a new step starts on the first operation of the first resource,
 * so the editor never writes a step that names a resource without an operation.
 */
import { STEP_CATALOG } from '@migaia/part-host'
import { describe, expect, it } from 'vitest'
import { argChoices, type IStepArgContext } from '../metadata/helpers/step-arg-choices.ts'
import { firstUnitIds } from '../metadata/helpers/step-edit-ui.ts'
import type { IState, IUnit } from '../metadata/types.ts'

/** Resource with a list and a remove operation. */
const ORDERS: IUnit = {
  kind: 'resource',
  id: 'orders',
  path: 'resources/orders.ts',
  config: { kind: 'resource', operations: { list: 'listOrders', remove: 'removeOrder' } }
}

/** Argument context offering `ORDERS`. */
const CONTEXT = {
  event: 'press',
  locale: 'en',
  palette: null,
  nodeId: 'save',
  effects: [],
  stores: [],
  resources: [ORDERS],
  messageUnits: [],
  storeShapes: {},
  textDraft: {},
  inputDraft: {}
} as unknown as IStepArgContext

describe('resource step operation choices', () => {
  it('offers one choice per declared operation', () => {
    /** The `resource` argument of the resource step. */
    const arg = STEP_CATALOG.resource.args[0]!
    /** Choices of an unset step. */
    const choices = argChoices(arg, { resource: '' }, '', CONTEXT)
    expect(choices?.choices.map((choice) => choice.value).slice(1)).toEqual([
      'orders.list',
      'orders.remove'
    ])
  })

  it('starts a new step on the first operation', () => {
    expect(firstUnitIds({ units: [ORDERS] } as unknown as IState).resource).toBe('orders.list')
  })

  it('offers a new dispatch step the first store with a reducer and its first action', () => {
    /** Ids of a project whose first store has no reducer. */
    const ids = firstUnitIds({
      units: [
        { kind: 'store', id: 'ui', path: 'stores/ui.ts', config: { kind: 'store' } },
        {
          kind: 'store',
          id: 'cart',
          path: 'stores/cart.ts',
          config: { kind: 'store', reducer: 'reduceCart', actions: { add: ['id'], clear: [] } }
        }
      ]
    } as unknown as IState)
    expect([ids.store, ids.reducerStore, ids.reducerAction]).toEqual(['ui', 'cart', 'add'])
  })
})
