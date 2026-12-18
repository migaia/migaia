/** Brings a deleted workspace back before its purge (`org.restoreWorkspace`). */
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
  /** `value`: id of the deleted workspace. */
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly session: IMutableStore }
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

/** Restores the workspace; a failure shows in the page banner, success toasts. */
export async function runRestoreWorkspace(ctx: ICtx): Promise<void> {
  /** Workspace id of the row. */
  const id = ctx.detail?.value
  if (!id) return
  /** Session state. */
  const s = ctx.stores.session.get()
  /** UI locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  /** Tenant id from the route, else the active one. */
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  /** Service answer. */
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(tenant)}/cmd/org.restoreWorkspace`,
    payload: { id }
  })) as ICatalogErrorEnvelope | undefined
  /** Localized failure, if any. */
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    ctx.stores.session.setField('errorMessage', err)
    return
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'workspace.restored'))
}

export default defineEffect({
  run: 'runRestoreWorkspace',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
