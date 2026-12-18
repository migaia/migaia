/**
 * The Data tab unit config editor is composed in `pages/editor.json` from shadcn stack, select,
 * badge, button, textarea and text parts. The chosen kind and unit live in the UI store, and so
 * does the config text being typed for one unit. The unit config view lists the kinds and units,
 * shows the unit's config or the typed text, says why typed text cannot be saved, and hands the
 * parsed config to the save effect.
 */
import { describe, expect, it } from 'vitest'
import { computeUnitConfigView } from '../metadata/derives/unit-config-view.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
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

/** Project with two stores (one titled) and a derive. */
const STATE = {
  units: [
    {
      kind: 'store',
      id: 'cart',
      path: 'stores/cart.ts',
      config: { kind: 'store', scope: 'app', title: { zh: '购物车', en: 'Cart' } }
    },
    { kind: 'store', id: 'filters', path: 'stores/filters.ts', config: { kind: 'store' } },
    { kind: 'derive', id: 'totals', path: 'derives/totals.ts', config: { kind: 'derive' } }
  ],
  storeShapes: {}
} as unknown as IState

/** UI fields the view reads. */
type IUnitConfigUi = {
  readonly locale?: 'en' | 'zh'
  readonly kind?: string
  readonly id?: string
  readonly draft?: { kind: string; id: string; text: string }
}

/** Unit config view of `STATE` with UI fields `ui`, read-only or not, with save status `status`. */
function unitConfigView(ui: IUnitConfigUi = {}, readOnly = false, status = '') {
  return computeUnitConfigView({
    project: {
      projectId: 'p',
      projects: [{ id: 'p', name: 'P', readOnly }] as never,
      state: STATE
    },
    ui: {
      locale: ui.locale ?? 'en',
      unitConfigKind: ui.kind ?? 'store',
      unitConfigId: ui.id ?? '',
      unitConfigDraft: ui.draft ?? { kind: '', id: '', text: '' },
      unitConfigMsg: { kind: 'store', id: 'cart', text: status }
    }
  })
}

/** Formatted config of the cart store. */
const CART_TEXT = JSON.stringify({ scope: 'app', title: { zh: '购物车', en: 'Cart' } }, null, 2)

describe('unit config view', () => {
  it('starts on the store kind with no unit picked and nothing typed', () => {
    expect([uiInitial.unitConfigKind, uiInitial.unitConfigId, uiInitial.unitConfigDraft]).toEqual([
      'store',
      '',
      { kind: '', id: '', text: '' }
    ])
  })

  it('lists every editable kind and the units of the chosen kind, picking the first', () => {
    /** Views in both languages. */
    const [en, zh] = [unitConfigView(), unitConfigView({ locale: 'zh' })]
    expect([
      en.kindOptions.map((o) => o.value),
      zh.kindOptions[0],
      en.unitOptions,
      [en.kind, en.unitId, en.hasUnit, en.path, en.configText],
      [en.hasConfigError, en.statusText, en.saveDisabled, en.parsedConfig]
    ]).toEqual([
      [
        'store',
        'derive',
        'resource',
        'effect',
        'errors',
        'context',
        'model',
        'hook',
        'layout',
        'flow',
        'messages',
        'style',
        'rules'
      ],
      { value: 'store', label: '状态仓库' },
      [
        { value: 'cart', label: 'Cart' },
        { value: 'filters', label: 'filters' }
      ],
      ['store', 'cart', true, 'stores/cart.ts', CART_TEXT],
      [false, 'store:cart', false, { scope: 'app', title: { zh: '购物车', en: 'Cart' } }]
    ])
  })

  it('shows the picked unit, and the first unit when the picked one is not of the kind', () => {
    expect([
      unitConfigView({ id: 'filters' }).path,
      unitConfigView({ kind: 'derive', id: 'filters' }).unitId
    ]).toEqual(['stores/filters.ts', 'totals'])
  })

  it('says a kind has no units', () => {
    /** View of a kind without units, in Chinese. */
    const view = unitConfigView({ locale: 'zh', kind: 'model' })
    expect([view.hasUnit, view.noUnits, view.unitId, view.emptyText, view.unitPlaceholder]).toEqual(
      [false, true, '', expect.stringContaining('数据模型'), expect.stringContaining('数据模型')]
    )
  })

  it('shows typed text of the unit and parses it into the config to save', () => {
    /** Typed text of the cart store. */
    const draft = (text: string) => ({ kind: 'store', id: 'cart', text })
    /** Views of valid text, an array, broken text and text typed for another unit. */
    const [valid, array, broken, other] = [
      unitConfigView({ draft: draft('{"kind":"store","scope":"page"}') }),
      unitConfigView({ locale: 'zh', draft: draft('[1]') }),
      unitConfigView({ locale: 'zh', draft: draft('{') }),
      unitConfigView({ draft: { kind: 'store', id: 'filters', text: '{}' } })
    ]
    expect([
      [valid.configText, valid.hasConfigError, valid.parsedConfig, valid.saveDisabled],
      [array.hasConfigError, array.saveDisabled],
      [broken.hasConfigError, broken.saveDisabled],
      other.configText
    ]).toEqual([
      ['{"kind":"store","scope":"page"}', false, { scope: 'page' }, false],
      [true, true],
      [true, true],
      CART_TEXT
    ])
    expect([array.statusText, broken.statusText]).toEqual([
      expect.stringMatching(/\p{Script=Han}/u),
      expect.stringMatching(/\p{Script=Han}/u)
    ])
    expect(array.statusText).not.toBe(broken.statusText)
  })

  it('shows a save status only for the unit it was about', () => {
    expect(unitConfigView({ id: 'filters' }, false, 'Saved store:cart').statusText).toBe(
      'store:filters'
    )
  })

  it('shows the save status and blocks saving in a read-only project', () => {
    /** Views with a status and read-only. */
    const [saved, readOnly] = [
      unitConfigView({}, false, 'Saved store:cart'),
      unitConfigView({}, true)
    ]
    expect([
      saved.statusText,
      [readOnly.readOnly, readOnly.saveDisabled, readOnly.saveTitle],
      unitConfigView().saveTitle
    ]).toEqual(['Saved store:cart', [true, true, studioMessages.en.readOnlyHint], ''])
  })
})

