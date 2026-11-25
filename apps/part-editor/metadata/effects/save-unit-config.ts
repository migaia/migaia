/**
 * Saves edited config fields for any unit kind (`store`, `derive`, `resource`, `effect`,
 * `errors`, `context`, `model`, `hook`, `layout`) via `POST /__part/edit` (`set-unit-config`),
 * falling back to `dev-server.writeStore` for stores.
 */
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IProjectState } from '../stores/project.ts'
import type { IState } from '../types.ts'
import type { IUnitConfigSaveDetail } from '../types-ext.ts'

export default defineEffect({
  run: 'saveUnitConfig',
  writes: ['project'],
  resources: ['dev-server']
})

/** Persists a unit config edit through `/__part/edit` and refreshes scanned project state. */
export async function saveUnitConfig(ctx: IEffectContext): Promise<void> {
  /** Selected unit kind, id, and edited config literal. */
  const detail = ctx.detail as IUnitConfigSaveDetail | undefined
  if (!detail || !detail.kind || !detail.id) return
  /** Active target project store snapshot. */
  const project = ctx.stores.project.get() as IProjectState

  /** Primary write through shared `POST /__part/edit` (`set-unit-config`). */
  let res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'set-unit-config',
    payload: { kind: detail.kind, id: detail.id, config: detail.config }
  })) as { readonly ok: boolean; readonly error?: string }

  if (!res.ok && detail.kind === 'store') {
    res = (await ctx.resources['dev-server'].writeStore({
      project: project.projectId,
      id: detail.id,
      config: detail.config,
      create: false
    })) as { readonly ok: boolean; readonly error?: string }
  }

  if (!res.ok) {
    ctx.stores.project.update((s: IProjectState) => ({
      ...s,
      storeMsg: res.error ?? `failed saving ${detail.kind}:${detail.id}`
    }))
    return
  }

  const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
  ctx.stores.project.update((s: IProjectState) => ({
    ...s,
    state: nextState,
    storeMsg: `saved ${detail.kind}:${detail.id}`
  }))
}
