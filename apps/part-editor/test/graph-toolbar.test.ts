/**
 * The Graph tab toolbar is composed in `pages/editor.json`: a `ts-toolbar` row with a search input,
 * a row of kind filter buttons from a template, and the node and edge count. Each kind button is a
 * leaf showing the kind name and its node count as one label. The graph view says whether any kind
 * chip exists, so an empty chip row is not drawn.
 */
import { describe, expect, it } from 'vitest'
import { computeGraphView } from '../metadata/derives/graph-view.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly aria?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly template?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly on?: Readonly<Record<string, unknown>>
  readonly props?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNode[]
}

/** Returns the node with `id` below `node`, or undefined. */
function findNode(node: unknown, id: string): IPageNode | undefined {
  if (Array.isArray(node)) {
    for (const item of node) {
      /** Match inside this array entry. */
      const hit = findNode(item, id)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  if (node === null || typeof node !== 'object') return undefined
  if ((node as IPageNode).id === id) return node as IPageNode
  for (const value of Object.values(node)) {
    /** Match inside this field. */
    const hit = findNode(value, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Graph view stores over `state`, with no kind filter and the English locale. */
function graphStores(state: unknown) {
  return {
    project: { state: state as never },
    draft: { selected: undefined, page: undefined },
    ui: {
      queryKind: 'page',
      queryId: '',
      graphHovered: '',
      graphKinds: [],
      graphDepth: 1,
      agentTrail: [],
      agentPulse: [],
      agentFocus: [],
      agentActivity: [],
      resolvedTheme: 'dark' as const,
      locale: 'en' as const
    }
  } as unknown as Parameters<typeof computeGraphView>[0]
}

describe('graph toolbar', () => {
  it('flags whether the graph has any kind chip', () => {
    /** Project state with one page node. */
    const state = {
      units: [],
      pages: [],
      graph: { nodes: [{ key: 'page:orders', kind: 'page', id: 'orders' }], edges: [] }
    }
    expect([
      computeGraphView(graphStores(undefined)).hasToolbarKinds,
      computeGraphView(graphStores(state)).hasToolbarKinds
    ]).toEqual([false, true])
    expect(
      computeGraphView(graphStores(state)).toolbarKinds.map((chip) => [
        chip.count,
        chip.buttonLabel
      ])
    ).toEqual([[1, `${computeGraphView(graphStores(state)).toolbarKinds[0]?.label} 1`]])
  })

  it('compose the toolbar from an input, templated kind buttons and a count', () => {
    /** The Graph tab toolbar. */
    const toolbar = findNode(EDITOR_PAGE, 'graph-toolbar')
    /** Search input, chip row and count text. */
    const [search, chips, count] = toolbar?.children ?? []
    /** One templated kind button. */
    const chip = chips?.children?.[0]
    expect([
      [toolbar?.part, toolbar?.className],
      [search?.part, search?.className, search?.aria, search?.props, search?.bind, search?.on],
      [chips?.when, chips?.template, chips?.className],
      [chip?.part, chip?.className, chip?.aria, chip?.on],
      [chip?.props, chip?.children],
      [count?.part, count?.className, count?.bind]
    ]).toEqual([
      ['shadcn:stack', 'ts-toolbar'],
      [
        'shadcn:input',
        'ts-input',
        { label: { $t: 'studio:graphSearchAria' } },
        { type: 'search', placeholder: { $t: 'studio:graphSearchPlaceholder' } },
        { value: { store: 'ui', select: 'graphSearch' } },
        {
          change: {
            steps: [{ set: { store: 'ui', select: 'graphSearch' }, value: { $event: true } }]
          }
        }
      ],
      [
        { derive: 'graph-view', select: 'hasToolbarKinds' },
        { rows: { derive: 'graph-view', select: 'toolbarKinds' }, itemKey: 'id' },
        'flex-wrap'
      ],
      [
        'shadcn:button',
        'ts-btn ts-btn-sm',
        { pressed: { $item: 'active' } },
        {
          press: {
            steps: [{ effect: 'graph-toggle-kind', args: { kind: { $item: 'id' } } }]
          }
        }
      ],
      [{ variant: 'ghost', label: { $item: 'buttonLabel' } }, undefined],
      [
        'shadcn:text',
        'ts-faint ts-num ml-auto text-[13px]',
        { text: { derive: 'graph-view', select: 'toolbarCountLabel' } }
      ]
    ])
  })
})
