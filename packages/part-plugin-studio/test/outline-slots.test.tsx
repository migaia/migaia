/**
 * Named slots in the studio: tree walks (locate, id collection) reach slot nodes, so new ids never
 * collide with them; removing a slot node empties the slot; canvas breadcrumbs pass the owner.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TooltipProvider } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { describe, expect, it } from 'vitest'
import {
  applyRemoveNode,
  collectIds,
  locate,
  StudioCanvas
} from '../src/runtime-entry.ts'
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

describe('canvas breadcrumbs of a slot node', () => {
  it('ends at the selected slot node, through its owner', () => {
    const html = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(StudioCanvas, {
          src: '/__preview/',
          page: PAGE,
          selected: 'open-confirm',
          units: [DIALOG_UNIT, BUTTON_UNIT],
          locale: 'en'
        })
      )
    )
    /** Markup after the breadcrumb bar starts. */
    const crumbs = html.slice(html.indexOf('data-testid="canvas-breadcrumbs"'))
    /** Button labels of the breadcrumb bar, in order. */
    const ids = [...crumbs.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])
    expect(ids.slice(0, 3)).toEqual(['layout', 'confirm', 'open-confirm'])
  })
})
