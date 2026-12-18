/**
 * The parts palette is composed in `pages/editor.json` from shadcn input, button, tooltip,
 * hover-card, text, badge and link-button parts around the `studio:drag-source` and
 * `studio:part-preview` leaves. The search text, filter and closed scopes live in the UI store;
 * favourites and recently dragged parts live in the persisted palette store. The palette view turns
 * them into one flat list of scope, group, part and empty rows that a template renders. A part
 * chip's drag source is a leaf showing the part label, in the code font for an untitled part.
 */
import { describe, expect, it } from 'vitest'
import { computePalette } from '../metadata/derives/palette.ts'
import { computePaletteView } from '../metadata/derives/palette-view.ts'
import { recordPaletteDrag } from '../metadata/effects/record-palette-drag.ts'
import { togglePaletteFavourite } from '../metadata/effects/toggle-palette-favourite.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import paletteStore, {
  initial as paletteInitial,
  type IPaletteState
} from '../metadata/stores/palette.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly aria?: Readonly<Record<string, unknown>>
  readonly data?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly on?: Readonly<Record<string, unknown>>
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly template?: unknown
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

/** Id, part and class of every node in the subtree, nested like the tree. */
function shapeOf(node: IPageNode | undefined): unknown {
  return [node?.id, node?.part, node?.className, (node?.children ?? []).map((c) => shapeOf(c))]
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** In-memory store with the `get`/`update` surface effects use. */
class FakeStore<T> {
  /** Current value. */
  #value: T
  /** Creates the store with `value`. */
  constructor(value: T) {
    this.#value = value
  }
  /** Current value. */
  get(): T {
    return this.#value
  }
  /** Replaces the value with `fn(value)`. */
  update(fn: (value: T) => T): void {
    this.#value = fn(this.#value)
  }
}

/** Project parts: a titled container, an untitled free part, a platform button and a cell. */
const STATE = {
  tenant: 'demo',
  workspace: 'acme',
  project: 'acme/shop',
  units: [
    {
      kind: 'part',
      id: 'order-card',
      path: 'parts/order-card/index.tsx',
      config: {
        kind: 'part',
        props: { title: 'string' },
        container: true,
        editor: {
          category: 'display',
          title: { zh: '订单卡片', en: 'Order card' },
          description: { zh: '显示一笔订单', en: 'Shows one order' }
        }
      }
    },
    {
      kind: 'part',
      id: 'raw-widget',
      path: 'parts/raw-widget/index.tsx',
      config: { kind: 'part', props: {}, layout: 'free' }
    },
    {
      kind: 'part',
      id: 'shadcn:button',
      origin: 'plugin',
      path: 'plugins/shadcn/button',
      config: {
        kind: 'part',
        props: { label: 'string' },
        editor: { category: 'form', title: { zh: '按钮', en: 'Button' } }
      }
    },
    {
      kind: 'part',
      id: 'price-cell',
      path: 'parts/price-cell/index.tsx',
      config: { kind: 'part', role: 'cell', props: {} }
    }
  ]
} as unknown as IState

/** UI fields the palette view reads. */
type IPaletteUi = {
  readonly locale?: 'en' | 'zh'
  readonly paletteQuery?: string
  readonly paletteFilter?: 'all' | 'recent' | 'favs'
  readonly paletteClosed?: readonly string[]
}

/** Palette view of `STATE` with UI fields `ui` and stored lists `palette`. */
function paletteView(ui: IPaletteUi = {}, palette: Partial<IPaletteState> = {}) {
  return computePaletteView({
    project: { state: STATE },
    ui: {
      locale: ui.locale ?? 'en',
      paletteQuery: ui.paletteQuery ?? '',
      paletteFilter: ui.paletteFilter ?? 'all',
      paletteClosed: ui.paletteClosed ?? [],
      paletteParentChoices: {}
    },
    palette: { ...paletteInitial, ...palette },
    draft: { page: undefined, selected: undefined }
  })
}

/** Kind and key of each row. */
function rowKeys(rows: readonly { readonly kind: string; readonly key: string }[]) {
  return rows.map((row) => `${row.kind} ${row.key}`)
}

/** Order card row as the view writes it. */
const ORDER_CARD_ROW = {
  key: 'item:order-card',
  kind: 'item',
  id: 'order-card',
  label: 'Order card',
  mono: false,
  hasBadge: true,
  badgeText: 'Container',
  favourite: false,
  favouriteMark: '☆',
  favouriteLabel: 'Favourite Order card',
  hasMaterial: true,
  materialUrl: '/t/demo/w/acme/p/shop/materials?address=part%3Aorder-card&scope=project',
  materialLabel: 'View material details Order card',
  hasDescription: true,
  description: 'Shows one order',
  hasCategory: true,
  category: 'Data Display',
  isContainer: true,
  nested: false,
  hasSubParts: false,
  subLabel: '',
  subOpen: false,
  subAria: '',
  previewUrl: '/__preview/?part-preview=order-card&lang=en'
}

describe('palette view rows', () => {
  it('starts with no search, every part shown, every scope open and nothing stored', () => {
    expect([
      [uiInitial.paletteQuery, uiInitial.paletteFilter, uiInitial.paletteClosed],
      paletteInitial,
      paletteStore.persist
    ]).toEqual([['', 'all', []], { favourites: [], recent: [] }, { storage: 'local', version: 1 }])
  })

  it('lists each scope, its category groups and parts, and an empty note for an empty scope', () => {
    /** View with nothing filtered. */
    const view = paletteView()
    expect(rowKeys(view.rows)).toEqual([
      'scope scope:project',
      'group group:project:Data Display',
      'item item:order-card',
      'item item:raw-widget',
      'scope scope:workspace-library',
      'empty empty:workspace-library',
      'scope scope:tenant-library',
      'empty empty:tenant-library',
      'scope scope:platform',
      'group group:platform:Form & Input',
      'item item:shadcn:button'
    ])
    expect([view.rows[0], view.rows[1], view.rows[2], view.rows[3], view.rows[5]]).toEqual([
      {
        key: 'scope:project',
        kind: 'scope',
        testId: 'palette-group-project',
        mark: '▾',
        label: 'Project',
        count: '2',
        open: true,
        closedAfterToggle: ['project']
      },
      { key: 'group:project:Data Display', kind: 'group', label: 'Data Display', count: '2' },
      ORDER_CARD_ROW,
      expect.objectContaining({
        id: 'raw-widget',
        label: 'raw-widget',
        mono: true,
        badgeText: 'Free',
        hasDescription: false,
        isContainer: false
      }),
      { key: 'empty:workspace-library', kind: 'empty', label: 'No workspace library parts' }
    ])
  })

  it('hides the groups and parts of a closed scope and offers to reopen it', () => {
    /** View with the project scope closed. */
    const view = paletteView({ paletteClosed: ['project', 'platform'] })
    expect([rowKeys(view.rows).slice(0, 2), view.rows[0]]).toEqual([
      ['scope scope:project', 'scope scope:workspace-library'],
      expect.objectContaining({
        mark: '▸',
        label: 'Project',
        open: false,
        closedAfterToggle: ['platform']
      })
    ])
  })

  it('keeps the parts the search names in id, title, category or description', () => {
    expect([
      rowKeys(paletteView({ paletteQuery: ' ORDER ' }).rows).filter((r) => r.startsWith('item')),
      rowKeys(paletteView({ paletteQuery: 'form' }).rows).filter((r) => r.startsWith('item')),
      rowKeys(paletteView({ paletteQuery: 'zzz' }).rows).filter((r) => !r.startsWith('scope'))
    ]).toEqual([
      ['item item:order-card'],
      ['item item:shadcn:button'],
      [
        'empty empty:project',
        'empty empty:workspace-library',
        'empty empty:tenant-library',
        'empty empty:platform'
      ]
    ])
  })

  it('keeps only stored favourites or recent parts under their filter and marks favourites', () => {
    /** Stored lists. */
    const palette = { favourites: ['shadcn:button'], recent: ['raw-widget', 'order-card'] }
    /** Views under each filter. */
    const [all, favs, recent] = (['all', 'favs', 'recent'] as const).map((paletteFilter) =>
      paletteView({ paletteFilter }, palette)
    )
    /** Item rows of a view. */
    const items = (rows: typeof all.rows) => rowKeys(rows).filter((r) => r.startsWith('item'))
    expect([
      [all.allVariant, all.recentVariant, all.favsVariant, all.recentLabel, all.favsLabel],
      [favs.allVariant, favs.favsVariant, items(favs.rows)],
      [recent.recentVariant, items(recent.rows)],
      all.rows.find((row) => row.key === 'item:shadcn:button')
    ]).toEqual([
      ['secondary', 'ghost', 'ghost', 'Recent (2)', '★ (1)'],
      ['ghost', 'secondary', ['item item:shadcn:button']],
      ['secondary', ['item item:order-card', 'item item:raw-widget']],
      expect.objectContaining({
        favourite: true,
        favouriteMark: '★',
        favouriteLabel: 'Unfavourite Button',
        hasBadge: false,
        badgeText: ''
      })
    ])
  })

  it('writes the rows in the UI language', () => {
    /** Chinese view. */
    const view = paletteView({ locale: 'zh' })
    expect([view.rows[0]?.label, view.rows[2], view.recentLabel, view.materialMark]).toEqual([
      '项目',
      expect.objectContaining({
        label: '订单卡片',
        badgeText: '容器',
        favouriteLabel: '收藏 订单卡片',
        materialLabel: '查看物料详情 订单卡片',
        previewUrl: '/__preview/?part-preview=order-card&lang=zh'
      }),
      '最近 (0)',
      '↗'
    ])
  })

  it('writes the cell part label style', () => {
    expect(computePalette({ project: { state: STATE }, ui: { locale: 'en' } }).cells).toEqual([
      {
        id: 'price-cell',
        isCell: true,
        badge: 'cell',
        label: 'price-cell',
        hasTitle: false,
        labelVariant: 'mono'
      }
    ])
  })
})

/** Palette effect context holding `palette` with `detail`. */
function paletteContext(detail: unknown, palette: IPaletteState) {
  return { detail, stores: { palette: new FakeStore<IPaletteState>(palette) } }
}

describe('palette effects', () => {
  it('stars a part at the front, keeping 24, and unstars a starred part', async () => {
    /** 24 starred parts. */
    const full = Array.from({ length: 24 }, (_, i) => `p${i}`)
    /** Contexts that star, star past the bound, and unstar. */
    const [star, bounded, unstar] = [
      paletteContext({ id: 'b' }, { favourites: ['a'], recent: [] }),
      paletteContext({ id: 'new' }, { favourites: full, recent: [] }),
      paletteContext({ id: 'a' }, { favourites: ['b', 'a', 'c'], recent: ['x'] })
    ]
    for (const ctx of [star, bounded, unstar]) await togglePaletteFavourite(ctx as never)
    expect([
      star.stores.palette.get().favourites,
      bounded.stores.palette.get().favourites,
      unstar.stores.palette.get()
    ]).toEqual([
      ['b', 'a'],
      ['new', ...full.slice(0, 23)],
      { favourites: ['b', 'c'], recent: ['x'] }
    ])
  })

  it('moves a dragged part to the front of the recent list, keeping 12', async () => {
    /** 12 recent parts. */
    const full = Array.from({ length: 12 }, (_, i) => `p${i}`)
    /** Contexts with a new and an already recent part. */
    const [fresh, again, none] = [
      paletteContext({ id: 'new' }, { favourites: ['f'], recent: full }),
      paletteContext({ id: 'p5' }, { favourites: [], recent: full }),
      paletteContext({}, { favourites: [], recent: ['a'] })
    ]
    for (const ctx of [fresh, again, none]) await recordPaletteDrag(ctx as never)
    expect([
      fresh.stores.palette.get(),
      again.stores.palette.get().recent,
      none.stores.palette.get().recent
    ]).toEqual([
      { favourites: ['f'], recent: ['new', ...full.slice(0, 11)] },
      ['p5', ...full.filter((p) => p !== 'p5')],
      ['a']
    ])
  })
})

/** Binding of palette view field `select`. */
function view(select: string) {
  return { derive: 'palette-view', select }
}

/** Template row field `field`. */
function item(field: string) {
  return { $item: field }
}

/** True when the row kind is `kind`. */
function kindIs(kind: string) {
  return { $eq: [item('kind'), kind] }
}

/** UI locale binding. */
const LOCALE = { store: 'ui', select: 'locale' }

/** Filter tooltip shape: trigger around the button, then the description. */
function filterShape(name: string) {
  return [
    `palette-filter-${name}-tip`,
    'shadcn:tooltip',
    undefined,
    [
      [
        `palette-filter-${name}-trigger`,
        'shadcn:tooltip-trigger',
        undefined,
        [[`palette-filter-${name}`, 'shadcn:button', 'h-6 px-2 text-[10px]', []]]
      ],
      [`palette-filter-${name}-desc`, 'shadcn:tooltip-content', undefined, []]
    ]
  ]
}

describe('palette page', () => {
  it('compose the search, filters and row template from shadcn parts and the leaves', () => {
    expect(shapeOf(findNode(EDITOR_PAGE, 'palette-section'))).toEqual([
      'palette-section',
      'shadcn:section',
      undefined,
      [
        ['palette-section-title', 'shadcn:section-title', undefined, []],
        [
          'palette-controls',
          'shadcn:stack',
          undefined,
          [
            ['palette-search-input', 'shadcn:input', 'h-7 text-xs', []],
            [
              'palette-filters',
              'shadcn:stack',
              undefined,
              [filterShape('all'), filterShape('recent'), filterShape('favs')]
            ]
          ]
        ],
        [
          'palette-rows',
          'shadcn:stack',
          undefined,
          [
            [
              'palette-scope-row',
              'shadcn:stack',
              'mt-1 rounded-md bg-card/40 px-1',
              [
                [
                  'palette-scope-mark',
                  'shadcn:text',
                  'w-3 shrink-0 text-[9px] text-muted-foreground',
                  []
                ],
                [
                  'palette-scope-toggle',
                  'shadcn:button',
                  'h-6 flex-1 justify-start px-1 text-[11px] font-semibold',
                  []
                ],
                ['palette-scope-count', 'shadcn:text', 'text-[10px] text-muted-foreground', []]
              ]
            ],
            [
              'palette-group-row',
              'shadcn:stack',
              'px-1 text-[10px] font-semibold text-muted-foreground',
              [
                ['palette-group-title', 'shadcn:text', 'truncate', []],
                ['palette-group-count', 'shadcn:text', 'text-[9px]', []]
              ]
            ],
            [
              'palette-item-row',
              'shadcn:hover-card',
              undefined,
              [
                [
                  'palette-item-trigger',
                  'shadcn:hover-card-trigger',
                  'w-full',
                  [
                    [
                      'palette-item-chip',
                      'shadcn:stack',
                      'flex w-full items-center justify-between gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs transition-colors hover:border-primary/60 hover:bg-accent data-[nested=true]:ml-4',
                      [
                        [
                          'palette-item-drag',
                          'studio:drag-source',
                          'min-w-0 flex-1 cursor-grab truncate font-medium active:cursor-grabbing',
                          []
                        ],
                        [
                          'palette-item-drag-mono',
                          'studio:drag-source',
                          'min-w-0 flex-1 cursor-grab truncate font-medium active:cursor-grabbing font-mono text-muted-foreground',
                          []
                        ],
                        [
                          'palette-item-actions',
                          'shadcn:stack',
                          'shrink-0',
                          [
                            [
                              'palette-item-subparts',
                              'shadcn:button',
                              'h-4 px-1 font-mono text-[10px] text-muted-foreground hover:text-foreground',
                              []
                            ],
                            ['palette-item-badge', 'shadcn:badge', 'h-4 px-1 text-[10px]', []],
                            [
                              'palette-item-favourite',
                              'shadcn:button',
                              'size-4 text-[11px] text-muted-foreground/50 hover:text-amber-400 data-[favourite=true]:text-amber-400',
                              []
                            ],
                            [
                              'palette-item-material',
                              'shadcn:link-button',
                              'h-4 px-0.5 text-[10px] text-muted-foreground hover:text-foreground',
                              []
                            ]
                          ]
                        ]
                      ]
                    ]
                  ]
                ],
                [
                  'palette-preview',
                  'shadcn:hover-card-content',
                  'pointer-events-none flex w-[304px] max-w-[304px] flex-col items-start gap-2 text-left',
                  [
                    [
                      'palette-preview-head',
                      'shadcn:stack',
                      'w-full',
                      [
                        [
                          'palette-preview-label',
                          'shadcn:text',
                          'truncate text-xs font-semibold',
                          []
                        ],
                        [
                          'palette-preview-id',
                          'shadcn:text',
                          'truncate text-[10px] text-muted-foreground',
                          []
                        ]
                      ]
                    ],
                    [
                      'palette-preview-description',
                      'shadcn:text',
                      'text-[11px] leading-snug text-muted-foreground',
                      []
                    ],
                    ['palette-preview-frame', 'studio:part-preview', undefined, []],
                    [
                      'palette-preview-badges',
                      'shadcn:stack',
                      'pt-0.5',
                      [
                        [
                          'palette-preview-category',
                          'shadcn:badge',
                          'h-5 px-1.5 text-[10px] font-normal',
                          []
                        ],
                        [
                          'palette-preview-container',
                          'shadcn:badge',
                          'h-5 px-1.5 text-[10px] font-normal',
                          []
                        ]
                      ]
                    ]
                  ]
                ]
              ]
            ],
            [
              'palette-empty-row',
              'shadcn:text',
              'px-1 py-0.5 text-[11px] text-muted-foreground',
              []
            ]
          ]
        ]
      ]
    ])
  })

  it('wire the search to the UI store and each filter button to its filter', () => {
    /** Search input and filter nodes. */
    const search = findNode(EDITOR_PAGE, 'palette-search-input')
    /** Filter buttons with their label source. */
    const filters = (['all', 'recent', 'favs'] as const).map((name) => {
      /** Filter button. */
      const button = findNode(EDITOR_PAGE, `palette-filter-${name}`)
      return [
        button?.props,
        button?.bind,
        button?.on,
        findNode(EDITOR_PAGE, `palette-filter-${name}-desc`)?.props
      ]
    })
    expect([
      [search?.aria, search?.props, search?.bind, search?.on],
      findNode(EDITOR_PAGE, 'palette-filters')?.props,
      filters
    ]).toEqual([
      [
        { label: { $t: 'studio:paletteSearchPlaceholder' } },
        { testId: 'palette-search-input', placeholder: { $t: 'studio:paletteSearchPlaceholder' } },
        { value: { store: 'ui', select: 'paletteQuery' } },
        {
          change: {
            steps: [{ set: { store: 'ui', select: 'paletteQuery' }, value: { $event: true } }]
          }
        }
      ],
      { direction: 'row', gap: '1', align: 'center' },
      [
        [
          { size: 'sm', label: { $t: 'studio:paletteAll' } },
          { variant: view('allVariant') },
          'all',
          { side: 'top', text: { $t: 'studio:paletteAllDesc' } }
        ],
        [
          { size: 'sm' },
          { variant: view('recentVariant'), label: view('recentLabel') },
          'recent',
          { side: 'top', text: { $t: 'studio:paletteRecentDesc' } }
        ],
        [
          { size: 'sm' },
          { variant: view('favsVariant'), label: view('favsLabel') },
          'favs',
          { side: 'top', text: { $t: 'studio:paletteFavsDesc' } }
        ]
      ].map(([props, bind, filter, tip]) => [
        props,
        bind,
        {
          press: {
            steps: [{ set: { store: 'ui', select: 'paletteFilter' }, value: filter }]
          }
        },
        tip
      ])
    ])
  })

  it('render one row per view row and pick each row node by kind', () => {
    /** Row template and its row nodes. */
    const rows = findNode(EDITOR_PAGE, 'palette-rows')
    expect([
      rows?.props,
      rows?.template,
      ['palette-scope-row', 'palette-group-row', 'palette-item-row', 'palette-empty-row'].map(
        (id) => findNode(EDITOR_PAGE, id)?.when
      )
    ]).toEqual([
      { gap: '1' },
      { rows: view('rows'), itemKey: 'key' },
      [kindIs('scope'), kindIs('group'), kindIs('item'), kindIs('empty')]
    ])
  })

  it('wire a scope header to open and close its scope and to its test id', () => {
    /** Scope header nodes. */
    const [row, mark, toggle, count] = [
      'palette-scope-row',
      'palette-scope-mark',
      'palette-scope-toggle',
      'palette-scope-count'
    ].map((id) => findNode(EDITOR_PAGE, id))
    /** Group header nodes. */
    const [group, title, groupCount] = [
      'palette-group-row',
      'palette-group-title',
      'palette-group-count'
    ].map((id) => findNode(EDITOR_PAGE, id))
    /** Empty note. */
    const empty = findNode(EDITOR_PAGE, 'palette-empty-row')
    expect([
      [row?.data, row?.props],
      [mark?.aria, mark?.props],
      [toggle?.aria, toggle?.props, toggle?.on],
      count?.props,
      [group?.props, title?.props, groupCount?.props],
      empty?.props
    ]).toEqual([
      [{ testid: item('testId') }, { direction: 'row', justify: 'between', align: 'center' }],
      [{ hidden: true }, { variant: 'inherit', text: item('mark') }],
      [
        { expanded: item('open') },
        { variant: 'ghost', size: 'sm', label: item('label') },
        {
          press: {
            steps: [
              { set: { store: 'ui', select: 'paletteClosed' }, value: item('closedAfterToggle') }
            ]
          }
        }
      ],
      { variant: 'mono', text: item('count') },
      [
        { direction: 'row', justify: 'between', align: 'center' },
        { variant: 'inherit', text: item('label') },
        { variant: 'mono', text: item('count') }
      ],
      { variant: 'inherit', text: item('label') }
    ])
  })

  it('wire a part chip to drag the part, star it and open its material page', () => {
    /** Chip nodes. */
    const [card, trigger, drag, mono, actions, badge, star, material] = [
      'palette-item-row',
      'palette-item-trigger',
      'palette-item-drag',
      'palette-item-drag-mono',
      'palette-item-actions',
      'palette-item-badge',
      'palette-item-favourite',
      'palette-item-material'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      card?.props,
      trigger?.props,
      [drag?.when, drag?.data, drag?.props, drag?.on],
      [mono?.when, mono?.data, mono?.props, mono?.on],
      actions?.props,
      [badge?.when, badge?.props],
      [star?.aria, star?.data, star?.props, star?.on],
      [material?.when, material?.aria, material?.data, material?.props, material?.bind]
    ]).toEqual([
      { openDelay: 200, closeDelay: 100 },
      undefined,
      [
        { $not: item('mono') },
        { 'palette-part': item('id') },
        { payload: item('id'), label: item('label') },
        {
          dragStart: {
            steps: [
              { set: { store: 'draft', select: 'dragPart' }, value: { $event: true } },
              { effect: 'record-palette-drag', args: { id: { $event: true } } }
            ]
          },
          dragEnd: { steps: [{ set: { store: 'draft', select: 'dragPart' }, value: null }] }
        }
      ],
      [
        item('mono'),
        { 'palette-part': item('id') },
        { payload: item('id'), label: item('label') },
        {
          dragStart: {
            steps: [
              { set: { store: 'draft', select: 'dragPart' }, value: { $event: true } },
              { effect: 'record-palette-drag', args: { id: { $event: true } } }
            ]
          },
          dragEnd: { steps: [{ set: { store: 'draft', select: 'dragPart' }, value: null }] }
        }
      ],
      { direction: 'row', gap: '1', align: 'center' },
      [item('hasBadge'), { variant: 'secondary', text: item('badgeText') }],
      [
        { label: item('favouriteLabel') },
        { favourite: item('favourite') },
        { variant: 'ghost', size: 'icon-xs', label: item('favouriteMark') },
        { press: { steps: [{ effect: 'toggle-palette-favourite', args: { id: item('id') } }] } }
      ],
      [
        item('hasMaterial'),
        { label: item('materialLabel') },
        { 'palette-material-link': item('id') },
        { variant: 'ghost', size: 'xs', href: item('materialUrl') },
        { label: view('materialMark') }
      ]
    ])
  })

  it('wire the hover card to show the part preview, description and badges, hidden while dragging', () => {
    /** Preview card nodes. */
    const [card, head, label, id, description, frame, badges, category, container] = [
      'palette-preview',
      'palette-preview-head',
      'palette-preview-label',
      'palette-preview-id',
      'palette-preview-description',
      'palette-preview-frame',
      'palette-preview-badges',
      'palette-preview-category',
      'palette-preview-container'
    ].map((nodeId) => findNode(EDITOR_PAGE, nodeId))
    expect([
      [card?.when, card?.props],
      head?.props,
      label?.props,
      id?.props,
      [description?.when, description?.props],
      [frame?.props, frame?.bind],
      badges?.props,
      [category?.when, category?.props],
      [container?.when, container?.props]
    ]).toEqual([
      [
        { $not: { store: 'draft', select: 'dragPart' } },
        { side: 'right', testId: 'palette-preview-card' }
      ],
      { direction: 'row', justify: 'between', align: 'baseline', gap: '2' },
      { variant: item('labelVariant'), text: item('label') },
      { variant: 'mono', text: item('id') },
      [item('hasDescription'), { variant: 'inherit', text: item('description') }],
      [{ partId: item('id'), previewUrl: item('previewUrl') }, { locale: LOCALE }],
      { direction: 'row', gap: '1.5', align: 'center', wrap: true },
      [item('hasCategory'), { variant: 'secondary', text: item('category') }],
      [item('isContainer'), { variant: 'outline', text: { $t: 'studio:paletteAcceptsChildren' } }]
    ])
  })

  it('compose a cell part chip with a tooltip saying where cells go', () => {
    /** Cell chip nodes. */
    const cell = findNode(EDITOR_PAGE, 'cell-item')
    expect(shapeOf(cell)).toEqual([
      'cell-item',
      'shadcn:tooltip',
      undefined,
      [
        [
          'cell-item-trigger',
          'shadcn:tooltip-trigger',
          'w-full',
          [
            [
              'cell-item-chip',
              'shadcn:stack',
              'w-full cursor-not-allowed rounded-md border border-dashed border-border bg-muted/40 px-2 py-1 text-xs text-muted-foreground opacity-80',
              [
                ['cell-item-label', 'shadcn:text', 'truncate font-medium', []],
                ['cell-item-badge', 'shadcn:badge', 'h-4 px-1 text-[10px]', []]
              ]
            ]
          ]
        ],
        ['cell-item-tip', 'shadcn:tooltip-content', undefined, []]
      ]
    ])
    expect(
      ['cell-item-chip', 'cell-item-label', 'cell-item-badge', 'cell-item-tip'].map((id) => {
        /** Cell node. */
        const node = findNode(EDITOR_PAGE, id)
        return [node?.data, node?.props]
      })
    ).toEqual([
      [{ 'cell-part': item('id') }, { direction: 'row', justify: 'between', align: 'center' }],
      [undefined, { variant: item('labelVariant'), text: item('label') }],
      [undefined, { variant: 'outline', text: { $t: 'studio:paletteCell' } }],
      [undefined, { side: 'right', text: { $t: 'studio:paletteCellTooltip' } }]
    ])
  })
})

describe('palette text', () => {
  it('names the filters, badges and part actions in both languages', () => {
    /** Message keys the palette reads. */
    const keys = [
      'paletteAll',
      'paletteAllDesc',
      'paletteRecent',
      'paletteRecentDesc',
      'paletteFavsDesc',
      'paletteCell',
      'paletteCellTooltip',
      'paletteContainer',
      'paletteFree',
      'paletteAcceptsChildren',
      'paletteFavAdd',
      'paletteFavRemove',
      'paletteMaterialDetail'
    ]
    expect(
      (['zh', 'en'] as const).map((locale) =>
        keys.filter(
          (key) => typeof (studioMessages[locale] as Record<string, unknown>)[key] !== 'string'
        )
      )
    ).toEqual([[], []])
  })
})
