/**
 * The inspector layer extras (motion, hooks, form, visibility, list template, end-user agent) are
 * composed in `pages/editor.json`. The layer extras view gives one section per layer with its
 * fields, read from the selected node and overlaid by the draft typed for that node. Typing keeps a
 * draft of the selected node; applying a section sends `extras-apply`, which `patch-node` turns
 * into the layer patch, keeping the parts of the layer the inspector does not edit.
 */
import { describe, expect, it } from 'vitest'
import { computeLayerExtrasView } from '../metadata/derives/layer-extras-view.ts'
import { editExtras } from '../metadata/effects/edit-extras.ts'
import { patchNode } from '../metadata/effects/patch-node.ts'
import { selectedExtrasPatch } from '../metadata/helpers/extras-apply.ts'
import { extrasPatch } from '../metadata/helpers/extras-patch.ts'
import { initial as uiInitial, type IExtrasDraft } from '../metadata/stores/ui.ts'
import type { INode, IPage, IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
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

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Project with one part. */
const STATE = {
  units: [
    { kind: 'part', id: 'shadcn:stack', path: 'x', config: { kind: 'part' } },
    {
      kind: 'context',
      id: 'cart-info',
      path: 'contexts/cart-info',
      config: { kind: 'context', title: { en: 'Cart info', zh: '购物车信息' }, fields: {} }
    }
  ]
} as unknown as IState

/** Node `list` carrying every layer the inspector edits, plus parts it does not edit. */
const LIST: INode = {
  id: 'list',
  part: 'shadcn:stack',
  motion: { preset: 'slide', duration: 250 },
  hooks: [{ use: 'poll', ms: 500 }],
  form: { model: 'order', engine: 'mini', discriminator: 'kind' },
  context: 'cart-info',
  when: { derive: 'flags', select: 'show' },
  template: {
    rows: { store: 'orders', select: 'rows' },
    itemKey: 'no',
    rowSubscribe: true,
    virtual: { itemHeight: 32 }
  },
  agent: { events: ['press', 'change'], describe: { $t: 'orders:advance' } }
} as unknown as INode

/** Page holding `node` (and a bare `other` node). */
function pageWith(node: INode = LIST): IPage {
  return {
    id: 'orders',
    root: {
      id: 'root',
      part: 'shadcn:stack',
      children: [node, { id: 'other', part: 'shadcn:stack' }]
    }
  } as unknown as IPage
}

/** Layer extras view with `selected` selected on `page`. */
function extrasView(
  options: {
    readonly selected?: string | undefined
    readonly draft?: IExtrasDraft
    readonly locale?: 'en' | 'zh'
    readonly readOnly?: boolean
    readonly page?: IPage
  } = {}
) {
  return computeLayerExtrasView({
    draft: {
      page: options.page ?? pageWith(),
      selected: 'selected' in options ? options.selected : 'list'
    },
    project: {
      projectId: 'p',
      projects: options.readOnly === true ? [{ id: 'p', readOnly: true }] : [],
      state: STATE
    } as never,
    ui: {
      locale: options.locale ?? 'en',
      extrasDraft: options.draft ?? uiInitial.extrasDraft
    }
  })
}

/** Field values of every section of `view`, keyed by field. */
function valuesOf(view: ReturnType<typeof extrasView>) {
  /** Values keyed by field. */
  const out: Record<string, unknown> = {}
  for (const section of view.sections)
    for (const field of section.fields)
      out[field.field] = field.isSwitch ? field.checked : field.value
  return out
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

/** Effect context with `selected` selected on the default page, recording written pages. */
function effectContext(
  detail: unknown,
  ui: Readonly<Record<string, unknown>>,
  written: IPage[],
  selected = 'list'
) {
  return {
    detail,
    stores: {
      draft: new FakeStore({
        page: pageWith(),
        past: [],
        future: [],
        i18nPast: [],
        i18nFuture: [],
        selected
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
        getNodeCode: async () => ({ code: '' })
      }
    }
  }
}

describe('layer extras view', () => {
  it('has no sections without a selection', () => {
    expect(extrasView({ selected: undefined })).toEqual({
      visible: false,
      readOnly: false,
      applyTitle: undefined,
      sections: []
    })
  })

  it('reads every field from the selected node, a derive binding with its prefix', () => {
    expect(valuesOf(extrasView())).toEqual({
      motionPreset: 'slide',
      motionDuration: '250',
      hookName: '',
      hookInterval: '1000',
      formModel: 'order',
      formEngine: 'mini',
      formLeavePrompt: false,
      formDiscriminator: 'kind',
      formBranches: '',
      whenStore: 'derive:flags',
      whenField: 'show',
      whenExpr: '',
      tplRowSubscribe: true,
      contextId: 'cart-info',
      agentEvents: 'press, change',
      agentDescribe: '$t:orders:advance'
    })
    expect(valuesOf(extrasView())).not.toHaveProperty('tplStore')
    expect(valuesOf(extrasView())).not.toHaveProperty('tplItemKey')
    expect(valuesOf(extrasView({ selected: 'other' }))).toMatchObject({
      motionPreset: 'none',
      motionDuration: '180',
      formEngine: 'builtin',
      tplRowSubscribe: false,
      contextId: '__none__',
      agentEvents: '',
      agentDescribe: ''
    })
  })

  it('titles one section per layer, applying all but motion through a button', () => {
    /** View in Chinese. */
    const view = extrasView({ locale: 'zh' })
    expect(view.sections.map((section) => [section.key, section.testId, section.hasApply])).toEqual(
      [
        ['motion', 'inspector-motion', false],
        ['hooks', 'inspector-hooks', true],
        ['form', 'inspector-form', true],
        ['when', 'inspector-when', true],
        ['template', 'inspector-template', true],
        ['context', 'inspector-context', true],
        ['agent', 'inspector-agent', true]
      ]
    )
    expect(view.sections.every((section) => section.title.length > 0)).toBe(true)
    expect(view.visible).toBe(true)
  })

  it('gives each field its control, choices and placeholder; motion fields apply on commit', () => {
    /** Fields keyed by field. */
    const fields = new Map(
      extrasView().sections.flatMap((section) =>
        section.fields.map((field) => [field.field, field])
      )
    )
    expect(fields.get('motionPreset')).toMatchObject({ isSelect: true, commits: true })
    expect(fields.get('motionPreset')!.choices.map((choice) => choice.value)).toEqual([
      'none',
      'fade',
      'slide',
      'scale'
    ])
    expect(fields.get('motionDuration')).toMatchObject({
      isInput: true,
      inputType: 'number',
      mono: true,
      placeholder: '180',
      commits: true
    })
    expect(fields.get('hookInterval')).toMatchObject({ placeholder: '1000', commits: false })
    expect(fields.get('contextId')!.choices).toEqual([
      { value: '__none__', label: 'None' },
      { value: 'cart-info', label: 'Cart info' }
    ])
    expect(fields.get('formEngine')!.choices.map((choice) => choice.value)).toEqual([
      'builtin',
      'rhf',
      'mini'
    ])
    expect([
      fields.get('formLeavePrompt')!.isSwitch,
      fields.get('tplRowSubscribe')!.isSwitch
    ]).toEqual([true, true])
    expect(fields.get('formModel')).toMatchObject({ isInput: true, inputType: 'text', mono: false })
  })

  it('overlays the draft of the selected node only', () => {
    /** Draft typed on `list`. */
    const draft = { nodeId: 'list', fields: { formModel: 'invoice', tplRowSubscribe: false } }
    expect(valuesOf(extrasView({ draft }))).toMatchObject({
      formModel: 'invoice',
      tplRowSubscribe: false,
      whenField: 'show'
    })
    expect(valuesOf(extrasView({ draft, selected: 'other' }))).toMatchObject({ formModel: '' })
  })

  it('locks the fields of a read-only project and says why on apply', () => {
    /** Read-only view. */
    const view = extrasView({ readOnly: true })
    expect(view.readOnly).toBe(true)
    expect(typeof view.applyTitle).toBe('string')
    expect(extrasView().applyTitle).toBeUndefined()
  })
})

describe('layer extras draft', () => {
  it('keeps typed fields of the selected node and starts over on another node', async () => {
    /** Context typing on `list`. */
    const ctx = effectContext({ field: 'formModel', value: 'invoice' }, {}, [])
    await editExtras(ctx as never)
    ctx.detail = { field: 'tplRowSubscribe', value: false }
    await editExtras(ctx as never)
    expect(ctx.stores.ui.get().extrasDraft).toEqual({
      nodeId: 'list',
      fields: { formModel: 'invoice', tplRowSubscribe: false }
    })
    /** Context typing on `other` while the draft of `list` is kept. */
    const other = effectContext(
      { field: 'whenField', value: 'open' },
      { extrasDraft: ctx.stores.ui.get().extrasDraft },
      [],
      'other'
    )
    await editExtras(other as never)
    expect(other.stores.ui.get().extrasDraft).toEqual({
      nodeId: 'other',
      fields: { whenField: 'open' }
    })
  })
})

describe('layer extras patches', () => {
  /** Fields of `list` with `overrides`. */
  function fieldsWith(overrides: Readonly<Record<string, string | boolean>> = {}) {
    return { ...valuesOf(extrasView()), ...overrides } as Readonly<Record<string, string | boolean>>
  }

  it('clear motion for none and fall back to the default duration', () => {
    expect(extrasPatch('motion', fieldsWith({ motionPreset: 'none' }), LIST)).toEqual({
      op: 'motion',
      value: undefined,
      immediate: true
    })
    expect(extrasPatch('motion', fieldsWith({ motionDuration: 'x' }), LIST)).toEqual({
      op: 'motion',
      value: { preset: 'slide', duration: 180 },
      immediate: true
    })
  })

  it('keep the other motion settings when the preset or duration changes', () => {
    /** Node whose motion also waits a delay. */
    const delayed = { ...LIST, motion: { preset: 'fade', duration: 200, delay: 50 } } as INode
    expect(
      extrasPatch(
        'motion',
        { ...fieldsWith(), motionPreset: 'fade', motionDuration: '300' },
        delayed
      ).value
    ).toEqual({
      preset: 'fade',
      duration: 300,
      delay: 50
    })
  })

  it('add one hook from its name and interval over the stored ones, none for a blank name', () => {
    expect(
      extrasPatch('hooks', fieldsWith({ hookName: ' tick ', hookInterval: '' }), LIST)
    ).toEqual({
      op: 'hooks',
      value: [
        { use: 'poll', ms: 500 },
        { use: 'tick', ms: 1000 }
      ],
      immediate: true
    })
    expect(
      extrasPatch('hooks', fieldsWith({ hookName: 'poll', hookInterval: '250' }), LIST).value
    ).toEqual([{ use: 'poll', ms: 250 }])
    expect(extrasPatch('hooks', fieldsWith(), LIST).value).toBeUndefined()
  })

  it('keep the form discriminator and write the leave prompt only while on', () => {
    expect(extrasPatch('form', fieldsWith({ formLeavePrompt: true }), LIST)).toEqual({
      op: 'form',
      value: { model: 'order', engine: 'mini', discriminator: 'kind', leavePrompt: true },
      immediate: true
    })
    expect(extrasPatch('form', fieldsWith(), LIST).value).toEqual({
      model: 'order',
      engine: 'mini',
      discriminator: 'kind'
    })
    expect(extrasPatch('form', fieldsWith({ formModel: ' ' }), LIST).value).toBeUndefined()
  })

  it('write the discriminator and its branches typed as "branch: field, field; …"', () => {
    expect(
      extrasPatch('form', fieldsWith({ formBranches: ' card: number, cvv ;paypal: email; ' }), LIST)
        .value
    ).toEqual({
      model: 'order',
      engine: 'mini',
      discriminator: 'kind',
      branches: { card: ['number', 'cvv'], paypal: ['email'] }
    })
    // A blank discriminator drops the branches too: they switch on it.
    expect(
      extrasPatch(
        'form',
        fieldsWith({ formDiscriminator: ' ', formBranches: 'card: number' }),
        LIST
      ).value
    ).toEqual({ model: 'order', engine: 'mini' })
    /** Node whose form switches between a card and a branch with no fields of its own. */
    const branched: INode = {
      ...LIST,
      form: {
        model: 'order',
        discriminator: 'kind',
        branches: { card: ['number', 'cvv'], cash: [] }
      }
    }
    expect(valuesOf(extrasView({ page: pageWith(branched) }))).toMatchObject({
      formDiscriminator: 'kind',
      formBranches: 'card: number, cvv; cash:'
    })
  })

  it('write a typed condition and clear one shown as text', () => {
    expect(
      extrasPatch('when', fieldsWith({ whenExpr: ' ui.open && $field.kind == "card" ' }), LIST)
        .value
    ).toEqual({
      $and: [{ store: 'ui', select: 'open' }, { $eq: [{ $field: 'kind' }, 'card'] }]
    })
    /** Node shown only while two store fields are on. */
    const both: INode = {
      ...LIST,
      when: {
        $and: [
          { store: 'ui', select: 'a' },
          { store: 'ui', select: 'b' }
        ]
      }
    }
    /** Fields shown for it. */
    const shown = valuesOf(extrasView({ page: pageWith(both) }))
    expect(shown).toMatchObject({ whenStore: '', whenField: '', whenExpr: 'ui.a && ui.b' })
    expect(
      extrasPatch('when', { ...(shown as Record<string, string>), whenExpr: '' } as never, both)
        .value
    ).toBeUndefined()
  })

  it('refuse to apply text that is not a condition and say so at the field', () => {
    /** Draft holding a broken condition. */
    const draft = { nodeId: 'list', fields: { whenExpr: 'ui.open &&' } }
    /** Condition field of the visibility section. */
    const field = extrasView({ draft })
      .sections.find((section) => section.key === 'when')
      ?.fields.find((entry) => entry.field === 'whenExpr')
    expect(field?.error).toBe('Not a condition. Example: ui.open && $field.kind == "card"')
    expect(
      extrasView({ draft: { nodeId: 'list', fields: { whenExpr: 'ui.open' } } })
        .sections.find((section) => section.key === 'when')
        ?.fields.find((entry) => entry.field === 'whenExpr')?.error
    ).toBe('')
    expect(
      selectedExtrasPatch(pageWith(), 'list', { ...uiInitial, extrasDraft: draft } as never, {
        op: 'extras-apply',
        section: 'when'
      })
    ).toBeUndefined()
  })

  it('bind visibility to a store or a derive, none while a part is blank', () => {
    expect(extrasPatch('when', fieldsWith(), LIST).value).toEqual({
      derive: 'flags',
      select: 'show'
    })
    expect(extrasPatch('when', fieldsWith({ whenStore: 'ui' }), LIST).value).toEqual({
      store: 'ui',
      select: 'show'
    })
    expect(extrasPatch('when', fieldsWith({ whenField: '' }), LIST).value).toBeUndefined()
  })

  it('set only the row subscription, keeping the source, item key and virtual settings', () => {
    expect(extrasPatch('template', fieldsWith({ tplRowSubscribe: false }), LIST).value).toEqual({
      rows: { store: 'orders', select: 'rows' },
      itemKey: 'no',
      rowSubscribe: false,
      virtual: { itemHeight: 32 }
    })
    expect(
      extrasPatch('template', fieldsWith({ tplStore: '', tplItemKey: 'x' }), LIST).value
    ).toMatchObject({ rows: { store: 'orders', select: 'rows' }, itemKey: 'no' })
    expect(
      extrasPatch('template', fieldsWith(), { id: 'plain', part: 'shadcn:stack' } as INode).value
    ).toBeUndefined()
  })

  it('declare agent events without repeats, a literal or `$t` description, none for no events', () => {
    expect(
      extrasPatch(
        'agent',
        fieldsWith({ agentEvents: ' press,  change press ', agentDescribe: ' Advance it ' }),
        LIST
      )
    ).toEqual({
      op: 'agent',
      value: { events: ['press', 'change'], describe: 'Advance it' },
      immediate: true
    })
    expect(extrasPatch('agent', fieldsWith(), LIST).value).toEqual({
      events: ['press', 'change'],
      describe: { $t: 'orders:advance' }
    })
    expect(extrasPatch('agent', fieldsWith({ agentDescribe: '' }), LIST).value).toEqual({
      events: ['press', 'change']
    })
    expect(extrasPatch('agent', fieldsWith({ agentEvents: ' , ' }), LIST).value).toBeUndefined()
    // A bare prefix names no message: no description, not an empty key.
    expect(extrasPatch('agent', fieldsWith({ agentDescribe: ' $t: ' }), LIST).value).toEqual({
      events: ['press', 'change']
    })
  })

  it('write and remove the agent layer through patch-node', async () => {
    /** Pages written. */
    const written: IPage[] = []
    /** Context applying the agent section with one event typed. */
    const ctx = effectContext(
      { op: 'extras-apply', section: 'agent' },
      { extrasDraft: { nodeId: 'list', fields: { agentEvents: 'press', agentDescribe: '' } } },
      written
    )
    await patchNode(ctx as never)
    /** Context clearing the events. */
    const clear = effectContext(
      { op: 'extras-apply', section: 'agent' },
      { extrasDraft: { nodeId: 'list', fields: { agentEvents: '' } } },
      written
    )
    await patchNode(clear as never)
    expect(written.map((page) => page.root.children?.[0]?.agent)).toEqual([
      { events: ['press'] },
      undefined
    ])
  })

  it('apply a section through patch-node from the draft of the selected node', async () => {
    /** Pages written. */
    const written: IPage[] = []
    /** Context applying motion after the duration was typed. */
    const ctx = effectContext(
      { op: 'extras-apply', section: 'motion' },
      { extrasDraft: { nodeId: 'list', fields: { motionDuration: '400' } } },
      written
    )
    await patchNode(ctx as never)
    expect(written.map((page) => page.root.children?.[0]?.motion)).toEqual([
      { preset: 'slide', duration: 400 }
    ])
  })

  it('share a context with the subtree, none removing it', async () => {
    expect(extrasPatch('context', fieldsWith(), LIST)).toEqual({
      op: 'context',
      value: 'cart-info',
      immediate: true
    })
    expect(
      extrasPatch('context', fieldsWith({ contextId: '__none__' }), LIST).value
    ).toBeUndefined()
    /** Pages written. */
    const written: IPage[] = []
    /** Context applying the picked context to the plain node. */
    const ctx = effectContext(
      { op: 'extras-apply', section: 'context' },
      { extrasDraft: { nodeId: 'list', fields: { contextId: '__none__' } } },
      written
    )
    await patchNode(ctx as never)
    expect(written.map((page) => page.root.children?.[0]?.context)).toEqual([undefined])
  })

  it('drop the draft of an applied section only, so the node shows what was written', async () => {
    /** Context applying the form while a visibility field is also typed. */
    const ctx = effectContext(
      { op: 'extras-apply', section: 'form' },
      { extrasDraft: { nodeId: 'list', fields: { formModel: 'invoice', whenField: 'open' } } },
      []
    )
    await patchNode(ctx as never)
    expect(ctx.stores.ui.get().extrasDraft).toEqual({
      nodeId: 'list',
      fields: { whenField: 'open' }
    })
  })
})

describe('layer extras page', () => {
  it('render sections from the layer extras view without the studio section part', () => {
    /** Inspector node of the layer extras. */
    const editor = findNode(EDITOR_PAGE, 'layer-extras-editor')
    expect(editor?.part).not.toBe('studio:layer-extras-section')
    expect(findNode(EDITOR_PAGE, 'layer-extras-sections')?.template).toEqual({
      rows: { derive: 'layer-extras-view', select: 'sections' },
      itemKey: 'key'
    })
    expect(findNode(EDITOR_PAGE, 'layer-extras-section')?.props?.testId).toEqual({
      $item: 'testId'
    })
  })
})
