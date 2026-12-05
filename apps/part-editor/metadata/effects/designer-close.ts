/**
 * Closes the layout designer and shows again the page shown before it opened (the first page when
 * that page is gone). The draft history of the layout tree is dropped.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDesignerState } from '../stores/designer.ts'
import type { IProjectState } from '../stores/project.ts'

export default defineEffect({
  run: 'designerClose',
  reads: ['project'],
  writes: ['designer', 'draft'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Effect entry point: closes the designer. */
export function designerClose(ctx: IProjectEffectContext<'designer-close'>): void {
  const designer = ctx.stores.designer.get() as IDesignerState
  const project = ctx.stores.project.get() as IProjectState
  /** Pages of the project. */
  const pages = project.state?.pages ?? []
  /** Page to show again. */
  const page = pages.find((p) => p.id === designer.returnPageId) ?? pages[0]
  ctx.stores.designer.update((s) => ({
    ...s,
    open: false,
    layoutId: '',
    returnPageId: '',
    fields: {},
    removal: null
  }))
  ctx.stores.draft.update((d) => ({
    ...d,
    page,
    selected: page?.root.id,
    past: [],
    future: [],
    i18nPast: [],
    i18nFuture: []
  }))
}
