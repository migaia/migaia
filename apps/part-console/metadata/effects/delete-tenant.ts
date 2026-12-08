/** Deletes the active organization via `org.deleteTenant` after the user typed its name. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import {
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import {
  localizeCatalogError,
  ServiceCode,
  type ICatalogErrorEnvelope
} from '../helpers/error-messages.ts'
import { navigateTo, saveLastTenant } from '../helpers/nav.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Shows the outcome of a refused delete: a wrong name on the field, anything else in the dialog. */
function showFailure(
  ui: IMutableStore,
  res: ICatalogErrorEnvelope | undefined,
  locale: string
): void {
  if (res?.error?.code === ServiceCode.inputInvalid) {
    ui.setField('tenantDeleteNameError', tConsole(locale, 'settings.deleteNameMismatch'))
    return
  }
  ui.setField('tenantDeleteError', localizeCatalogError(res, locale) ?? '')
}

/**
 * Sends the typed name, busy while the request runs. A wrong name shows on the field and other
 * failures inside the dialog, which stays open. On success the dialog closes, a toast says so, the
 * deleted organization stops being the active or remembered one, and the user goes to the picker.
 */
export async function runDeleteTenant(ctx: ICtx): Promise<void> {
  /** Session state. */
  const s = ctx.stores.session.get()
  /** UI state. */
  const ui = ctx.stores.ui.get()
  /** Locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  /** Typed organization name. */
  const name = String(ui.tenantDeleteName ?? '').trim()
  if (ui.tenantDeleting === true) return
  ctx.stores.ui.setField('tenantDeleteError', '')
  if (name === '') {
    ctx.stores.ui.setField('tenantDeleteNameError', tConsole(locale, 'settings.deleteNameRequired'))
    return
  }
  /** Tenant id from the route, else the active one. */
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  ctx.stores.ui.setField('tenantDeleting', true)
  /** Relay answer. */
  const res = (await ctx.resources.catalog
    .mutate({
      path: `/api/t/${encodeURIComponent(tenant)}/cmd/org.deleteTenant`,
      payload: { confirm: name }
    })
    .finally(() => ctx.stores.ui.setField('tenantDeleting', false))) as
    | ICatalogErrorEnvelope
    | undefined
  if (localizeCatalogError(res, locale) !== undefined) {
    showFailure(ctx.stores.ui, res, locale)
    return
  }
  ctx.stores.ui.setField('dangerConfirmOpen', false)
  ctx.stores.session.setField('activeTenant', '')
  saveLastTenant('')
  succeedAction(ctx.stores.session, tConsole(locale, 'settings.deleted'))
  navigateTo('/select-tenant', { preserveStatus: true })
}

export default defineEffect({
  run: 'runDeleteTenant',
  reads: ['session', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
