/**
 * The inspector prop rows are composed in `pages/editor.json` from shadcn stack, label, badge,
 * select, input, switch and text parts. The prop field view lists one row per editable prop of the
 * selected node with the control its type needs; the bilingual text typed into a text prop lives in
 * the UI store until it is committed, and `patch-node` turns a picked binding key and a typed
 * number into node patches.
 */
import { readFileSync } from 'node:fs'
import { bindingText, humanPropLabel } from '@migaia/part-plugin-studio'
import { describe, expect, it } from 'vitest'
import { computePropFieldView } from '../metadata/derives/prop-field-view.ts'
import { computeSelection } from '../metadata/derives/selection.ts'
import { normalizePropFieldPatch } from '../metadata/helpers/prop-field-patch.ts'
import { markTextCommitted } from '../metadata/helpers/text-draft.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import { initial as uiInitial, type ITextDraft } from '../metadata/stores/ui.ts'
import type { IPage, IState } from '../metadata/types.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly aria?: Readonly<Record<string, unknown>>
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
  readFileSync(new URL('../metadata/pages/editor.json', import.meta.url), 'utf8')
)

/** Project with a text part of every prop type, an orders store and an app message catalog. */
const STATE = {
  units: [
    {
      kind: 'part',
      id: 'shadcn:text',
      path: 'plugins/shadcn/text',
      config: {
        kind: 'part',
        props: {
          text: 'string',
          variant: {
            type: 'string',
            options: ['muted', 'title'],
            optionLabels: { muted: { zh: '弱化', en: 'Muted' } }
          },
          wrap: 'boolean',
          lines: 'number',
          tone: 'string',
          meta: 'object'
        }
      }
    },
    {
      kind: 'part',
      id: 'shadcn:button',
      path: 'plugins/shadcn/button',
      config: { kind: 'part', props: { label: 'string' } }
    },
    { kind: 'store', id: 'orders', path: 'stores/orders', config: { kind: 'store' } },
    {
      kind: 'messages',
      id: 'app',
      path: 'messages/app',
      config: {
        kind: 'messages',
        catalogs: { zh: { greeting: '你好' }, en: { greeting: 'Hello' } }
      }
    }
  ],
  storeShapes: { orders: ['total'] }
} as unknown as IState

/** Page with a text of every prop kind, a button reading a template row and a literal text. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'root',
    part: 'shadcn:stack',
    children: [
      {
        id: 'title',
        part: 'shadcn:text',
        props: { text: { $t: 'app:greeting' }, variant: 'title', lines: 3, meta: { a: 1 } },
        bind: { tone: { store: 'orders', select: 'total' } }
      },
      { id: 'cell', part: 'shadcn:button', props: { label: { $item: 'name' } } },
      { id: 'plain', part: 'shadcn:text', props: { text: 'Orders', variant: 'muted' } },
      { id: 'missing', part: 'shadcn:text', props: { text: { $t: 'app:nothing' } } }
    ]
  }
} as unknown as IPage

/** Draft with nothing typed. */
const NO_DRAFT: ITextDraft = { nodeId: '', name: '', zh: '', en: '', committed: false }

/** Prop field view of node `selected` with the typed text `draft`, read-only or not. */
function fieldView(
  selected: string,
  draft = NO_DRAFT,
  locale: 'en' | 'zh' = 'en',
  readOnly = false
) {
  return computePropFieldView({
    draft: { page: PAGE, selected },
    project: {
      projectId: 'p',
      projects: [{ id: 'p', name: 'P', readOnly }] as never,
      state: STATE
    },
    ui: { locale, propTextDraft: draft }
  })
}

/** Row of prop `name` in `view`. */
function rowOf(view: ReturnType<typeof fieldView>, name: string) {
  return view.rows.find((row) => row.name === name)
}

/** Control flags of a row, in a fixed order. */
function controlOf(row: ReturnType<typeof rowOf>) {
  return [row?.isText, row?.isSelect, row?.isSwitch, row?.isNumber, row?.isString, row?.isOther]
}

/** Key of the orders total binding. */
const TOTAL_KEY = JSON.stringify({ store: 'orders', select: 'total' })