/** Binding of unit config view field `select`. */
function view(select: string) {
  return { derive: 'unit-config-view', select }
}

/** Template row field `field`. */
function item(field: string) {
  return { $item: field }
}

/** Select shape: trigger and option template. */
function selectShape(id: string, trigger: string) {
  return [
    `unit-${id}-select`,
    'shadcn:select',
    undefined,
    [
      [`unit-${id}-trigger`, 'shadcn:select-trigger', trigger, []],
      [
        `unit-${id}-options`,
        'shadcn:select-content',
        undefined,
        [[`unit-${id}-option`, 'shadcn:select-item', 'text-xs', []]]
      ]
    ]
  ]
}

describe('unit config page', () => {
  it('compose the editor from stack, select, badge, button, textarea and text parts', () => {
    /** Editor root. */
    const root = findNode(EDITOR_PAGE, 'unit-config-editor')
    expect([root?.data, root?.props, shapeOf(root)]).toEqual([
      { testid: 'unit-config-panel' },
      { gap: '2' },
      [
        'unit-config-editor',
        'shadcn:stack',
        'rounded-md border border-border bg-card p-2 text-xs',
        [
          [
            'unit-config-pickers',
            'shadcn:stack',
            undefined,
            [
              selectShape('kind', 'h-7 w-28 text-[11px]'),
              selectShape('id', 'h-7 flex-1 font-mono text-[11px]')
            ]
          ],
          [
            'unit-config-body',
            'shadcn:stack',
            undefined,
            [
              [
                'unit-config-head',
                'shadcn:stack',
                undefined,
                [
                  ['unit-config-path', 'shadcn:badge', 'font-mono text-[10px]', []],
                  ['unit-config-open', 'shadcn:button', undefined, []]
                ]
              ],
              [
                'unit-form',
                'shadcn:stack',
                'rounded-md border border-border/70 p-1.5',
                expect.any(Array)
              ],
              [
                'messages-table',
                'shadcn:stack',
                'rounded-md border border-border/70 p-1.5',
                expect.any(Array)
              ],
              ['unit-config-text', 'shadcn:textarea', 'font-mono text-[11px] leading-snug', []],
              [
                'unit-config-foot',
                'shadcn:stack',
                undefined,
                [
                  [
                    'unit-config-status',
                    'shadcn:text',
                    'truncate text-[10px] text-muted-foreground',
                    []
                  ],
                  ['unit-config-save', 'shadcn:button', undefined, []]
                ]
              ]
            ]
          ],
          ['unit-config-empty', 'shadcn:text', 'text-[11px] text-muted-foreground', []]
        ]
      ]
    ])
  })

  it('wire the kind and unit selects to the UI store', () => {
    /** Select nodes. */
    const nodes = ['kind', 'id'].map((id) =>
      [`unit-${id}-select`, `unit-${id}-trigger`, `unit-${id}-options`, `unit-${id}-option`].map(
        (nodeId) => findNode(EDITOR_PAGE, nodeId)
      )
    )
    expect(
      nodes.map(([root, trigger, options, option]) => [
        root?.aria,
        root?.bind,
        root?.on,
        [trigger?.props, trigger?.bind],
        options?.template,
        option?.props
      ])
    ).toEqual([
      [
        undefined,
        { value: view('kind') },
        {
          change: {
            steps: [
              { set: { store: 'ui', select: 'unitConfigKind' }, value: { $event: true } },
              { set: { store: 'ui', select: 'unitConfigId' }, value: '' }
            ]
          }
        },
        [{ size: 'sm', testId: 'unit-kind-select' }, undefined],
        { rows: view('kindOptions'), itemKey: 'value' },
        { value: item('value'), text: item('label') }
      ],
      [
        undefined,
        { value: view('unitId'), disabled: view('noUnits') },
        {
          change: {
            steps: [{ set: { store: 'ui', select: 'unitConfigId' }, value: { $event: true } }]
          }
        },
        [{ size: 'sm', testId: 'unit-id-select' }, { placeholder: view('unitPlaceholder') }],
        { rows: view('unitOptions'), itemKey: 'value' },
        { value: item('value'), text: item('label') }
      ]
    ])
  })

  it('wire the path, open button, config text, status and save button', () => {
    /** Body nodes. */
    const [body, path, open, text, status, save, empty] = [
      'unit-config-body',
      'unit-config-path',
      'unit-config-open',
      'unit-config-text',
      'unit-config-status',
      'unit-config-save',
      'unit-config-empty'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      [body?.when, body?.props],
      [path?.props, path?.bind],
      [open?.props, open?.on],
      [text?.aria, text?.props, text?.bind, text?.on],
      [status?.props, status?.bind],
      [save?.props, save?.bind, save?.on],
      [empty?.when, empty?.props, empty?.bind]
    ]).toEqual([
      [view('hasUnit'), { gap: '1.5' }],
      [{ variant: 'outline' }, { text: view('path') }],
      [
        { size: 'sm', variant: 'ghost', label: { $t: 'studio:unitConfigOpen' } },
        { press: { steps: [{ effect: 'open-source', args: view('path') }] } }
      ],
      [
        { label: { $t: 'studio:unitConfigText' } },
        { rows: 7, testId: 'unit-config-editor' },
        { value: view('configText'), disabled: view('readOnly') },
        {
          change: {
            steps: [
              {
                set: { store: 'ui', select: 'unitConfigDraft' },
                value: { kind: view('kind'), id: view('unitId'), text: { $event: true } }
              },
              {
                set: { store: 'ui', select: 'unitConfigMsg' },
                value: { kind: '', id: '', text: '' }
              }
            ]
          }
        }
      ],
      [{ variant: 'mono' }, { text: view('statusText') }],
      [
        {
          size: 'default',
          variant: 'outline',
          testId: 'unit-config-save',
          label: { $t: 'studio:unitConfigSave' }
        },
        { disabled: view('saveDisabled'), title: view('saveTitle') },
        {
          press: {
            steps: [
              {
                effect: 'save-unit-config',
                args: { kind: view('kind'), id: view('unitId'), config: view('parsedConfig') }
              }
            ]
          }
        }
      ],
      [{ $not: view('hasUnit') }, { variant: 'inherit' }, { text: view('emptyText') }]
    ])
  })
})

describe('unit config text', () => {
  it('names the controls and refusals in both languages', () => {
    /** Message keys the editor reads. */
    const keys = [
      'unitConfigOpen',
      'unitConfigSave',
      'unitConfigText',
      'unitConfigNone',
      'unitConfigInvalid',
      'unitConfigNotObject'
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
