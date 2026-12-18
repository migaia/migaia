/**
 * The DataTable column rows of the inspector are composed in `pages/editor.json` from shadcn stack,
 * input, button, badge, select and text parts. The column view projects each column of the selected
 * table into one template row: its fields, whether it can move, its template link, its format and
 * alignment, and for a custom column its cell part and the JSON cell props being typed. Typed cell
 * props stay in the UI store until the field is left, and are written only when they parse to an
 * object that differs from the saved one.
 */
import { describe, expect, it } from 'vitest'
import { computeColumnView } from '../metadata/derives/column-view.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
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

/** Project with two cell parts and one plain part. */
const STATE = {
  units: [
    {
      kind: 'part',
      id: 'price-cell',
      path: 'parts/price-cell/index.tsx',
      config: { role: 'cell' }
    },
    { kind: 'part', id: 'order-card', path: 'parts/order-card/index.tsx', config: {} },
    { kind: 'part', id: 'tag-cell', path: 'parts/tag-cell/index.tsx', config: { role: 'cell' } }
  ],
  storeShapes: {}
} as unknown as IState

/** Page with a table of a text, a custom, a button and a template column. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'root',
    part: 'shadcn:stack',
    children: [
      {
        id: 'orders-table',
        part: 'shadcn:data-table',
        props: {
          columns: [
            { field: 'id', header: 'ID' },
            {
              field: 'total',
              header: 'Total',
              format: 'custom',
              align: 'right',
              cell: 'tag-cell',
              cellProps: { max: 240 }
            },
            { field: 'open', header: 'Open', format: 'button', label: 'Open', action: 'open' },
            {
              field: 'note',
              header: 'Note',
              template: {
                id: 'note-cell',
                part: 'shadcn:stack',
                children: [{ id: 'note-text', part: 'shadcn:text' }]
              }
            }
          ]
        }
      }
    ]
  }
} as unknown as IPage

/** Typed cell props of no column. */
const NO_DRAFT = { nodeId: '', index: -1, text: '' }

/** Column view of the table in `locale`, read-only or not, with typed cell props `draft`. */
function columnView(
  options: {
    readonly locale?: 'en' | 'zh'
    readonly readOnly?: boolean
    readonly draft?: { nodeId: string; index: number; text: string }
    readonly selected?: string
  } = {}
) {
  return computeColumnView({
    draft: { page: PAGE, selected: options.selected ?? 'orders-table' },
    project: {
      projectId: 'p',
      projects: [{ id: 'p', name: 'P', readOnly: options.readOnly ?? false }] as never,
      state: STATE
    },
    ui: {
      locale: options.locale ?? 'en',
      columnCellDraft: options.draft ?? NO_DRAFT,
      columnHeaderDraft: NO_DRAFT,
      columnLabelDraft: uiInitial.columnLabelDraft
    }
  })
}

