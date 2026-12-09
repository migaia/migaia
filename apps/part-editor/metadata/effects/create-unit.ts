/**
 * Creates any `defineXXX` metadata unit (`model`, `store`, `derive`, `context`, `resource`,
 * `effect`, `hook`, `helper`, `theme`, `layout`, `errors`, `messages`, `part`) via `POST
 * /__part/unit`.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { withToast } from '../helpers/editor-toast.ts'
import { refusedText } from '../helpers/refused-text.ts'
import { unitConfigTarget } from '../helpers/unit-kinds.ts'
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

/**
 * Submits the unit creator draft from the UI store to `POST /__part/unit` and refreshes studio
 * state. The draft id is cleared once the unit exists; a bad id or a refusal keeps it and shows why
 * under the form.
 */
export async function createUnit(ctx: IProjectEffectContext<'create-unit'>): Promise<void> {
  /** UI state holding the draft. */
  const draft = ctx.stores.ui.get() as IUiState
  /** Unit kind to create. */
  const kind = draft.unitDraftKind.trim()
  /** Unit id to create, without surrounding blanks. */
  const id = draft.unitDraftId.trim()
  if (!kind || !id) return
  ctx.stores.ui.update((u) => ({ ...u, unitDraftError: '' }))
  const locale = normalizeUiLocale(draft.locale)
  const catalog = studioMessages[locale]
  if (!/^[a-z][a-z0-9-]*$/.test(id)) {
    ctx.stores.ui.update((u) => ({ ...u, unitDraftError: catalog.errIdKebab }))
    return
  }
  const project = ctx.stores.project.get() as IProjectState
  const res = (await ctx.resources['dev-server'].createUnit({
    project: project.projectId,
    kind,
    id,
    source: draft.unitDraftSource.trim() || undefined
  } as never)) as { readonly ok: boolean; readonly path?: string; readonly error?: string }
  if (!res.ok) {
    ctx.stores.ui.update((u) => ({
      ...u,
      unitDraftError: refusedText(catalog, catalog.errCreateUnit, res.error ?? `${kind}:${id}`)
    }))
    return
  }
  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  ctx.stores.ui.update((u) =>
    withToast(
      { ...u, unitDraftId: '', writeStatus: { phase: 'saved' }, ...unitConfigTarget(kind, id) },
      'ok',
      `${catalog.msgCreatedUnit} ${res.path ?? `${kind}:${id}`}`
    )
  )
}
