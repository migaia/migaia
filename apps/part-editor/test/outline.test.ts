/**
 * The page outline is composed in `pages/editor.json`: the outline view flattens the page tree into
 * rows (node rows, slot rows of declared slots, column template rows) with their indent, labels,
 * highlight tone and context menu entries; each node row is a `studio:drop-target` inside a
 * `shadcn:context-menu`, and saving a node as a fragment opens a `shadcn:dialog` whose draft lives
 * in the UI store.
 */
import { describe, expect, it } from 'vitest'
import { computeFragmentSaveView } from '../metadata/derives/fragment-save-view.ts'
import { computeOutlineView } from '../metadata/derives/outline-view.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import { initial as uiInitial, type IFragmentDraft } from '../metadata/stores/ui.ts'
import type { INode, IPage, IState } from '../metadata/types.ts'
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
  readonly slots?: Readonly<Record<string, IPageNode>>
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

/** Id and part of every node in the subtree, slots first, nested like the tree. */
function shapeOf(node: IPageNode | undefined): unknown {
  return [
    node?.id,
    node?.part,
    Object.entries(node?.slots ?? {}).map(([name, slot]) => [name, shapeOf(slot)]),
    (node?.children ?? []).map((c) => shapeOf(c))
  ]
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Part unit `id` with `config`. */
function partUnit(id: string, config: Readonly<Record<string, unknown>> = {}) {
  return { kind: 'part', id, path: `parts/${id}.tsx`, config: { kind: 'part', ...config } }
}

/** Project with a titled stack, a dialog declaring a trigger slot, an untitled button and a table. */
const STATE = {
  units: [
    partUnit('shadcn:stack', { container: true, editor: { title: { zh: '堆叠', en: 'Stack' } } }),
    partUnit('shadcn:dialog', { container: true, slots: ['trigger'] }),
    partUnit('shadcn:button'),
    partUnit('shadcn:table')
  ],
  storeShapes: {}
} as unknown as IState

/** Dialog whose trigger slot holds a button, with one content child. */
const DIALOG: INode = {
  id: 'confirm',
  part: 'shadcn:dialog',
  slots: { trigger: { id: 'open-confirm', part: 'shadcn:button' } },
  children: [{ id: 'confirm-body', part: 'shadcn:button' }]
}

/** Table with a column template. */
const TABLE = {
  id: 'orders',
  part: 'shadcn:table',
  props: {
    columns: [
      { key: 'id' },
      { key: 'state', template: { id: 'state-cell', part: 'shadcn:button' } }
    ]
  }
} as unknown as INode

/** Page with a stack root holding a button, the dialog and the table. */
const PAGE: IPage = {
  id: 'home',
  root: {
    id: 'root',
    part: 'shadcn:stack',
    children: [{ id: 'reload', part: 'shadcn:button' }, DIALOG, TABLE]
  }
}

/** Outline view of `page` with the given selection, hover and mode. */
function outlineView(
  page: IPage | null = PAGE,
  draft: { readonly selected?: string; readonly hovered?: string; readonly multi?: boolean } = {},
  locale: 'en' | 'zh' = 'en',
  readOnly = false
) {
  return computeOutlineView({
    draft: {
      page: page ?? undefined,
      selected: draft.selected,
      hovered: draft.hovered,
      multiSelectMode: draft.multi ?? false
    },
    project: {
      projectId: 'p',
      projects: [{ id: 'p', name: 'P', readOnly }] as never,
      state: STATE
    },
    ui: { locale }
  })
}

/** Menu entry `value` of a node row menu. */
type IMenuEntry = {
  readonly value: string
  readonly label?: string
  readonly shortcut?: string
  readonly disabled?: boolean
  readonly destructive?: boolean
  readonly separator?: boolean
}

/** Disabled flags of a menu, by entry value, skipping the separator. */
function disabledOf(items: readonly IMenuEntry[]) {
  return Object.fromEntries(
    items.filter((item) => item.separator !== true).map((item) => [item.value, item.disabled])
  )
}

describe('outline view', () => {
  it('flattens the tree into node, slot and column template rows in outline order', () => {
    /** Rows of the page. */
    const rows = outlineView().rows
    expect(
      rows.map((row) => [row.key, row.isSlot, row.nodeId, row.slot, row.indent.length])
    ).toEqual([
      ['node:root', false, 'root', '', 0],
      ['node:reload', false, 'reload', '', 1],
      ['node:confirm', false, 'confirm', '', 1],
      ['slot:confirm:trigger', true, 'confirm', 'trigger', 2],
      ['node:open-confirm', false, 'open-confirm', '', 3],
      ['node:confirm-body', false, 'confirm-body', '', 2],
      ['node:orders', false, 'orders', '', 1],
      ['node:state-cell', false, 'state-cell', '', 2]
    ])
  })

  it('keys every indent step of a row', () => {
    expect(outlineView().rows[4]?.indent).toEqual([{ key: '0' }, { key: '1' }, { key: '2' }])
  })

  it('labels node rows by part title, part id or template badge, and slot rows by slot name', () => {
    /** Chinese rows of the page. */
    const rows = outlineView(PAGE, {}, 'zh').rows
    expect(rows.map((row) => [row.text, row.label, row.labelVariant])).toEqual([
      ['root', '堆叠', 'inherit'],
      ['reload', 'shadcn:button', 'mono'],
      ['confirm', 'shadcn:dialog', 'mono'],
      ['插槽：触发器', '', 'inherit'],
      ['open-confirm', 'shadcn:button', 'mono'],
      ['confirm-body', 'shadcn:button', 'mono'],
      ['orders', 'shadcn:table', 'mono'],
      ['state-cell', '列模板', 'inherit']
    ])
  })

  it('tones the selected and the hovered node rows', () => {
    /** Rows with one node selected and another hovered. */
    const rows = outlineView(PAGE, { selected: 'reload', hovered: 'confirm' }).rows
    /** Rows with the selected node hovered too. */
    const both = outlineView(PAGE, { selected: 'reload', hovered: 'reload' }).rows
    expect([rows.slice(0, 4).map((row) => row.tone), both[1]?.tone]).toEqual([
      ['idle', 'selected', 'hovered', 'idle'],
      'selected'
    ])
  })

  it('offers the structure menu with shortcuts on node rows only', () => {
    /** Rows of the page. */
    const rows = outlineView().rows
    expect([rows[1]?.menuItems, rows[3]?.menuItems]).toEqual([
      [
        { value: 'move-up', label: 'Move Up', shortcut: '⌥↑', disabled: true },
        { value: 'move-down', label: 'Move Down', shortcut: '⌥↓', disabled: false },
        { value: 'duplicate', label: 'Duplicate', shortcut: '⌘D', disabled: false },
        { value: 'wrap-fragment', label: 'Wrap as fragment', shortcut: '⌘G', disabled: false },
        { value: 'separator', separator: true },
        { value: 'multi-select', label: 'Multi-Select', shortcut: '⇧', disabled: false },
        { value: 'delete', label: 'Delete', shortcut: '⌫', disabled: false, destructive: true }
      ],
      []
    ])
  })

  it('allows moves only among siblings and no structure change of the root', () => {
    /** Rows of the page by node id. */
    const rows = new Map(outlineView().rows.map((row) => [row.key, row]))
    expect(
      ['node:root', 'node:confirm', 'node:orders', 'node:open-confirm', 'node:state-cell'].map(
        (key) => disabledOf(rows.get(key)?.menuItems ?? [])
      )
    ).toEqual([
      {
        'move-up': true,
        'move-down': true,
        duplicate: true,
        'wrap-fragment': true,
        'multi-select': false,
        delete: true
      },
      ...[
        [false, false],
        [false, true],
        [true, true],
        [true, true]
      ].map(([up, down]) => ({
        'move-up': up,
        'move-down': down,
        duplicate: false,
        'wrap-fragment': false,
        'multi-select': false,
        delete: false
      }))
    ])
  })

  it('marks multi-select on while it is on', () => {
    expect(
      outlineView(PAGE, { multi: true }).rows[0]?.menuItems.find((i) => i.value === 'multi-select')
        ?.label
    ).toBe('✓ Multi-Select')
  })

  it('disables every structure change in a read-only project', () => {
    expect(disabledOf(outlineView(PAGE, {}, 'en', true).rows[1]?.menuItems ?? [])).toEqual({
      'move-up': true,
      'move-down': true,
      duplicate: true,
      'wrap-fragment': true,
      'multi-select': true,
      delete: true
    })
  })

  it('has no rows without a page', () => {
    /** View without a page. */
    const view = outlineView(null)
    expect([view.hasRoot, view.rows]).toEqual([false, []])
  })
})

/** Empty fragment draft. */
const NO_FRAGMENT: IFragmentDraft = { zh: '', en: '', id: '', idEdited: false }

describe('fragment save view', () => {
  it('starts closed with an empty draft', () => {
    expect([uiInitial.fragmentSaveOpen, uiInitial.fragmentDraft]).toEqual([false, NO_FRAGMENT])
  })

  it('fills the id from the English name until the id is typed', () => {
    /** Views of a named draft and of a draft with a typed id. */
    const [named, typed] = [
      { zh: ' 币种切换 ', en: 'Currency switch', id: '', idEdited: false },
      { zh: '币种切换', en: 'Currency switch', id: 'money', idEdited: true }
    ].map((fragmentDraft) => computeFragmentSaveView({ ui: { fragmentDraft } }))
    expect(
      [named, typed].map((view) => [view.id, view.titleZh, view.titleEn, view.blocked])
    ).toEqual([
      ['currency-switch', '币种切换', 'Currency switch', false],
      ['money', '币种切换', 'Currency switch', false]
    ])
  })

  it('blocks saving until both names are filled and the id is valid', () => {
    expect(
      [
        NO_FRAGMENT,
        { zh: '币种', en: '', id: '', idEdited: false },
        { zh: '币种', en: 'Money', id: 'Bad Id', idEdited: true }
      ].map((fragmentDraft) => computeFragmentSaveView({ ui: { fragmentDraft } }).blocked)
    ).toEqual([true, true, true])
  })
})

/** Binding of outline view field `select`. */
function outline(select: string) {
  return { derive: 'outline-view', select }
}

/** Binding of fragment save view field `select`. */
function fragment(select: string) {
  return { derive: 'fragment-save-view', select }
}

/** Template row field `field`. */
function item(field: string) {
  return { $item: field }
}

/** Step running `effect` with `args` when the event value is `value`. */
function onValue(value: string, effect: string, args?: unknown) {
  return {
    when: { $eq: [{ $event: true }, value] },
    effect,
    ...(args === undefined ? {} : { args })
  }
}

describe('outline page', () => {
  it('compose the tree from stack, text, context menu and drop target parts', () => {
    expect(shapeOf(findNode(EDITOR_PAGE, 'outline-tree'))).toEqual([
      'outline-tree',
      'shadcn:stack',
      [],
      [
        ['outline-empty', 'shadcn:text', [], []],
        [
          'outline-rows',
          'shadcn:stack',
          [],
          [
            [
              'outline-slot-row',
              'studio:drop-target',
              [],
              [
                [
                  'outline-slot-indent',
                  'shadcn:stack',
                  [],
                  [['outline-slot-indent-step', 'shadcn:stack', [], []]]
                ],
                ['outline-slot-text', 'shadcn:text', [], []]
              ]
            ],
            [
              'outline-node-menu',
              'shadcn:context-menu',
              [
                [
                  'trigger',
                  [
                    'outline-node-row',
                    'studio:drop-target',
                    [],
                    [
                      [
                        'outline-node-main',
                        'shadcn:stack',
                        [],
                        [
                          [
                            'outline-node-indent',
                            'shadcn:stack',
                            [],
                            [['outline-node-indent-step', 'shadcn:stack', [], []]]
                          ],
                          ['outline-node-id', 'shadcn:text', [], []]
                        ]
                      ],
                      ['outline-node-label', 'shadcn:text', [], []]
                    ]
                  ]
                ]
              ],
              []
            ]
          ]
        ]
      ]
    ])
  })

  it('show the empty note without a root and one row per outline row', () => {
    /** Tree, empty note, row list and the two row variants. */
    const [tree, empty, rows, slot, menu] = [
      'outline-tree',
      'outline-empty',
      'outline-rows',
      'outline-slot-row',
      'outline-node-menu'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      tree?.props,
      [empty?.when, empty?.props],
      [rows?.when, rows?.props, rows?.template],
      slot?.when,
      menu?.when
    ]).toEqual([
      { gap: '0.5' },
      [{ $not: outline('hasRoot') }, { variant: 'inherit', text: { $t: 'studio:noNodesLoaded' } }],
      [outline('hasRoot'), { gap: '0.5' }, { rows: outline('rows'), itemKey: 'key' }],
      item('isSlot'),
      { $not: item('isSlot') }
    ])
  })

  it('wire node rows to select, hover, accept drops and open the structure menu', () => {
    /** Menu and node row. */
    const [menu, row, indent, id, label] = [
      'outline-node-menu',
      'outline-node-row',
      'outline-node-indent',
      'outline-node-id',
      'outline-node-label'
    ].map((nodeId) => findNode(EDITOR_PAGE, nodeId))
    expect([
      [menu?.props, menu?.on],
      [row?.data, row?.bind, row?.on],
      [indent?.props, indent?.template],
      id?.props,
      label?.props
    ]).toEqual([
      [
        { items: item('menuItems') },
        {
          openChange: {
            steps: [
              {
                when: { $event: true },
                effect: 'select-node',
                args: { id: item('nodeId'), scroll: false }
              }
            ]
          },
          select: {
            steps: [
              onValue('move-up', 'structure-op', { op: 'move', delta: -1 }),
              onValue('move-down', 'structure-op', { op: 'move', delta: 1 }),
              onValue('duplicate', 'structure-op', { op: 'copy' }),
              {
                when: { $eq: [{ $event: true }, 'wrap-fragment'] },
                set: { store: 'ui', select: 'fragmentDraft' },
                value: { zh: '', en: '', id: '', idEdited: false }
              },
              {
                when: { $eq: [{ $event: true }, 'wrap-fragment'] },
                set: { store: 'ui', select: 'fragmentSaveOpen' },
                value: true
              },
              onValue('multi-select', 'structure-op', { op: 'toggle-multi-select' }),
              onValue('delete', 'remove-node')
            ]
          }
        }
      ],
      [
        { 'outline-node': item('nodeId'), tone: item('tone') },
        { fallback: { store: 'draft', select: 'dragPart' } },
        {
          press: {
            steps: [{ effect: 'select-node', args: { id: item('nodeId'), scroll: true } }]
          },
          hoverStart: {
            steps: [{ set: { store: 'draft', select: 'hovered' }, value: item('nodeId') }]
          },
          hoverEnd: { steps: [{ set: { store: 'draft', select: 'hovered' }, value: null }] },
          drop: {
            steps: [
              {
                effect: 'insert-node',
                args: { partId: { $event: true }, parentId: item('nodeId') }
              }
            ]
          }
        }
      ],
      [{ direction: 'row' }, { rows: item('indent'), itemKey: 'key' }],
      { variant: 'inherit', text: item('text') },
      { variant: item('labelVariant'), text: item('label') }
    ])
  })

  it('wire slot rows to accept drops into their slot', () => {
    /** Slot row and its parts. */
    const [row, indent, text] = [
      'outline-slot-row',
      'outline-slot-indent',
      'outline-slot-text'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      [row?.data, row?.bind, row?.on],
      [indent?.props, indent?.template],
      text?.props
    ]).toEqual([
      [
        { 'outline-slot': item('slot'), tone: 'idle' },
        { fallback: { store: 'draft', select: 'dragPart' } },
        {
          drop: {
            steps: [
              {
                effect: 'insert-node',
                args: { partId: { $event: true }, parentId: item('nodeId'), slot: item('slot') }
              }
            ]
          }
        }
      ],
      [{ direction: 'row' }, { rows: item('indent'), itemKey: 'key' }],
      { variant: 'inherit', text: item('text') }
    ])
  })
})

