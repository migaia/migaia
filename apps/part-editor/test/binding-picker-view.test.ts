/**
 * The binding picker belongs to the node it was opened on. Selecting another node shows it closed,
 * so a row chosen afterwards cannot bind a prop of the newly selected node.
 */
import { describe, expect, it } from 'vitest'
import { computeBindingPickerView } from '../metadata/derives/binding-picker-view.ts'
import type { IBindingPickerState } from '../metadata/stores/ui.ts'
import type { IPage, IState } from '../metadata/types.ts'

/** Page with two text nodes. */
const PAGE = {
  id: 'home',
  root: {
    id: 'root',
    part: 'shadcn:stack',
    children: [
      { id: 'a', part: 'shadcn:text' },
      { id: 'b', part: 'shadcn:text' }
    ]
  }
} as unknown as IPage

/** Project without units. */
const STATE = { units: [], pages: [PAGE], unitTypes: {} } as unknown as IState

/** Picker view with node `selected` selected while the picker opened on node `a` is open. */
function viewWith(selected: string) {
  /** Picker opened on `a` for its text prop. */
  const picker = {
    open: true,
    mode: 'prop',
    prop: 'text',
    search: '',
    nodeId: 'a'
  } as IBindingPickerState
  return computeBindingPickerView({
    draft: { page: PAGE, selected },
    project: { state: STATE },
    ui: { locale: 'en', bindingPicker: picker }
  })
}

describe('binding picker view', () => {
  it('stays open on the node it was opened on', () => {
    expect(viewWith('a').open).toBe(true)
  })

  it('shows closed once another node is selected', () => {
    expect(viewWith('b').open).toBe(false)
  })
})
