/**
 * The Graph tab inspector is composed in `pages/editor.json` from shadcn stack, text, heading,
 * button and segmented parts. The graph view flags which optional sections have rows, and gives
 * every relation item a key that stays unique when two edges join the same pair of nodes.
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
  readonly data?: Readonly<Record<string, unknown>>
  readonly template?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly on?: Readonly<Record<string, unknown>>
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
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

/** Part and class of every node in the subtree, nested like the tree. */
function shapeOf(node: IPageNode | undefined): unknown {
  return [node?.part, node?.className, (node?.children ?? []).map((child) => shapeOf(child))]
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Binding of graph view field `select`. */
function view(select: string) {
  return { derive: 'graph-view', select }
}

/** Graph view stores over `state`, inspecting `page:orders` in English. */
function graphStores(state: unknown) {
  return {
    project: { state: state as never },
    draft: { selected: undefined, page: undefined },
    ui: {
      queryKind: 'page',
      queryId: 'orders',
      graphHovered: '',
      graphSearch: '',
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

describe('graph inspector', () => {
  it('flags the sections that have rows and keys relations uniquely per edge', () => {
    /** One page rendering the same part through two edges. */
    const state = {
      units: [],
      pages: [],
      graph: {
        nodes: [
          {
            key: 'page:orders',
            kind: 'page',
            id: 'orders',
            path: 'pages/orders.json'
          },
          { key: 'part:table', kind: 'part', id: 'table', path: 'parts/table' }
        ],
        edges: [
          { from: 'page:orders', to: 'part:table', type: 'renders' },
          { from: 'page:orders', to: 'part:table', type: 'renders' }
        ]
      }
    }
    /** View with the page selected. */
    const loaded = computeGraphView(graphStores(state))
    /** View while the project state loads. */
    const loading = computeGraphView(graphStores(undefined))
    expect([
      [
        loaded.inspectorHasContract,
        loaded.inspectorHasIncoming,
        loaded.inspectorHasOutgoing,
        loaded.inspectorHasUsedBy
      ],
      loaded.inspectorOutgoing.map((item) => item.key),
      [
        loading.inspectorHasContract,
        loading.inspectorHasIncoming,
        loading.inspectorHasOutgoing,
        loading.inspectorHasUsedBy
      ]
    ]).toEqual([
      [true, false, true, false],
      ['renders:part:table:0', 'renders:part:table:1'],
      [false, false, false, false]
    ])
  })

  it('compose the panel from stack, text, heading, button and segmented parts', () => {
    /** Panel root. */
    const panel = findNode(EDITOR_PAGE, 'graph-inspector')
    expect([panel?.data, panel?.aria, panel?.props, shapeOf(panel)]).toEqual([
      { testid: 'editor-graph-inspector' },
      { role: 'complementary' },
      { gap: '4' },
      [
        'shadcn:stack',
        'ts-panel content-start',
        [
          [
            'shadcn:stack',
            undefined,
            [
              [
                'shadcn:stack',
                'min-w-0',
                [
                  ['shadcn:text', 'ts-tag w-max', []],
                  ['shadcn:heading', 'm-0 text-[16px] font-semibold truncate', []],
                  ['shadcn:heading', 'm-0 text-[16px] font-semibold truncate ts-mono', []]
                ]
              ]
            ]
          ],
          [
            'shadcn:stack',
            undefined,
            [
              ['shadcn:text', 'ts-mono truncate flex-1', []],
              ['shadcn:button', 'ts-btn ts-btn-sm ts-btn-ghost', []]
            ]
          ],
          ['shadcn:text', 'ts-mono truncate ts-muted', []],
          [
            'shadcn:stack',
            undefined,
            [
              ['shadcn:text', 'ts-label', []],
              [
                'shadcn:stack',
                'ts-kv',
                [
                  ['shadcn:text', 'ts-muted', []],
                  ['shadcn:text', 'ts-mono truncate', []]
                ]
              ]
            ]
          ],
          [
            'shadcn:stack',
            undefined,
            [
              ['shadcn:text', 'ts-label', []],
              [
                'shadcn:select',
                undefined,
                [
                  ['shadcn:select-trigger', 'min-w-40', []],
                  ['shadcn:select-content', undefined, [['shadcn:select-item', undefined, []]]]
                ]
              ]
            ]
          ],
          ...['incoming', 'outgoing', 'used-by'].map(() => [
            'shadcn:stack',
            undefined,
            [
              ['shadcn:text', 'ts-label', []],
              [
                'shadcn:stack',
                undefined,
                [
                  [
                    'shadcn:stack',
                    'ts-menu-item justify-start font-normal',
                    [
                      [
                        'shadcn:button',
                        'ts-mono h-auto min-w-0 flex-1 justify-start truncate p-0 font-normal',
                        []
                      ],
                      [
                        'shadcn:button',
                        'h-auto min-w-0 flex-1 justify-start truncate p-0 font-normal',
                        []
                      ],
                      ['shadcn:text', 'ts-menu-end ts-mono', []]
                    ]
                  ]
                ]
              ]
            ]
          ]),
          [
            'shadcn:stack',
            'ts-form-foot',
            [
              ['shadcn:button', 'ts-btn ts-btn-sm ts-btn-ghost', []],
              ['shadcn:button', 'ts-btn ts-btn-sm', []]
            ]
          ]
        ]
      ]
    ])
  })

  it('shows the plain or the mono title and hides an empty location', () => {
    expect([
      findNode(EDITOR_PAGE, 'graph-inspector-title')?.when,
      findNode(EDITOR_PAGE, 'graph-inspector-title-mono')?.when,
      findNode(EDITOR_PAGE, 'graph-inspector-title-mono')?.props,
      findNode(EDITOR_PAGE, 'graph-inspector-title-mono')?.bind,
      findNode(EDITOR_PAGE, 'graph-inspector-location')?.when
    ]).toEqual([
      { $not: view('inspectorTitleMono') },
      view('inspectorTitleMono'),
      { level: '3' },
      { text: view('inspectorTitle') },
      view('inspectorLocation')
    ])
  })

  it('lists contract rows and the depth options from templates', () => {
    /** Contract section. */
    const contract = findNode(EDITOR_PAGE, 'graph-inspector-contract')
    /** Depth control. */
    const depth = findNode(EDITOR_PAGE, 'graph-inspector-depth')
    expect([
      contract?.when,
      contract?.children?.[1]?.template,
      contract?.children?.[1]?.children?.map((child) => child.props),
      [depth?.children?.[0]?.aria, depth?.bind, depth?.children?.[1]?.template, depth?.on],
      depth?.children?.[1]?.children?.[0]?.bind
    ]).toEqual([
      view('inspectorHasContract'),
      { rows: view('inspectorContractRows'), itemKey: 'id' },
      [
        { variant: 'inherit', text: { $item: 'label' } },
        { variant: 'inherit', text: { $item: 'value' } }
      ],
      [
        { label: { $t: 'studio:graphDepth' } },
        { value: view('depthStr') },
        { rows: view('depthOptions'), itemKey: 'id' },
        {
          change: {
            steps: [
              {
                effect: 'graph-depth-change',
                args: { depth: { $event: true } }
              }
            ]
          }
        }
      ],
      { value: { $item: 'id' }, text: { $item: 'label' }, disabled: { $item: 'disabled' } }
    ])
  })

  it('selects a related node from each relation group', () => {
    /** Flags, rows and press steps of the three relation groups. */
    const groups = [
      ['incoming', 'inspectorHasIncoming', 'inspectorIncoming'],
      ['outgoing', 'inspectorHasOutgoing', 'inspectorOutgoing'],
      ['used-by', 'inspectorHasUsedBy', 'inspectorUsedBy']
    ].map(([name]) => {
      /** Relation group section. */
      const group = findNode(EDITOR_PAGE, `graph-inspector-${name}`)
      /** Templated relation row. */
      const item = group?.children?.[1]?.children?.[0]
      return [
        group?.when,
        group?.children?.[1]?.template,
        item?.props,
        item?.children?.map((child) => [child.part, child.when, child.props, child.on])
      ]
    })
    expect(groups).toEqual(
      [
        ['inspectorHasIncoming', 'inspectorIncoming'],
        ['inspectorHasOutgoing', 'inspectorOutgoing'],
        ['inspectorHasUsedBy', 'inspectorUsedBy']
      ].map(([flag, rows]) => [
        view(flag!),
        { rows: view(rows!), itemKey: 'key' },
        { direction: 'row', align: 'center' },
        [
          [
            'shadcn:button',
            { $item: 'mono' },
            { variant: 'ghost', label: { $item: 'label' } },
            {
              press: {
                steps: [{ effect: 'graph-select', args: { id: { $item: 'id' } } }]
              }
            }
          ],
          [
            'shadcn:button',
            { $not: { $item: 'mono' } },
            { variant: 'ghost', label: { $item: 'label' } },
            {
              press: {
                steps: [{ effect: 'graph-select', args: { id: { $item: 'id' } } }]
              }
            }
          ],
          ['shadcn:text', undefined, { variant: 'inherit', text: { $item: 'edgeKind' } }, undefined]
        ]
      ])
    )
  })

  it('keeps the copy, point-agent and open-editor actions', () => {
    /** Address of the inspected node. */
    const address = view('inspectorAddress')
    expect(
      ['graph-inspector-copy', 'graph-inspector-point-agent', 'graph-inspector-open-editor'].map(
        (id) => [findNode(EDITOR_PAGE, id)?.props, findNode(EDITOR_PAGE, id)?.on]
      )
    ).toEqual([
      [
        { variant: 'ghost', label: { $t: 'studio:graphCopyAddress' } },
        {
          press: {
            steps: [{ effect: 'graph-copy-address', args: { address } }]
          }
        }
      ],
      [
        { variant: 'ghost', label: { $t: 'studio:graphPointAgent' } },
        {
          press: {
            steps: [{ effect: 'graph-point-agent', args: { address } }]
          }
        }
      ],
      [
        { label: { $t: 'studio:graphOpenEditor' } },
        {
          press: {
            steps: [{ effect: 'graph-open-editor', args: { id: address } }]
          }
        }
      ]
    ])
  })
})
