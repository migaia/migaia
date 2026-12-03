/**
 * In dev preview every rendered row of a list template carries the same `data-node` (with its own
 * `data-item-index`). The canvas highlight for that node covers every rendered row, not only the
 * first one, so the box shows what an edit to the row node changes.
 */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { measureNodeRect } from '../src/helpers/canvas-geometry.ts'

/** Workspace require that loads JSDOM the way the other studio DOM tests do. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** JSDOM constructor. */
const { JSDOM } = workspaceRequire('jsdom') as {
  readonly JSDOM: new (html: string) => { readonly window: Window & typeof globalThis }
}

/** Gives `element` a fixed bounding box. */
function placeAt(element: Element, left: number, top: number, width: number, height: number): void {
  Object.defineProperty(element, 'getBoundingClientRect', {
    value: () => ({ left, top, width, height, right: left + width, bottom: top + height })
  })
}

describe('template row highlight', () => {
  it('boxes every rendered row of a row node', () => {
    /** Preview document with three rows of `list-row`. */
    const { document } = new JSDOM(
      '<ul><li data-node="list-row" data-part="row" data-item-index="0"></li><li data-node="list-row" data-part="row" data-item-index="1"></li><li data-node="list-row" data-part="row" data-item-index="2"></li></ul>'
    ).window
    /** Rendered rows. */
    const rows = document.querySelectorAll('[data-node="list-row"]')
    placeAt(rows[0] as Element, 10, 20, 100, 30)
    placeAt(rows[1] as Element, 10, 50, 120, 30)
    placeAt(rows[2] as Element, 5, 80, 100, 30)
    expect(measureNodeRect(document, 'list-row')).toEqual({
      id: 'list-row',
      part: 'row',
      box: { left: 5, top: 20, width: 125, height: 90 }
    })
  })

  it('keeps the single box of a node rendered once', () => {
    /** Preview document with one node. */
    const { document } = new JSDOM('<div data-node="title" data-part="text"></div>').window
    placeAt(document.querySelector('[data-node="title"]') as Element, 1, 2, 3, 4)
    expect(measureNodeRect(document, 'title')?.box).toEqual({
      left: 1,
      top: 2,
      width: 3,
      height: 4
    })
  })
})
