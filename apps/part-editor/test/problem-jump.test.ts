/**
 * Problems in the top bar lead to the node they are about: a graph problem starts with the page
 * file and the node id (`pages/orders.json › orders-table: …`), so its row names that page and node
 * and jumps there on click. A problem that names no page node of the project stays plain text.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { barProblems } from '../metadata/helpers/bar-status.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import type { IPage } from '../metadata/types.ts'

/** Pages of the project. */
const PAGES: IPage[] = [
  { id: 'orders', path: 'pages/orders.json', root: { id: 'root', part: 'shadcn:stack' } }
] as unknown as IPage[]

describe('problem rows', () => {
  it('name the page and node of a graph problem', () => {
    /** Rows of one node problem and one template problem. */
    const rows = barProblems(
      [
        'pages/orders.json › orders-table: part "shadcn:table" has no prop "rowz"',
        'pages/orders.json › orders-list › template "row": part "shadcn:text" does not accept children'
      ].join('\n'),
      studioMessages.en,
      PAGES
    ).problems
    expect(rows.map((r) => [r.pageId, r.nodeId, r.jumpable, r.plain])).toEqual([
      ['orders', 'orders-table', true, false],
      ['orders', 'orders-list', true, false]
    ])
  })

  it('leave a problem without a page node as plain text', () => {
    /** Rows of a unit problem and of a page the project does not have. */
    const rows = barProblems(
      'store "cart" not found\npages/gone.json › x: part "a" has no prop "b"',
      studioMessages.en,
      PAGES
    ).problems
    expect(rows.map((r) => [r.jumpable, r.plain])).toEqual([
      [false, true],
      [false, true]
    ])
  })

  it('jump through their effect', () => {
    /** Editor page source. */
    const source = readFileSync(new URL('../metadata/pages/editor.json', import.meta.url), 'utf8')
    expect(source).toContain('"effect": "jump-to-problem"')
  })
})
