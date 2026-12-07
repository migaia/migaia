/**
 * Switches the opened project's request controller through `POST /__part/edit`
 * (`set-project-config`) and reloads the scanned state; the regenerated app then reloads the
 * preview, whose resources then send their requests through the picked controller.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { HttpController } from '../helpers/http-controller.ts'
import { refusedText } from '../helpers/refused-text.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'switchHttp',
  writes: ['project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/**
 * Writes `detail.http` as the project's controller; a refused edit shows its error in the top bar,
 * next to the switch.
 */
export async function switchHttp(ctx: IProjectEffectContext<'switch-http'>): Promise<void> {
  const detail = ctx.detail as { readonly http?: string } | undefined
  const project = ctx.stores.project.get() as IProjectState
  if (!detail?.http || detail.http === (project.state?.http ?? HttpController.fetch)) return
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'set-project-config',
    payload: { config: { http: detail.http } }
  })) as { readonly ok: boolean; readonly error?: string }
  if (!res.ok) {
    /** Localized message catalog. */
    const catalog = studioMessages[normalizeUiLocale((ctx.stores.ui.get() as IUiState).locale)]
    ctx.stores.ui.update((u) => ({
      ...u,
      writeStatus: { phase: 'error', error: refusedText(catalog, catalog.errSwitchHttp, res.error) }
    }))
    return
  }
  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  ctx.stores.ui.update((u) => ({ ...u, writeStatus: { phase: 'saved' } }))
}
