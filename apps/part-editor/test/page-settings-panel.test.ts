/**
 * The page settings panel of the Page tab is composed in `pages/editor.json` from shadcn stack,
 * text, input, select and button parts and the studio code block. The page settings view gives
 * every control its value and choices, the route and the bilingual title and description typed but
 * not yet written live in the UI store, and `apply-page-settings` turns the panel's metadata
 * changes into page writes.
 */
import { describe, expect, it } from 'vitest'
import { computePageSettingsView } from '../metadata/derives/page-settings-view.ts'
import {
  normalizePageSettingsChange,
  routeDraftAfterWrite
} from '../metadata/helpers/page-settings-patch.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import {
  initial as uiInitial,
  type IPageRouteDraft,
  type ITextDraft
} from '../metadata/stores/ui.ts'
import type { IPage, IState } from '../metadata/types.ts'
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
    for (const entry of node) {
      /** Match inside this array entry. */
      const hit = findNode(entry, id)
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

/**
 * Project with two effects, a layout, two stores and an app catalog holding the page title, in the
 * `locales` form the dev server state carries.
 */
const STATE = {
  units: [
    { kind: 'effect', id: 'auth-guard', path: 'effects/auth-guard', config: { kind: 'effect' } },
    { kind: 'effect', id: 'load', path: 'effects/load', config: { kind: 'effect' } },
    { kind: 'layout', id: 'shell', path: 'layouts/shell', config: { kind: 'layout' } },
    { kind: 'store', id: 'cart', path: 'stores/cart', config: { kind: 'store' } },
    { kind: 'store', id: 'orders', path: 'stores/orders', config: { kind: 'store' } },
    {
      kind: 'messages',
      id: 'app',
      path: 'messages/app',
      config: { kind: 'messages', locales: { zh: { title: '订单' }, en: { title: 'Orders' } } }
    }
  ],
  storeShapes: {}
} as unknown as IState

/** Orders page with a guard, a title message, a literal description and one page store. */
const PAGE = {
  id: 'orders',
  route: '/orders/:id/:tab?',
  guard: 'auth-guard',
  title: { $t: 'app:title' },
  document: { meta: [{ name: 'description', content: 'All orders' }] },
  root: { id: 'root', part: 'shadcn:stack', stores: ['orders'] }
} as unknown as IPage

/** Route draft with nothing typed. */
const NO_ROUTE: IPageRouteDraft = { pageId: '', base: '', text: '' }

/** Text draft with nothing typed. */
const NO_TEXT: ITextDraft = { nodeId: '', name: '', zh: '', en: '', committed: false }

/** Page settings view of `page` (none for null) with the given drafts, read-only or not. */
function settingsView(
  page: IPage | null = PAGE,
  drafts: { readonly route?: IPageRouteDraft; readonly text?: ITextDraft } = {},
  locale: 'en' | 'zh' = 'en',
  readOnly = false
) {
  return computePageSettingsView({
    draft: { page: page ?? undefined },
    project: {
      projectId: 'p',
      projects: [{ id: 'p', name: 'P', readOnly }] as never,
      state: STATE
    },
    ui: { locale, pageRouteDraft: drafts.route ?? NO_ROUTE, pageTextDraft: drafts.text ?? NO_TEXT }
  })
}

describe('page settings view', () => {
  it('starts with no typed route or text', () => {
    expect([uiInitial.pageRouteDraft, uiInitial.pageTextDraft]).toEqual([NO_ROUTE, NO_TEXT])
  })

  it('shows the route, its parameters and the title and description texts', () => {
    /** View of the orders page. */
    const view = settingsView()
    expect([
      [view.hasPage, view.readOnly, view.pageId, view.route, view.routeValue],
      view.routeParams,
      [view.titleZh, view.titleEn, view.titleChanged],
      [view.descriptionZh, view.descriptionEn, view.descriptionChanged]
    ]).toEqual([
      [true, false, 'orders', '/orders/:id/:tab?', '/orders/:id/:tab?'],
      [
        { key: 'id', name: 'id' },
        { key: 'tab', name: 'tab' }
      ],
      ['订单', 'Orders', false],
      ['All orders', 'All orders', false]
    ])
  })

  it('offers the effects and layouts after a none choice and shows the picked ones', () => {
    /** Chinese view of the orders page. */
    const view = settingsView(PAGE, {}, 'zh')
    expect([
      [view.guard, view.leaveGuard, view.onMount, view.layout],
      view.effectChoices,
      view.layoutChoices
    ]).toEqual([
      ['auth-guard', '__none__', '__none__', '__none__'],
      [
        { value: '__none__', label: '无' },
        { value: 'auth-guard', label: 'auth-guard' },
        { value: 'load', label: 'load' }
      ],
      [
        { value: '__none__', label: '无' },
        { value: 'shell', label: 'shell' }
      ]
    ])
  })

  it('lists the page stores with remove labels and offers the stores not listed yet', () => {
    /** View of the orders page. */
    const view = settingsView()
    expect([view.stores, view.storeAddChoices, view.removeMark]).toEqual([
      [{ key: 'orders', id: 'orders', label: 'orders', removeLabel: 'Remove store orders' }],
      [{ value: 'cart', label: 'cart' }],
      '×'
    ])
  })

  it('prints the page metadata without its tree', () => {
    expect(JSON.parse(settingsView().metadataJson)).toEqual({
      id: 'orders',
      route: '/orders/:id/:tab?',
      guard: 'auth-guard',
      title: { $t: 'app:title' },
      document: { meta: [{ name: 'description', content: 'All orders' }] }
    })
  })

  it('shows a typed route while the route it was typed over is still current, with the parameters of the written route', () => {
    /** Views with a route typed over the current route, over an older route and on another page. */
    const [typed, stale, other] = [
      settingsView(PAGE, { route: { pageId: 'orders', base: '/orders/:id/:tab?', text: '/o/:x' } }),
      settingsView(PAGE, { route: { pageId: 'orders', base: '/orders', text: '/o/:x' } }),
      settingsView(PAGE, { route: { pageId: 'home', base: '/orders/:id/:tab?', text: '/o/:x' } })
    ]
    expect([typed, stale, other].map((view) => [view.routeValue, view.routeParams])).toEqual([
      [
        '/o/:x',
        [
          { key: 'id', name: 'id' },
          { key: 'tab', name: 'tab' }
        ]
      ],
      [
        '/orders/:id/:tab?',
        [
          { key: 'id', name: 'id' },
          { key: 'tab', name: 'tab' }
        ]
      ],
      [
        '/orders/:id/:tab?',
        [
          { key: 'id', name: 'id' },
          { key: 'tab', name: 'tab' }
        ]
      ]
    ])
  })

  it('shows typed title text of this page until it is committed', () => {
    /** Views with a typed title, a committed title and a description typed on another page. */
    const [typed, committed, other] = [
      settingsView(PAGE, {
        text: { nodeId: 'orders', name: 'title', zh: '订单中心', en: 'Orders', committed: false }
      }),
      settingsView(PAGE, {
        text: { nodeId: 'orders', name: 'title', zh: '订单中心', en: 'Orders', committed: true }
      }),
      settingsView(PAGE, {
        text: { nodeId: 'home', name: 'description', zh: '首页', en: 'Home', committed: false }
      })
    ]
    expect([
      [typed.titleZh, typed.titleChanged, typed.descriptionChanged],
      [committed.titleZh, committed.titleChanged],
      [other.descriptionZh, other.descriptionChanged]
    ]).toEqual([
      ['订单中心', true, false],
      ['订单', false],
      ['All orders', false]
    ])
  })

  it('locks every control without a page or in a read-only project', () => {
    /** Views without a page and of a read-only project. */
    const [none, locked] = [settingsView(null), settingsView(PAGE, {}, 'en', true)]
    expect([
      [none.hasPage, none.readOnly, none.routeValue, none.stores, none.metadataJson],
      locked.readOnly
    ]).toEqual([[false, true, '', [], ''], true])
  })
})

describe('page settings change', () => {
  it('commits a changed route and skips a blank or unchanged one', () => {
    expect([
      normalizePageSettingsChange({ op: 'route', text: ' /o/:x ' }, PAGE),
      normalizePageSettingsChange({ op: 'route', text: '  ' }, PAGE),
      normalizePageSettingsChange({ op: 'route', text: '/orders/:id/:tab?' }, PAGE)
    ]).toEqual([{ op: 'field', field: 'route', value: '/o/:x' }, undefined, undefined])
  })

  it('turns a pick into a field write and the none choice into a delete', () => {
    expect([
      normalizePageSettingsChange({ op: 'pick', field: 'guard', value: 'load' }, PAGE),
      normalizePageSettingsChange({ op: 'pick', field: 'guard', value: '__none__' }, PAGE)
    ]).toEqual([
      { op: 'field', field: 'guard', value: 'load' },
      { op: 'field', field: 'guard', value: null }
    ])
  })

  it('adds and removes page stores, clearing the layer with its last store', () => {
    /** Page with two stores. */
    const two = { ...PAGE, root: { ...PAGE.root, stores: ['orders', 'cart'] } } as IPage
    expect([
      normalizePageSettingsChange({ op: 'store-add', id: 'cart' }, PAGE),
      normalizePageSettingsChange({ op: 'store-remove', id: 'orders' }, two),
      normalizePageSettingsChange({ op: 'store-remove', id: 'orders' }, PAGE)
    ]).toEqual([
      { op: 'stores', value: ['orders', 'cart'] },
      { op: 'stores', value: ['cart'] },
      { op: 'stores', value: null }
    ])
  })

  it('drops the typed route once a route is written, so undo shows the restored route', () => {
    /** Route typed over the current route. */
    const typed: IPageRouteDraft = { pageId: 'orders', base: '/orders/:id/:tab?', text: '/o/:x' }
    expect([
      routeDraftAfterWrite(typed, { op: 'field', field: 'route', value: '/o/:x' }),
      routeDraftAfterWrite(typed, { op: 'field', field: 'guard', value: 'load' })
    ]).toEqual([NO_ROUTE, typed])
  })

  it('passes a text change through', () => {
    /** Title text change. */
    const text = { op: 'text', name: 'title', zh: '订单', en: 'Orders', draft: true } as const
    expect(normalizePageSettingsChange(text, PAGE)).toBe(text)
  })
})

/** Binding of page settings view field `select`. */
function view(select: string) {
  return { derive: 'page-settings-view', select }
}

/** Template row field `field`. */
function item(field: string) {
  return { $item: field }
}

/** Read-only binding. */
const READ_ONLY = view('readOnly')

/** Settings field: a label over one control. */
function fieldShape(name: string, control: unknown) {
  return [
    `page-${name}-field`,
    'shadcn:stack',
    'min-w-0 flex-1',
    [[`page-${name}-label`, 'shadcn:text', 'text-muted-foreground', []], control]
  ]
}

/** Select of a settings field. */
function selectShape(name: string) {
  return [
    `page-${name}-select`,
    'shadcn:select',
    undefined,
    [
      [`page-${name}-trigger`, 'shadcn:select-trigger', 'h-7 w-full text-xs', []],
      [
        `page-${name}-options`,
        'shadcn:select-content',
        undefined,
        [[`page-${name}-option`, 'shadcn:select-item', 'text-xs', []]]
      ]
    ]
  ]
}

/** Bilingual text pair of a page text. */
function pairShape(name: string) {
  return [
    `page-${name}-pair`,
    'shadcn:stack',
    'min-w-0',
    (['zh', 'en'] as const).map((locale) => [
      `page-${name}-${locale}-field`,
      'shadcn:stack',
      'min-w-0 flex-1',
      [
        [`page-${name}-${locale}-label`, 'shadcn:text', 'text-[10px] text-muted-foreground', []],
        [`page-${name}-${locale}`, 'shadcn:input', 'h-7 min-w-0 px-2 text-xs', []]
      ]
    ])
  ]
}

/** Effect-picking selects: id fragment, view value, view choices, page field, test id, label key. */
const SELECTS = [
  ['guard', 'guard', 'effectChoices', 'guard', 'page-guard', 'pageGuardLabel'],
  [
    'leave-guard',
    'leaveGuard',
    'effectChoices',
    'leaveGuard',
    'page-leave-guard',
    'pageLeaveGuardLabel'
  ],
  ['onmount', 'onMount', 'effectChoices', 'onMount', 'page-onmount', 'pageOnMountLabel'],
  ['layout', 'layout', 'layoutChoices', 'layout', 'page-layout', 'pageLayoutLabel']
] as const

/** Bilingual page texts: name, view prefix, label key. */
const TEXTS = [
  ['title', 'title', 'pageTitleLabel'],
  ['description', 'description', 'pageDescriptionLabel']
] as const

describe('page settings page', () => {
  it('compose the panel from stack, text, input, select, button and code block parts', () => {
    expect([
      findNode(EDITOR_PAGE, 'page-settings-panel')?.data,
      findNode(EDITOR_PAGE, 'page-settings-panel')?.props,
      shapeOf(findNode(EDITOR_PAGE, 'page-settings-panel'))
    ]).toEqual([
      { testid: 'page-settings' },
      { gap: '3' },
      [
        'page-settings-panel',
        'shadcn:stack',
        'w-full min-w-0 max-w-full rounded-lg border border-border bg-card p-3 text-xs',
        [
          ['page-settings-heading', 'shadcn:text', 'font-semibold text-foreground', []],
          fieldShape('route', ['page-route', 'shadcn:input', 'h-7 font-mono text-xs', []]),
          fieldShape('params', [
            'page-route-params',
            'shadcn:stack',
            undefined,
            [
              [
                'page-route-param',
                'shadcn:text',
                'rounded border border-border px-1.5 font-mono',
                []
              ]
            ]
          ]),
          fieldShape('title', pairShape('title')),
          fieldShape('description', pairShape('description')),
          [
            'page-units-row',
            'shadcn:stack',
            'min-w-0',
            [
              fieldShape('guard', selectShape('guard')),
              fieldShape('leave-guard', selectShape('leave-guard'))
            ]
          ],
          [
            'page-hooks-row',
            'shadcn:stack',
            'min-w-0',
            [
              fieldShape('onmount', selectShape('onmount')),
              fieldShape('layout', selectShape('layout'))
            ]
          ],
          [
            'page-layout-params',
            'shadcn:stack',
            undefined,
            [
              ['page-layout-params-label', 'shadcn:text', 'text-muted-foreground', []],
              [
                'page-layout-param-rows',
                'shadcn:stack',
                undefined,
                [
                  [
                    'page-layout-param',
                    'shadcn:stack',
                    undefined,
                    [
                      [
                        'page-layout-param-name',
                        'shadcn:text',
                        'w-24 shrink-0 truncate font-mono text-muted-foreground',
                        []
                      ],
                      ['page-layout-param-input', 'shadcn:input', 'h-7 min-w-0 flex-1 text-xs', []]
                    ]
                  ]
                ]
              ]
            ]
          ],
          fieldShape('stores', [
            'page-stores-body',
            'shadcn:stack',
            'min-w-0',
            [
              [
                'page-stores',
                'shadcn:stack',
                undefined,
                [
                  [
                    'page-store',
                    'shadcn:stack',
                    'rounded border border-border px-1.5',
                    [
                      ['page-store-label', 'shadcn:text', undefined, []],
                      ['page-store-remove', 'shadcn:button', 'h-5 px-1 text-xs', []]
                    ]
                  ]
                ]
              ],
              selectShape('store-add')
            ]
          ]),
          ['page-metadata', 'studio:code-block', undefined, []]
        ]
      ]
    ])
  })

  it('wire the route input to keep the typed route and write it on blur or Enter', () => {
    /** Route input and parameter list. */
    const [route, params, param] = ['page-route', 'page-route-params', 'page-route-param'].map(
      (id) => findNode(EDITOR_PAGE, id)
    )
    /** Steps writing the typed route. */
    const commit = {
      steps: [{ effect: 'apply-page-settings', args: { op: 'route', text: view('routeValue') } }]
    }
    expect([
      findNode(EDITOR_PAGE, 'page-route-label')?.props,
      [route?.aria, route?.props, route?.bind, route?.on],
      [params?.data, params?.props, params?.template],
      [param?.data, param?.props]
    ]).toEqual([
      { variant: 'inherit', text: { $t: 'studio:pageRouteLabel' } },
      [
        { label: { $t: 'studio:ariaPageRoute' } },
        { testId: 'page-route', placeholder: { $t: 'studio:pageRoutePlaceholder' } },
        { value: view('routeValue'), disabled: READ_ONLY },
        {
          change: {
            steps: [
              {
                set: { store: 'ui', select: 'pageRouteDraft' },
                value: { pageId: view('pageId'), base: view('route'), text: { $event: true } }
              }
            ]
          },
          blur: commit,
          submit: commit
        }
      ],
      [
        { testid: 'page-route-params' },
        { direction: 'row', gap: '1', wrap: true },
        { rows: view('routeParams'), itemKey: 'key' }
      ],
      [{ param: item('name') }, { variant: 'inherit', text: item('name') }]
    ])
  })

  it('wire each bilingual page text to keep typed text and write it on blur or Enter', () => {
    expect(
      TEXTS.map(([name]) => {
        return [
          findNode(EDITOR_PAGE, `page-${name}-label`)?.props,
          findNode(EDITOR_PAGE, `page-${name}-pair`)?.props,
          (['zh', 'en'] as const).map((locale) => {
            /** Input of this locale. */
            const input = findNode(EDITOR_PAGE, `page-${name}-${locale}`)
            return [
              findNode(EDITOR_PAGE, `page-${name}-${locale}-label`)?.props,
              input?.aria,
              input?.props,
              input?.bind,
              input?.on
            ]
          })
        ]
      })
    ).toEqual(
      TEXTS.map(([name, prefix, label]) => {
        /** Commit steps of this text. */
        const commit = {
          steps: [
            {
              when: view(`${prefix}Changed`),
              effect: 'apply-page-settings',
              args: {
                op: 'text',
                name,
                zh: view(`${prefix}Zh`),
                en: view(`${prefix}En`),
                draft: true
              }
            }
          ]
        }
        return [
          { variant: 'inherit', text: { $t: `studio:${label}` } },
          { direction: 'row', gap: '1.5' },
          (['zh', 'en'] as const).map((locale) => {
            /** Capitalized locale for message keys. */
            const cap = locale === 'zh' ? 'Zh' : 'En'
            return [
              { variant: 'inherit', text: { $t: `studio:i18n${cap}Label` } },
              { label: { $t: `studio:i18n${cap}Label` } },
              {
                testId: `page-${name}-${locale}`,
                placeholder: { $t: `studio:i18n${cap}Placeholder` }
              },
              { value: view(`${prefix}${cap}`), disabled: READ_ONLY },
              {
                change: {
                  steps: [
                    {
                      set: { store: 'ui', select: 'pageTextDraft' },
                      value: {
                        nodeId: view('pageId'),
                        name,
                        zh: locale === 'zh' ? { $event: true } : view(`${prefix}Zh`),
                        en: locale === 'en' ? { $event: true } : view(`${prefix}En`),
                        committed: false
                      }
                    }
                  ]
                },
                blur: commit,
                submit: commit
              }
            ]
          })
        ]
      })
    )
  })

  it('wire each unit select to write its page field', () => {
    expect(
      SELECTS.map(([id]) =>
        [
          `page-${id}-label`,
          `page-${id}-select`,
          `page-${id}-trigger`,
          `page-${id}-options`,
          `page-${id}-option`
        ].map((nodeId) => findNode(EDITOR_PAGE, nodeId))
      ).map(([label, select, trigger, options, option]) => [
        label?.props,
        [select?.bind, select?.on],
        [trigger?.aria, trigger?.props],
        options?.template,
        option?.props
      ])
    ).toEqual(
      SELECTS.map(([, value, choices, field, testId, label]) => [
        { variant: 'inherit', text: { $t: `studio:${label}` } },
        [
          { value: view(value), disabled: READ_ONLY },
          {
            change: {
              steps: [
                {
                  effect: 'apply-page-settings',
                  args: { op: 'pick', field, value: { $event: true } }
                }
              ]
            }
          }
        ],
        [{ label: { $t: `studio:${label}` } }, { size: 'sm', testId }],
        { rows: view(choices), itemKey: 'value' },
        { value: item('value'), text: item('label') }
      ])
    )
  })

  it('wire the page store list, its remove buttons, the add select and the metadata', () => {
    /** Store nodes. */
    const [list, store, label, remove, add, trigger, options, option, rows, hooks, metadata] = [
      'page-stores',
      'page-store',
      'page-store-label',
      'page-store-remove',
      'page-store-add-select',
      'page-store-add-trigger',
      'page-store-add-options',
      'page-store-add-option',
      'page-units-row',
      'page-hooks-row',
      'page-metadata'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      [rows?.props, hooks?.props, findNode(EDITOR_PAGE, 'page-stores-body')?.props],
      findNode(EDITOR_PAGE, 'page-stores-label')?.props,
      [list?.data, list?.props, list?.template],
      [store?.data, store?.props],
      label?.props,
      [remove?.aria, remove?.props, remove?.bind, remove?.on],
      [add?.props, add?.bind, add?.on],
      [trigger?.props],
      options?.template,
      option?.props,
      [metadata?.props, metadata?.bind]
    ]).toEqual([
      [{ direction: 'row', gap: '2' }, { direction: 'row', gap: '2' }, { gap: '1' }],
      { variant: 'inherit', text: { $t: 'studio:pageStoresLabel' } },
      [
        { testid: 'page-stores' },
        { direction: 'row', gap: '1', wrap: true },
        { rows: view('stores'), itemKey: 'key' }
      ],
      [{ store: item('id') }, { direction: 'row', align: 'center', gap: '1' }],
      { variant: 'inherit', text: item('label') },
      [
        { label: item('removeLabel') },
        { size: 'sm', variant: 'ghost' },
        { label: view('removeMark'), disabled: READ_ONLY },
        {
          press: {
            steps: [{ effect: 'apply-page-settings', args: { op: 'store-remove', id: item('id') } }]
          }
        }
      ],
      [
        { value: '' },
        { disabled: READ_ONLY },
        {
          change: {
            steps: [
              { effect: 'apply-page-settings', args: { op: 'store-add', id: { $event: true } } }
            ]
          }
        }
      ],
      [{ size: 'sm', testId: 'page-store-add', placeholder: { $t: 'studio:pageStoreAdd' } }],
      { rows: view('storeAddChoices'), itemKey: 'value' },
      { value: item('value'), text: item('label') },
      [
        { testId: 'code-page-metadata', title: { $t: 'studio:pageMetadataTitle' } },
        { code: view('metadataJson') }
      ]
    ])
  })
})

describe('page settings text', () => {
  it('names every field of the panel in both languages', () => {
    /** Message keys the panel reads. */
    const keys = [
      'pageSettings',
      'pageRouteLabel',
      'ariaPageRoute',
      'pageRoutePlaceholder',
      'pageRouteParams',
      'pageTitleLabel',
      'pageDescriptionLabel',
      'pageGuardLabel',
      'pageLeaveGuardLabel',
      'pageOnMountLabel',
      'pageLayoutLabel',
      'settingsNone',
      'pageStoresLabel',
      'pageStoreRemove',
      'pageStoreAdd',
      'pageMetadataTitle'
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
