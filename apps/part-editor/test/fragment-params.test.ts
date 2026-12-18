/**
 * The Content section parameter fields of a selected fragment instance are composed in
 * `pages/editor.json` from shadcn stack, text and input parts. A text parameter is edited in zh and
 * en side by side, any other parameter in one field. Typed text is kept as a draft in the UI store,
 * keyed by node, parameter and field; leaving a field commits the parameter: a text as its zh and
 * en pair (both blank removes the instance value), any other value parsed by the parameter type.
 */
import { describe, expect, it } from 'vitest'
import { fragmentParamDraft } from '../metadata/effects/fragment-param-draft.ts'
import {
  fragmentParamCommit,
  withoutParamDrafts
} from '../metadata/helpers/fragment-param-commit.ts'
import { fragmentDraftKey, fragmentParamFields } from '../metadata/helpers/fragment-param-fields.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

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

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly data?: Readonly<Record<string, unknown>>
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

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** A text parameter and a string parameter as saved on the instance. */
const ROWS = [
  { name: 'label', type: 'text', zh: '切换', en: 'Switch', value: '' },
  { name: 'tone', type: 'string', zh: '', en: '', value: 'muted' }
]

/** Locale names shown on text fields. */
const LABELS = { zh: '中文名称', en: '英文名称' }

/** Read-only binding. */
const READ_ONLY = { derive: 'toolbar-view', select: 'readOnly' }

/** Saved values of the templated parameter, passed to the commit. */
const SAVED = {
  name: { $item: 'name' },
  type: { $item: 'type' },
  zh: { $item: 'savedZh' },
  en: { $item: 'savedEn' },
  value: { $item: 'savedValue' }
}