describe('prop field view', () => {
  it('starts with no typed text', () => {
    expect(uiInitial.propTextDraft).toEqual(NO_DRAFT)
  })

  it('lists one row per editable prop with its label, input id and binding choices', () => {
    /** View of the title text. */
    const view = fieldView('title')
    expect([
      view.rows.map((row) => [row.key, row.name, row.label, row.inputId, row.nodeId]),
      view.rows.map((row) => [row.showBind, row.boundKey]),
      rowOf(view, 'text')?.bindChoices[0],
      rowOf(view, 'text')?.bindChoices.some(
        (c) =>
          c.value === TOTAL_KEY && c.label === bindingText({ store: 'orders', select: 'total' })
      ),
      view.readOnly
    ]).toEqual([
      ['text', 'variant', 'wrap', 'lines', 'tone', 'meta'].map((name) => [
        name,
        name,
        humanPropLabel(name, 'en'),
        `prop-input-${name}`,
        'title'
      ]),
      [
        [true, '__literal__'],
        [true, '__literal__'],
        [true, '__literal__'],
        [true, '__literal__'],
        [true, TOTAL_KEY],
        [true, '__literal__']
      ],
      { value: '__literal__', label: 'Fixed value' },
      true,
      false
    ])
  })

  it('gives each unbound prop the control its type needs and a bound prop none', () => {
    /** View of the title text. */
    const view = fieldView('title')
    expect(
      ['text', 'variant', 'wrap', 'lines', 'tone', 'meta'].map((name) =>
        controlOf(rowOf(view, name))
      )
    ).toEqual([
      [true, false, false, false, false, false],
      [false, true, false, false, false, false],
      [false, false, true, false, false, false],
      [false, false, false, true, false, false],
      [false, false, false, false, false, false],
      [false, false, false, false, false, true]
    ])
  })

  it('fills the select, switch, number and other controls from the prop values', () => {
    /** Views of the title and the plain text. */
    const [title, plain] = [fieldView('title'), fieldView('plain', NO_DRAFT, 'zh')]
    expect([
      [rowOf(title, 'variant')?.selectValue, rowOf(title, 'variant')?.selectChoices],
      [rowOf(plain, 'variant')?.selectValue, rowOf(plain, 'variant')?.selectChoices],
      rowOf(title, 'wrap')?.checked,
      rowOf(title, 'lines')?.inputValue,
      rowOf(title, 'meta')?.otherText
    ]).toEqual([
      [
        'title',
        [
          { value: 'muted', label: 'Muted' },
          { value: 'title', label: 'title' }
        ]
      ],
      [
        'muted',
        [
          { value: 'muted', label: '弱化' },
          { value: 'title', label: 'title' }
        ]
      ],
      false,
      '3',
      '(object)'
    ])
  })

  it('shows a template row field as a badge without a binding select or control', () => {
    /** Label row of the button. */
    const row = rowOf(fieldView('cell'), 'label')
    expect([row?.isItem, row?.itemText, row?.showBind, controlOf(row)]).toEqual([
      true,
      '$item.name',
      false,
      [false, false, false, false, false, false]
    ])
  })

  it('shows the catalog text of a message reference and the literal of a plain text', () => {
    /** Text rows of the title and the plain text. */
    const [ref, literal] = [rowOf(fieldView('title'), 'text'), rowOf(fieldView('plain'), 'text')]
    expect([
      [ref?.zhValue, ref?.enValue, ref?.textKey, ref?.hasRef, ref?.refText, ref?.textChanged],
      [literal?.zhValue, literal?.enValue, literal?.textKey, literal?.hasRef, literal?.refText]
    ]).toEqual([
      ['你好', 'Hello', 'app:greeting', true, '$t:app:greeting', false],
      ['Orders', 'Orders', '', false, '']
    ])
  })

  it('shows typed text until it is committed, then the catalog text once it is known', () => {
    /** Text rows with typed, committed and other-field drafts. */
    const [typed, committed, unknown, other] = [
      rowOf(
        fieldView('title', {
          nodeId: 'title',
          name: 'text',
          zh: '您好',
          en: 'Hello',
          committed: false
        }),
        'text'
      ),
      rowOf(
        fieldView('title', {
          nodeId: 'title',
          name: 'text',
          zh: '您好',
          en: 'Hello',
          committed: true
        }),
        'text'
      ),
      rowOf(
        fieldView('missing', {
          nodeId: 'missing',
          name: 'text',
          zh: '无',
          en: 'None',
          committed: true
        }),
        'text'
      ),
      rowOf(
        fieldView('title', {
          nodeId: 'plain',
          name: 'text',
          zh: '您好',
          en: 'Hi',
          committed: false
        }),
        'text'
      )
    ]
    expect(
      [typed, committed, unknown, other].map((row) => [
        row?.zhValue,
        row?.enValue,
        row?.textChanged
      ])
    ).toEqual([
      ['您好', 'Hello', true],
      ['你好', 'Hello', false],
      ['无', 'None', false],
      ['你好', 'Hello', false]
    ])
  })

  it('locks every control of a read-only project', () => {
    expect(fieldView('title', NO_DRAFT, 'en', true).readOnly).toBe(true)
  })

  it('leaves the prop rows to the prop field view', () => {
    /** Selection of the title text. */
    const selection = computeSelection({
      draft: { page: PAGE, selected: 'title' },
      project: { state: STATE },
      ui: { locale: 'en' }
    })
    expect([Object.keys(selection).includes('propRows'), selection.hasProps]).toEqual([false, true])
  })
})

