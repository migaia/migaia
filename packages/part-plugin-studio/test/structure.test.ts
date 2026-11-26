import type { IPage } from '@migaia/part-host'
import { describe, expect, it } from 'vitest'
import {
  batchDeleteNodes,
  ERROR_SOURCE,
  PartStudioErrorCode,
  StudioDocumentController,
  wrapNodeInFragment
} from '../src/runtime-entry.ts'

/** Builds a page tree with four sibling nodes for structural operations. */
function makeStructurePage(): IPage {
  return {
    id: 'dashboard',
    path: 'pages/dashboard.json',
    root: {
      id: 'page-root',
      part: 'layout:stack',
      children: [
        { id: 'kpi-1', part: 'shadcn:card', props: { title: 'Revenue' } },
        { id: 'kpi-2', part: 'shadcn:card', props: { title: 'Orders' } },
        { id: 'kpi-3', part: 'shadcn:card', props: { title: 'Refunds' } },
        {
          id: 'filters',
          part: 'layout:row',
          children: [{ id: 'search', part: 'shadcn:input', props: { placeholder: 'Filter' } }]
        }
      ]
    }
  }
}

describe('Structural editing: multi-select batch delete, fragment wrapping, and undo/redo', () => {
  it('deletes multiple selected nodes in one operation and protects the page root', () => {
    /** Baseline dashboard page. */
    const page = makeStructurePage()
    /** Page after batch-deleting kpi-1 and kpi-3. */
    const deleted = batchDeleteNodes(page, ['kpi-1', 'kpi-3'])
    expect(deleted.removedIds).toEqual(['kpi-1', 'kpi-3'])
    expect(deleted.page.root.children?.map((c) => c.id)).toEqual(['kpi-2', 'filters'])

    expect(() => batchDeleteNodes(page, ['page-root'])).toThrowError(
      expect.objectContaining({
        source: ERROR_SOURCE,
        code: PartStudioErrorCode.structureInvalid
      })
    )
  })

  it('wraps a subtree into a reusable fragment definition and supports full undo/redo', () => {
    /** Stateful document controller initialized with the dashboard page. */
    const controller = new StudioDocumentController(makeStructurePage())
    /** Snapshot of original page tree. */
    const initialJson = JSON.stringify(controller.getPage())

    // Step 1: batch delete kpi-2 and kpi-3
    const afterDelete = batchDeleteNodes(controller.getPage(), ['kpi-2', 'kpi-3'])
    controller.commit(afterDelete.page)
    expect(controller.getPage().root.children?.map((c) => c.id)).toEqual(['kpi-1', 'filters'])

    // Step 2: wrap filters subtree in a reusable fragment
    const wrapped = wrapNodeInFragment(controller.getPage(), 'filters', 'filter-bar')
    controller.commit(wrapped.page)
    expect(wrapped.fragment.id).toBe('filter-bar')
    expect(wrapped.fragment.root.id).toBe('filters')
    expect(wrapped.fragment.root.children?.[0].id).toBe('search')
    expect(controller.getPage().root.children?.[1]).toEqual({
      id: wrapped.referenceNodeId,
      part: '',
      fragment: 'filter-bar'
    })

    // Undo step 2 -> filters node restored
    const undoneWrap = controller.undo()
    expect(undoneWrap?.root.children?.map((c) => c.id)).toEqual(['kpi-1', 'filters'])

    // Undo step 1 -> original 4 children restored identically
    const undoneDelete = controller.undo()
    expect(JSON.stringify(undoneDelete)).toBe(initialJson)

    // Redo step 1 and step 2 -> returns back to wrapped fragment state
    controller.redo()
    expect(controller.getPage().root.children?.map((c) => c.id)).toEqual(['kpi-1', 'filters'])
    const redoneWrap = controller.redo()
    expect(redoneWrap?.root.children?.[1].fragment).toBe('filter-bar')
  })
})
