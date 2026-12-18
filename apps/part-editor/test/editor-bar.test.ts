/**
 * The editor top bar is composed in `pages/editor.json`. The editor bar view gives what the bar
 * shows beyond the toolbar view: the mode and device width choices with their tooltips, the reasons
 * a control is disabled, the problems list, the sync status, the crumbs, the avatar and the inline
 * add-page form kept in the UI store. Every bar button sits in a tooltip.
 */
import { describe, expect, it } from 'vitest'
import { computeEditorBarView } from '../metadata/derives/editor-bar-view.ts'
import { createPage } from '../metadata/effects/create-page.ts'
import { editAddPage } from '../metadata/effects/edit-add-page.ts'
import { toggleAddPage } from '../metadata/effects/toggle-add-page.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import { initial as uiInitial, type IUiState } from '../metadata/stores/ui.ts'
import type { IPage, IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly template?: unknown
  readonly when?: unknown
  readonly on?: { readonly change?: { readonly steps?: unknown } }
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

/** Collects the test ids of every node below `node` into `out`. */
function collectTestIds(node: unknown, out: Set<string>): Set<string> {
  if (Array.isArray(node)) {
    for (const entry of node) collectTestIds(entry, out)
    return out
  }
  if (node === null || typeof node !== 'object') return out
  /** Test id of this node, when a plain string. */
  const testId = (node as IPageNode).props?.testId
  if (typeof testId === 'string') out.add(testId)
  for (const value of Object.values(node)) collectTestIds(value, out)
  return out
}

/** Pushes the id of every clickable node below `node` that no tooltip trigger wraps into `out`. */
function collectUntipped(node: unknown, inTip: boolean, out: string[]): string[] {
  if (Array.isArray(node)) {
    for (const entry of node) collectUntipped(entry, inTip, out)
    return out
  }
  if (node === null || typeof node !== 'object') return out
  /** This node. */
  const entry = node as IPageNode
  /** True below a tooltip trigger; a popover body is a separate layer outside the bar. */
  const tipped = inTip || entry.part === 'shadcn:tooltip-trigger'
  if (entry.part === 'shadcn:popover-content') return out
  if (
    !tipped &&
    (entry.part === 'shadcn:button' ||
      entry.part === 'shadcn:select-trigger' ||
      entry.part === 'shadcn:link-button')
  ) {
    out.push(entry.id ?? '')
  }
  for (const child of entry.children ?? []) collectUntipped(child, tipped, out)
  return out
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Opened page. */
const PAGE = { id: 'orders', root: { id: 'root', part: 'shadcn:stack' } } as unknown as IPage

/** Scanned project with two pages and two scan errors. */
const STATE = {
  units: [],
  pages: [
    { id: 'orders', root: PAGE.root },
    { id: 'page-3', root: PAGE.root }
  ],
  error: 'first broken\n\n  second broken  '
} as unknown as IState

/** Options of `barView`. */
type IBarOptions = {
  readonly ui?: Partial<IUiState>
  readonly readOnly?: boolean
  readonly past?: number
  readonly state?: IState
  readonly projects?: number
}

/** Editor bar view of the opened orders page. */
function barView(options: IBarOptions = {}) {
  /** Known projects: one per requested count. */
  const projects = Array.from({ length: options.projects ?? 1 }, (_, index) => ({
    id: index === 0 ? 'acme/shop' : `acme/p${index}`,
    project: index === 0 ? 'shop' : `p${index}`,
    title: index === 0 ? 'Shop Admin' : `P${index}`,
    readOnly: options.readOnly === true
  }))
  return computeEditorBarView({
    draft: { page: PAGE, past: Array(options.past ?? 0).fill(PAGE), future: [] },
    project: { projectId: 'acme/shop', projects, state: options.state ?? STATE } as never,
    ui: { ...uiInitial, ...options.ui }
  })
}

describe('editor bar view', () => {
  it('gives the current mode, grid and device width with the select options', () => {
    /** View in select mode, free placement, at the phone width. */
    const view = barView({ ui: { selectMode: true, showGrid: false, deviceWidth: 'mobile' } })
    /** English catalog. */
    const en = studioMessages.en
    expect([view.modeValue, view.gridOn, view.widthValue]).toEqual(['select', false, 'mobile'])
    expect(view.modeOptions).toEqual([
      { id: 'select', label: `${en.selectMode} (V)` },
      { id: 'drag', label: `${en.dragMode} (H)` }
    ])
    expect(view.widthOptions).toEqual([
      { id: 'desktop', label: en.deviceDesktop },
      { id: 'tablet', label: en.deviceTablet },
      { id: 'mobile', label: en.deviceMobile }
    ])
    expect([view.widthTipName, view.widthTipDescription]).toEqual([
      en.deviceMobile,
      en.deviceMobileDesc
    ])
    expect(barView({ ui: { selectMode: false } }).modeTipDescription).toBe(en.dragModeDesc)
  })

  it('names the options in the UI language', () => {
    /** Chinese view. */
    const view = barView({ ui: { locale: 'zh' } })
    expect(view.modeOptions[0]!.label).toBe(`${studioMessages.zh.selectMode} (V)`)
    expect(view.widthTipName).toBe(studioMessages.zh.deviceDesktop)
  })

  it('explains why undo, redo, publish and add page are disabled', () => {
    /** Writable view with one undo step. */
    const open = barView({ past: 1 })
    expect([open.undoReason, open.hasUndoReason]).toEqual(['', false])
    expect([open.redoReason, open.hasRedoReason]).toEqual([studioMessages.en.redoEmpty, true])
    expect([open.hasPublishReason, open.hasAddPageReason]).toEqual([false, false])
    /** Read-only view. */
    const locked = barView({ readOnly: true })
    expect([locked.publishReason, locked.addPageReason]).toEqual([
      studioMessages.en.publishReadOnlyReason,
      studioMessages.en.addPageReadOnlyReason
    ])
    expect([locked.readOnly, locked.hasPublishReason]).toEqual([true, true])
    expect([open.undoKeys, open.redoKeys, open.reloadKeys]).toEqual(['⌘Z', '⇧⌘Z', '⌘R'])
  })

  it('lists one problem per non-empty scan error line', () => {
    /** View of the broken scan. */
    const view = barView()
    expect(view.hasProblems).toBe(true)
    expect(view.problems.map((row) => row.message)).toEqual(['first broken', 'second broken'])
    expect(view.problemCount).toBe(`2 ${studioMessages.en.problemsUnit}`)
    expect(view.syncDotClass).toContain('bg-destructive')
    expect(view.syncClass).not.toContain('ml-auto')
    /** View of a clean scan. */
    const clean = barView({ state: { ...STATE, error: '' } as IState })
    expect([clean.hasProblems, clean.problems.length]).toEqual([false, 0])
    expect(clean.syncClass).toContain('ml-auto')
  })

  it('shows the write phase, its timings and the error detail', () => {
    /** Clean scan. */
    const state = { ...STATE, error: '' } as IState
    /** View while a write is running. */
    const writing = barView({ state, ui: { writeStatus: { phase: 'writing' } } })
    expect([writing.syncPhase, writing.syncText]).toEqual([
      'writing',
      studioMessages.en.statusSaving
    ])
    expect(writing.syncDotClass).toContain('bg-amber-400')
    expect([writing.syncWriteMs, writing.syncPaintMs]).toEqual(['', ''])
    /** View after a timed save. */
    const saved = barView({
      state,
      ui: { writeStatus: { phase: 'saved', lastWriteMs: 12, paintMs: 30 } }
    })
    expect([saved.syncText, saved.syncWriteMs, saved.syncPaintMs]).toEqual([
      studioMessages.en.statusSaved,
      '12',
      '30'
    ])
    expect(saved.syncDotClass).toContain('bg-emerald-500')
    /** View after a failed write. */
    const failed = barView({ state, ui: { writeStatus: { phase: 'error', error: 'disk full' } } })
    expect([failed.syncText, failed.syncLabel]).toEqual([
      studioMessages.en.statusError,
      'disk full'
    ])
  })

  it('switches projects only with more than one and pages only with a page list', () => {
    /** View with one project. */
    const single = barView()
    expect([single.showProjectSelect, single.projectLabel]).toEqual([false, 'Shop Admin'])
    expect([single.showPage, single.showPageSelect, single.showPageLabel]).toEqual([
      true,
      true,
      false
    ])
    expect(barView({ projects: 2 }).showProjectSelect).toBe(true)
    /** View of a project with no scanned pages. */
    const bare = barView({ state: { ...STATE, pages: [] } as IState })
    expect([bare.showPageSelect, bare.showPageLabel]).toEqual([false, true])
  })

  it('offers to add the first page of a project that has none', () => {
    /** View of a project with no page open and none scanned. */
    const empty = computeEditorBarView({
      draft: { page: undefined, past: [], future: [] },
      project: {
        projectId: 'acme/shop',
        projects: [{ id: 'acme/shop', project: 'shop', title: 'Shop Admin' }],
        state: { ...STATE, pages: [] }
      } as never,
      ui: uiInitial
    })
    expect([empty.showPageBar, empty.showPage, empty.showPageLabel]).toEqual([true, false, false])
    expect(findNode(EDITOR_PAGE, 'bar-page')?.when).toEqual({
      derive: 'editor-bar-view',
      select: 'showPageBar'
    })
    expect(findNode(EDITOR_PAGE, 'bar-page-label')?.when).toEqual({
      derive: 'editor-bar-view',
      select: 'showPageLabel'
    })
    expect(findNode(EDITOR_PAGE, 'bar-page-link')?.when).toEqual({
      derive: 'editor-bar-view',
      select: 'showPage'
    })
  })

  it('puts the first letter of the user on the avatar and lists the two languages', () => {
    /** View of a signed-in user. */
    const named = barView({ ui: { userName: 'lin wei', userEmail: 'lin@example.com' } })
    expect([named.avatarInitial, named.hasIdentity, named.hasName, named.hasEmail]).toEqual([
      'L',
      true,
      true,
      true
    ])
    /** View without a user. */
    const anonymous = barView()
    expect([anonymous.avatarInitial, anonymous.hasIdentity]).toEqual(['S', false])
    expect(anonymous.localeOptions.map((option) => option.value)).toEqual(['en', 'zh'])
  })

  it('shows the add-page draft and its error', () => {
    /** View with an open draft holding an error. */
    const view = barView({
      ui: {
        addPage: { open: true, pageId: 'Bad', route: '/x', title: 'T', error: 'bad id' }
      }
    })
    expect([view.addPageOpen, view.addPageId, view.addPageRoute, view.addPageTitle]).toEqual([
      true,
      'Bad',
      '/x',
      'T'
    ])
    expect([view.addPageError, view.hasAddPageError]).toEqual(['bad id', true])
  })
})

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

/** Effect context over the orders project; `created` collects pages the server is asked to make. */
function addPageContext(
  detail: unknown,
  options: { readonly ui?: Partial<IUiState>; readonly readOnly?: boolean } = {}
) {
  /** Page creation requests sent to the server. */
  const created: unknown[] = []
  return {
    created,
    ctx: {
      detail,
      stores: {
        draft: new FakeStore({ page: PAGE, past: [], future: [], selected: 'root' }),
        project: new FakeStore({
          projectId: 'acme/shop',
          projects: [{ id: 'acme/shop', readOnly: options.readOnly === true }],
          state: STATE
        }),
        ui: new FakeStore<IUiState>({ ...uiInitial, ...options.ui })
      },
      resources: {
        'dev-server': {
          createPage: async (args: unknown) => {
            created.push(args)
            return { ok: true, id: (args as { readonly id: string }).id }
          },
          getState: async () => STATE
        }
      }
    }
  }
}

describe('add-page form', () => {
  it('opens with the first free page id and its route', () => {
    const { ctx } = addPageContext(true)
    toggleAddPage(ctx as never)
    expect(ctx.stores.ui.get().addPage).toEqual({
      open: true,
      pageId: 'page-4',
      route: '/page-4',
      title: '',
      error: ''
    })
    toggleAddPage({ ...ctx, detail: false } as never)
    expect(ctx.stores.ui.get().addPage.open).toBe(false)
  })

  it('stays closed in a read-only project', () => {
    const { ctx } = addPageContext(true, { readOnly: true })
    toggleAddPage(ctx as never)
    expect(ctx.stores.ui.get().addPage.open).toBe(false)
  })

  it('keeps the route following the id until the route is edited', () => {
    const { ctx } = addPageContext(
      { field: 'pageId', value: 'reports' },
      {
        ui: { addPage: { open: true, pageId: 'page-4', route: '/page-4', title: '', error: 'x' } }
      }
    )
    editAddPage(ctx as never)
    expect(ctx.stores.ui.get().addPage).toMatchObject({
      pageId: 'reports',
      route: '/reports',
      error: ''
    })
    editAddPage({ ...ctx, detail: { field: 'route', value: '/r' } } as never)
    editAddPage({ ...ctx, detail: { field: 'pageId', value: 'stats' } } as never)
    expect(ctx.stores.ui.get().addPage).toMatchObject({ pageId: 'stats', route: '/r' })
    editAddPage({ ...ctx, detail: { field: 'title', value: 'Stats' } } as never)
    expect(ctx.stores.ui.get().addPage.title).toBe('Stats')
  })

  it('refuses an id that is not kebab case and keeps the form open', async () => {
    const { ctx, created } = addPageContext(undefined, {
      ui: {
        locale: 'zh',
        addPage: { open: true, pageId: 'Bad Id', route: '', title: '', error: '' }
      }
    })
    await createPage(ctx as never)
    expect(created).toEqual([])
    expect(ctx.stores.ui.get().addPage).toMatchObject({
      open: true,
      error: studioMessages.zh.addPageIdHint
    })
  })

  it('creates the drafted page, adding a missing leading slash, and closes the form', async () => {
    const { ctx, created } = addPageContext(undefined, {
      ui: { addPage: { open: true, pageId: ' stats ', route: 'stats-route', title: '', error: '' } }
    })
    await createPage(ctx as never)
    expect(created).toEqual([
      { project: 'acme/shop', id: 'stats', route: '/stats-route', title: 'stats' }
    ])
    expect(ctx.stores.ui.get().addPage.open).toBe(false)
  })
})

describe('editor bar page', () => {
  it('composes the top bar without the studio part and keeps every control test id', () => {
    expect(findNode(EDITOR_PAGE, 'toolbar')?.part).not.toBe('studio:editor-bar')
    /** Test ids in the bar. */
    const ids = collectTestIds(findNode(EDITOR_PAGE, 'toolbar'), new Set())
    expect(
      [
        'editor-topbar',
        'target-switch',
        'page-switch',
        'editor-add-page-btn',
        'editor-add-page-popover',
        'add-page-id-input',
        'add-page-route-input',
        'add-page-title-input',
        'add-page-error',
        'add-page-cancel-btn',
        'add-page-submit-btn',
        'editor-readonly-badge',
        'seg-mode',
        'seg-snap',
        'seg-device-width',
        'editor-problems-btn',
        'editor-problems-popover',
        'editor-page-settings-btn',
        'editor-publish-btn',
        'editor-avatar-menu',
        'editor-avatar-popover',
        'editor-avatar-name',
        'editor-avatar-email',
        'theme-select',
        'locale-select',
        'editor-signout-btn'
      ].filter((id) => !ids.has(id))
    ).toEqual([])
  })

  it('renders the bar as the page header naming the brand, and its crumbs as navigation', () => {
    expect(findNode(EDITOR_PAGE, 'toolbar')?.props?.element).toBe('header')
    expect(findNode(EDITOR_PAGE, 'bar-crumbs')?.props?.element).toBe('nav')
    expect(findNode(EDITOR_PAGE, 'bar-brand')?.props?.text).toEqual({ $t: 'studio:brand' })
  })

  it('picks the mode and device width from selects and grid snapping from a switch', () => {
    expect([
      findNode(EDITOR_PAGE, 'bar-mode')?.part,
      findNode(EDITOR_PAGE, 'bar-device-width')?.part,
      findNode(EDITOR_PAGE, 'bar-snap')?.part
    ]).toEqual(['shadcn:select', 'shadcn:select', 'shadcn:switch'])
    expect(findNode(EDITOR_PAGE, 'bar-device-width-options')?.template).toEqual({
      rows: { derive: 'editor-bar-view', select: 'widthOptions' },
      itemKey: 'id'
    })
    expect(findNode(EDITOR_PAGE, 'bar-mode')?.on?.change?.steps).toEqual([
      { effect: 'set-select-mode', args: { value: { $event: true } } }
    ])
  })

  it('wraps every bar button in a tooltip', () => {
    expect(collectUntipped(findNode(EDITOR_PAGE, 'toolbar'), false, [])).toEqual([])
  })
})
