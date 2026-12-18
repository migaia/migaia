/**
 * The editor tells the author how an action ended with a toast in the corner: a queued build, a
 * created page or unit, a saved unit config, and each of their refusals. A refused page creation
 * keeps its form open with the reason, and a created unit opens in the unit config editor.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeToastView } from '../metadata/derives/toast-view.ts'
import { createPage } from '../metadata/effects/create-page.ts'
import { createUnit } from '../metadata/effects/create-unit.ts'
import { publishBuild } from '../metadata/effects/publish-build.ts'
import { saveUnitConfig } from '../metadata/effects/save-unit-config.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IUiState } from '../metadata/stores/ui.ts'
import type { IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Store with the `get`/`update` surface effects use. */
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

/** English studio texts. */
const EN = studioMessages.en

/** Project state with one page. */
const STATE = {
  pages: [{ id: 'home', root: { id: 'root', part: 'shadcn:stack' } }],
  units: [],
  storeShapes: {}
} as unknown as IState

/** UI store of the editor, English. */
function uiStore(extra: Partial<IUiState> = {}) {
  return new FakeStore<IUiState>({ ...(uiInitial as IUiState), locale: 'en', ...extra })
}

/** Project store of the editor. */
function projectStore() {
  return new FakeStore<Record<string, unknown>>({
    projectId: 'acme/shop',
    projects: [{ id: 'acme/shop' }],
    state: STATE,
    storeMsg: ''
  })
}

describe('toast view', () => {
  it('shows nothing until an action reports, then its message and tone', () => {
    expect(computeToastView({ ui: { toast: uiInitial.toast } }).toasts).toEqual([])
    expect(
      computeToastView({ ui: { toast: { seq: 3, tone: 'danger', message: 'No' } } }).toasts
    ).toEqual([{ id: '3', tone: 'danger', message: 'No', durationMs: 6000 }])
    expect(
      computeToastView({ ui: { toast: { seq: 4, tone: 'ok', message: 'Yes' } } }).toasts[0]
        ?.durationMs
    ).toBe(4000)
  })
})

describe('publish toast', () => {
  it('says the build was queued', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 200 }))
    const ui = uiStore()
    await publishBuild({ stores: { ui } } as never)
    expect(ui.get().toast).toMatchObject({ seq: 1, tone: 'ok', message: EN.publishQueued })
  })

  it('says why the build was refused', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 403 }))
    const ui = uiStore()
    await publishBuild({ stores: { ui } } as never)
    expect(ui.get().toast).toMatchObject({ tone: 'danger', message: EN.publishReadOnlyError })
  })
})

describe('page creation feedback', () => {
  /** Context of a page creation answered by `answer`. */
  function context(answer: { readonly ok: boolean; readonly error?: string }) {
    return {
      stores: {
        draft: new FakeStore({ page: STATE.pages[0], past: [], future: [], selected: 'root' }),
        project: projectStore(),
        ui: uiStore({
          addPage: { open: true, pageId: 'stats', route: '', title: '', error: '' }
        } as Partial<IUiState>)
      },
      resources: {
        'dev-server': {
          createPage: async () => ({ id: 'stats', ...answer }),
          getState: async () => STATE
        }
      }
    }
  }

  it('closes the form and says the page was created', async () => {
    const ctx = context({ ok: true })
    await createPage(ctx as never)
    expect(ctx.stores.ui.get().addPage.open).toBe(false)
    expect(ctx.stores.ui.get().toast).toMatchObject({
      tone: 'ok',
      message: `${EN.toastPageCreated} stats`
    })
  })

  it('sends one request while one is running, and frees the form after it', async () => {
    const ctx = context({ ok: true })
    /** Requests the server received. */
    let calls = 0
    /** Releases the first request. */
    let release: () => void = () => undefined
    ctx.resources['dev-server'].createPage = () => {
      calls += 1
      return new Promise((resolve) => {
        release = () => resolve({ ok: true, id: 'stats' })
      })
    }
    /** First submit, held by the server. */
    const first = createPage(ctx as never)
    expect(ctx.stores.ui.get().addPage.busy).toBe(true)
    await createPage(ctx as never)
    release()
    await first
    expect([calls, ctx.stores.ui.get().addPage.busy]).toEqual([1, false])
  })

  it('keeps the form open with the reason when the server refuses', async () => {
    const ctx = context({ ok: false, error: 'page exists' })
    await createPage(ctx as never)
    expect(ctx.stores.ui.get().addPage).toMatchObject({ open: true, pageId: 'stats' })
    expect(ctx.stores.ui.get().addPage.error).toContain('page exists')
    expect(ctx.stores.ui.get().addPage.busy).toBe(false)
  })
})

describe('unit creation feedback', () => {
  /** Runs a successful creation of `kind`:`id` and returns the stores after it. */
  async function create(kind: string, id: string) {
    const ui = uiStore({ unitDraftKind: kind, unitDraftId: id } as Partial<IUiState>)
    const project = projectStore()
    await createUnit({
      stores: { ui, project },
      resources: {
        'dev-server': {
          createUnit: async () => ({ ok: true, path: `models/${id}.ts` }),
          getState: async () => STATE
        }
      }
    } as never)
    return { ui: ui.get(), project: project.get() }
  }

  it('says the unit was created and opens it in the unit config editor', async () => {
    const { ui, project } = await create('model', 'user')
    expect(ui.toast).toMatchObject({ tone: 'ok', message: `${EN.msgCreatedUnit} models/user.ts` })
    expect([ui.unitConfigKind, ui.unitConfigId]).toEqual(['model', 'user'])
    expect(project.storeMsg).toBe('')
  })

  it('leaves the unit config editor alone for a kind it does not edit', async () => {
    const { ui } = await create('part', 'badge')
    expect([ui.unitConfigKind, ui.unitConfigId]).toEqual([
      uiInitial.unitConfigKind,
      uiInitial.unitConfigId
    ])
  })
})

describe('unit config save feedback', () => {
  /** Runs a save answered by `ok` and returns the UI state after it. */
  async function save(ok: boolean) {
    const ui = uiStore()
    await saveUnitConfig({
      detail: { kind: 'model', id: 'user', config: { fields: {} } },
      stores: { ui, project: projectStore() },
      resources: {
        'dev-server': {
          runEditCommand: async () => (ok ? { ok: true } : { ok: false, error: 'locked' }),
          getState: async () => STATE
        }
      }
    } as never)
    return ui.get()
  }

  it('says the config was saved, or why it was not', async () => {
    expect((await save(true)).toast).toMatchObject({
      tone: 'ok',
      message: `${EN.msgSavedUnit} model:user`
    })
    expect((await save(false)).toast.tone).toBe('danger')
    expect((await save(true)).unitConfigMsg).toEqual({
      kind: 'model',
      id: 'user',
      text: `${EN.msgSavedUnit} model:user`
    })
  })
})

describe('toast composition', () => {
  /** Editor page JSON text. */
  const page = readComposed(new URL('../metadata/pages/editor.json', import.meta.url))

  it('disables the add-page submit button while a page is being created', () => {
    expect(page).toContain('"select": "addPageBusy"')
  })

  it('stacks the toasts in the corner and clears one when it is dismissed', () => {
    expect(page).toContain('"id": "editor-toast-stack"')
    expect(page).toContain('"derive": "toast-view"')
    expect(page).toContain('"part": "shadcn:toast"')
    expect(page).toContain('"select": "toast"')
  })
})
