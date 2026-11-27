/**
 * Loads the discovered project list and initial project state on mount via `dev-server`,
 * falling back cleanly to `GET /api/session` on the console-launched ticket path (no `--dev-server`)
 * so the preview iframe resolves to the project's catalog `preview.url` and never loads `/`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IStudioThemeMode } from '../stores/ui.ts'
import type { IProjectsResponse, IState } from '../types.ts'
import { applyThemeToDocument, resolveThemeMode } from './set-theme.ts'

/** Storage key for persisted theme preference. */
const THEME_KEY = 'tianshu:editor-theme'

/** Storage key for persisted locale preference. */
const LOCALE_KEY = 'tianshu:editor-locale'

/** Reads persisted or browser-default locale (`zh` when browser language starts with `zh`). */
function detectInitialLocale(): 'en' | 'zh' {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCALE_KEY) : null
    if (saved === 'en' || saved === 'zh') return saved
  } catch {
    // Fall back to navigator language.
  }
  if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh')) {
    return 'zh'
  }
  return 'en'
}

/** Reads persisted theme preference (`system` by default). */
function detectInitialThemeMode(): IStudioThemeMode {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_KEY) : null
    if (saved === 'dark' || saved === 'light' || saved === 'system') return saved
  } catch {
    // Fall back to system.
  }
  return 'system'
}

/** Loads authenticated ticket-path session info from `GET /api/session` when no dev server runs. */
async function loadTicketSession(): Promise<{
  readonly projectId: string
  readonly previewUrl: string
  readonly org: string
  readonly project: string
} | null> {
  if (typeof fetch !== 'function') return null
  const res = await fetch('/api/session', { credentials: 'same-origin' }).catch(() => undefined)
  if (res === undefined || !res.ok) return null
  const body = (await res.json().catch(() => undefined)) as
    | {
        readonly editor?: {
          readonly tenant?: string
          readonly workspace?: string
          readonly project?: string
        }
        readonly previewUrl?: string | null
      }
    | undefined
  const editor = body?.editor
  if (!editor?.project) return null
  const org = editor.tenant ?? 'tenant'
  const project = editor.project
  const previewUrl = typeof body?.previewUrl === 'string' ? body.previewUrl : ''
  return { projectId: `${org}/${project}`, previewUrl, org, project }
}

export default defineEffect({
  run: 'loadStudio',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-void',
  result: 'studio-void'
})

/** Initializes theme/locale, discovered projects, active project state, selection, and Code snippet. */
export async function loadStudio(ctx: IProjectEffectContext<'load-studio'>): Promise<void> {
  /** Initial persisted or browser-detected theme mode. */
  const themeMode = detectInitialThemeMode()
  /** Resolved initial dark/light polarity. */
  const resolvedTheme = resolveThemeMode(themeMode)
  applyThemeToDocument(resolvedTheme)
  /** Initial persisted or browser-detected locale. */
  const initialLocale = detectInitialLocale()
  ctx.stores.ui.update((u) => ({
    ...u,
    themeMode,
    resolvedTheme,
    locale: initialLocale
  }))

  /** Discovered projects list from `GET /__part/projects`, or `undefined` when no dev server runs. */
  let listing: IProjectsResponse | undefined
  try {
    listing = (await ctx.resources['dev-server'].listProjects()) as IProjectsResponse
  } catch {
    listing = undefined
  }

  if (listing === undefined) {
    /** Console-launched ticket path without `--dev-server`: bind preview to catalog `preview.url`. */
    const session = await loadTicketSession()
    if (session !== null) {
      const summary = {
        id: session.projectId,
        org: session.org,
        project: session.project,
        title: session.project,
        isStudio: false,
        previewUrl: session.previewUrl
      }
      ctx.stores.project.update((s) => ({
        ...s,
        projectId: session.projectId,
        projects: [summary],
        state: {
          project: session.projectId,
          previewUrl: session.previewUrl,
          projects: [summary],
          graph: { nodes: [], edges: [] },
          pages: [],
          units: [],
          storeShapes: {}
        }
      }))
    }
    return
  }

  /** Active project id to open first. */
  const projectId =
    listing.defaultProject ||
    listing.projects[0]?.id ||
    (ctx.stores.project.get() as IProjectState).projectId
  /** Full scanned state of the opened project. */
  const state = (await ctx.resources['dev-server'].getState({ project: projectId })) as IState
  /** First page in the opened project. */
  const firstPage = state.pages[0]
  /** Default selected node: first child inside root so we never frame the entire canvas. */
  const rootId = firstPage?.root.children?.[0]?.id ?? firstPage?.root.id
  /** Default unit inspected in the Graph tab. */
  const firstUnit =
    state.graph.nodes.find((n) => n.kind === 'store') ??
    state.graph.nodes.find((n) => n.kind !== 'node')

  ctx.stores.project.update((s) => ({
    ...s,
    projectId,
    projects: state.projects ?? listing.projects,
    state
  }))
  ctx.stores.draft.update((d) => ({
    ...d,
    page: firstPage,
    past: [],
    future: [],
    selected: rootId,
    hovered: undefined
  }))
  if (firstUnit) {
    ctx.stores.ui.update((u) => ({
      ...u,
      queryKind: firstUnit.kind,
      queryId: firstUnit.id
    }))
  }
  if (firstPage && rootId) {
    const codeData = (await ctx.resources['dev-server'].getNodeCode({
      project: projectId,
      pageId: firstPage.id,
      nodeId: rootId
    })) as { readonly metadata?: unknown; readonly code: string }
    ctx.stores.project.update((s) => ({ ...s, codeData }))
  }
  if (typeof fetch === 'function') {
    const intRes = await fetch('/__part/integrations').catch(() => undefined)
    if (intRes?.ok) {
      const intBody = (await intRes.json().catch(() => ({}))) as {
        readonly items?: readonly import('../types-ext.ts').IProjectIntegrationItem[]
        readonly derivedPackageJson?: Record<string, unknown> | null
      }
      ctx.stores.project.update((s) => ({
        ...s,
        integrations: intBody.items ?? [],
        derivedPackageJson: intBody.derivedPackageJson ?? null,
        integrationsError: ''
      }))
    }
  }
}
