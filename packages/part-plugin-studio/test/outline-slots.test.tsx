/**
 * Named slots in the studio: tree walks (locate, id collection) reach slot nodes, so new ids never
 * collide with them; removing a slot node empties the slot; canvas breadcrumbs pass the owner.
 */
import { describe, expect, it } from 'vitest'
import { applyRemoveNode, collectIds, locate } from '../src/runtime-entry.ts'
import type { INode, IPage, IUnit } from '../src/studio-helpers/types.ts'

/** Dialog part declaring a trigger slot. */
const DIALOG_UNIT: IUnit = {
  kind: 'part',
  id: 'shadcn:dialog',
  path: 'parts/dialog.tsx',
  config: { props: { open: 'boolean', title: 'string' }, slots: ['trigger'], container: true }
}

/** Button part. */
const BUTTON_UNIT: IUnit = {
  kind: 'part',
  id: 'shadcn:button',
  path: 'parts/button.tsx',
  config: { props: { label: 'string' } }
}

/** Dialog whose trigger slot holds a button, with one content child. */
const DIALOG: INode = {
  id: 'confirm',
  part: 'shadcn:dialog',
  slots: { trigger: { id: 'open-confirm', part: 'shadcn:button' } },
  children: [{ id: 'confirm-body', part: 'shadcn:button' }]
}

/** Page holding the dialog. */
const PAGE: IPage = {
  id: 'orders',
  root: { id: 'layout', part: 'shadcn:stack', children: [DIALOG] }
}

describe('slot-aware tree walks', () => {
  it('locates a slot node with its owner as parent', () => {
    expect(locate(PAGE.root, 'open-confirm')?.parent?.id).toBe('confirm')
  })

  it('collects slot node ids', () => {
    expect(collectIds(PAGE.root).has('open-confirm')).toBe(true)
  })
})

describe('removing a slot node', () => {
  it('empties the slot, keeps the children and selects the owner', () => {
    /** Result of removing the trigger button. */
    const res = applyRemoveNode(PAGE, 'open-confirm')
    /** Dialog node after the removal. */
    const dialog = res?.page.root.children?.[0]
    expect(res?.nextSelected).toBe('confirm')
    expect(dialog?.slots).toBeUndefined()
    expect(dialog?.children?.map((c) => c.id)).toEqual(['confirm-body'])
    expect(collectIds(res?.page.root ?? PAGE.root).has('open-confirm')).toBe(false)
  })
})
