/** Creates a new page (`POST /__part/page`) and switches the active editor draft to it. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'createPage',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Prompts for a kebab-case page id when omitted, creates the page, and refreshes project state. */
export async function createPage(ctx: IProjectEffectContext<'create-page'>): Promise<void> {
  const detail = ctx.detail as
    | { readonly pageId?: string; readonly route?: string; readonly title?: string }
    | undefined
  const project = ctx.stores.project.get() as IProjectState
  const locale = (ctx.stores.ui.get() as IUiState).locale ?? 'en'
  const catalog = studioMessages[locale] ?? studioMessages.en
  const rawId =
    detail?.pageId?.trim() ||
    (typeof window !== 'undefined'
      ? window
          .prompt(catalog.promptNewPageId, `page-${(project.state?.pages.length ?? 0) + 1}`)
          ?.trim()
      : '') ||
    ''
  if (!rawId || !/^[a-z][a-z0-9-]*$/.test(rawId)) return
  const res = (await ctx.resources['dev-server'].createPage({
    project: project.projectId,
    id: rawId,
    route: detail?.route ?? `/${rawId}`,
    title: detail?.title ?? rawId
  } as never)) as { readonly ok: boolean; readonly id?: string; readonly error?: string }
  if (!res.ok) {
    ctx.stores.ui.update((u) => ({ ...u, writeStatus: { phase: 'error', error: res.error } }))
    return
  }
  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  const created = nextState.pages.find((p) => p.id === (res.id ?? rawId)) ?? nextState.pages[0]
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  if (created) {
    ctx.stores.draft.update((d) => ({
      ...d,
      page: created,
      selected: created.root.id,
      past: [],
      future: []
    }))
  }
  ctx.stores.ui.update((u) => ({
    ...u,
    frameKey: Number(u.frameKey ?? 0) + 1,
    writeStatus: { phase: 'saved' }
  }))
}
