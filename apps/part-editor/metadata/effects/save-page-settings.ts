/**
 * Persists page-level settings (route, title, description, guard, layout, onMount) edited in
 * `studio:page-settings-panel` via `dev-server.writePage`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IPage, IState, IWritePageResult } from '../types.ts'

/** Patch payload emitted by `StudioPageSettingsPanel`. */
type IPageSettingsPatch = {
  readonly route?: string
  readonly title?: string
  readonly description?: string
  readonly guard?: string
  readonly layout?: string
  readonly onMount?: string
}

export default defineEffect({
  run: 'savePageSettings',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Applies page metadata settings to `draft.page` and writes immediately to `dev-server`. */
export async function savePageSettings(
  ctx: IProjectEffectContext<'save-page-settings'>
): Promise<void> {
  const patch = ctx.detail as IPageSettingsPatch | undefined
  if (!patch) return
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!draft.page) return

  const next = { ...(draft.page as Record<string, unknown>) }
  if (patch.route !== undefined && patch.route.trim().length > 0) next.route = patch.route.trim()
  if (patch.title !== undefined && patch.title.trim().length > 0) next.title = patch.title.trim()
  if (patch.description !== undefined && patch.description.trim().length > 0) {
    next.head = { ...((next.head as Record<string, unknown> | undefined) ?? {}), description: patch.description.trim() }
  }
  if (patch.guard !== undefined && patch.guard.trim().length > 0) next.guard = patch.guard.trim()
  if (patch.layout !== undefined && patch.layout.trim().length > 0) next.layout = patch.layout.trim()
  if (patch.onMount !== undefined && patch.onMount.trim().length > 0) next.onMount = patch.onMount.trim()

  const prev = draft.page
  const nextPage = next as unknown as IPage
  ctx.stores.draft.update((d) => ({
    ...d,
    past: [...(d as unknown as IDraftState).past, prev],
    future: [],
    page: nextPage
  }))

  const result = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: nextPage,
    immediate: true
  })) as IWritePageResult
  if (result.coalesced) return

  ctx.stores.ui.update((u) => ({
    ...u,
    ...(result.ok ? { frameKey: Number((u as unknown as IUiState).frameKey ?? 0) + 1 } : {}),
    writeStatus: {
      phase: result.ok ? 'saved' : 'error',
      error: result.error,
      lastWriteMs: result.lastWriteMs ?? (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: (u as unknown as IUiState).writeStatus.paintMs
    }
  }))
  if (!result.ok) return

  const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
}
