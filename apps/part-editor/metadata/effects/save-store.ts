/**
 * Updates an existing store's config (scope / persist) or creates a new store file via
 * `dev-server`.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { nextStoreConfig, type IStoreConfigChange } from '../helpers/store-config.ts'
import { refusedText } from '../helpers/refused-text.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'saveStore',
  writes: ['project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/**
 * Applies a store card change (`{ id, scope }` or `{ id, persist }`) to the store config, or
 * creates a new store from `project.newStoreId`.
 */
export async function saveStore(ctx: IProjectEffectContext<'save-store'>): Promise<void> {
  const detail = ctx.detail as
    | (Partial<IStoreConfigChange> & { readonly id?: string; readonly create?: boolean })
    | undefined
  const project = ctx.stores.project.get() as IProjectState
  const locale = normalizeUiLocale((ctx.stores.ui.get() as IUiState).locale)
  const catalog = studioMessages[locale]
  const create = detail?.create === true
  const id = (detail?.id ?? project.newStoreId).trim()
  if (!id) return
  if (create && !/^[a-z][a-z0-9-]*$/.test(id)) {
    ctx.stores.project.update((s) => ({ ...s, storeMsg: catalog.errIdKebab }))
    return
  }
  /** Config to write: the default of a new store, or the card change applied to the store. */
  const config = create
    ? { scope: 'app' }
    : detail === undefined
      ? undefined
      : nextStoreConfig(project.state, id, detail as IStoreConfigChange)
  if (config === undefined) return
  const res = (await ctx.resources['dev-server'].writeStore({
    project: project.projectId,
    id,
    config: config as Readonly<Record<string, unknown>> | undefined,
    create
  })) as { readonly ok: boolean; readonly error?: string }
  if (!res.ok) {
    ctx.stores.project.update((s) => ({
      ...s,
      storeMsg: refusedText(catalog, catalog.errSaveStore, res.error)
    }))
    return
  }
  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  ctx.stores.project.update((s) => ({
    ...s,
    state: nextState,
    storeMsg: `${create ? catalog.msgCreatedStore : catalog.msgSavedStore} stores/${id}.ts`,
    ...(create ? { newStoreId: '' } : {})
  }))
  ctx.stores.ui.update((u) => ({ ...u, writeStatus: { phase: 'saved' } }))
}
