/**
 * The Graph tab agent controls are composed in `pages/editor.json` from shadcn stack, text and
 * button parts: point the agent at the map selection, clear its focus, show the focused addresses,
 * and list recent agent steps from a template. The `tianshu:agent-map` subscription stays in the
 * `studio:agent-map-bridge` leaf, which renders nothing and only forwards agent events.
 */
import { describe, expect, it } from 'vitest'
import { computeAgentMapView } from '../metadata/derives/agent-map-view.ts'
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

/** Binding of agent map view field `select`. */
function view(select: string) {
  return { derive: 'agent-map-view', select }
}

/** Graph view stores over `state`, querying `page:orders`. */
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

describe('agent map controls', () => {
  it('joins the focus and lists each agent step with its addresses', () => {
    expect([
      computeAgentMapView({
        ui: {
          agentFocus: ['page:orders', 'part:table'],
          agentActivity: [
            { type: 'read', tool: 'read_page', addresses: ['page:orders'], ts: 1 },
            { type: 'edit', tool: 'set_prop', addresses: ['node:a', 'node:b'], ts: 1 }
          ],
          changes: []
        }
      }),
      computeAgentMapView({ ui: { agentFocus: [], agentActivity: [], changes: [] } })
    ]).toEqual([
      {
        hasFocus: true,
        focusText: 'page:orders, part:table',
        hasActivity: true,
        activityRows: [
          { key: 'read_page-1-0', tool: 'read_page', addresses: 'page:orders' },
          { key: 'set_prop-1-1', tool: 'set_prop', addresses: 'node:a, node:b' }
        ],
        hasChanges: false,
        changeRows: []
      },
      {
        hasFocus: false,
        focusText: '',
        hasActivity: false,
        activityRows: [],
        hasChanges: false,
        changeRows: []
      }
    ])
  })

  it('disables pointing while the map has no node to point at', () => {
    /** Project with one page node. */
    const state = {
      units: [],
      pages: [],
      graph: {
        nodes: [{ key: 'page:orders', kind: 'page', id: 'orders', path: 'pages/orders.json' }],
        edges: []
      }
    }
    expect([
      computeGraphView(graphStores(state)).mapPointDisabled,
      computeGraphView(graphStores(undefined)).mapPointDisabled
    ]).toEqual([false, true])
  })

  it('compose the controls from stack, text and button parts beside the bridge', () => {
    /** Controls root. */
    const panel = findNode(EDITOR_PAGE, 'agent-map-panel')
    expect([panel?.props, shapeOf(panel)]).toEqual([
      { gap: '2' },
      [
        'shadcn:stack',
        'grid',
        [
          [
            'shadcn:stack',
            undefined,
            [
              ['shadcn:button', undefined, []],
              ['shadcn:button', undefined, []]
            ]
          ],
          [
            'shadcn:text',
            'rounded border border-primary/40 bg-primary/10 px-2 py-1 font-mono text-[11px] text-foreground',
            []
          ],
          [
            'shadcn:stack',
            'grid',
            [
              ['shadcn:text', 'text-[11px] font-medium text-muted-foreground', []],
              ['shadcn:text', 'text-[11px] text-muted-foreground', []],
              [
                'shadcn:stack',
                'grid text-[11px]',
                [
                  [
                    'shadcn:stack',
                    'rounded border border-border bg-card px-2 py-1 font-mono',
                    [
                      ['shadcn:text', 'truncate text-foreground', []],
                      ['shadcn:text', 'truncate text-muted-foreground', []]
                    ]
                  ]
                ]
              ]
            ]
          ],
          [
            'shadcn:stack',
            'grid',
            [
              ['shadcn:text', 'text-[11px] font-medium text-muted-foreground', []],
              [
                'shadcn:stack',
                'grid text-[11px]',
                [
                  [
                    'shadcn:stack',
                    'rounded border border-border bg-card px-2 py-1 font-mono',
                    [
                      [
                        'shadcn:stack',
                        'grid min-w-0',
                        [
                          [
                            'shadcn:stack',
                            undefined,
                            [
                              ['shadcn:text', 'rounded bg-primary/15 px-1 text-primary', []],
                              ['shadcn:text', 'truncate text-foreground', []]
                            ]
                          ],
                          ['shadcn:text', 'truncate text-muted-foreground', []]
                        ]
                      ],
                      ['shadcn:button', undefined, []]
                    ]
                  ]
                ]
              ]
            ]
          ],
          ['studio:agent-map-bridge', undefined, []]
        ]
      ]
    ])
  })

  it('wire pointing, clearing, the focus badge, the activity list and the bridge', () => {
    /** Controls by id. */
    const [point, clear, badge, activity, empty, list, bridge] = [
      'agent-map-point',
      'agent-map-clear',
      'agent-map-focus',
      'agent-map-activity',
      'agent-map-empty',
      'agent-map-steps',
      'agent-map-bridge'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      [point?.props, point?.bind, point?.on],
      [clear?.when, clear?.props, clear?.on],
      [badge?.data, badge?.when, badge?.bind],
      [activity?.data, activity?.children?.[0]?.props],
      [empty?.when, empty?.props],
      [list?.when, list?.template, list?.children?.[0]?.children?.map((child) => child.props)],
      bridge?.on
    ]).toEqual([
      [
        {
          size: 'xs',
          variant: 'default',
          testId: 'graph-point-agent',
          label: { $t: 'studio:graphPointAgent' }
        },
        { disabled: { derive: 'graph-view', select: 'mapPointDisabled' } },
        {
          press: {
            steps: [
              {
                effect: 'graph-point-agent',
                args: { address: { derive: 'graph-view', select: 'mapSelection' } }
              }
            ]
          }
        }
      ],
      [
        view('hasFocus'),
        {
          size: 'xs',
          variant: 'outline',
          testId: 'graph-clear-focus',
          label: { $t: 'studio:graphClearFocus' }
        },
        { press: { steps: [{ effect: 'graph-clear-focus' }] } }
      ],
      [{ testid: 'graph-focus-badge' }, view('hasFocus'), { text: view('focusText') }],
      [
        { testid: 'graph-agent-activity' },
        { variant: 'inherit', text: { $t: 'studio:graphAgentActivity' } }
      ],
      [
        { $not: view('hasActivity') },
        { variant: 'inherit', text: { $t: 'studio:graphNoActivity' } }
      ],
      [
        view('hasActivity'),
        { rows: view('activityRows'), itemKey: 'key' },
        [
          { variant: 'inherit', text: { $item: 'tool' } },
          { variant: 'inherit', text: { $item: 'addresses' } }
        ]
      ],
      { agentEvent: 'graph-agent-event' }
    ])
  })
})

describe('agent step list semantics', () => {
  it('marks the step list and each step for assistive technology', () => {
    expect([
      findNode(EDITOR_PAGE, 'agent-map-steps')?.aria,
      findNode(EDITOR_PAGE, 'agent-map-step')?.aria
    ]).toEqual([{ role: 'list' }, { role: 'listitem' }])
  })
})
