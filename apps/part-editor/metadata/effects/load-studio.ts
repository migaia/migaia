/**
 * Loads the discovered project list and initial project state on mount via `dev-server`,
 * falling back cleanly to `GET /api/session` on the console-launched ticket path (no `--dev-server`)
 * so the preview iframe resolves to the project's catalog `preview.url` and never loads `/`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import {
  detectInitialLocale,
  detectInitialThemeMode,
  loadTicketSession
} from '../helpers/boot.ts'
import { partApiUrl, setPartApiOrigin } from '../helpers/api-origin.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IProjectsResponse, IState } from '../types.ts'
import { applyThemeToDocument, resolveThemeMode } from './set-theme.ts'

export default defineEffect({
  run: 'loadStudio',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-void',
  result: 'studio-void'
})

/** Initializes theme/locale, discovered projects, active project state, selection, and Code snippet. */
export async function loadStudio(ctx: IProjectEffectContext<'load-studio'>): Promise<void> {
  const themeMode = detectInitialThemeMode()
  const resolvedTheme = resolveThemeMode(themeMode)
  applyThemeToDocument(resolvedTheme)
  const initialLocale = detectInitialLocale()
  ctx.stores.ui.update((u) => ({
    ...u,
    themeMode,
    resolvedTheme,
    locale: initialLocale
  }))

  const session = await loadTicketSession()
  if (session !== null && (session.userName || session.userEmail)) {
    ctx.stores.ui.update((u) => ({
      ...u,
      userName: session.userName,
      userEmail: session.userEmail
    }))
  }
  setPartApiOrigin(session?.mode === 'local' ? session.localDevOrigin : null)

  let listing: IProjectsResponse | undefined
  try {
    listing = (await ctx.resources['dev-server'].listProjects()) as IProjectsResponse
  } catch {
    listing = undefined
  }

  if (listing === undefined) {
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

  const projectId =
    listing.defaultProject ||
    listing.projects[0]?.id ||
    (ctx.stores.project.get() as IProjectState).projectId
  const state = (await ctx.resources['dev-server'].getState({ project: projectId })) as IState
  const firstPage =
    state.pages.find((p) => (p as { readonly route?: string }).route === '/') ??
    state.pages.find((p) => p.id === 'home' || p.id === 'index') ??
    state.pages[0]
  const rootId = firstPage?.root.children?.[0]?.id ?? firstPage?.root.id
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
    const intRes = await fetch(partApiUrl('/__part/integrations')).catch(() => undefined)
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
