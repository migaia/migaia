/**
 * Saves edited config fields for any unit kind (`store`, `derive`, `resource`, `effect`,
 * `errors`, `context`, `model`, `hook`, `layout`) via `POST /__part/edit` (`set-unit-config`),
 * falling back to `dev-server.writeStore` for stores.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IState } from '../types.ts'
import type { IUnitConfigSaveDetail } from '../types-ext.ts'

export default defineEffect({
  run: 'saveUnitConfig',
  writes: ['project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Persists a unit config edit through `/__part/edit` and refreshes scanned project state. */
export async function saveUnitConfig(ctx: IProjectEffectContext<'save-unit-config'>): Promise<void> {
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
    ctx.stores.project.update((s) => ({
      ...s,
      storeMsg: res.error ?? `failed saving ${detail.kind}:${detail.id}`
    }))
    return
  }

  const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
  ctx.stores.project.update((s) => ({
    ...s,
    state: nextState,
    storeMsg: `saved ${detail.kind}:${detail.id}`
  }))
  ctx.stores.ui.update((u) => ({ ...u, frameKey: Number(u.frameKey ?? 0) + 1 }))
}
