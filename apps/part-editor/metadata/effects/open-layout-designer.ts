/**
 * Opens the layout designer: for a new layout (an empty 12-column grid that stays in the draft
 * until it is saved) or for a saved one picked from the left rail list. The draft page becomes the
 * layout tree, so the node inspector edits regions like any node; the page shown before is
 * remembered for when the designer closes. A read-only project cannot open it.
 */
import { defineEffect, LAYOUT_PAGE_PREFIX } from '@migaia/part-host'
import { newLayoutRoot } from '@migaia/part-plugin-studio'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { layoutDraftPage, layoutUnit } from '../helpers/layout-page.ts'
import type { IDesignerState } from '../stores/designer.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IPage } from '../types.ts'

export default defineEffect({
  run: 'openLayoutDesigner',
  writes: ['designer', 'draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Layout names of a saved layout unit (`title: { zh, en }`), empty for a new layout. */
function layoutNames(project: IProjectState, layoutId: string): { zh: string; en: string } {
  /** Title as written in the unit. */
  const title = (
    layoutUnit(project.state, layoutId)?.config as
      | { readonly title?: { readonly zh?: unknown; readonly en?: unknown } }
      | undefined
  )?.title
  return {
    zh: typeof title?.zh === 'string' ? title.zh : '',
    en: typeof title?.en === 'string' ? title.en : ''
  }
}

/** Opens the designer on `detail.layoutId`, or on a new layout when it is absent. */
export async function openLayoutDesigner(
  ctx: IProjectEffectContext<'open-layout-designer'>
): Promise<void> {
  const project = ctx.stores.project.get() as IProjectState
  if (project.state?.readOnly === true) return
  /** Saved layout to reopen; empty for a new layout. */
  const layoutId = (ctx.detail as { readonly layoutId?: string } | undefined)?.layoutId ?? ''
  /** Layout tree to edit. */
  const page: IPage | undefined =
    layoutId === ''
      ? { id: LAYOUT_PAGE_PREFIX, root: newLayoutRoot() as unknown as IPage['root'] }
      : layoutDraftPage(project.state, layoutId)
  if (page === undefined) return
  const designer = ctx.stores.designer.get() as IDesignerState
  const draft = ctx.stores.draft.get() as IDraftState
  /** Names of the layout. */
  const names = layoutNames(project, layoutId)
  ctx.stores.designer.update(() => ({
    open: true,
    layoutId,
    nameZh: names.zh,
    nameEn: names.en,
    returnPageId: designer.open ? designer.returnPageId : (draft.page?.id ?? ''),
    fields: {},
    removal: null
  }))
  ctx.stores.draft.update((d) => ({
    ...d,
    page,
    selected: undefined,
    selectedIds: [],
    past: [],
    future: [],
    i18nPast: [],
    i18nFuture: []
  }))
  ctx.stores.ui.update((u) => ({ ...u, tab: 'inspect' }))
  if (layoutId === '') return
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: page.id,
    nodeId: page.root.id
  })) as IProjectState['codeData']
  ctx.stores.project.update((s) => ({ ...s, codeData }))
}
