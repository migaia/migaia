/**
 * The inspector event chains are composed in `pages/editor.json`. The event chains view gives one
 * chain per event row of the selected node: its trigger title, its modifiers, and its steps
 * flattened in order. Nested lists sit right after their step, indented, and the control-flow lists
 * show only while their step's "more" area is open. Each step carries its argument controls, which
 * the step catalog decides. Edits leave as step edits that `patch-node` turns into chain writes
 * against the page as it is when the write runs. A step drag carries `<list key>|<index>` under the
 * step drag type, and a drop moves the step only inside its own list; the drag handle is a leaf
 * showing the drag mark.
 */
import { STEP_CATALOG } from '@migaia/part-host'
import { describe, expect, it } from 'vitest'
import { computeEventChainsView } from '../metadata/derives/event-chains-view.ts'
import { patchNode } from '../metadata/effects/patch-node.ts'
import { toggleStepMore } from '../metadata/effects/toggle-step-more.ts'
import { normalizeStepEdit } from '../metadata/helpers/step-edit.ts'
import { remapStepMore, stepOwner } from '../metadata/helpers/step-path.ts'
import {
  initial as uiInitial,
  type IStepInputDraft,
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

/** Every part id used below `node`. */
function partsOf(node: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(node)) {
    for (const entry of node) partsOf(entry, out)
    return out
  }
  if (node === null || typeof node !== 'object') return out
  /** Part of this node, if it is one. */
  const part = (node as IPageNode).part
  if (typeof part === 'string') out.add(part)
  for (const value of Object.values(node)) partsOf(value, out)
  return out
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Drag data type of a step drag. */
const STEP_DRAG = 'application/x-part-step'

/** Project with a button part, two effects (one titled, with source), a store and a resource. */
const STATE = {
  units: [
    { kind: 'part', id: 'shadcn:button', path: 'x', config: { kind: 'part', events: ['press'] } },
    {
      kind: 'effect',
      id: 'load',
      path: 'effects/load.ts',
      sourceUrl: 'vscode://file/p/effects/load.ts:3',
      config: { kind: 'effect', editor: { title: { zh: '加载', en: 'Load' } } }
    },
    { kind: 'effect', id: 'save', path: 'effects/save.ts', config: { kind: 'effect' } },
    { kind: 'store', id: 'filters', path: 'stores/filters.ts', config: { kind: 'store' } },
    { kind: 'resource', id: 'api', path: 'resources/api.ts', config: { kind: 'resource' } }
  ],
  storeShapes: { filters: ['status', 'page'] }
} as unknown as IState

/**
 * Press chain: two modifiers; a set step, a parallel step holding an effect, a dialog with a then
 * step.
 */
const CHAIN = {
  modifiers: [{ use: 'debounce', ms: 200 }, { use: 'once' }],
  steps: [
    { set: { store: 'filters', select: 'status' }, value: 'paid' },
    { all: [{ effect: 'load' }] },
    // oxlint-disable-next-line unicorn/no-thenable -- `then` is the dialog step's confirm branch in the metadata schema, not a promise
    { dialog: 'confirm', title: 'Confirm', then: [{ effect: 'save' }] }
  ]
}

/** Page whose `go` button handles `press` with `chain`. */
function pageWith(chain: unknown = CHAIN): IPage {
  return {
    id: 'orders',
    root: {
      id: 'root',
      part: 'shadcn:stack',
      children: [{ id: 'go', part: 'shadcn:button', on: { press: chain } }]
    }
  } as unknown as IPage
}

/** UI state the view reads. */
type IViewUi = {
  readonly locale?: 'en' | 'zh'
  readonly stepMore?: readonly string[]
  readonly stepPalette?: string | null
  readonly stepTextDraft?: ITextDraft
  readonly stepInputDraft?: IStepInputDraft
}

/** Event chains view of `page` with `go` selected. */
function chainsView(ui: IViewUi = {}, page: IPage | null = pageWith(), readOnly = false) {
  return computeEventChainsView({
    draft: { page: page ?? undefined, selected: page === null ? undefined : 'go' },
    project: {
      projectId: 'p',
      projects: readOnly ? [{ id: 'p', readOnly: true }] : [],
      state: STATE
    } as never,
    ui: {
      locale: ui.locale ?? 'en',
      addedEvents: [],
      stepMore: ui.stepMore ?? [],
      stepPalette: ui.stepPalette ?? null,
      stepTextDraft: ui.stepTextDraft ?? uiInitial.stepTextDraft,
      stepInputDraft: ui.stepInputDraft ?? uiInitial.stepInputDraft
    }
  })
}

/** Rows of the press chain. */
function pressRows(ui: IViewUi = {}) {
  return chainsView(ui).chains[0]!.rows
}

/** Field `name` of `row`: an argument, or a control-flow field. */
function argOf(row: { readonly fields: readonly unknown[] }, name: string) {
  return row.fields.find((arg) => (arg as { readonly name: string }).name === name) as Record<
    string,
    unknown
  >
}

/** In-memory store with the `get`/`update` shape effects use. */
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

describe('event chains view', () => {
  it('has no chains without a selection', () => {
    expect(chainsView({}, null)).toEqual({
      readOnly: false,
      removeMark: '×',
      dragMark: '⋮⋮',
      chains: []
    })
  })

  it('titles one chain per event row by its trigger and offers modifiers once it has steps', () => {
    /** The press chain in Chinese. */
    const chain = chainsView({ locale: 'zh' }).chains[0]!
    expect([chain.key, chain.event, chain.testId, chain.title, chain.canAddModifier]).toEqual([
      'press',
      'press',
      'chain-press',
      '触发 · 点击',
      true
    ])
    expect(chain.modifierChoices.map((choice) => choice.value)).toEqual([
      'debounce',
      'throttle',
      'once'
    ])
    expect(chainsView({}, pageWith({ steps: [] })).chains[0]!.canAddModifier).toBe(false)
  })

  it('labels modifiers and gives the delay of a timed one', () => {
    expect(chainsView().chains[0]!.modifiers).toEqual([
      { key: '0', event: 'press', index: 0, label: 'debounce', hasMs: true, ms: '200' },
      { key: '1', event: 'press', index: 1, label: 'once', hasMs: false, ms: '' }
    ])
  })

  it('flattens steps in order, nested list steps right after their step and indented', () => {
    /** Rows with the "more" area of the dialog closed. */
    const closed = pressRows()
    expect(closed.map((row) => [row.key, row.type, row.indent.length, row.listLabel])).toEqual([
      ['press:steps.0', 'set', 0, ''],
      ['press:steps.1', 'all', 0, ''],
      ['press:steps.1.all.0', 'effect', 1, 'Parallel steps'],
      ['press:steps.2', 'dialog', 0, '']
    ])
    /** Rows with the dialog's "more" area open. */
    const open = pressRows({ stepMore: ['press:steps.2'] })
    expect(open.map((row) => [row.key, row.indent.length, row.listLabel]).slice(3)).toEqual([
      ['press:steps.2', 0, ''],
      ['press:steps.2.then.0', 1, 'Then']
    ])
  })

  it('keys each step row by its path, list and drag payload', () => {
    /** Effect step inside the parallel step. */
    const row = pressRows()[2]!
    expect([row.event, row.path, row.listPath, row.listKey, row.index, row.dragPayload]).toEqual([
      'press',
      ['steps', 1, 'all', 0],
      ['steps', 1, 'all'],
      'press:steps.1.all',
      0,
      'press:steps.1.all|0'
    ])
    expect(row.indent).toEqual([{ key: '0' }])
  })

  it('titles a step by its catalog type and links an effect step to its source', () => {
    /** Effect step inside the parallel step, in Chinese. */
    const row = pressRows({ locale: 'zh' })[2]!
    expect([row.title, row.isEffect, row.hasSource, row.sourceUrl, row.effectId]).toEqual([
      STEP_CATALOG.effect.title.zh,
      true,
      true,
      'vscode://file/p/effects/load.ts:3',
      'load'
    ])
    expect(pressRows()[0]!.isEffect).toBe(false)
  })

  it('opens a step "more" area by its row key', () => {
    expect(pressRows()[3]!.moreOpen).toBe(false)
    expect(pressRows({ stepMore: ['press:steps.0', 'press:steps.2'] })[3]!.moreOpen).toBe(true)
  })

  it('toggles one step "more" area and keeps the others', () => {
    /** UI store with two open areas. */
    const ui = new FakeStore({ ...uiInitial, stepMore: ['press:steps.0', 'press:steps.2'] })
    toggleStepMore({ detail: { key: 'press:steps.2' }, stores: { ui } } as never)
    /** Open areas after closing one. */
    const closed = ui.get().stepMore
    toggleStepMore({ detail: { key: 'press:steps.1' }, stores: { ui } } as never)
    expect([closed, ui.get().stepMore]).toEqual([
      ['press:steps.0'],
      ['press:steps.0', 'press:steps.1']
    ])
  })

  it('selects units, offering none first and labelling units by title', () => {
    /** Run effect argument of the nested effect step. */
    const effect = argOf(pressRows()[2]!, 'effect')
    expect(effect).toMatchObject({
      isSelect: true,
      testId: 'step-arg-effect',
      label: 'Effect',
      value: 'load',
      choices: [
        { value: '__none__', label: 'None' },
        { value: 'load', label: 'Load' },
        { value: 'save', label: 'save' }
      ]
    })
  })

  it('selects a field of the store chosen next to it', () => {
    expect(argOf(pressRows()[0]!, 'set.select')).toMatchObject({
      isSelect: true,
      testId: 'step-arg-set-select',
      mono: true,
      value: 'status',
      choices: [
        { value: '__none__', label: 'None' },
        { value: 'status', label: 'status' },
        { value: 'page', label: 'page' }
      ]
    })
  })

  it('labels enum options in the UI language', () => {
    /** Scroll step argument. */
    const rows = chainsView(
      { locale: 'zh' },
      pageWith({ steps: [{ scrollTo: { behavior: 'smooth' } }] })
    ).chains[0]!.rows
    expect(argOf(rows[0]!, 'scrollTo.behavior')).toMatchObject({
      isSelect: true,
      value: 'smooth',
      choices: [
        { value: '__none__', label: '无' },
        { value: 'auto', label: '立即' },
        { value: 'smooth', label: '平滑' }
      ]
    })
  })

  it('lists chosen units of a multiple argument as chips and offers the others', () => {
    /** Invalidate step with one resource chosen and one the project lacks. */
    const rows = chainsView({}, pageWith({ steps: [{ invalidate: ['api', 'gone'] }] })).chains[0]!
      .rows
    expect(argOf(rows[0]!, 'invalidate')).toMatchObject({
      isUnitList: true,
      testId: 'step-arg-invalidate',
      chips: [
        { key: 'api', id: 'api', text: 'api ×' },
        { key: 'gone', id: 'gone', text: 'gone ×' }
      ],
      addChoices: []
    })
  })

  it('edits a text argument as a zh/en pair and shows a typed draft until it is written', () => {
    /** Title argument of the dialog step. */
    const title = argOf(pressRows()[3]!, 'title')
    expect(title).toMatchObject({
      isText: true,
      testIdZh: 'step-arg-title-zh',
      testIdEn: 'step-arg-title-en',
      owner: stepOwner('go', 'press', ['steps', 2]),
      zh: 'Confirm',
      en: 'Confirm',
      changed: false
    })
    /** Draft typed into the title. */
    const draft = {
      nodeId: stepOwner('go', 'press', ['steps', 2]),
      name: 'title',
      zh: '确认',
      en: 'Confirm',
      committed: false
    }
    expect(argOf(pressRows({ stepTextDraft: draft })[3]!, 'title')).toMatchObject({
      zh: '确认',
      en: 'Confirm',
      changed: true
    })
  })

  it('edits plain arguments in an input that shows a typed draft until it is written', () => {
    /** Value argument of the set step. */
    const value = argOf(pressRows()[0]!, 'value')
    expect(value).toMatchObject({
      isInput: true,
      testId: 'step-arg-value',
      inputType: 'text',
      mono: true,
      inputText: 'paid'
    })
    /** Draft typed into the value. */
    const draft = { owner: stepOwner('go', 'press', ['steps', 0]), name: 'value', text: '"pa' }
    expect(argOf(pressRows({ stepInputDraft: draft })[0]!, 'value')).toMatchObject({
      inputText: '"pa'
    })
    expect(argOf(pressRows()[3]!, 'dialog')).toMatchObject({ isInput: true, mono: false })
  })

  it('checks boolean arguments', () => {
    /** Navigate step that replaces history. */
    const rows = chainsView({}, pageWith({ steps: [{ navigate: '/', replace: true }] })).chains[0]!
      .rows
    expect(argOf(rows[0]!, 'replace')).toMatchObject({ isCheckbox: true, checked: true })
  })

  it('gives a steps argument its own list with an add button and palette', () => {
    /** Steps argument of the parallel step, with its palette open. */
    const all = argOf(pressRows({ stepPalette: 'press:steps.1.all' })[1]!, 'all')
    expect(all).toMatchObject({
      isList: true,
      testId: 'step-arg-all',
      listKey: 'press:steps.1.all',
      listPath: ['steps', 1, 'all'],
      open: true,
      paletteNext: null
    })
    expect((all.palette as readonly { readonly type: string }[]).map((p) => p.type)).toEqual(
      Object.keys(STEP_CATALOG)
    )
  })

  it('shows control-flow fields and lists only while "more" is open', () => {
    expect(pressRows()[3]!.fields.filter((field) => field.flow)).toEqual([])
    /** Control-flow fields of the open dialog step. */
    const more = pressRows({ stepMore: ['press:steps.2'] })[3]!.fields.filter(
      (field) => field.flow
    ) as readonly Record<string, unknown>[]
    expect(more.map((field) => [field.testId, field.label, field.isList === true])).toEqual([
      ['step-when', 'Only when', false],
      ['step-then', 'Then', true],
      ['step-else', 'Otherwise', true],
      ['step-catch', 'On error', false],
      ['step-into', 'Store result in', false],
      ['step-schedule', 'Schedule', false]
    ])
  })

  it('offers the whole catalog in a list palette only while it is open', () => {
    /** Top list of the chain, palette closed and open. */
    const closed = chainsView().chains[0]!.lists[0]!
    const open = chainsView({ locale: 'zh', stepPalette: 'press:steps' }).chains[0]!.lists[0]!
    expect([closed.listKey, closed.open, closed.paletteNext, closed.palette]).toEqual([
      'press:steps',
      false,
      'press:steps',
      []
    ])
    expect(open.palette.map((entry) => [entry.type, entry.title, entry.description])).toEqual(
      Object.entries(STEP_CATALOG).map(([type, spec]) => [type, spec.title.zh, spec.description.zh])
    )
    expect(open.palette[0]).toMatchObject({ event: 'press', path: ['steps'] })
  })

  it('locks every control in a read-only project', () => {
    expect(chainsView({}, pageWith(), true).readOnly).toBe(true)
  })
})

describe('step edits', () => {
  /** Unit ids a new step takes. */
  const IDS = { effect: 'load', store: 'filters', resource: 'api' }

  it('writes a selected unit, and none deletes it while keeping the step type', () => {
    expect(
      normalizeStepEdit(
        {
          op: 'step-arg',
          event: 'press',
          path: ['steps', 1, 'all', 0],
          name: 'effect',
          kind: 'effect',
          raw: 'save'
        },
        CHAIN as never,
        IDS
      )
    ).toEqual({
      op: 'event-chain',
      event: 'press',
      chain: { ...CHAIN, steps: [CHAIN.steps[0], { all: [{ effect: 'save' }] }, CHAIN.steps[2]] },
      immediate: true
    })
    /** Chain after clearing the effect. */
    const cleared = normalizeStepEdit(
      {
        op: 'step-arg',
        event: 'press',
        path: ['steps', 1, 'all', 0],
        name: 'effect',
        kind: 'effect',
        raw: '__none__'
      },
      CHAIN as never,
      IDS
    )
    expect((cleared as { readonly chain: typeof CHAIN }).chain.steps[1]).toEqual({
      all: [{ effect: '' }]
    })
  })

  it('parses typed input by kind and writes nothing for an unchanged value', () => {
    /** Chain with one scroll step. */
    const chain = { steps: [{ scrollTo: { top: 4 } }, { set: { store: 'filters' }, value: 1 }] }
    /** Writes `raw` into argument `name` of step `index`. */
    const write = (index: number, name: string, kind: string, raw: unknown) =>
      normalizeStepEdit(
        { op: 'step-arg', event: 'press', path: ['steps', index], name, kind, raw },
        chain as never,
        IDS
      ) as { readonly chain: typeof chain } | undefined
    expect(write(0, 'scrollTo.top', 'number', '12')?.chain.steps[0]).toEqual({
      scrollTo: { top: 12 }
    })
    expect(write(0, 'scrollTo.top', 'number', ' ')?.chain.steps[0]).toEqual({ scrollTo: '' })
    expect(write(1, 'value', 'value', '{"a":1}')?.chain.steps[1]).toEqual({
      set: { store: 'filters' },
      value: { a: 1 }
    })
    expect(write(1, 'value', 'value', 'paid')?.chain.steps[1]).toEqual({
      set: { store: 'filters' },
      value: 'paid'
    })
    expect(write(1, 'value', 'value', '1')).toBeUndefined()
  })

  it('adds and drops ids of a multiple argument, keeping an empty list', () => {
    /** Chain with one invalidate step. */
    const chain = { steps: [{ invalidate: ['api'] }] }
    /** Step after the edit `op` with `id`. */
    const step = (op: 'step-arg-add' | 'step-arg-drop', id: string) =>
      (
        normalizeStepEdit(
          { op, event: 'press', path: ['steps', 0], name: 'invalidate', id },
          chain as never,
          IDS
        ) as unknown as { readonly chain: typeof chain }
      ).chain.steps[0]
    expect([step('step-arg-add', 'cache'), step('step-arg-drop', 'api')]).toEqual([
      { invalidate: ['api', 'cache'] },
      { invalidate: [] }
    ])
  })

  it('adds a new step of a type with the first unit ids to any list', () => {
    /** Chain after adding an effect to the parallel step. */
    const next = normalizeStepEdit(
      { op: 'step-add', event: 'press', path: ['steps', 1, 'all'], type: 'effect' },
      CHAIN as never,
      IDS
    ) as { readonly chain: typeof CHAIN }
    expect(next.chain.steps[1]).toEqual({ all: [{ effect: 'load' }, { effect: 'load' }] })
    /** Chain of an event without a chain yet, after adding a dialog. */
    const fresh = normalizeStepEdit(
      { op: 'step-add', event: 'click', path: ['steps'], type: 'dialog' },
      undefined,
      IDS
    )
    expect(fresh).toEqual({
      op: 'event-chain',
      event: 'click',
      chain: { steps: [{ dialog: 'confirm' }] },
      immediate: true
    })
  })

  it('removes a step from its list', () => {
    /** Chain after removing the then step of the dialog. */
    const next = normalizeStepEdit(
      { op: 'step-remove', event: 'press', path: ['steps', 2, 'then', 0] },
      CHAIN as never,
      IDS
    ) as { readonly chain: typeof CHAIN }
    // oxlint-disable-next-line unicorn/no-thenable -- `then` is the dialog step's confirm branch in the metadata schema, not a promise
    expect(next.chain.steps[2]).toEqual({ dialog: 'confirm', title: 'Confirm', then: [] })
  })

  it('moves a dropped step only inside its own list', () => {
    /** Drop of `data` on row `to` of the top list. */
    const drop = (data: string, to: number) =>
      normalizeStepEdit(
        { op: 'step-drop', event: 'press', path: ['steps'], data, to },
        CHAIN as never,
        IDS
      )
    expect([
      drop('press:steps|2', 0),
      drop('press:steps.1.all|0', 0),
      drop('click:steps|2', 0),
      drop('press:steps|1', 1)
    ]).toEqual([
      { op: 'event-step-move', event: 'press', path: ['steps'], from: 2, to: 0, immediate: true },
      undefined,
      undefined,
      undefined
    ])
  })

  it('adds, retimes and removes modifiers', () => {
    /** Chain after `edit`. */
    const chainAfter = (edit: Parameters<typeof normalizeStepEdit>[0]) =>
      (normalizeStepEdit(edit, CHAIN as never, IDS) as { readonly chain: typeof CHAIN }).chain
        .modifiers
    expect([
      chainAfter({ op: 'modifier-add', event: 'press', use: 'throttle' }),
      chainAfter({ op: 'modifier-ms', event: 'press', index: 0, text: '450' }),
      chainAfter({ op: 'modifier-remove', event: 'press', index: 1 })
    ]).toEqual([
      [{ use: 'debounce', ms: 200 }, { use: 'once' }, { use: 'throttle', ms: 300 }],
      [{ use: 'debounce', ms: 450 }, { use: 'once' }],
      [{ use: 'debounce', ms: 200 }]
    ])
  })

  it('keeps an open "more" area on its step when steps move or are removed', () => {
    /** Open areas: the first top step, a nested step, and another chain. */
    const keys = ['press:steps.0', 'press:steps.2', 'press:steps.2.then.0', 'click:steps.0']
    expect(remapStepMore(keys, 'press', ['steps'], 0, 2)).toEqual([
      'press:steps.2',
      'press:steps.1',
      'press:steps.1.then.0',
      'click:steps.0'
    ])
    expect(remapStepMore(keys, 'press', ['steps'], 2, undefined)).toEqual([
      'press:steps.0',
      'click:steps.0'
    ])
  })
})

/** Effect context editing `go` on `page`, recording written pages, with UI state `ui`. */
function effectContext(detail: unknown, ui: Readonly<Record<string, unknown>>, written: IPage[]) {
  return {
    detail,
    stores: {
      draft: new FakeStore({
        page: pageWith(),
        past: [],
        future: [],
        i18nPast: [],
        i18nFuture: [],
        selected: 'go'
      }),
      project: new FakeStore({ projectId: 'p', projects: [], state: STATE }),
      ui: new FakeStore({ ...uiInitial, ...ui })
    },
    resources: {
      'dev-server': {
        writePage: async (args: { readonly page: IPage }) => {
          written.push(args.page)
          return { ok: true }
        },
        getState: async () => ({ ...STATE, pages: [pageWith()] }),
        getNodeCode: async () => ({ code: '' }),
        runEditCommand: async () => ({
          ok: true,
          messageKey: 'orders.go.title',
          previousValues: {}
        })
      }
    }
  }
}

describe('step edit writes', () => {
  it('write the chain of the page as it is, clear the input draft and move open areas', async () => {
    /** Pages written. */
    const written: IPage[] = []
    /** Draft typed into the set step value. */
    const draft = { owner: stepOwner('go', 'press', ['steps', 0]), name: 'value', text: 'open' }
    /** Context of a value commit. */
    const ctx = effectContext(
      {
        op: 'step-arg',
        event: 'press',
        path: ['steps', 0],
        name: 'value',
        kind: 'value',
        raw: 'open',
        draft: true
      },
      { stepInputDraft: draft },
      written
    )
    await patchNode(ctx as never)
    expect(
      written.map(
        (page) =>
          (page.root.children?.[0]?.on?.press as { readonly steps: unknown[] } | undefined)
            ?.steps[0]
      )
    ).toEqual([{ set: { store: 'filters', select: 'status' }, value: 'open' }])
    expect(ctx.stores.ui.get().stepInputDraft).toEqual(uiInitial.stepInputDraft)
    /** Context of removing the first step while the dialog's "more" area is open. */
    const removing = effectContext(
      { op: 'step-remove', event: 'press', path: ['steps', 0] },
      { stepMore: ['press:steps.2'] },
      written
    )
    await patchNode(removing as never)
    expect(removing.stores.ui.get().stepMore).toEqual(['press:steps.1'])
  })

  it('mark a step text draft committed after its text is written', async () => {
    /** Draft typed into the dialog title. */
    const draft = {
      nodeId: stepOwner('go', 'press', ['steps', 2]),
      name: 'title',
      zh: '确认',
      en: 'Confirm',
      committed: false
    }
    /** Context of the text commit. */
    const ctx = effectContext(
      {
        op: 'i18n-text',
        kind: 'step',
        event: 'press',
        path: ['steps', 2],
        name: 'title',
        zh: '确认',
        en: 'Confirm',
        draft: true
      },
      { stepTextDraft: draft },
      []
    )
    await patchNode(ctx as never)
    expect(ctx.stores.ui.get().stepTextDraft).toEqual({ ...draft, committed: true })
  })
})

describe('event chains page', () => {
  it('render chains from the event chains view without studio event row parts', () => {
    /** Section holding the chains. */
    const section = findNode(EDITOR_PAGE, 'section-interactions')
    expect(findNode(EDITOR_PAGE, 'events-list')?.template).toEqual({
      rows: { derive: 'event-chains-view', select: 'chains' },
      itemKey: 'key'
    })
    /** Parts used in the section. */
    const parts = partsOf(section)
    expect([parts.has('studio:event-chain-row'), parts.has('studio:event-step-row')]).toEqual([
      false,
      false
    ])
  })

  it('make each step row a drop target of step drags that moves the dropped step', () => {
    /** Step row and its drag handle. */
    const [row, handle] = ['event-step', 'event-step-handle'].map((id) => findNode(EDITOR_PAGE, id))
    expect([row?.part, row?.props, row?.data, row?.on]).toEqual([
      'studio:drop-target',
      { accept: STEP_DRAG, testId: 'event-step' },
      { 'step-type': { $item: 'type' } },
      {
        drop: {
          steps: [
            {
              effect: 'patch-node',
              args: {
                op: 'step-drop',
                event: { $item: 'event' },
                path: { $item: 'listPath' },
                data: { $event: true },
                to: { $item: 'index' }
              }
            }
          ]
        }
      }
    ])
    expect([handle?.part, handle?.props, handle?.bind, handle?.children]).toEqual([
      'studio:drag-source',
      { dragType: STEP_DRAG, testId: 'step-drag-handle', payload: { $item: 'dragPayload' } },
      {
        disabled: { derive: 'event-chains-view', select: 'readOnly' },
        label: { derive: 'event-chains-view', select: 'dragMark' }
      },
      undefined
    ])
  })

  it('add a picked step type to its list and close the palette', () => {
    /** Palette entry of the chain's top list. */
    const entry = findNode(EDITOR_PAGE, 'chain-palette-entry')
    expect([entry?.part, entry?.data, entry?.on]).toEqual([
      'shadcn:button',
      { 'step-type': { $item: 'type' } },
      {
        press: {
          steps: [
            { set: { store: 'ui', select: 'stepPalette' }, value: null },
            {
              effect: 'patch-node',
              args: {
                op: 'step-add',
                event: { $item: 'event' },
                path: { $item: 'path' },
                type: { $item: 'type' }
              }
            }
          ]
        }
      }
    ])
  })

  it('tell the Chinese and English text inputs of a step apart by placeholder', () => {
    expect(findNode(EDITOR_PAGE, 'step-arg-text-zh')?.props?.placeholder).toEqual({
      $t: 'studio:i18nZhLabel'
    })
    expect(findNode(EDITOR_PAGE, 'step-arg-text-en')?.props?.placeholder).toEqual({
      $t: 'studio:i18nEnLabel'
    })
  })

  it('commit a step text pair as one step text write from its draft', () => {
    /** English input of a text argument. */
    const en = findNode(EDITOR_PAGE, 'step-arg-text-en')
    /** Text write the input sends. */
    const write = {
      when: { $item: 'changed' },
      effect: 'patch-node',
      args: {
        op: 'i18n-text',
        kind: 'step',
        event: { $item: 'event' },
        path: { $item: 'path' },
        name: { $item: 'name' },
        zh: { $item: 'zh' },
        en: { $item: 'en' },
        immediate: true,
        draft: true
      }
    }
    expect([en?.props, en?.on]).toEqual([
      {
        testId: { $item: 'testIdEn' },
        value: { $item: 'en' },
        placeholder: { $t: 'studio:i18nEnLabel' }
      },
      {
        change: {
          steps: [
            {
              set: { store: 'ui', select: 'stepTextDraft' },
              value: {
                nodeId: { $item: 'owner' },
                name: { $item: 'name' },
                zh: { $item: 'zh' },
                en: { $event: true },
                committed: false
              }
            }
          ]
        },
        blur: { steps: [write] },
        submit: { steps: [write] }
      }
    ])
  })

  it('commit a plain argument input on blur from its typed text', () => {
    /** Plain argument input. */
    const input = findNode(EDITOR_PAGE, 'step-arg-input')
    expect([input?.props, input?.data, input?.on?.blur]).toEqual([
      { testId: { $item: 'testId' }, type: { $item: 'inputType' }, value: { $item: 'inputText' } },
      { mono: { $item: 'mono' } },
      {
        steps: [
          {
            effect: 'patch-node',
            args: {
              op: 'step-arg',
              event: { $item: 'event' },
              path: { $item: 'path' },
              name: { $item: 'name' },
              kind: { $item: 'kind' },
              raw: { $event: true },
              draft: true
            }
          }
        ]
      }
    ])
  })
})
