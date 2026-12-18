/**
 * The Project Map inspector is composed in `pages/workspaces-projects.json` from shadcn stack,
 * text, heading, button, icon and segmented parts. The map view flags which optional sections have
 * rows, and gives every relation item a key that stays unique when two edges join the same pair of
 * nodes.
 */
import { describe, expect, it, vi } from 'vitest'
import { computeProjectMapView } from '../metadata/derives/project-map-view.ts'
import { runOpenEditor } from '../metadata/effects/open-editor.ts'
import { readComposed } from './composed-metadata.ts'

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

/** The workspace projects page node tree. */
const PROJECTS_PAGE_TEXT = readComposed(
  new URL('../metadata/pages/workspaces-projects.json', import.meta.url)
)
/** Parsed projects page. */
const PROJECTS_PAGE: unknown = JSON.parse(PROJECTS_PAGE_TEXT)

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
    /** View with no selection. */
    const idle = computeProjectMapView({
      session: { locale: 'en' },
      ui: { localGraphDepth: 2 },
      catalog: { projectMap: PROJECT_MAP }
    })
    expect([
      [selected.inspectorHasContract, selected.inspectorHasIncoming, selected.inspectorHasOutgoing],
      selected.inspectorOutgoing.map((item) => item.key),
      [selected.hasSelection, idle.hasSelection]
    ]).toEqual([
      [false, false, true],
      ['renders:part:table:0', 'renders:part:table:1'],
      [true, false]
    ])
  })

  it('shows the panel beside the map only while an item is selected', () => {
    /** Map stage holding the map and the panel. */
    const stage = findNode(PROJECTS_PAGE, 'project-graph-3d-panel')
    expect([
      findNode(stage, 'project-graph-inspector')?.when,
      findNode(stage, 'project-graph-select-hint')?.when
    ]).toEqual([view('hasSelection'), { $not: view('hasSelection') }])
  })

  it('names every kind of item that can be selected on the map in Chinese', () => {
    expect(
      ['slot', 'node', 'resource-op', 'error-code'].map(
        (kind) =>
          computeProjectMapView({
            session: { locale: 'zh' },
            ui: { selectedNodeId: 'x' },
            catalog: { projectMap: { nodes: [{ id: 'x', kind, label: 'x' }], edges: [] } }
          }).inspectorKindLabel
      )
    ).toEqual(['插槽', '页面节点', '数据操作', '错误码'])
  })

  it('puts the filter above the map on narrow screens and beside it from the medium width', () => {
    /** Column classes of the page body; unprefixed ones apply to every width. */
    const columns = /"className":\s*"([^"]*)",\s*"data":\s*\{\s*"testid":\s*"project-map-split"/
      .exec(PROJECTS_PAGE_TEXT)?.[1]
      ?.split(' ')
      .filter((name) => name.includes('grid-cols-'))
    expect(columns).toEqual(['grid-cols-1', 'md:grid-cols-[200px_minmax(0,1fr)]'])
  })

  it('names the shown range in words and translates every link kind', () => {
    /** View with a page that contains a part. */
    const selected = computeProjectMapView({
      session: { locale: 'zh' },
      ui: { selectedNodeId: 'page:orders' },
      catalog: {
        projectMap: {
          ...PROJECT_MAP,
          edges: [{ from: 'page:orders', to: 'part:table', kind: 'contains' }]
        }
      }
    })
    expect([
      selected.inspectorOutgoing.map((item) => item.edgeKind),
      selected.inspectorDepthOptions.map((option) => option.label)
    ]).toEqual([['包含'], ['整个项目', '直接关联', '两层以内', '三层以内']])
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
      ['incoming', 'outgoing'].map((name) => {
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
        ['inspectorHasOutgoing', 'inspectorOutgoing']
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

  it('copies the reference once and opens the selected item in the editor', () => {
    expect([
      findNode(PROJECTS_PAGE, 'project-graph-inspector-copy')?.on,
      findNode(PROJECTS_PAGE, 'project-graph-inspector-open-editor')?.when,
      findNode(PROJECTS_PAGE, 'project-graph-inspector-open-editor')?.on,
      findNode(PROJECTS_PAGE, 'project-graph-inspector-point-agent')
    ]).toEqual([
      { press: { steps: [{ effect: 'copy-address', args: { value: view('inspectorAddress') } }] } },
      view('inspectorOpensInEditor'),
      { press: { steps: [{ effect: 'open-editor', args: { open: view('inspectorAddress') } }] } },
      undefined
    ])
  })

  it('offers the editor only for items the editor can show', () => {
    /** Whether the editor is offered for the map item `id` of `kind`. */
    const offered = (id: string, kind: string): boolean =>
      computeProjectMapView({
        session: { locale: 'zh' },
        ui: { selectedNodeId: id },
        catalog: { projectMap: { nodes: [{ id, kind, label: id }], edges: [] } }
      }).inspectorOpensInEditor
    expect([
      offered('page:orders', 'page'),
      offered('node:orders/table', 'node'),
      offered('store:orders', 'store'),
      offered('part:shadcn:button', 'part'),
      offered('slot:shadcn:top-nav#brand', 'slot')
    ]).toEqual([true, true, true, false, false])
  })

  it('passes the item address to the editor launch', async () => {
    /** Address the browser is sent to. */
    const assign = vi.fn()
    vi.stubGlobal('location', {
      origin: 'http://console.test',
      pathname: '/t/acme/w/main/p/shop',
      search: '',
      assign
    })
    /** Session store the effect reads and reports errors to. */
    const session = { get: () => ({ locale: 'zh' }), setField: vi.fn() }
    await runOpenEditor({
      detail: { open: 'node:orders/table' },
      stores: { session: session as never },
      resources: {
        catalog: {
          mutate: async () => ({ ok: true, output: { url: 'http://editor.test/launch#ticket=t1' } })
        }
      }
    })
    vi.unstubAllGlobals()
    expect(assign.mock.calls).toEqual([
      ['http://editor.test/launch?lang=zh&open=node%3Aorders%2Ftable#ticket=t1']
    ])
  })
})