describe('fragment parameter fields', () => {
  it('starts with no drafts', () => {
    expect(uiInitial.fragmentParamDrafts).toEqual({})
  })

  it('shows each field from its draft, or else the saved value', () => {
    /** Drafts of another node and of the label zh field. */
    const drafts = {
      [fragmentDraftKey('other', 'label', 'zh')]: 'x',
      [fragmentDraftKey('n1', 'label', 'zh')]: '切换币种'
    }
    expect(fragmentParamFields('n1', ROWS, drafts, LABELS)).toEqual([
      {
        name: 'label',
        type: 'text',
        isText: true,
        zh: '切换币种',
        en: 'Switch',
        value: '',
        savedZh: '切换',
        savedEn: 'Switch',
        savedValue: '',
        zhLabel: 'label · 中文名称',
        enLabel: 'label · 英文名称',
        zhTestId: 'fragment-param-label-zh',
        enTestId: 'fragment-param-label-en',
        valueTestId: 'fragment-param-label'
      },
      {
        name: 'tone',
        type: 'string',
        isText: false,
        zh: '',
        en: '',
        value: 'muted',
        savedZh: '',
        savedEn: '',
        savedValue: 'muted',
        zhLabel: 'tone · 中文名称',
        enLabel: 'tone · 英文名称',
        zhTestId: 'fragment-param-tone-zh',
        enTestId: 'fragment-param-tone-en',
        valueTestId: 'fragment-param-tone'
      }
    ])
  })

  it('commits a changed pair, a blanked pair, a parsed value, and nothing when unchanged', () => {
    /** Commit of `saved` with `drafts` on node n1. */
    const commit = (saved: (typeof ROWS)[number], drafts: Record<string, string>) =>
      fragmentParamCommit('n1', saved, drafts)
    /** Saved number parameter. */
    const size = { name: 'size', type: 'number', zh: '', en: '', value: '2' }
    expect([
      commit(ROWS[0]!, { [fragmentDraftKey('n1', 'label', 'zh')]: '切换币种' }),
      commit(ROWS[0]!, {
        [fragmentDraftKey('n1', 'label', 'zh')]: ' ',
        [fragmentDraftKey('n1', 'label', 'en')]: ''
      }),
      commit(size, { [fragmentDraftKey('n1', 'size', 'value')]: '3' }),
      commit(ROWS[1]!, { [fragmentDraftKey('n1', 'tone', 'value')]: 'muted' }),
      commit(ROWS[1]!, {})
    ]).toEqual([
      { name: 'label', text: { zh: '切换币种', en: 'Switch' } },
      { name: 'label' },
      { name: 'size', value: 3 },
      undefined,
      undefined
    ])
  })

  it('drops only the drafts the commit wrote, keeping text typed during the write', () => {
    /** Drafts when the zh field was left. */
    const committed = {
      [fragmentDraftKey('n1', 'label', 'zh')]: '切换币种',
      [fragmentDraftKey('n1', 'tone', 'value')]: 'loud'
    }
    /** Drafts after the write, with en typed meanwhile. */
    const current = { ...committed, [fragmentDraftKey('n1', 'label', 'en')]: 'Switch' }
    expect(withoutParamDrafts(current, committed, 'n1', 'label')).toEqual({
      [fragmentDraftKey('n1', 'label', 'en')]: 'Switch',
      [fragmentDraftKey('n1', 'tone', 'value')]: 'loud'
    })
  })

  it('stores a typed field as a draft of the selected node', async () => {
    /** UI store holding drafts. */
    const ui = new FakeStore({ fragmentParamDrafts: {} as Record<string, string> })
    await fragmentParamDraft({
      detail: { name: 'label', field: 'en', value: 'Switch currency' },
      stores: { ui, draft: new FakeStore({ selected: 'n1' }) }
    } as never)
    expect(ui.get().fragmentParamDrafts).toEqual({
      [fragmentDraftKey('n1', 'label', 'en')]: 'Switch currency'
    })
  })

  it('compose the fields from stack, text and input parts', () => {
    /** Field list. */
    const list = findNode(EDITOR_PAGE, 'fragment-params')
    expect([list?.data, list?.when, list?.props, list?.template, shapeOf(list)]).toEqual([
      { testid: 'fragment-params-fields' },
      { derive: 'selection', select: 'hasFragmentParams' },
      { gap: '2' },
      { rows: { derive: 'fragment-param-view', select: 'fragmentParams' }, itemKey: 'name' },
      [
        'shadcn:stack',
        'min-w-0',
        [
          [
            'shadcn:stack',
            undefined,
            [
              ['shadcn:text', 'text-[11px] font-medium text-muted-foreground', []],
              [
                'shadcn:stack',
                'grid grid-cols-2',
                [
                  ['shadcn:input', 'h-7 text-xs', []],
                  ['shadcn:input', 'h-7 text-xs', []]
                ]
              ],
              ['shadcn:input', 'h-7 font-mono text-xs', []]
            ]
          ]
        ]
      ]
    ])
  })

  it('shows the pair for a text parameter and one field otherwise', () => {
    expect([
      findNode(EDITOR_PAGE, 'fragment-param-name')?.props,
      findNode(EDITOR_PAGE, 'fragment-param-pair')?.when,
      findNode(EDITOR_PAGE, 'fragment-param-value')?.when
    ]).toEqual([
      { variant: 'inherit', text: { $item: 'name' } },
      { $item: 'isText' },
      { $not: { $item: 'isText' } }
    ])
  })

  it('wire each field to its draft and commit the parameter when it is left', () => {
    expect(
      [
        ['fragment-param-zh', 'zh'],
        ['fragment-param-en', 'en'],
        ['fragment-param-value', 'value']
      ].map(([id, field]) => {
        /** Field node. */
        const node = findNode(EDITOR_PAGE, id!)
        return [node?.aria, node?.bind, node?.on, field]
      })
    ).toEqual(
      [
        ['zh', 'zhLabel', 'zhTestId'],
        ['en', 'enLabel', 'enTestId'],
        ['value', 'name', 'valueTestId']
      ].map(([field, label, testId]) => [
        { label: { $item: label } },
        { value: { $item: field }, testId: { $item: testId }, readOnly: READ_ONLY },
        {
          change: {
            steps: [
              {
                effect: 'fragment-param-draft',
                args: { name: { $item: 'name' }, field, value: { $event: true } }
              }
            ]
          },
          blur: { steps: [{ effect: 'set-fragment-param', args: SAVED }] }
        },
        field
      ])
    )
  })
})
