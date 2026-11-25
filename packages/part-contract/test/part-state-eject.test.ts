import { describe, expect, it } from 'vitest'
import { PART_STATE_ASSIGN, planPartState, type IPartNode } from '../src/index.ts'

/** Node with the given `state` declaration. */
function stated(state: IPartNode['state']): IPartNode {
  return { tag: 'card@1', ...(state === undefined ? {} : { state }) }
}

describe('part state eject', () => {
  it('generates useReducer for a node with a reducer', () => {
    expect(
      planPartState(stated({ reducer: 'shop.search@1', initial: { query: '', page: 1 } }))
    ).toEqual({
      hook: 'useReducer',
      reducer: 'shop.search@1',
      initial: { query: '', page: 1 },
      bind: ['state', 'dispatch']
    })
  })

  it('generates useState for one simple field without a reducer', () => {
    expect(planPartState(stated({ initial: { open: false } }))).toEqual({
      hook: 'useState',
      field: 'open',
      initial: false,
      bind: ['open', 'setOpen']
    })
  })

  it('generates useReducer with the path assignment reducer otherwise', () => {
    /** Expected plan for the built-in reducer. */
    const assign = (initial: Readonly<Record<string, unknown>>) => ({
      hook: 'useReducer',
      reducer: PART_STATE_ASSIGN,
      initial,
      bind: ['state', 'dispatch']
    })
    expect(planPartState(stated({ initial: { a: 1, b: 2 } }))).toEqual(assign({ a: 1, b: 2 }))
    expect(planPartState(stated({ initial: { list: [1] } }))).toEqual(assign({ list: [1] }))
    expect(planPartState(stated({}))).toEqual(assign({}))
    expect(planPartState(stated(undefined))).toBeUndefined()
  })
})