describe('prop field patch', () => {
  it('marks typed text committed only while it still equals the text that was written', () => {
    /** Draft typed into the title text. */
    const typed = { nodeId: 'title', name: 'text', zh: '您好', en: 'Hello', committed: false }
    /** Text written for the title text. */
    const written = { name: 'text', zh: '您好', en: 'Hello' }
    expect([
      markTextCommitted(typed, 'title', written),
      markTextCommitted({ ...typed, zh: '您好呀' }, 'title', written),
      markTextCommitted(typed, 'plain', written),
      markTextCommitted(typed, 'title', { ...written, name: 'label' })
    ]).toEqual([{ ...typed, committed: true }, { ...typed, zh: '您好呀' }, typed, typed])
  })

  it('turns a picked binding key into a binding and the fixed value into no binding', () => {
    expect([
      normalizePropFieldPatch({ op: 'bind-key', name: 'tone', key: TOTAL_KEY }),
      normalizePropFieldPatch({ op: 'bind-key', name: 'tone', key: '__literal__' })
    ]).toEqual([
      { op: 'bind', name: 'tone', binding: { store: 'orders', select: 'total' }, immediate: true },
      { op: 'bind', name: 'tone', binding: undefined, immediate: true }
    ])
  })

  it('skips number text that is not a number yet', () => {
    expect([
      normalizePropFieldPatch({ op: 'prop-number', name: 'lines', text: '-' }),
      normalizePropFieldPatch({ op: 'prop-number', name: 'lines', text: '1e' })
    ]).toEqual([undefined, undefined])
  })

  it('turns typed number text into a number and passes other patches through', () => {
    /** Patch that needs no change. */
    const prop = { op: 'prop', name: 'text', value: 'a' } as const
    expect([
      normalizePropFieldPatch({ op: 'prop-number', name: 'lines', text: '7' }),
      normalizePropFieldPatch({ op: 'prop-number', name: 'lines', text: '' }),
      normalizePropFieldPatch(prop) === prop
    ]).toEqual([
      { op: 'prop', name: 'lines', value: 7 },
      { op: 'prop', name: 'lines', value: 0 },
      true
    ])
  })
})

/** Template row field `field`. */
function item(field: string) {
  return { $item: field }
}

/** Read-only binding. */
const READ_ONLY = { derive: 'prop-field-view', select: 'readOnly' }

/** Steps committing the typed text of the row. */
const COMMIT = {
  steps: [
    {
      when: item('textChanged'),
      effect: 'patch-node',
      args: {
        op: 'i18n-text',
        kind: 'prop',
        name: item('name'),
        key: item('textKey'),
        zh: item('zhValue'),
        en: item('enValue'),
        immediate: true,
        draft: true
      }
    }
  ]
}

/** One locale field of the text pair: label and input. */
function localeShape(locale: 'zh' | 'en') {
  return [
    `prop-field-${locale}`,
    'shadcn:stack',
    'min-w-0 flex-1',
    [
      [`prop-field-${locale}-label`, 'shadcn:text', 'text-[10px] text-muted-foreground', []],
      [`prop-field-${locale}-input`, 'shadcn:input', 'h-7 min-w-0 px-2 text-xs', []]
    ]
  ]
}

