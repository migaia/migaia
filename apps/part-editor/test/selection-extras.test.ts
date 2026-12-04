/**
 * The selection extras derive projects only the inspector extras of the selected node. Moving,
 * duplicating and wrapping a node live on the canvas selection toolbar, so no structure toolbar
 * view is derived and the derive does not read the multi-select state.
 */
import { describe, expect, it } from 'vitest'
import selectionExtras, { computeSelectionExtras } from '../metadata/derives/selection-extras.ts'
import type { IPage, IState } from '../metadata/types.ts'

/** Page with one card under the root. */
const PAGE = {
  id: 'orders',
  root: { id: 'root', part: 'shadcn:stack', children: [{ id: 'card', part: 'shadcn:card' }] }
} as unknown as IPage

/** Project with no units. */
const STATE = { units: [], pages: [], storeShapes: {} } as unknown as IState

describe('selection extras', () => {
  it('projects only the extras and reads no multi-select state', () => {
    /** Declared derive inputs. */
    const reads = (selectionExtras as unknown as { readonly reads: readonly string[] }).reads
    expect([
      Object.keys(
        computeSelectionExtras({
          draft: { page: PAGE, selected: 'card' },
          project: { state: STATE }
        } as never)
      ),
      reads.filter(
        (read) => read.startsWith('draft.') && read !== 'draft.page' && read !== 'draft.selected'
      )
    ]).toEqual([['extras'], []])
  })
})
