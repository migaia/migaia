/**
 * The Data tab unit creator is composed in `pages/editor.json` from shadcn stack, select, input,
 * textarea and button parts. Its draft (kind, id and source) lives in the UI store; changing the
 * kind or the id refills the source with that kind's `defineXXX` template, and creating a unit
 * sends the stored draft and clears the id.
 */
import { buildDefineTemplate } from '@migaia/part-host'
import { describe, expect, it } from 'vitest'
import { computeUnitDraftView } from '../metadata/derives/unit-draft-view.ts'
import { createUnit } from '../metadata/effects/create-unit.ts'
import { unitDraftChange } from '../metadata/effects/unit-draft-change.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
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
  readonly aria?: Readonly<Record<string, unknown>>
  readonly template?: Readonly<Record<string, unknown>>
  readonly on?: Readonly<Record<string, unknown>>
  readonly when?: unknown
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

/** Unit draft view stores over a draft id and a read-only flag. */
function draftStores(id: string, readOnly: boolean) {
  return {
    project: { projectId: 'acme/shop', projects: [], state: { readOnly } as never },
    ui: { unitDraftId: id, locale: 'zh' as const }
  }
}

describe('unit creator', () => {
  it('starts the draft as a model with its template', () => {
    expect([uiInitial.unitDraftKind, uiInitial.unitDraftId, uiInitial.unitDraftSource]).toEqual([
      'model',
      '',
      buildDefineTemplate('model', 'new-model')
    ])
  })

  it('offers every unit kind in its local name and blocks an empty or read-only create', () => {
    /** Draft view with an id in a writable project. */
    const ready = computeUnitDraftView(draftStores(' orders ', false))
    expect([
      ready.unitKindOptions.map((option) => option.id),
      ready.unitKindOptions[0],
      [ready.unitCreateDisabled, ready.unitCreateTitle],
      computeUnitDraftView(draftStores('  ', false)).unitCreateDisabled,
      [
        computeUnitDraftView(draftStores('orders', true)).unitCreateDisabled,
        computeUnitDraftView(draftStores('orders', true)).unitCreateTitle
      ]
    ]).toEqual([
      [
        'model',
        'store',
        'derive',
        'context',
        'resource',
        'effect',
        'hook',
        'helper',
        'theme',
        'style',
        'rules',
        'layout',
        'errors',
        'messages',
        'flow',
        'part'
      ],
      { id: 'model', label: '数据模型' },
      [false, undefined],
      true,
      [true, studioMessages.zh.readOnlyHint]
    ])
  })

  it('refills the source and drops the last failure when the kind or the id changes', async () => {
    /** UI store holding a draft. */
    const store = new FakeStore({
      unitDraftKind: 'model',
      unitDraftId: '',
      unitDraftSource: 'edited',
      unitDraftError: 'Unit already exists: model:x'
    })
    /** Effect context over `detail`. */
    const run = (detail: unknown) =>
      unitDraftChange({ detail, stores: { ui: store } } as never).then(() => ({ ...store.get() }))
    expect([
      await run({ kind: 'store' }),
      await run({ id: 'cart' }),
      await run({ id: ' ' })
    ]).toEqual([
      {
        unitDraftKind: 'store',
        unitDraftId: '',
        unitDraftSource: buildDefineTemplate('store', 'new-store'),
        unitDraftError: ''
      },
      {
        unitDraftKind: 'store',
        unitDraftId: 'cart',
        unitDraftSource: buildDefineTemplate('store', 'cart'),
        unitDraftError: ''
      },
      {
        unitDraftKind: 'store',
        unitDraftId: ' ',
        unitDraftSource: buildDefineTemplate('store', 'new-store'),
        unitDraftError: ''
      }
    ])
  })

  it('creates the unit from the stored draft and clears the id', async () => {
    /** Calls made to the dev server. */
    const calls: unknown[] = []
    /** UI store holding a draft. */
    const store = new FakeStore<Record<string, unknown>>({
      locale: 'en',
      unitDraftKind: 'store',
      unitDraftId: ' cart ',
      unitDraftSource: 'export default 1',
      writeStatus: { phase: 'idle' }
    })
    await createUnit({
      detail: undefined,
      stores: {
        ui: store,
        project: new FakeStore<Record<string, unknown>>({ projectId: 'acme/shop' })
      },
      resources: {
        'dev-server': {
          createUnit: async (args: unknown) => {
            calls.push(args)
            return { ok: true, path: 'stores/cart.ts' }
          },
          getState: async () => ({})
        }
      }
    } as never)
    expect([calls, store.get().unitDraftId]).toEqual([
      [{ project: 'acme/shop', kind: 'store', id: 'cart', source: 'export default 1' }],
      ''
    ])
  })

  it('compose the form from stack, select, input, textarea and button parts', () => {
    /** The creator form. */
    const form = findNode(EDITOR_PAGE, 'create-unit-form')
    expect(shapeOf(form)).toEqual([
      'shadcn:stack',
      'w-full min-w-0 rounded-lg border border-border bg-card p-3 text-xs',
      [
        [
          'shadcn:stack',
          'min-w-0',
          [
            [
              'shadcn:select',
              undefined,
              [
                ['shadcn:select-trigger', 'h-8 w-28 shrink-0 text-xs', []],
                ['shadcn:select-content', undefined, [['shadcn:select-item', 'text-xs', []]]]
              ]
            ],
            ['shadcn:input', 'h-8 min-w-0 flex-1 font-mono text-xs', []]
          ]
        ],
        [
          'shadcn:textarea',
          'w-full min-w-0 rounded border border-border bg-background p-2 font-mono text-[11px] text-foreground',
          []
        ],
        ['shadcn:button', undefined, []],
        ['shadcn:text', 'text-[11px] text-destructive', []]
      ]
    ])
  })

  it('show why the last creation failed under the create button, only while there is a reason', () => {
    /** Error line of the creator form. */
    const error = findNode(EDITOR_PAGE, 'create-unit-error')
    /** UI store binding of the reason. */
    const reason = { store: 'ui', select: 'unitDraftError' }
    expect([error?.when, error?.bind]).toEqual([reason, { text: reason }])
  })

  it('wire the draft fields to the UI store and the create action', () => {
    /** Draft view field binding. */
    const view = (select: string) => ({ derive: 'unit-draft-view', select })
    /** Read-only binding. */
    const readOnly = { derive: 'toolbar-view', select: 'readOnly' }
    /** Kind select, kind list, id input, source text and create button. */
    const [form, kind, trigger, list, id, source, create] = [
      'create-unit-form',
      'create-unit-kind',
      'create-unit-kind-trigger',
      'create-unit-kind-list',
      'create-unit-id',
      'create-unit-source',
      'create-unit-submit'
    ].map((nodeId) => findNode(EDITOR_PAGE, nodeId))
    expect([
      [form?.props, trigger?.props],
      [kind?.bind, kind?.on],
      [list?.template, list?.children?.[0]?.bind],
      [id?.aria, id?.props, id?.bind, id?.on],
      [source?.aria, source?.props, source?.bind, source?.on],
      [create?.props, create?.bind, create?.on]
    ]).toEqual([
      [
        { gap: '2', testId: 'editor-create-unit-form' },
        { size: 'sm', testId: 'create-unit-kind' }
      ],
      [
        { value: ui('unitDraftKind'), disabled: readOnly },
        { change: { steps: [{ effect: 'unit-draft-change', args: { kind: { $event: true } } }] } }
      ],
      [
        { rows: view('unitKindOptions'), itemKey: 'id' },
        { value: { $item: 'id' }, text: { $item: 'label' } }
      ],
      [
        { label: { $t: 'studio:unitIdPlaceholder' } },
        { placeholder: { $t: 'studio:unitIdPlaceholder' }, testId: 'create-unit-id' },
        { value: ui('unitDraftId'), disabled: readOnly, readOnly },
        { change: { steps: [{ effect: 'unit-draft-change', args: { id: { $event: true } } }] } }
      ],
      [
        { label: { $t: 'studio:unitSourceAria' } },
        { rows: 4, testId: 'create-unit-source' },
        { value: ui('unitDraftSource'), disabled: readOnly, readOnly },
        { change: { steps: [{ set: ui('unitDraftSource'), value: { $event: true } }] } }
      ],
      [
        {
          variant: 'outline',
          size: 'sm',
          label: { $t: 'studio:createUnitBtn' },
          testId: 'create-unit-submit'
        },
        { disabled: view('unitCreateDisabled'), title: view('unitCreateTitle') },
        { press: { steps: [{ effect: 'create-unit' }] } }
      ]
    ])
  })
})
