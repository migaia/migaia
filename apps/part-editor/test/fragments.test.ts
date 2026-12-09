/**
 * Fragments in the editor: the fragments view lists the project's fragments by localized title and
 * projects the open fragment's parameters and the root part props it can still promote; a selected
 * fragment instance shows its parameters in the Content section; the effects open the fragment
 * editor, write the parameters through `set-unit-config`, an instance text through `set-i18n-text`
 * (stored as a message the generated page can render) and any other instance value through
 * `set-prop`; a refused structure edit without a local fallback reports the error instead of
 * staying "writing".
 */
import { studioMessages } from '../metadata/messages/studio.ts'
import { describe, expect, it } from 'vitest'
import { computeFragmentsView } from '../metadata/derives/fragments-view.ts'
import { computeSelection } from '../metadata/derives/selection.ts'
import { openFragmentEditor } from '../metadata/effects/open-fragment-editor.ts'
import { setFragmentParam } from '../metadata/effects/set-fragment-param.ts'
import { setFragmentParams } from '../metadata/effects/set-fragment-params.ts'
import { selectNode } from '../metadata/effects/select-node.ts'
import { structureOp } from '../metadata/effects/structure-op.ts'
import { fragmentDraftKey } from '../metadata/helpers/fragment-param-fields.ts'
import type { IPage, IState } from '../metadata/types.ts'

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

/** Title of the fragment under test. */
const TITLE = { zh: '币种切换', en: 'Currency switch' }

/** Page holding one instance of the fragment. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'layout',
    part: 'shadcn:stack',
    children: [{ id: 'currency-toggle', fragment: 'currency-switch', props: {} }]
  }
} as unknown as IPage

/** Project state with the button part, the fragment and the page. */
const STATE = {
  graph: { nodes: [], edges: [] },
  pages: [PAGE],
  units: [
    {
      kind: 'part',
      id: 'shadcn:button',
      config: {
        props: {
          label: 'string',
          variant: { type: 'string', options: ['default', 'outline'] }
        }
      }
    }
  ],
  fragments: [
    {
      id: 'currency-switch',
      origin: 'project',
      path: 'fragments/currency-switch.json',
      definition: {
        id: 'currency-switch',
        title: TITLE,
        props: { label: 'text' },
        root: {
          id: 'currency-toggle',
          part: 'shadcn:button',
          props: { label: { $t: 'orders.toggleCurrency' } }
        }
      }
    }
  ],
  storeShapes: {}
} as unknown as IState

/** Requests the fake dev server received. */
type ICall = { readonly op: string; readonly args: Record<string, unknown> }

/** UI state the fake context starts with, plus the save-as-fragment fields the effect writes. */
type IFakeUi = {
  readonly tab: string
  readonly writeStatus: Record<string, unknown>
  readonly fragmentParamDrafts: Readonly<Record<string, string>>
  readonly locale?: string
  readonly fragmentSaveOpen?: boolean
  readonly fragmentDraft?: { readonly error?: string }
}

/** Effect context over the given detail, with a dev server answering edits with `editResult`. */
function fakeContext(
  detail: unknown,
  editResult: Record<string, unknown>,
  calls: ICall[],
  drafts: Readonly<Record<string, string>> = {}
) {
  return {
    detail,
    stores: {
      draft: new FakeStore({
        page: PAGE,
        selected: 'currency-toggle',
        selectedIds: [] as string[],
        past: [] as IPage[],
        future: [] as IPage[],
        i18nPast: [],
        i18nFuture: []
      }),
      fragment: new FakeStore<{ readonly id?: string }>({}),
      project: new FakeStore({ projectId: 'p', state: STATE }),
      ui: new FakeStore<IFakeUi>({
        tab: 'props',
        writeStatus: { phase: 'idle' } as Record<string, unknown>,
        fragmentParamDrafts: drafts
      })
    },
    resources: {
      'dev-server': {
        isWriting: async () => false,
        runEditCommand: async (args: Record<string, unknown>) => {
          calls.push({ op: 'runEditCommand', args })
          return editResult
        },
        getState: async () => {
          calls.push({ op: 'getState', args: {} })
          return STATE
        },
        getNodeCode: async () => ({ code: '' }),
        writePage: async () => ({ ok: true })
      }
    }
  }
}

