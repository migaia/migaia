/**
 * The Project Map inspector is composed in `pages/workspaces-projects.json` from shadcn stack,
 * text, heading, button, icon and segmented parts. The map view flags which optional sections have
 * rows, and gives every relation item a key that stays unique when two edges join the same pair of
 * nodes.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeProjectMapView } from '../metadata/derives/project-map-view.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly aria?: Readonly<Record<string, unknown>>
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

/** The workspace projects page node tree. */
const PROJECTS_PAGE: unknown = JSON.parse(
  readFileSync(new URL('../metadata/pages/workspaces-projects.json', import.meta.url), 'utf8')
)

/** Binding of map view field `select`. */
function view(select: string) {
  return { derive: 'project-map-view', select }
}

/** Project map with one page rendering the same part through two edges. */
const PROJECT_MAP = {
  nodes: [
    { id: 'page:orders', kind: 'page', label: 'orders' },
    { id: 'part:table', kind: 'part', label: 'table' }
  ],
  edges: [
    { from: 'page:orders', to: 'part:table', kind: 'renders' },
    { from: 'page:orders', to: 'part:table', kind: 'renders' }
  ]
}

describe('project map inspector', () => {
  it('flags the sections that have rows and keys relations uniquely per edge', () => {
    /** View with the page selected. */
    const selected = computeProjectMapView({
      session: { locale: 'en' },
      ui: { selectedNodeId: 'page:orders' },
      catalog: { projectMap: PROJECT_MAP }
    })
    /** Project summary view with no selection. */
    const summary = computeProjectMapView({
      session: { locale: 'en' },
      ui: {},
      catalog: { projectMap: PROJECT_MAP }
    })
    expect([
      [
        selected.inspectorHasContract,
        selected.inspectorHasIncoming,
        selected.inspectorHasOutgoing,
        selected.inspectorHasUsedBy
      ],
      selected.inspectorOutgoing.map((item) => item.key),
      [summary.inspectorHasIncoming, summary.inspectorHasOutgoing, summary.inspectorHasUsedBy],
      summary.inspectorOutgoing.map((item) => item.key)
    ]).toEqual([
      [true, false, true, false],
      ['renders:part:table:0', 'renders:part:table:1'],
      [false, true, false],
      ['page:orders']
    ])
  })

  it('compose the panel from stack, text, heading, button and segmented parts', () => {
    /** Panel root. */
    const panel = findNode(PROJECTS_PAGE, 'project-graph-inspector')
    expect([panel?.aria, panel?.props, shapeOf(panel)]).toEqual([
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
              ],
              ['shadcn:button', 'ts-btn ts-btn-sm ts-btn-ghost', [['shadcn:icon', 'size-4', []]]]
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
          ['shadcn:text', 'text-[13px] ts-muted', []],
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
                    'shadcn:button',
                    'ts-menu-item justify-start font-normal',
                    [
                      ['shadcn:text', 'ts-mono truncate', []],
                      ['shadcn:text', 'truncate', []],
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

  it('shows the plain or the mono title and hides an empty location or description', () => {
    expect([
      findNode(PROJECTS_PAGE, 'project-graph-inspector-title')?.when,
      findNode(PROJECTS_PAGE, 'project-graph-inspector-title-mono')?.when,
      findNode(PROJECTS_PAGE, 'project-graph-inspector-title-mono')?.props,
      findNode(PROJECTS_PAGE, 'project-graph-inspector-title-mono')?.bind,
      findNode(PROJECTS_PAGE, 'project-graph-inspector-location')?.when,
      findNode(PROJECTS_PAGE, 'project-graph-inspector-description')?.when
    ]).toEqual([
      { $not: view('inspectorTitleMono') },
      view('inspectorTitleMono'),
      { level: '3' },
      { text: view('inspectorTitle') },
      view('inspectorLocation'),
      view('inspectorDescription')
    ])
  })

  it('closes the inspector from a labelled icon button', () => {
    /** Close button. */
    const close = findNode(PROJECTS_PAGE, 'project-graph-inspector-close')
    expect([close?.aria, close?.props, close?.on, close?.children?.[0]?.props]).toEqual([
      { label: { $t: 'console:delivery.inspectorClose' } },
      { variant: 'ghost' },
      {
        press: { steps: [{ effect: 'select-map-node', args: { value: '' } }] }
      },
      { name: 'close' }
    ])
  })

  it('lists contract rows and the depth options from templates', () => {
    /** Contract section. */
    const contract = findNode(PROJECTS_PAGE, 'project-graph-inspector-contract')
    /** Depth control. */
    const depth = findNode(PROJECTS_PAGE, 'project-graph-inspector-depth')
    expect([
      contract?.when,
      contract?.children?.[1]?.template,
      [depth?.children?.[0]?.aria, depth?.bind, depth?.children?.[1]?.template, depth?.on],
      depth?.children?.[1]?.children?.[0]?.bind
    ]).toEqual([
      view('inspectorHasContract'),
      { rows: view('inspectorContractRows'), itemKey: 'id' },
      [
        { label: { $t: 'console:map.localGraphLabel' } },
        { value: view('inspectorDepth') },
        { rows: view('inspectorDepthOptions'), itemKey: 'id' },
        {
          change: {
            steps: [{ effect: 'set-local-depth', args: { depth: { $event: true } } }]
          }
        }
      ],
      { value: { $item: 'id' }, text: { $item: 'label' }, disabled: { $item: 'disabled' } }
    ])
  })

  it('selects a related node from each relation group', () => {
    expect(
      ['incoming', 'outgoing', 'used-by'].map((name) => {
        /** Relation group section. */
        const group = findNode(PROJECTS_PAGE, `project-graph-inspector-${name}`)
        return [
          group?.when,
          group?.children?.[1]?.template,
          group?.children?.[1]?.children?.[0]?.on
        ]
      })
    ).toEqual(
      [
        ['inspectorHasIncoming', 'inspectorIncoming'],
        ['inspectorHasOutgoing', 'inspectorOutgoing'],
        ['inspectorHasUsedBy', 'inspectorUsedBy']
      ].map(([flag, rows]) => [
        view(flag!),
        { rows: view(rows!), itemKey: 'key' },
        {
          press: {
            steps: [{ effect: 'select-map-node', args: { value: { $item: 'id' } } }]
          }
        }
      ])
    )
  })

  it('keeps the copy, point-agent and open-editor actions', () => {
    /** Copy step for the inspected address. */
    const copy = {
      press: {
        steps: [{ effect: 'copy-address', args: { value: view('inspectorAddress') } }]
      }
    }
    expect(
      [
        'project-graph-inspector-copy',
        'project-graph-inspector-point-agent',
        'project-graph-inspector-open-editor'
      ].map((id) => [findNode(PROJECTS_PAGE, id)?.props, findNode(PROJECTS_PAGE, id)?.on])
    ).toEqual([
      [{ variant: 'ghost', label: { $t: 'console:assets.useBtn' } }, copy],
      [{ variant: 'ghost', label: { $t: 'console:map.pointAgentBtn' } }, copy],
      [
        { label: { $t: 'console:project.openEditorBtn' } },
        { press: { steps: [{ effect: 'open-editor' }] } }
      ]
    ])
  })
})
