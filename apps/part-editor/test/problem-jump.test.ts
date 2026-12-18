/**
 * Problems in the top bar lead to the node they are about: a graph problem starts with the page
 * file and the node id (`pages/orders.json › orders-table: …`), so its row names that page and node
 * and jumps there on click. A problem that names no page node of the project stays plain text.
 */
import { describe, expect, it } from 'vitest'
import { switchPage } from '../metadata/effects/switch-page.ts'
import { barProblems } from '../metadata/helpers/bar-status.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import type { IPage } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Pages of the project. */
const PAGES: IPage[] = [
  { id: 'orders', path: 'pages/orders.json', root: { id: 'root', part: 'shadcn:stack' } }
] as unknown as IPage[]

/** Page node fields the popover test reads. */
type IPopoverNode = {
  readonly id: string
  readonly bind?: Readonly<Record<string, unknown>>
  readonly on?: Readonly<Record<string, { readonly steps?: readonly unknown[] }>>
  readonly children?: readonly IPopoverNode[]
}

/** Finds node `id` in the tree under `node`, depth first. */
function findNode(node: IPopoverNode, id: string): IPopoverNode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    /** Match inside this child. */
    const found = findNode(child, id)
    if (found !== undefined) return found
  }
  return undefined
}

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

  it('open the page, then select the node, as two declared steps', () => {
    /** Editor page source. */
    const source = readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
    /** Steps of the jump button. */
    const steps = JSON.parse(
      source
        .slice(source.indexOf('"testId": "editor-problem-jump"'))
        .match(/"steps": (\[[\s\S]*?\n\s*\])/)?.[1] ?? '[]'
    ) as readonly { readonly effect?: string }[]
    expect(steps.map((step) => step.effect)).toEqual(['switch-page', 'select-node', undefined])
  })

  it('close the problems popover after the jump, so it no longer covers the canvas', () => {
    /** Editor page document. */
    const page = JSON.parse(
      readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
    ) as { readonly root: IPopoverNode }
    /** Problems popover node. */
    const popover = findNode(page.root, 'bar-problems-popover')
    /** Jump button node. */
    const jump = findNode(page.root, 'bar-problem-jump')
    expect(popover?.bind?.open).toEqual({ store: 'ui', select: 'problemsOpen' })
    expect(popover?.on?.openChange?.steps).toEqual([
      { set: { store: 'ui', select: 'problemsOpen' }, value: { $event: true } }
    ])
    expect(jump?.on?.press?.steps?.at(-1)).toEqual({
      set: { store: 'ui', select: 'problemsOpen' },
      value: false
    })
  })

  it('keep the open page and its undo history when the problem is on it', async () => {
    /** Draft of the open page, with one undo entry. */
    let draft = {
      page: { id: 'orders', root: { id: 'root' } },
      selected: 'root',
      past: [1],
      future: []
    }
    /** Calls the effect makes to the dev server. */
    const calls: string[] = []
    await switchPage({
      detail: { pageId: 'orders' },
      stores: {
        draft: {
          get: () => draft,
          update: (next: (d: typeof draft) => typeof draft) => (draft = next(draft))
        },
        project: {
          get: () => ({ projectId: 'p', state: { pages: [draft.page] } }),
          update: () => {}
        },
        ui: { get: () => ({}), update: () => {} }
      },
      resources: { 'dev-server': { getNodeCode: async () => (calls.push('code'), { code: '' }) } }
    } as never)
    expect(draft.past).toEqual([1])
    expect(calls).toEqual([])
  })
})
