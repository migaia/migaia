/**
 * Request form of the Data tab: `{ pick }` fills the form from an editor-written request (or clears
 * it for a new one), `{ save: true }` writes the typed request through `set-resource-request` and
 * reloads the scanned state. A refused write shows the host's error under the form.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { computeRequestFormView } from '../derives/request-form-view.ts'
import { requestFields, requestPayload } from '../helpers/resource-request.ts'
import { refusedText } from '../helpers/refused-text.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'saveResourceRequest',
  writes: ['project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Fills the form for `detail.pick`, or saves the typed request on `detail.save`. */
export async function saveResourceRequest(
  ctx: IProjectEffectContext<'save-resource-request'>
): Promise<void> {
  const detail = ctx.detail as { readonly pick?: string; readonly save?: boolean } | undefined
  /** Project store snapshot. */
  const project = ctx.stores.project.get() as IProjectState
  /** Ui store snapshot. */
  const ui = ctx.stores.ui.get() as IUiState
  if (typeof detail?.pick === 'string') {
    /** Picked request. */
    const pick = detail.pick
    ctx.stores.ui.update((u) => ({
      ...u,
      ...requestFields(project.state, pick, ui.requestResource)
    }))
    return
  }
  if (detail?.save !== true) return
  /** Typed request with its defaults resolved. */
  const view = computeRequestFormView({ project, ui })
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'set-resource-request',
    payload: requestPayload(view)
  })) as { readonly ok: boolean; readonly error?: string }
  if (!res.ok) {
    /** Localized message catalog. */
    const catalog = studioMessages[normalizeUiLocale(ui.locale)]
    ctx.stores.ui.update((u) => ({
      ...u,
      requestError: refusedText(catalog, catalog.errSaveRequest, res.error)
    }))
    return
  }
  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  ctx.stores.ui.update((u) => ({
    ...u,
    requestPick: `${view.resource}.${view.op.trim()}`,
    requestError: '',
    writeStatus: { phase: 'saved' }
  }))
}