describe('column view', () => {
  it('starts with no typed cell props', () => {
    expect(uiInitial.columnCellDraft).toEqual(NO_DRAFT)
  })

  it('lists nothing for a node without columns', () => {
    expect(columnView({ selected: 'root' }).rows).toEqual([])
  })

  it('projects each column into a row with its fields, moves, format and cell settings', () => {
    /** View of the table. */
    const view = columnView()
    expect(view.rows).toEqual([
      {
        key: 'orders-table-col-0',
        nodeId: 'orders-table',
        index: 0,
        field: 'id',
        header: 'ID',
        headerText: 'ID',
        headerPatch: { key: '', zh: 'ID', en: 'ID', locale: 'en' },
        headerChanged: false,
        format: 'text',
        align: 'left',
        upDisabled: true,
        downDisabled: false,
        hasTemplate: false,
        templateText: '',
        templateId: '',
        isCustom: false,
        isButton: false,
        showAction: false,
        labelZh: '',
        labelEn: '',
        labelBase: { zh: '', en: '' },
        labelChanged: false,
        action: '',
        defaultCell: 'price-cell',
        cellValue: '__unset__',
        cellPropsText: '',
        hasCellPropsError: false,
        cellPropsError: '',
        cellPropsChanged: false,
        cellPropsPatch: { cellProps: undefined }
      },
      expect.objectContaining({
        index: 1,
        format: 'custom',
        align: 'right',
        upDisabled: false,
        isCustom: true,
        showAction: true,
        defaultCell: 'tag-cell',
        cellValue: 'tag-cell',
        cellPropsText: '{"max":240}',
        cellPropsChanged: false
      }),
      expect.objectContaining({
        index: 2,
        isButton: true,
        showAction: true,
        labelZh: 'Open',
        labelEn: 'Open',
        action: 'open'
      }),
      expect.objectContaining({
        index: 3,
        downDisabled: true,
        hasTemplate: true,
        templateText: 'Template (2 nodes)',
        templateId: 'note-cell'
      })
    ])
  })

  it('offers every format, localized alignments and the project cell parts', () => {
    /** Views in both languages. */
    const [en, zh] = [columnView(), columnView({ locale: 'zh' })]
    expect([
      en.formatOptions.map((o) => o.value),
      en.alignOptions,
      zh.alignOptions.map((o) => o.label),
      en.cellOptions,
      [en.upMark, en.downMark, en.removeMark, en.readOnly, 'cell' in en.cellUnsetPatch]
    ]).toEqual([
      ['text', 'money', 'badge', 'date', 'button', 'custom'],
      [
        { value: 'left', label: 'Left' },
        { value: 'center', label: 'Center' },
        { value: 'right', label: 'Right' }
      ],
      ['左对齐', '居中', '右对齐'],
      [
        { value: '__unset__', label: '(none)' },
        { value: 'price-cell', label: 'price-cell' },
        { value: 'tag-cell', label: 'tag-cell' }
      ],
      ['↑', '↓', '×', false, true]
    ])
  })

  it('disables every move in a read-only project', () => {
    /** Read-only view. */
    const view = columnView({ readOnly: true })
    expect([view.readOnly, view.rows.map((r) => [r.upDisabled, r.downDisabled])]).toEqual([
      true,
      [
        [true, true],
        [true, true],
        [true, true],
        [true, true]
      ]
    ])
  })

  it('shows typed cell props of the column and writes them only when they parse to a new object', () => {
    /** Views of a valid change, an unchanged object, an array, broken text and cleared text. */
    const [valid, same, array, broken, cleared, other] = [
      '{"max": 10}',
      ' {"max":240} ',
      '[1]',
      '{"max":',
      '  ',
      '{"max": 10}'
    ].map(
      (text, i) =>
        columnView({
          locale: 'zh',
          draft: { nodeId: i === 5 ? 'other-table' : 'orders-table', index: 1, text }
        }).rows[1]
    )
    expect([
      [
        valid?.cellPropsText,
        valid?.cellPropsChanged,
        valid?.cellPropsPatch,
        valid?.hasCellPropsError
      ],
      [same?.cellPropsChanged, same?.hasCellPropsError],
      [array?.hasCellPropsError, array?.cellPropsChanged],
      [broken?.hasCellPropsError, broken?.cellPropsChanged],
      [cleared?.cellPropsChanged, cleared?.cellPropsPatch, cleared?.hasCellPropsError],
      [other?.cellPropsText, other?.cellPropsChanged]
    ]).toEqual([
      ['{"max": 10}', true, { cellProps: { max: 10 } }, false],
      [false, false],
      [true, false],
      [true, false],
      [true, { cellProps: undefined }, false],
      ['{"max":240}', false]
    ])
    expect([array?.cellPropsError, broken?.cellPropsError]).toEqual([
      expect.stringMatching(/\p{Script=Han}/u),
      expect.stringMatching(/\p{Script=Han}/u)
    ])
    expect(array?.cellPropsError).not.toBe(broken?.cellPropsError)
  })
})

/** Binding of column view field `select`. */
function view(select: string) {
  return { derive: 'column-view', select }
}

/** Template row field `field`. */
function item(field: string) {
  return { $item: field }
}

/** Read-only binding. */
const READ_ONLY = view('readOnly')

/** Step writing `patch` to column `$item.index`, at once or debounced. */
function columnUpdate(patch: unknown, extra: Readonly<Record<string, unknown>> = {}) {
  return {
    effect: 'patch-node',
    args: { op: 'column-update', index: item('index'), patch, ...extra }
  }
}

/** Typed cell props cleared. */
const CLEAR_DRAFT = { set: { store: 'ui', select: 'columnCellDraft' }, value: NO_DRAFT }

