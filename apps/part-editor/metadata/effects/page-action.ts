/**
 * Switches between project pages, creates a new page (`POST /__part/page`), or deletes a page
 * (`DELETE /__part/page/:id`), keeping `draft`, `project`, and `ui.frameKey` synchronized.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'pageAction',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Handles `switch`, `create`, and `delete` page operations in the editor top bar. */
export async function pageAction(ctx: IProjectEffectContext<'page-action'>): Promise<void> {
  const detail = ctx.detail as
    | { readonly action?: 'switch' | 'create' | 'delete'; readonly pageId?: string; readonly route?: string; readonly title?: string }
    | undefined
  if (!detail?.action) return
  const project = ctx.stores.project.get() as IProjectState

  if (detail.action === 'switch' && detail.pageId) {
    const nextPage = project.state?.pages.find((p) => p.id === detail.pageId)
    if (!nextPage) return
    ctx.stores.draft.update((d) => ({
      ...d,
      page: nextPage,
      selected: nextPage.root.id,
      past: [],
      future: []
    }))
    const codeData = (await ctx.resources['dev-server'].getNodeCode({
      project: project.projectId,
      pageId: nextPage.id,
      nodeId: nextPage.root.id
    })) as { readonly metadata?: unknown; readonly code: string }
    ctx.stores.project.update((s) => ({ ...s, codeData }))
    ctx.stores.ui.update((u) => ({ ...u, frameKey: Number(u.frameKey ?? 0) + 1 }))
    return
  }

  if (detail.action === 'create') {
    const rawId =
      detail.pageId?.trim() ||
      (typeof window !== 'undefined' ? window.prompt('New page id (lowercase-kebab):', `page-${(project.state?.pages.length ?? 0) + 1}`)?.trim() : '') ||
      ''
    if (!rawId || !/^[a-z][a-z0-9-]*$/.test(rawId)) return
    const res = (await ctx.resources['dev-server'].createPage({
      project: project.projectId,
      id: rawId,
      route: detail.route ?? `/${rawId}`,
      title: detail.title ?? rawId
    } as never)) as { readonly ok: boolean; readonly id?: string; readonly error?: string }
    if (!res.ok) {
      ctx.stores.ui.update((u) => ({ ...u, writeStatus: { phase: 'error', error: res.error } }))
      return
    }
    const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
    const created = nextState.pages.find((p) => p.id === (res.id ?? rawId)) ?? nextState.pages[0]
    ctx.stores.project.update((s) => ({ ...s, state: nextState }))
    if (created) {
      ctx.stores.draft.update((d) => ({ ...d, page: created, selected: created.root.id, past: [], future: [] }))
    }
    ctx.stores.ui.update((u) => ({
      ...u,
      frameKey: Number(u.frameKey ?? 0) + 1,
      writeStatus: { phase: 'saved' }
    }))
    return
  }

  if (detail.action === 'delete' && detail.pageId) {
    const res = (await ctx.resources['dev-server'].deletePage({
      project: project.projectId,
      id: detail.pageId
    })) as { readonly ok: boolean; readonly error?: string }
    if (!res.ok) {
      ctx.stores.ui.update((u) => ({ ...u, writeStatus: { phase: 'error', error: res.error } }))
      return
    }
    const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
    const fallback = nextState.pages[0]
    ctx.stores.project.update((s) => ({ ...s, state: nextState }))
    if (fallback) {
      ctx.stores.draft.update((d) => ({ ...d, page: fallback, selected: fallback.root.id, past: [], future: [] }))
    }
    ctx.stores.ui.update((u) => ({
      ...u,
      frameKey: Number(u.frameKey ?? 0) + 1,
      writeStatus: { phase: 'saved' }
    }))
  }
}
