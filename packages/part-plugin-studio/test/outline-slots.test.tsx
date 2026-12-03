/**
 * Named slots in the studio: the outline shows each slot a node's part declares as a localized row
 * (`data-outline-slot`) under the node and before its children, with the slot's node as the row's
 * child; tree walks (locate, id collection) reach slot nodes, so new ids never collide with them.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TooltipProvider } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { describe, expect, it } from 'vitest'
import {
  applyRemoveNode,
  collectIds,
  locate,
  StudioCanvas,
  StudioOutline
} from '../src/runtime-entry.ts'
import type { INode, IPage, IUnit } from '../src/studio-helpers/types.ts'

/** Han script, the mark of a Chinese text. */
const HAN = /\p{Script=Han}/u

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

describe('outline slot rows', () => {
  it('shows a localized trigger slot row before the content, with the slot node under it', () => {
    const html = renderToStaticMarkup(
      createElement(StudioOutline, { page: PAGE, units: [DIALOG_UNIT, BUTTON_UNIT], locale: 'zh' })
    )
    /** Markup of the slot row. */
    const row = /<div[^>]*data-outline-slot="trigger"[^>]*>([\s\S]*?)<\/div>/.exec(html)
    expect(row).not.toBeNull()
    expect(row?.[1] ?? '').toMatch(HAN)
    /** Positions of the slot row, its node and the content child. */
    const at = {
      slot: html.indexOf('data-outline-slot="trigger"'),
      slotNode: html.indexOf('data-outline-node="open-confirm"'),
      content: html.indexOf('data-outline-node="confirm-body"')
    }
    expect(at.slot).toBeGreaterThan(html.indexOf('data-outline-node="confirm"'))
    expect(at.slotNode).toBeGreaterThan(at.slot)
    expect(at.content).toBeGreaterThan(at.slotNode)
  })

  it('shows an empty slot row for a declared slot with no node', () => {
    /** Dialog without a trigger node. */
    const page: IPage = {
      id: 'orders',
      root: { id: 'layout', part: 'shadcn:stack', children: [{ id: 'd', part: 'shadcn:dialog' }] }
    }
    const html = renderToStaticMarkup(
      createElement(StudioOutline, { page, units: [DIALOG_UNIT, BUTTON_UNIT], locale: 'en' })
    )
    expect(html).toContain('data-outline-slot="trigger"')
  })
})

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
