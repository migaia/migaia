/**
 * Creates any `defineXXX` metadata unit (`model`, `store`, `derive`, `context`, `resource`,
 * `effect`, `hook`, `helper`, `theme`, `layout`, `errors`, `messages`, `part`) via `POST /__part/unit`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'createUnit',
  writes: ['project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Submits a new unit file creation to `POST /__part/unit`, refreshes studio state, and bumps `ui.frameKey`. */
export async function createUnit(ctx: IProjectEffectContext<'create-unit'>): Promise<void> {
  const detail = ctx.detail as { readonly kind?: string; readonly id?: string; readonly source?: string } | undefined
  const kind = detail?.kind?.trim() ?? ''
  const id = detail?.id?.trim() ?? ''
  if (!kind || !id) return
  const locale = (ctx.stores.ui.get() as IUiState).locale ?? 'en'
  const catalog = studioMessages[locale] ?? studioMessages.en
  if (!/^[a-z][a-z0-9-]*$/.test(id)) {
    ctx.stores.project.update((s) => ({ ...s, storeMsg: catalog.errIdKebab }))
    return
  }
  const project = ctx.stores.project.get() as IProjectState
  const res = (await ctx.resources['dev-server'].createUnit({
    project: project.projectId,
    kind,
    id,
    source: detail?.source?.trim() || undefined
  } as never)) as { readonly ok: boolean; readonly path?: string; readonly error?: string }
  if (!res.ok) {
    ctx.stores.project.update((s) => ({
      ...s,
      storeMsg: res.error ?? `${catalog.errCreateUnit}: ${kind}:${id}`
    }))
    return
  }
  const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
  ctx.stores.project.update((s) => ({
    ...s,
    state: nextState,
    storeMsg: `${catalog.msgCreatedUnit} ${res.path ?? `${kind}:${id}`}`
  }))
  ctx.stores.ui.update((u) => ({ ...u, frameKey: Number(u.frameKey ?? 0) + 1 }))
}
