/** Deletes the workspace the dialog is about once its id was typed (`org.deleteWorkspace`). */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import {
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: Readonly<Record<string, unknown>>
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Checks the typed id on the field (empty, or not the workspace's id, sends nothing), then deletes,
 * busy while the request runs. A refusal shows inside the dialog, which stays open; success closes
 * it with a toast.
 */
export async function runDeleteWorkspace(ctx: ICtx): Promise<void> {
  /** Session and UI state. */
  const s = ctx.stores.session.get()
  const ui = ctx.stores.ui
  const u = ui.get()
  if (u.workspaceDeleting === true) return
  /** UI locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const workspace = String(u.workspaceDeleteId ?? '')
  /** Typed confirmation. */
  const typed = String(u.workspaceDeleteConfirm ?? '').trim()
  ui.setField('workspaceDeleteError', '')
  if (typed !== workspace) {
    ui.setField(
      'workspaceDeleteConfirmError',
      tConsole(
        locale,
        typed === '' ? 'workspace.deleteConfirmRequired' : 'workspace.deleteConfirmMismatch'
      )
    )
    return
  }
  /** Tenant id from the route, else the active one. */
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  ui.setField('workspaceDeleting', true)
  /** Service answer. */
  const res = (await ctx.resources.catalog
    .mutate({
      path: `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/cmd/org.deleteWorkspace`,
      payload: { confirm: typed }
    })
    .finally(() => ui.setField('workspaceDeleting', false))) as ICatalogErrorEnvelope | undefined
  /** Localized refusal, if any. */
  const refusal = localizeCatalogError(res, locale)
  if (refusal !== undefined) {
    ui.setField('workspaceDeleteError', refusal)
    return
  }
  ui.setField('workspaceDeleteOpen', false)
  succeedAction(ctx.stores.session, tConsole(locale, 'workspace.deleted'))
}

export default defineEffect({
  run: 'runDeleteWorkspace',
  reads: ['session', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
