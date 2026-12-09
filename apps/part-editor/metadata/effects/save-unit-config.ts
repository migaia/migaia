/**
 * Saves edited config fields for any unit kind (`store`, `derive`, `resource`, `effect`, `errors`,
 * `context`, `model`, `hook`, `layout`) via `POST /__part/edit` (`set-unit-config`), falling back
 * to `dev-server.writeStore` for stores.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { withToast } from '../helpers/editor-toast.ts'
import { refusedText } from '../helpers/refused-text.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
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
export async function saveUnitConfig(
  ctx: IProjectEffectContext<'save-unit-config'>
): Promise<void> {
  const detail = ctx.detail as IUnitConfigSaveDetail | undefined
  if (!detail || !detail.kind || !detail.id) return
  const project = ctx.stores.project.get() as IProjectState
  const locale = normalizeUiLocale((ctx.stores.ui.get() as IUiState).locale)
  const catalog = studioMessages[locale]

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
    /** Why the config was not saved. */
    const refusal = refusedText(
      catalog,
      catalog.errSaveUnit,
      res.error ?? `${detail.kind}:${detail.id}`
    )
    ctx.stores.ui.update((u) =>
      withToast(
        { ...(u as IUiState), unitConfigMsg: { kind: detail.kind, id: detail.id, text: refusal } },
        'danger',
        refusal
      )
    )
    return
  }

  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  /** What was saved. */
  const saved = `${catalog.msgSavedUnit} ${detail.kind}:${detail.id}`
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  ctx.stores.ui.update((u) =>
    withToast(
      {
        ...(u as IUiState),
        unitConfigMsg: { kind: detail.kind, id: detail.id, text: saved },
        writeStatus: { phase: 'saved' }
      },
      'ok',
      saved
    )
  )
}
