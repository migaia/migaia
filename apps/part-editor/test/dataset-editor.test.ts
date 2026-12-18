/**
 * The advanced section dataset editor is composed in `pages/editor.json` from shadcn stack, text,
 * input and button parts. The typed key and value live in the UI store; the add button clears both
 * first, so a second press cannot repeat the add, then patches the selected node's `data` layer
 * with the key and value it showed. Each listed entry removes itself. A key must not replace an
 * attribute the runtime itself writes (the preview marks each node with `data-node`, `data-part`,
 * `data-address` and `data-preview-state`; shadcn components style themselves through
 * `data-slot`).
 */
import { describe, expect, it } from 'vitest'
import { computeDatasetView } from '../metadata/derives/dataset-view.ts'
import { datasetRows, isDatasetKeyAllowed } from '../metadata/helpers/dataset-keys.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly aria?: Readonly<Record<string, unknown>>
  readonly template?: Readonly<Record<string, unknown>>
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

/** Binding of UI store field `select`. */
function ui(select: string) {
  return { store: 'ui', select }
}

/** Binding of dataset view field `select`. */
function view(select: string) {
  return { derive: 'dataset-view', select }
}

/** Read-only binding. */
const READ_ONLY = { derive: 'toolbar-view', select: 'readOnly' }

/** Dataset view stores over a typed key and a read-only flag. */
function datasetStores(key: string, readOnly: boolean) {
  return {
    project: { projectId: 'acme/shop', projects: [], state: { readOnly } as never },
    ui: { datasetDraftKey: key, datasetDraftValue: 'orders' }
  }
}

describe('dataset editor', () => {
  it('accepts kebab-case keys starting with a letter', () => {
    expect(['panel', 'order-id', '1st', 'Panel'].map((key) => isDatasetKeyAllowed(key))).toEqual([
      true,
      true,
      false,
      false
    ])
  })

  it('refuses keys of attributes the runtime and the parts write', () => {
    expect(
      ['node', 'part', 'address', 'preview-state', 'slot'].map((key) => isDatasetKeyAllowed(key))
    ).toEqual([false, false, false, false, false])
  })

  it('lists every entry as its data attribute text', () => {
    expect(datasetRows({ panel: 'orders', size: 3 })).toEqual([
      { name: 'panel', text: 'data-panel="orders"' },
      { name: 'size', text: 'data-size="3"' }
    ])
  })

  it('starts with an empty key and value', () => {
    expect([uiInitial.datasetDraftKey, uiInitial.datasetDraftValue]).toEqual(['', ''])
  })

  it('trims the typed key, keeps the typed value and blocks a refused or read-only add', () => {
    expect(
      [
        datasetStores(' panel ', false),
        datasetStores('slot', false),
        datasetStores('', false),
        datasetStores('panel', true)
      ].map((stores) => computeDatasetView(stores))
    ).toEqual([
      { datasetDraftName: 'panel', datasetDraftValue: 'orders', datasetAddDisabled: false },
      { datasetDraftName: 'slot', datasetDraftValue: 'orders', datasetAddDisabled: true },
      { datasetDraftName: '', datasetDraftValue: 'orders', datasetAddDisabled: true },
      { datasetDraftName: 'panel', datasetDraftValue: 'orders', datasetAddDisabled: true }
    ])
  })

  it('compose the editor from stack, text, input and button parts', () => {
    expect(shapeOf(findNode(EDITOR_PAGE, 'dataset-editor'))).toEqual([
      'shadcn:stack',
      'min-w-0',
      [
        ['shadcn:text', 'text-[11px] font-medium text-foreground', []],
        [
          'shadcn:stack',
          'min-w-0',
          [
            [
              'shadcn:stack',
              'text-[11px]',
              [
                ['shadcn:text', 'truncate font-mono', []],
                ['shadcn:button', 'h-6 px-1.5 text-[10px]', []]
              ]
            ]
          ]
        ],
        [
          'shadcn:stack',
          'grid grid-cols-[1fr_1fr_auto]',
          [
            ['shadcn:input', 'h-7 px-2 text-xs', []],
            ['shadcn:input', 'h-7 px-2 text-xs', []],
            ['shadcn:button', 'h-7 text-[11px]', []]
          ]
        ]
      ]
    ])
  })

  it('lists the entries from a template and removes one by name', () => {
    /** Entry list. */
    const list = findNode(EDITOR_PAGE, 'dataset-entries')
    /** Entry remove button. */
    const remove = findNode(EDITOR_PAGE, 'dataset-entry-remove')
    expect([
      list?.template,
      findNode(EDITOR_PAGE, 'dataset-entry-text')?.props,
      [remove?.props, remove?.bind, remove?.on]
    ]).toEqual([
      { rows: { derive: 'selection', select: 'dataRows' }, itemKey: 'name' },
      { variant: 'inherit', text: { $item: 'text' } },
      [
        { variant: 'ghost', size: 'sm', label: { $t: 'studio:datasetRemove' } },
        { disabled: READ_ONLY },
        {
          press: {
            steps: [{ effect: 'patch-node', args: { op: 'data', name: { $item: 'name' } } }]
          }
        }
      ]
    ])
  })

  it('wire the key and value to the UI store and add them to the node', () => {
    /** Key input, value input and add button. */
    const [key, value, add] = ['dataset-key', 'dataset-value', 'dataset-add'].map((id) =>
      findNode(EDITOR_PAGE, id)
    )
    expect([
      [key?.aria, key?.props, key?.bind, key?.on],
      [value?.aria, value?.props, value?.bind, value?.on],
      [add?.props, add?.bind, add?.on]
    ]).toEqual([
      [
        { label: { $t: 'studio:datasetKey' } },
        { placeholder: { $t: 'studio:datasetKey' }, testId: 'dataset-key' },
        { value: ui('datasetDraftKey'), disabled: READ_ONLY },
        { change: { steps: [{ set: ui('datasetDraftKey'), value: { $event: true } }] } }
      ],
      [
        { label: { $t: 'studio:datasetValue' } },
        { placeholder: { $t: 'studio:datasetValue' }, testId: 'dataset-value' },
        { value: ui('datasetDraftValue'), disabled: READ_ONLY },
        { change: { steps: [{ set: ui('datasetDraftValue'), value: { $event: true } }] } }
      ],
      [
        {
          variant: 'outline',
          size: 'sm',
          label: { $t: 'studio:datasetAdd' },
          testId: 'dataset-add'
        },
        { disabled: view('datasetAddDisabled') },
        {
          press: {
            steps: [
              { set: ui('datasetDraftKey'), value: '' },
              { set: ui('datasetDraftValue'), value: '' },
              {
                effect: 'patch-node',
                args: {
                  op: 'data',
                  name: view('datasetDraftName'),
                  value: view('datasetDraftValue')
                }
              }
            ]
          }
        }
      ]
    ])
  })
})

describe('dataset entry list semantics', () => {
  it('marks the entry list and each entry for assistive technology', () => {
    expect([
      findNode(EDITOR_PAGE, 'dataset-entries')?.aria,
      findNode(EDITOR_PAGE, 'dataset-entry')?.aria
    ]).toEqual([{ role: 'list' }, { role: 'listitem' }])
  })
})