describe('fragments view', () => {
  it('lists fragments by localized title and projects the open fragment', () => {
    const view = computeFragmentsView({
      project: { state: STATE },
      ui: { locale: 'zh' },
      fragment: { id: 'currency-switch' }
    })
    expect(view.fragments).toEqual([{ id: 'currency-switch', label: '币种切换', current: 'true' }])
    expect(view.open).toBe(true)
    expect(view.label).toBe('币种切换')
    expect(view.paramRows).toEqual([{ name: 'label', type: 'text', removeLabel: '移除参数 label' }])
    expect(view.candidateOptions).toEqual([{ value: 'variant', label: 'variant' }])
  })

  it('leaves plugin fragments out of the list, since the project does not own their files', () => {
    /** State that also holds a fragment a plugin ships, without a title. */
    const state = {
      ...STATE,
      fragments: [
        ...(STATE.fragments ?? []),
        {
          id: 'shadcn:top-nav',
          origin: 'plugin',
          path: 'fragments/top-nav.json',
          definition: { id: 'top-nav', root: { id: 'top-nav-bar', part: 'shadcn:stack' } }
        }
      ]
    } as unknown as IState
    const view = computeFragmentsView({
      project: { state },
      ui: { locale: 'zh' },
      fragment: {}
    })
    expect(view.fragments).toEqual([{ id: 'currency-switch', label: '币种切换', current: 'false' }])
  })

  it('shows an instance parameter in the Content section of a selected instance', () => {
    const selection = computeSelection({
      draft: { page: PAGE, selected: 'currency-toggle' },
      project: { state: STATE },
      ui: { locale: 'zh' }
    })
    expect(selection.fragmentParams).toEqual([
      { name: 'label', type: 'text', zh: '', en: '', value: '' }
    ])
    expect(selection.emptyContent).toBe(false)
  })
})

