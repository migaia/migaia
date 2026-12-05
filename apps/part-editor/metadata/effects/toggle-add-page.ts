/**
 * Opens or closes the inline add-page form of the top bar. Opening fills in the first free page id
 * and its route; a read-only project never opens it.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { nextPageId, routeOf } from '../helpers/add-page-draft.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'toggleAddPage',
  reads: ['project'],
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Effect entry point: `detail` is the open state the popover asks for. */
export function toggleAddPage(ctx: IProjectEffectContext<'toggle-add-page'>): void {
  /** Opened project. */
  const project = ctx.stores.project.get() as IProjectState
  if ((ctx.detail as unknown) !== true || isProjectReadOnly(project)) {
    ctx.stores.ui.update((u) => ({
      ...u,
      addPage: { ...(u as unknown as IUiState).addPage, open: false }
    }))
    return
  }
  /** First free default page id. */
  const pageId = nextPageId((project.state?.pages ?? []).map((page) => page.id))
  ctx.stores.ui.update((u) => ({
    ...u,
    addPage: { open: true, pageId, route: routeOf(pageId), title: '', error: '' }
  }))
}
