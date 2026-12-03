/**
 * Saves the layout of the designer. A new layout becomes a unit file holding the title, the
 * declared slots and the tree without UI text; each region label then goes to the messages catalog
 * through `set-i18n-text`, which binds the region to its message. A saved layout only writes its
 * title.
 */
import { defineEffect, LAYOUT_PAGE_PREFIX } from '@migaia/part-host'
import { layoutIdFromName, layoutSlotsOf, stripLiteralLabels } from '@migaia/part-plugin-studio'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { isUnsavedLayoutPage, layoutDraftPage } from '../helpers/layout-page.ts'
import type { IDesignerState } from '../stores/designer.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IPage, IState } from '../types.ts'
import { markWriting, markWritten, refresh, runEdit, type IDesignerCtx } from './designer-write.ts'

export default defineEffect({
  run: 'designerSave',
  writes: ['designer', 'draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Stores typed names; a saved layout writes its unit title. */
export async function applyNames(ctx: IDesignerCtx, zh: string, en: string): Promise<void> {
  ctx.stores.designer.update((s) => ({ ...s, nameZh: zh, nameEn: en }))
  const designer = ctx.stores.designer.get() as IDesignerState
  if (designer.layoutId === '') return
  markWriting(ctx)
  const res = await runEdit(ctx, 'set-unit-config', {
    kind: 'layout',
    id: designer.layoutId,
    config: { title: { zh, en } },
    merge: true
  })
  markWritten(ctx, res.ok, res.error)
  if (res.ok) await refresh(ctx, (ctx.stores.draft.get() as IDraftState).page)
}

/** Layout names with each one filling in for the other when left empty. */
function filledNames(zh: string, en: string): { readonly zh: string; readonly en: string } {
  /** Trimmed Chinese name. */
  const z = zh.trim()
  /** Trimmed English name. */
  const e = en.trim()
  return { zh: z || e, en: e || z }
}

/**
 * Saves a new layout: the unit file holds the title, the declared slots and the tree without UI
 * text; each region label then goes to the messages catalog through `set-i18n-text`, which binds
 * the region to its message. A saved layout only writes its title.
 */
export async function saveLayout(ctx: IDesignerCtx, zh: string, en: string): Promise<void> {
  const designer = ctx.stores.designer.get() as IDesignerState
  /** Names written to the unit title. */
  const names = filledNames(zh, en)
  if (designer.layoutId !== '') {
    await applyNames(ctx, names.zh, names.en)
    return
  }
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (draft.page === undefined || !isUnsavedLayoutPage(draft.page)) return
  /** Ids of the saved layouts. */
  const taken = new Set(
    (project.state?.units ?? []).filter((u) => u.kind === 'layout').map((u) => u.id)
  )
  /** Id of the new layout. */
  const id = layoutIdFromName(names.en, taken)
  /** Tree without literal labels, and the labels taken out. */
  const stripped = stripLiteralLabels(draft.page.root as never)
  markWriting(ctx)
  const created = (await ctx.resources['dev-server'].createUnit({
    project: project.projectId,
    kind: 'layout',
    id,
    config: { title: names, slots: layoutSlotsOf(stripped.root), root: stripped.root }
  } as never)) as { readonly ok: boolean; readonly error?: string }
  if (!created.ok) {
    markWritten(ctx, false, created.error)
    return
  }
  /** First failed label write, if any. */
  let error: string | undefined
  for (const label of stripped.labels) {
    const res = await runEdit(ctx, 'set-i18n-text', {
      page: `${LAYOUT_PAGE_PREFIX}${id}`,
      nodeId: label.nodeId,
      target: { kind: 'aria', name: label.name },
      values: { zh: label.zh, en: label.en }
    })
    if (!res.ok && error === undefined) error = res.error
  }
  markWritten(ctx, error === undefined, error)
  await reopenSaved(ctx, id, names)
}

/** Shows the saved layout `id` in the designer, read back from the server. */
async function reopenSaved(
  ctx: IDesignerCtx,
  id: string,
  names: { readonly zh: string; readonly en: string }
): Promise<void> {
  /** Tree page id of the saved layout. */
  const pageId = `${LAYOUT_PAGE_PREFIX}${id}`
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  const state = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  /** Saved tree as the server holds it. */
  const page = layoutDraftPage(state, id) ?? { id: pageId, root: (draft.page as IPage).root }
  ctx.stores.designer.update((s) => ({ ...s, layoutId: id, nameZh: names.zh, nameEn: names.en }))
  ctx.stores.draft.update((d) => ({
    ...d,
    page,
    past: [],
    future: [],
    i18nPast: [],
    i18nFuture: []
  }))
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: page.id,
    nodeId: page.root.id
  })) as IProjectState['codeData']
  ctx.stores.project.update((s) => ({ ...s, state, codeData }))
}

/** Effect entry point: saves with the names in `detail`. */
export async function designerSave(ctx: IProjectEffectContext<'designer-save'>): Promise<void> {
  const detail = ctx.detail as { readonly zh?: string; readonly en?: string } | undefined
  await saveLayout(ctx, detail?.zh ?? '', detail?.en ?? '')
}
