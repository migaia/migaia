/**
 * A store card on the Data tab edits the store's actions, the action types its reducer accepts with
 * the payload keys of each, typed as `add: id, qty; clear:`. A blank text removes the list. The
 * card shows the typed text over the stored one until the stored one changes, names the store's
 * reducer, and opens the store source in the code panel so the reducer itself can be written.
 */
import { describe, expect, it } from 'vitest'
import { computeDataView } from '../metadata/derives/data-view.ts'
import { nextStoreConfig } from '../metadata/helpers/store-config.ts'
import type { IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Project with a cart store that has a reducer and two actions, and a plain session store. */
const STATE = {
  units: [
    {
      kind: 'store',
      id: 'cart',
      path: 'stores/cart.ts',
      config: {
        kind: 'store',
        initial: 'initial',
        reducer: 'reduce',
        actions: { add: ['id', 'qty'], clear: [] }
      }
    },
    { kind: 'store', id: 'session', path: 'stores/session.ts', config: { kind: 'store' } }
  ],
  storeShapes: {}
} as unknown as IState

/** Nothing typed. */
const NO_DRAFT = { id: '', base: '', text: '' }

/** Data view in English with `draft` typed into an actions field. */
function view(draft = NO_DRAFT) {
  return computeDataView({
    project: { state: STATE },
    ui: { locale: 'en', storeActionsDraft: draft }
  })
}

describe('store actions', () => {
  it('shows each store reducer and actions as text', () => {
    expect(view().stores.map((s) => [s.id, s.reducer, s.actionsText])).toEqual([
      ['cart', 'reduce', 'add: id, qty; clear:'],
      ['session', '', '']
    ])
  })

  it('shows the typed actions over the stored ones until they change', () => {
    /** Draft typed over the cart actions. */
    const typed = { id: 'cart', base: 'add: id, qty; clear:', text: 'add: id' }
    expect(view(typed).stores[0]?.actionsText).toBe('add: id')
    expect(view({ ...typed, base: 'old' }).stores[0]?.actionsText).toBe('add: id, qty; clear:')
  })

  it('writes typed actions and removes them when blank', () => {
    expect(nextStoreConfig(STATE, 'cart', { actions: 'add: id; remove: id ; clear:' })).toEqual({
      initial: 'initial',
      reducer: 'reduce',
      actions: { add: ['id'], remove: ['id'], clear: [] }
    })
    expect(nextStoreConfig(STATE, 'cart', { actions: '  ' })).toEqual({
      initial: 'initial',
      reducer: 'reduce'
    })
  })

  it('edits actions and opens the store code from its card', () => {
    /** Editor page source. */
    const source = readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
    expect(source).toContain('"id": "store-card-actions"')
    expect(source).toContain('"id": "store-card-code"')
    expect(source).toMatch(/"effect": "open-behaviour-code",\s*"args": \{\s*"kind": "store"/)
  })
})