describe('column row page', () => {
  it('compose the row from stack, input, button, badge, select and text parts', () => {
    /** Select shape: trigger and option template. */
    const select = (id: string, trigger: string) => [
      `column-${id}-select`,
      'shadcn:select',
      undefined,
      [
        [`column-${id}-trigger`, 'shadcn:select-trigger', trigger, []],
        [
          `column-${id}-options`,
          'shadcn:select-content',
          undefined,
          [[`column-${id}-option`, 'shadcn:select-item', 'text-xs', []]]
        ]
      ]
    ]
    expect(shapeOf(findNode(EDITOR_PAGE, 'column-row'))).toEqual([
      'column-row',
      'shadcn:stack',
      'rounded-md border border-border bg-card p-2 text-xs',
      [
        [
          'column-main',
          'shadcn:stack',
          undefined,
          [
            ['column-field-input', 'shadcn:input', 'h-7 flex-1 font-mono text-[11px]', []],
            ['column-header-input', 'shadcn:input', 'h-7 flex-1 text-[11px]', []],
            ['column-move-up', 'shadcn:button', undefined, []],
            ['column-move-down', 'shadcn:button', undefined, []],
            ['column-remove', 'shadcn:button', undefined, []]
          ]
        ],
        [
          'column-template',
          'shadcn:stack',
          'rounded bg-muted/60 px-2 py-1',
          [
            ['column-template-badge', 'shadcn:badge', 'font-mono text-[10px]', []],
            ['column-template-inspect', 'shadcn:button', undefined, []]
          ]
        ],
        [
          'column-settings',
          'shadcn:stack',
          undefined,
          [
            [
              'column-format-row',
              'shadcn:stack',
              undefined,
              [select('format', 'h-7 flex-1 text-[11px]'), select('align', 'h-7 w-20 text-[11px]')]
            ],
            [
              'column-cell',
              'shadcn:stack',
              undefined,
              [
                select('cell', 'h-7 font-mono text-[11px]'),
                ['column-cell-props-input', 'shadcn:input', 'h-7 font-mono text-[11px]', []],
                ['column-cell-props-error', 'shadcn:text', 'text-[10px] text-destructive', []]
              ]
            ],
            [
              'column-button',
              'shadcn:stack',
              undefined,
              [
                ['column-label-input', 'shadcn:input', 'h-7 flex-1 text-[11px]', []],
                ['column-label-en-input', 'shadcn:input', 'h-7 flex-1 text-[11px]', []],
                ['column-action-input', 'shadcn:input', 'h-7 flex-1 font-mono text-[11px]', []]
              ]
            ]
          ]
        ]
      ]
    ])
  })

  it('render one row per column of the column view', () => {
    /** Row template. */
    const list = findNode(EDITOR_PAGE, 'column-list')
    expect([list?.template, findNode(EDITOR_PAGE, 'column-row')?.props]).toEqual([
      { rows: view('rows'), itemKey: 'key' },
      { gap: '1.5' }
    ])
  })

  it('wire the field inputs to write the column as it is typed', () => {
    expect(
      [
        ['field', 'columnField'],
        ['action', 'columnAction']
      ].map(([field, text]) => {
        /** Field input. */
        const input = findNode(EDITOR_PAGE, `column-${field}-input`)
        return [input?.aria, input?.props, input?.bind, input?.on, text]
      })
    ).toEqual(
      [
        ['field', 'columnField'],
        ['action', 'columnAction']
      ].map(([field, text]) => [
        { label: { $t: `studio:${text}` } },
        { value: item(field ?? ''), placeholder: { $t: `studio:${text}` } },
        { disabled: READ_ONLY },
        { change: { steps: [columnUpdate({ [field ?? '']: { $event: true } })] } },
        text
      ])
    )
  })

  it('wire the label inputs to keep both typed texts and write them as a label edit when left', () => {
    for (const [id, text, value, locale] of [
      ['column-label-input', 'columnLabel', 'labelZh', 'zh'],
      ['column-label-en-input', 'columnLabelEn', 'labelEn', 'en']
    ] as const) {
      /** Label input of the locale. */
      const input = findNode(EDITOR_PAGE, id)
      expect([input?.aria, input?.props, input?.bind, input?.on], id).toEqual([
        { label: { $t: `studio:${text}` } },
        { value: item(value), placeholder: { $t: `studio:${text}` } },
        { disabled: READ_ONLY },
        {
          change: {
            steps: [
              {
                set: { store: 'ui', select: 'columnLabelDraft' },
                value: {
                  nodeId: item('nodeId'),
                  index: item('index'),
                  zh: locale === 'zh' ? { $event: true } : item('labelZh'),
                  en: locale === 'en' ? { $event: true } : item('labelEn'),
                  base: item('labelBase')
                }
              }
            ]
          },
          blur: {
            steps: [
              {
                when: item('labelChanged'),
                effect: 'patch-node',
                args: {
                  op: 'column-label',
                  index: item('index'),
                  zh: item('labelZh'),
                  en: item('labelEn')
                }
              }
            ]
          }
        }
      ])
    }
  })

  it('wire the header input to keep the typed header and write it as a header edit when left', () => {
    /** Header input. */
    const input = findNode(EDITOR_PAGE, 'column-header-input')
    /** Typed header cleared. */
    const clear = { set: { store: 'ui', select: 'columnHeaderDraft' }, value: NO_DRAFT }
    expect([input?.props, input?.on]).toEqual([
      { value: item('headerText'), placeholder: { $t: 'studio:columnHeader' } },
      {
        change: {
          steps: [
            {
              set: { store: 'ui', select: 'columnHeaderDraft' },
              value: { nodeId: item('nodeId'), index: item('index'), text: { $event: true } }
            }
          ]
        },
        blur: {
          steps: [
            {
              when: item('headerChanged'),
              effect: 'patch-node',
              args: {
                op: 'column-header',
                index: item('index'),
                header: item('headerPatch'),
                text: item('headerText')
              }
            },
            clear
          ]
        }
      }
    ])
    expect(uiInitial.columnHeaderDraft).toEqual(NO_DRAFT)
  })

  it('wire the move and remove buttons', () => {
    expect(
      ['column-move-up', 'column-move-down', 'column-remove'].map((id) => {
        /** Button. */
        const button = findNode(EDITOR_PAGE, id)
        return [button?.aria, button?.props, button?.bind, button?.on]
      })
    ).toEqual([
      [
        { label: { $t: 'studio:columnMoveUp' } },
        { variant: 'ghost', size: 'xs', disabled: item('upDisabled') },
        { label: view('upMark') },
        {
          press: {
            steps: [
              {
                effect: 'patch-node',
                args: { op: 'column-move', index: item('index'), delta: -1, immediate: true }
              }
            ]
          }
        }
      ],
      [
        { label: { $t: 'studio:columnMoveDown' } },
        { variant: 'ghost', size: 'xs', disabled: item('downDisabled') },
        { label: view('downMark') },
        {
          press: {
            steps: [
              {
                effect: 'patch-node',
                args: { op: 'column-move', index: item('index'), delta: 1, immediate: true }
              }
            ]
          }
        }
      ],
      [
        { label: { $t: 'studio:columnRemove' } },
        { variant: 'ghost', size: 'xs' },
        { label: view('removeMark'), disabled: READ_ONLY },
        {
          press: {
            steps: [
              {
                effect: 'patch-node',
                args: { op: 'column-remove', index: item('index'), immediate: true }
              }
            ]
          }
        }
      ]
    ])
  })

  it('show the template link of a template column and the settings of any other', () => {
    /** Template and settings nodes. */
    const [template, badge, inspect, settings, cell, button] = [
      'column-template',
      'column-template-badge',
      'column-template-inspect',
      'column-settings',
      'column-cell',
      'column-button'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      [template?.when, template?.props],
      badge?.props,
      [inspect?.props, inspect?.on],
      [settings?.when, settings?.props],
      [cell?.when, cell?.props],
      [button?.when, button?.props]
    ]).toEqual([
      [item('hasTemplate'), { direction: 'row', justify: 'between', align: 'center' }],
      { variant: 'secondary', text: item('templateText') },
      [
        { variant: 'outline', size: 'xs', label: { $t: 'studio:columnInspect' } },
        {
          press: {
            steps: [{ effect: 'select-node', args: { id: item('templateId'), scroll: true } }]
          }
        }
      ],
      [{ $not: item('hasTemplate') }, { gap: '1.5' }],
      [item('isCustom'), { gap: '1' }],
      // A custom cell reads the column's label and action too (a row action button cell).
      [item('showAction'), { direction: 'row', gap: '1' }]
    ])
  })

  it('wire the format, alignment and cell selects', () => {
    /** Select roots, triggers and options. */
    const nodes = ['format', 'align', 'cell'].map((id) => [
      findNode(EDITOR_PAGE, `column-${id}-select`),
      findNode(EDITOR_PAGE, `column-${id}-trigger`),
      findNode(EDITOR_PAGE, `column-${id}-options`),
      findNode(EDITOR_PAGE, `column-${id}-option`)
    ])
    expect(
      nodes.map(([root, trigger, options, option]) => [
        root?.props,
        root?.bind,
        root?.on,
        trigger?.props,
        options?.template,
        option?.props
      ])
    ).toEqual([
      [
        { value: item('format') },
        { disabled: READ_ONLY },
        {
          change: {
            steps: [
              {
                when: { $eq: [{ $event: true }, 'custom'] },
                ...columnUpdate(
                  { format: 'custom', cell: item('defaultCell') },
                  { immediate: true }
                )
              },
              {
                when: { $ne: [{ $event: true }, 'custom'] },
                ...columnUpdate(
                  { format: { $event: true } },
                  { clearCustom: true, immediate: true }
                )
              }
            ]
          }
        },
        { size: 'sm' },
        { rows: view('formatOptions'), itemKey: 'value' },
        { value: item('value'), text: item('label') }
      ],
      [
        { value: item('align') },
        { disabled: READ_ONLY },
        {
          change: {
            steps: [columnUpdate({ align: { $event: true } }, { immediate: true })]
          }
        },
        { size: 'sm' },
        { rows: view('alignOptions'), itemKey: 'value' },
        { value: item('value'), text: item('label') }
      ],
      [
        { value: item('cellValue') },
        { disabled: READ_ONLY },
        {
          change: {
            steps: [
              {
                when: { $eq: [{ $event: true }, '__unset__'] },
                ...columnUpdate(view('cellUnsetPatch'), { immediate: true })
              },
              {
                when: { $ne: [{ $event: true }, '__unset__'] },
                ...columnUpdate({ cell: { $event: true } }, { immediate: true })
              }
            ]
          }
        },
        { size: 'sm', placeholder: { $t: 'studio:columnCellPart' } },
        { rows: view('cellOptions'), itemKey: 'value' },
        { value: item('value'), text: item('label') }
      ]
    ])
  })

  it('keep typed cell props and write them when the field is left', () => {
    /** Cell props input and its refusal. */
    const [input, error] = ['column-cell-props-input', 'column-cell-props-error'].map((id) =>
      findNode(EDITOR_PAGE, id)
    )
    expect([
      [input?.aria, input?.props, input?.bind, input?.on],
      [error?.when, error?.aria, error?.props]
    ]).toEqual([
      [
        { label: { $t: 'studio:columnCellProps' } },
        { value: item('cellPropsText'), placeholder: { $t: 'studio:columnCellPropsExample' } },
        { disabled: READ_ONLY },
        {
          change: {
            steps: [
              {
                set: { store: 'ui', select: 'columnCellDraft' },
                value: { nodeId: item('nodeId'), index: item('index'), text: { $event: true } }
              }
            ]
          },
          blur: {
            steps: [
              { when: item('cellPropsChanged'), ...columnUpdate(item('cellPropsPatch')) },
              CLEAR_DRAFT
            ]
          }
        }
      ],
      [
        item('hasCellPropsError'),
        { role: 'alert' },
        { variant: 'inherit', text: item('cellPropsError') }
      ]
    ])
  })
})

describe('column row text', () => {
  it('names every control in both languages', () => {
    /** Message keys the row reads. */
    const keys = [
      'columnField',
      'columnHeader',
      'columnLabel',
      'columnAction',
      'columnMoveUp',
      'columnMoveDown',
      'columnRemove',
      'columnTemplateNodes',
      'columnInspect',
      'columnCellPart',
      'columnCellNone',
      'columnCellProps',
      'columnCellPropsExample',
      'columnCellPropsNotObject',
      'columnCellPropsInvalid',
      'columnAlignLeft',
      'columnAlignCenter',
      'columnAlignRight'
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