describe('fragment effects', () => {
  it('opens the fragment editor', async () => {
    const ctx = fakeContext({ fragmentId: 'currency-switch' }, { ok: true }, [])
    await openFragmentEditor(ctx as never)
    expect(ctx.stores.fragment.get()).toEqual({ id: 'currency-switch' })
    expect(ctx.stores.ui.get().tab).toBe('fragment')
  })

  it('writes the parameters with the added one through set-unit-config and refreshes the state', async () => {
    const calls: ICall[] = []
    const ctx = fakeContext({ add: 'variant' }, { ok: true }, calls)
    ctx.stores.fragment.update(() => ({ id: 'currency-switch' }))
    await setFragmentParams(ctx as never)
    expect(calls).toEqual([
      {
        op: 'runEditCommand',
        args: {
          project: 'p',
          command: 'set-unit-config',
          payload: {
            kind: 'fragment',
            id: 'currency-switch',
            config: { props: { label: 'text', variant: 'string' } },
            merge: true
          }
        }
      },
      { op: 'getState', args: {} }
    ])
  })

  it('sets an instance text parameter as a message on the instance node', async () => {
    const calls: ICall[] = []
    /** Texts of the parameter. */
    const text = { zh: '切换币种', en: 'Switch currency' }
    const ctx = fakeContext(
      { name: 'label', type: 'text', zh: '', en: '', value: '' },
      { ok: true, messageKey: 'orders.currency-toggle.label', previousValues: {} },
      calls,
      {
        [fragmentDraftKey('currency-toggle', 'label', 'zh')]: text.zh,
        [fragmentDraftKey('currency-toggle', 'label', 'en')]: text.en
      }
    )
    await setFragmentParam(ctx as never)
    expect(calls[0]).toEqual({
      op: 'runEditCommand',
      args: {
        project: 'p',
        command: 'set-i18n-text',
        payload: {
          page: 'orders',
          nodeId: 'currency-toggle',
          target: { kind: 'prop', name: 'label' },
          values: text
        }
      }
    })
    expect(calls[1]?.op).toBe('getState')
    expect(ctx.stores.draft.get().past).toEqual([PAGE])
  })

  it('sets any other instance parameter through set-prop on the instance node', async () => {
    const calls: ICall[] = []
    const ctx = fakeContext(
      { name: 'variant', type: 'string', zh: '', en: '', value: '' },
      { ok: true },
      calls,
      { [fragmentDraftKey('currency-toggle', 'variant', 'value')]: 'outline' }
    )
    await setFragmentParam(ctx as never)
    expect(calls[0]).toEqual({
      op: 'runEditCommand',
      args: {
        project: 'p',
        command: 'set-prop',
        payload: { page: 'orders', nodeId: 'currency-toggle', name: 'variant', value: 'outline' }
      }
    })
    expect(calls[1]?.op).toBe('getState')
    expect(ctx.stores.draft.get().past).toEqual([PAGE])
    expect(ctx.stores.ui.get().fragmentParamDrafts).toEqual({})
  })

  it('keeps the typed value as a draft when the write is refused', async () => {
    /** Typed value of the parameter. */
    const drafts = { [fragmentDraftKey('currency-toggle', 'variant', 'value')]: 'outline' }
    const ctx = fakeContext(
      { name: 'variant', type: 'string', zh: '', en: '', value: '' },
      { ok: false, error: 'refused' },
      [],
      drafts
    )
    await setFragmentParam(ctx as never)
    expect(ctx.stores.ui.get().fragmentParamDrafts).toEqual(drafts)
  })

  it('reports a refused save as fragment instead of staying in the writing phase', async () => {
    const ctx = fakeContext(
      { op: 'save-fragment', fragmentId: 'currency-switch', title: TITLE },
      {
        ok: false,
        code: 'EDIT_INVALID_COMMAND',
        error: 'fragment "currency-switch" already exists'
      },
      []
    )
    ctx.stores.ui.update((u) => ({ ...u, fragmentSaveOpen: true }))
    await structureOp(ctx as never)
    expect(ctx.stores.ui.get().writeStatus).toMatchObject({
      phase: 'error',
      error: 'fragment "currency-switch" already exists'
    })
    expect(ctx.stores.ui.get().fragmentSaveOpen).toBe(true)
    expect(ctx.stores.ui.get().fragmentDraft?.error).toBe(
      'fragment "currency-switch" already exists'
    )
  })

  it('says the fragment was not saved when the refusal carries no reason', async () => {
    const ctx = fakeContext(
      { op: 'save-fragment', fragmentId: 'currency-switch', title: TITLE },
      { ok: false },
      []
    )
    ctx.stores.ui.update((u) => ({ ...u, fragmentSaveOpen: true, locale: 'en' }))
    await structureOp(ctx as never)
    expect(ctx.stores.ui.get().fragmentDraft?.error).toBe(studioMessages.en.fragmentSaveFailed)
  })
})

describe('leaving the fragment editor', () => {
  it('shows the inspector again when a node is selected', async () => {
    const ctx = fakeContext('currency-toggle', { ok: true }, [])
    ctx.stores.ui.update((u) => ({ ...u, tab: 'fragment' }))
    await selectNode(ctx as never)
    expect(ctx.stores.ui.get().tab).toBe('inspect')
  })

  it('keeps a bar tab such as data when a node is selected', async () => {
    const ctx = fakeContext('currency-toggle', { ok: true }, [])
    ctx.stores.ui.update((u) => ({ ...u, tab: 'data' }))
    await selectNode(ctx as never)
    expect(ctx.stores.ui.get().tab).toBe('data')
  })
})

describe('saving several siblings as a fragment', () => {
  it('drops the extracted siblings from the multi-selection', async () => {
    const ctx = fakeContext(
      { op: 'save-fragment', fragmentId: 'order-actions', title: TITLE },
      { ok: true, affectedIds: ['currency-toggle'] },
      []
    )
    ctx.stores.draft.update((d) => ({ ...d, selectedIds: ['currency-toggle', 'gone-sibling'] }))
    ctx.stores.ui.update((u) => ({ ...u, fragmentSaveOpen: true }))
    await structureOp(ctx as never)
    expect(ctx.stores.ui.get().fragmentSaveOpen).toBe(false)
    expect(ctx.stores.draft.get().selected).toBe('currency-toggle')
    expect(ctx.stores.draft.get().selectedIds).toEqual([])
  })
})