describe('fragment save dialog page', () => {
  it('compose the dialog from shadcn dialog, text, input and button parts', () => {
    expect(shapeOf(findNode(EDITOR_PAGE, 'fragment-save'))).toEqual([
      'fragment-save',
      'shadcn:dialog',
      [],
      [
        [
          'fragment-save-content',
          'shadcn:dialog-content',
          [],
          [
            ['fragment-save-title', 'shadcn:dialog-title', [], []],
            ...['zh', 'en', 'id'].map((field) => [
              `fragment-save-${field}-field`,
              'shadcn:stack',
              [],
              [
                [`fragment-save-${field}-label`, 'shadcn:text', [], []],
                [`fragment-save-${field}`, 'shadcn:input', [], []]
              ]
            ]),
            ['fragment-save-hint', 'shadcn:text', [], []],
            ['fragment-save-error', 'shadcn:text', [], []],
            [
              'fragment-save-footer',
              'shadcn:dialog-footer',
              [],
              [
                ['fragment-save-cancel', 'shadcn:button', [], []],
                ['fragment-save-confirm', 'shadcn:button', [], []]
              ]
            ]
          ]
        ]
      ]
    ])
  })

  it('opens from the UI store and closes on dismiss, cancel and save', () => {
    /** Dialog, content, cancel and confirm. */
    const [dialog, content, title, cancel, confirm] = [
      'fragment-save',
      'fragment-save-content',
      'fragment-save-title',
      'fragment-save-cancel',
      'fragment-save-confirm'
    ].map((id) => findNode(EDITOR_PAGE, id))
    /** Step closing the dialog. */
    const close = { set: { store: 'ui', select: 'fragmentSaveOpen' }, value: false }
    expect([
      [dialog?.bind, dialog?.on],
      content?.props,
      title?.props,
      [cancel?.props, cancel?.on],
      [confirm?.props, confirm?.bind, confirm?.on]
    ]).toEqual([
      [
        { open: { store: 'ui', select: 'fragmentSaveOpen' } },
        {
          openChange: {
            steps: [{ set: { store: 'ui', select: 'fragmentSaveOpen' }, value: { $event: true } }]
          }
        }
      ],
      { testId: 'fragment-save-dialog' },
      { text: { $t: 'studio:fragmentSaveTitle' } },
      [
        { size: 'xs', variant: 'outline', label: { $t: 'studio:fragmentSaveCancel' } },
        { press: { steps: [close] } }
      ],
      [
        {
          size: 'xs',
          testId: 'fragment-save-confirm',
          label: { $t: 'studio:fragmentSaveConfirm' }
        },
        { disabled: fragment('blocked') },
        {
          press: {
            steps: [
              {
                effect: 'structure-op',
                args: {
                  op: 'save-fragment',
                  fragmentId: fragment('id'),
                  title: { zh: fragment('titleZh'), en: fragment('titleEn') }
                }
              }
            ]
          }
        }
      ]
    ])
  })

  it('keeps the typed names and id in the UI store draft', () => {
    /** Draft value with `field` taken from the event and the rest from the view. */
    const draftWith = (field: 'zh' | 'en' | 'id') => ({
      zh: field === 'zh' ? { $event: true } : fragment('zh'),
      en: field === 'en' ? { $event: true } : fragment('en'),
      id: field === 'id' ? { $event: true } : fragment('typedId'),
      idEdited: field === 'id' ? true : fragment('idEdited')
    })
    expect(
      (['zh', 'en', 'id'] as const).map((field) => {
        /** Field input and label. */
        const [label, input] = [`fragment-save-${field}-label`, `fragment-save-${field}`].map(
          (id) => findNode(EDITOR_PAGE, id)
        )
        return [label?.props, input?.aria, input?.props, input?.bind, input?.on]
      })
    ).toEqual(
      (
        [
          ['zh', 'fragmentNameZh', 'fragment-name-zh', 'h-7 text-xs'],
          ['en', 'fragmentNameEn', 'fragment-name-en', 'h-7 text-xs'],
          ['id', 'fragmentIdLabel', 'fragment-id', 'h-7 font-mono text-xs']
        ] as const
      ).map(([field, key, testId]) => [
        { variant: 'inherit', text: { $t: `studio:${key}` } },
        { label: { $t: `studio:${key}` } },
        { testId },
        { value: fragment(field) },
        {
          change: {
            steps: [{ set: { store: 'ui', select: 'fragmentDraft' }, value: draftWith(field) }]
          }
        }
      ])
    )
  })
})

describe('outline text', () => {
  it('names every outline and fragment dialog text in both languages', () => {
    /** Message keys the outline and the dialog read. */
    const keys = [
      'noNodesLoaded',
      'outlineSlot',
      'slotDefault',
      'slotHeader',
      'slotFooter',
      'slotTrigger',
      'slotContent',
      'columnTemplateBadge',
      'moveUp',
      'moveDown',
      'duplicate',
      'wrapAsFragment',
      'multiSelect',
      'deleteNode',
      'fragmentSaveTitle',
      'fragmentNameZh',
      'fragmentNameEn',
      'fragmentIdLabel',
      'fragmentIdHint',
      'fragmentSaveCancel',
      'fragmentSaveConfirm'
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
