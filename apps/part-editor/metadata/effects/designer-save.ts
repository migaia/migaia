/**
 * Names and saves the layout of the designer. Typed names are kept in the designer store; a saved
 * layout writes them to its unit title. Saving a new layout creates a unit file holding the title,
 * the declared slots and the tree without UI text; each region label then goes to the messages
 * catalog through `set-i18n-text`, which binds the region to its message.
 */
import { defineEffect, LAYOUT_PAGE_PREFIX } from '@migaia/part-host'
import {
  layoutIdFromName,
  layoutSlotsOf,
  stripLiteralLabels,
  type ILayoutDesignerAction
} from '@migaia/part-plugin-studio'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { writingStatus, writtenStatus } from '../helpers/designer-status.ts'
import { isUnsavedLayoutPage, layoutDraftPage } from '../helpers/layout-page.ts'
import type { IEditCommandHttpResult } from '../resources/dev-server.ts'
import type { IDesignerState } from '../stores/designer.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'designerSave',
  writes: ['designer', 'draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Layout names in both languages. */
type INames = { readonly zh: string; readonly en: string }

/** Layout names with each one filling in for the other when left empty. */
function filledNames(zh: string, en: string): INames {
  /** Trimmed Chinese name. */
  const z = zh.trim()
  /** Trimmed English name. */
  const e = en.trim()
  return { zh: z || e, en: e || z }
}

/** Stores the typed names; a saved layout also writes them to its unit title. */
async function storeNames(
  ctx: IProjectEffectContext<'designer-save'>,
  names: INames
): Promise<void> {
  ctx.stores.designer.update((s) => ({ ...s, nameZh: names.zh, nameEn: names.en }))
  const designer = ctx.stores.designer.get() as IDesignerState
  if (designer.layoutId === '') return
  const project = ctx.stores.project.get() as IProjectState
  ctx.stores.ui.update((u) => writingStatus(u as unknown as IUiState) as never)
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'set-unit-config',
    payload: { kind: 'layout', id: designer.layoutId, config: { title: names }, merge: true }
  })) as IEditCommandHttpResult
  ctx.stores.ui.update((u) => writtenStatus(u as unknown as IUiState, res.ok, res.error) as never)
  if (!res.ok) return
  const state = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  ctx.stores.project.update((s) => ({ ...s, state }))
}

/** Writes each label taken out of the tree to the messages catalog; returns the first error. */
async function storeLabels(
  ctx: IProjectEffectContext<'designer-save'>,
  id: string,
  labels: ReturnType<typeof stripLiteralLabels>['labels']
): Promise<string | undefined> {
  const project = ctx.stores.project.get() as IProjectState
  /** First failed label write, if any. */
  let error: string | undefined
  for (const label of labels) {
    const res = (await ctx.resources['dev-server'].runEditCommand({
      project: project.projectId,
      command: 'set-i18n-text',
      payload: {
        page: `${LAYOUT_PAGE_PREFIX}${id}`,
        nodeId: label.nodeId,
        target: { kind: 'aria', name: label.name },
        values: { zh: label.zh, en: label.en }
      }
    })) as IEditCommandHttpResult
    if (!res.ok && error === undefined) error = res.error ?? ''
  }
  return error
}

/** Shows the saved layout `id` in the designer, read back from the server. */
async function reopenSaved(
  ctx: IProjectEffectContext<'designer-save'>,
  id: string,
  names: INames
): Promise<void> {
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  const state = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  /** Saved tree as the server holds it. */
  const page = layoutDraftPage(state, id) ?? {
    id: `${LAYOUT_PAGE_PREFIX}${id}`,
    root: draft.page?.root as IState['pages'][number]['root']
  }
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

/** Saves a new layout as a unit file, then its labels, then shows it as saved. */
async function createLayout(
  ctx: IProjectEffectContext<'designer-save'>,
  names: INames
): Promise<void> {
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
  ctx.stores.ui.update((u) => writingStatus(u as unknown as IUiState) as never)
  const created = (await ctx.resources['dev-server'].createUnit({
    project: project.projectId,
    kind: 'layout',
    id,
    config: { title: names, slots: layoutSlotsOf(stripped.root), root: stripped.root }
  } as never)) as { readonly ok: boolean; readonly error?: string }
  if (!created.ok) {
    ctx.stores.ui.update(
      (u) => writtenStatus(u as unknown as IUiState, false, created.error) as never
    )
    return
  }
  /** First failed label write, if any. */
  const error = await storeLabels(ctx, id, stripped.labels)
  ctx.stores.ui.update(
    (u) => writtenStatus(u as unknown as IUiState, error === undefined, error) as never
  )
  await reopenSaved(ctx, id, names)
}

/** Effect entry point: handles the `names` and `save` designer actions. */
export async function designerSave(ctx: IProjectEffectContext<'designer-save'>): Promise<void> {
  const action = ctx.detail as ILayoutDesignerAction | undefined
  if (action === undefined || (action.type !== 'names' && action.type !== 'save')) return
  if ((ctx.stores.project.get() as IProjectState).state?.readOnly === true) return
  if (action.type === 'names') return storeNames(ctx, { zh: action.zh, en: action.en })
  /** Names written to the unit title. */
  const names = filledNames(action.zh, action.en)
  const designer = ctx.stores.designer.get() as IDesignerState
  if (designer.layoutId !== '') return storeNames(ctx, names)
  return createLayout(ctx, names)
}
