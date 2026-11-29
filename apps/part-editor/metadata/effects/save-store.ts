/**
 * Updates an existing store's config (scope / persist) or creates a new store file via `dev-server`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'saveStore',
  writes: ['project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Persists a store config update or creates a new store from `project.newStoreId`. */
export async function saveStore(ctx: IProjectEffectContext<'save-store'>): Promise<void> {
  const detail = ctx.detail as { readonly id?: string; readonly config?: unknown; readonly create?: boolean } | undefined
  const project = ctx.stores.project.get() as IProjectState
  const create = detail?.create === true
  const id = (detail?.id ?? project.newStoreId).trim()
  if (!id) return
  if (create && !/^[a-z][a-z0-9-]*$/.test(id)) {
    ctx.stores.project.update((s) => ({ ...s, storeMsg: 'id must be lowercase-kebab' }))
    return
  }
  const config = create ? { scope: 'app' } : detail?.config
  const res = (await ctx.resources['dev-server'].writeStore({
    project: project.projectId,
    id,
    config: config as Readonly<Record<string, unknown>> | undefined,
    create
  })) as { readonly ok: boolean; readonly error?: string }
  if (!res.ok) {
    ctx.stores.project.update((s) => ({ ...s, storeMsg: res.error ?? 'store write failed' }))
    return
  }
  const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
  ctx.stores.project.update((s) => ({
    ...s,
    state: nextState,
    storeMsg: create ? `created stores/${id}.ts` : `saved stores/${id}.ts`,
    ...(create ? { newStoreId: '' } : {})
  }))
  ctx.stores.ui.update((u) => ({ ...u, frameKey: Number(u.frameKey ?? 0) + 1 }))
}
