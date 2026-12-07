/**
 * Switches the opened project's router engine through `POST /__part/edit` (`set-project-config`)
 * and reloads the scanned state; the regenerated app then reloads the preview.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { refusedText } from '../helpers/refused-text.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'switchRouter',
  writes: ['project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/**
 * Writes `detail.router` as the project's router engine; a refused edit shows its error in the top
 * bar, next to the switch.
 */
export async function switchRouter(ctx: IProjectEffectContext<'switch-router'>): Promise<void> {
  const detail = ctx.detail as { readonly router?: string } | undefined
  const project = ctx.stores.project.get() as IProjectState
  if (!detail?.router || detail.router === project.state?.router) return
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'set-project-config',
    payload: { config: { router: detail.router } }
  })) as { readonly ok: boolean; readonly error?: string }
  if (!res.ok) {
    /** Localized message catalog. */
    const catalog = studioMessages[normalizeUiLocale((ctx.stores.ui.get() as IUiState).locale)]
    ctx.stores.ui.update((u) => ({
      ...u,
      writeStatus: {
        phase: 'error',
        error: refusedText(catalog, catalog.errSwitchRouter, res.error)
      }
    }))
    return
  }
  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  ctx.stores.ui.update((u) => ({ ...u, writeStatus: { phase: 'saved' } }))
}
