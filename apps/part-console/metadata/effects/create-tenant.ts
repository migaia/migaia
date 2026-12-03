/** Creates a new organization tenant via `org.createTenant` and switches to it. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { succeedAction, type IMutableStore } from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { navigateTo, saveLastTenant } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: { readonly session: IMutableStore; readonly forms: IMutableStore }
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

/** Validates tenant name and submits `org.createTenant`. */
export async function runCreateTenant(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenantName = String(f.newTenantName ?? '').trim()
  if (tenantName === '') {
    ctx.stores.session.setField('errorMessage', tConsole(locale, 'workspace.nameRequired'))
    return
  }
  const res = (await ctx.resources.catalog.mutate({
    path: '/api/cmd/org.createTenant',
    payload: { name: tenantName }
  })) as
    | (ICatalogErrorEnvelope & { readonly output?: { readonly tenant?: { readonly id?: string } } })
    | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    ctx.stores.session.setField('errorMessage', err)
    return
  }
  ctx.stores.forms.setField('newTenantName', '')
  const createdId = res?.output?.tenant?.id
  if (createdId) {
    ctx.stores.session.setField('activeTenant', createdId)
    saveLastTenant(createdId)
    navigateTo(`/t/${encodeURIComponent(createdId)}`, { preserveStatus: true })
    succeedAction(ctx.stores.session, tConsole(locale, 'tenant.created'))
    return
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'tenant.created'))
}

export default defineEffect({
  run: 'runCreateTenant',
  reads: ['session', 'forms'],
  writes: ['session', 'forms'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