describe('prop field page', () => {
  it('compose each prop row from stack, label, badge, select, input, switch and text parts', () => {
    expect([
      findNode(EDITOR_PAGE, 'props-list')?.template,
      findNode(EDITOR_PAGE, 'prop-field-row')?.props,
      shapeOf(findNode(EDITOR_PAGE, 'prop-field-row'))
    ]).toEqual([
      { rows: { derive: 'prop-field-view', select: 'rows' }, itemKey: 'key' },
      { gap: '2' },
      [
        'prop-field-row',
        'shadcn:stack',
        'min-w-0 max-w-full rounded-lg border border-border bg-card p-2.5 text-xs',
        [
          [
            'prop-field-head',
            'shadcn:stack',
            'min-w-0',
            [
              [
                'prop-field-label',
                'shadcn:label',
                'min-w-0 truncate text-xs font-medium text-foreground',
                []
              ],
              ['prop-field-item', 'shadcn:badge', 'shrink-0 font-mono text-[10px]', []],
              [
                'prop-field-bind',
                'shadcn:select',
                undefined,
                [
                  [
                    'prop-field-bind-trigger',
                    'shadcn:select-trigger',
                    'h-8 w-32 shrink-0 text-xs',
                    []
                  ],
                  [
                    'prop-field-bind-options',
                    'shadcn:select-content',
                    undefined,
                    [['prop-field-bind-option', 'shadcn:select-item', 'font-mono text-xs', []]]
                  ]
                ]
              ]
            ]
          ],
          [
            'prop-field-text',
            'shadcn:stack',
            'min-w-0',
            [
              [
                'prop-field-text-row',
                'shadcn:stack',
                'min-w-0',
                [localeShape('zh'), localeShape('en')]
              ],
              [
                'prop-field-ref',
                'shadcn:text',
                'truncate font-mono text-[10px] text-muted-foreground',
                []
              ]
            ]
          ],
          [
            'prop-field-select',
            'shadcn:select',
            undefined,
            [
              ['prop-field-select-trigger', 'shadcn:select-trigger', 'h-8 text-xs', []],
              [
                'prop-field-select-options',
                'shadcn:select-content',
                undefined,
                [['prop-field-select-option', 'shadcn:select-item', 'text-xs', []]]
              ]
            ]
          ],
          ['prop-field-switch', 'shadcn:switch', undefined, []],
          ['prop-field-number', 'shadcn:input', 'h-8 text-xs', []],
          ['prop-field-string', 'shadcn:input', 'h-8 text-xs', []],
          ['prop-field-other', 'shadcn:text', 'font-mono text-[10px] text-muted-foreground', []]
        ]
      ]
    ])
  })

  it('wire the label, the template badge and the binding select', () => {
    /** Head nodes. */
    const [head, label, badge, bind, trigger, options, option] = [
      'prop-field-head',
      'prop-field-label',
      'prop-field-item',
      'prop-field-bind',
      'prop-field-bind-trigger',
      'prop-field-bind-options',
      'prop-field-bind-option'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      head?.props,
      label?.props,
      [badge?.when, badge?.props],
      [bind?.when, bind?.props, bind?.bind, bind?.on],
      [trigger?.aria, trigger?.props],
      options?.template,
      option?.props
    ]).toEqual([
      { direction: 'row', align: 'center', justify: 'between', gap: '2' },
      { htmlFor: item('inputId'), text: item('label') },
      [item('isItem'), { variant: 'secondary', text: item('itemText') }],
      [
        item('showBind'),
        { value: item('boundKey') },
        { disabled: READ_ONLY },
        {
          change: {
            steps: [
              {
                effect: 'patch-node',
                args: { op: 'bind-key', name: item('name'), key: { $event: true } }
              }
            ]
          }
        }
      ],
      [{ label: item('label') }, { size: 'default' }],
      { rows: item('bindChoices'), itemKey: 'value' },
      { value: item('value'), text: item('label') }
    ])
  })

  it('wire the bilingual text inputs to keep typed text and commit it on blur or Enter', () => {
    /** Text pair nodes. */
    const [text, zh, en, ref] = [
      'prop-field-text',
      'prop-field-zh-input',
      'prop-field-en-input',
      'prop-field-ref'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      [text?.when, text?.props, findNode(EDITOR_PAGE, 'prop-field-text-row')?.props],
      findNode(EDITOR_PAGE, 'prop-field-zh')?.props,
      findNode(EDITOR_PAGE, 'prop-field-zh-label')?.props,
      findNode(EDITOR_PAGE, 'prop-field-en-label')?.props,
      [zh?.aria, zh?.props, zh?.bind, zh?.on],
      [en?.aria, en?.props, en?.bind, en?.on],
      [ref?.when, ref?.props]
    ]).toEqual([
      [item('isText'), { gap: '1' }, { direction: 'row', gap: '1.5' }],
      { gap: '0.5' },
      { variant: 'inherit', text: { $t: 'studio:i18nZhLabel' } },
      { variant: 'inherit', text: { $t: 'studio:i18nEnLabel' } },
      [
        { label: { $t: 'studio:i18nZhLabel' } },
        {
          id: item('inputId'),
          testId: 'text-i18n-zh',
          value: item('zhValue'),
          placeholder: { $t: 'studio:i18nZhPlaceholder' }
        },
        { disabled: READ_ONLY, readOnly: READ_ONLY },
        {
          change: {
            steps: [
              {
                set: { store: 'ui', select: 'propTextDraft' },
                value: {
                  nodeId: item('nodeId'),
                  name: item('name'),
                  zh: { $event: true },
                  en: item('enValue'),
                  committed: false
                }
              }
            ]
          },
          blur: COMMIT,
          submit: COMMIT
        }
      ],
      [
        { label: { $t: 'studio:i18nEnLabel' } },
        {
          testId: 'text-i18n-en',
          value: item('enValue'),
          placeholder: { $t: 'studio:i18nEnPlaceholder' }
        },
        { disabled: READ_ONLY, readOnly: READ_ONLY },
        {
          change: {
            steps: [
              {
                set: { store: 'ui', select: 'propTextDraft' },
                value: {
                  nodeId: item('nodeId'),
                  name: item('name'),
                  zh: item('zhValue'),
                  en: { $event: true },
                  committed: false
                }
              }
            ]
          },
          blur: COMMIT,
          submit: COMMIT
        }
      ],
      [item('hasRef'), { variant: 'inherit', text: item('refText') }]
    ])
  })

  it('wire the select, switch, number, string and other controls to patch the prop', () => {
    /** Control nodes. */
    const [select, trigger, options, option, toggle, num, str, other] = [
      'prop-field-select',
      'prop-field-select-trigger',
      'prop-field-select-options',
      'prop-field-select-option',
      'prop-field-switch',
      'prop-field-number',
      'prop-field-string',
      'prop-field-other'
    ].map((id) => findNode(EDITOR_PAGE, id))
    /** Steps writing the event payload to the prop at once. */
    const immediate = {
      change: {
        steps: [
          {
            effect: 'patch-node',
            args: { op: 'prop', name: item('name'), value: { $event: true }, immediate: true }
          }
        ]
      }
    }
    expect([
      [select?.when, select?.props, select?.bind, select?.on],
      [trigger?.aria, trigger?.props],
      options?.template,
      option?.props,
      [toggle?.when, toggle?.aria, toggle?.props, toggle?.bind, toggle?.on],
      [num?.when, num?.aria, num?.props, num?.bind, num?.on],
      [str?.when, str?.aria, str?.props, str?.bind, str?.on],
      [other?.when, other?.props]
    ]).toEqual([
      [item('isSelect'), { value: item('selectValue') }, { disabled: READ_ONLY }, immediate],
      [{ label: item('label') }, { size: 'default', id: item('inputId') }],
      { rows: item('selectChoices'), itemKey: 'value' },
      { value: item('value'), text: item('label') },
      [
        item('isSwitch'),
        { label: item('label') },
        { checked: item('checked'), id: item('inputId') },
        { disabled: READ_ONLY },
        immediate
      ],
      [
        item('isNumber'),
        { label: item('label') },
        { type: 'number', value: item('inputValue'), id: item('inputId') },
        { disabled: READ_ONLY, readOnly: READ_ONLY },
        {
          change: {
            steps: [
              {
                effect: 'patch-node',
                args: { op: 'prop-number', name: item('name'), text: { $event: true } }
              }
            ]
          }
        }
      ],
      [
        item('isString'),
        { label: item('label') },
        { value: item('inputValue'), id: item('inputId') },
        { disabled: READ_ONLY, readOnly: READ_ONLY },
        {
          change: {
            steps: [
              {
                effect: 'patch-node',
                args: { op: 'prop', name: item('name'), value: { $event: true } }
              }
            ]
          }
        }
      ],
      [item('isOther'), { variant: 'inherit', text: item('otherText') }]
    ])
  })
})

describe('prop field text', () => {
  it('names the fixed value and both text locales in both languages', () => {
    /** Message keys the rows read. */
    const keys = [
      'fixedValue',
      'i18nZhLabel',
      'i18nEnLabel',
      'i18nZhPlaceholder',
      'i18nEnPlaceholder'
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
