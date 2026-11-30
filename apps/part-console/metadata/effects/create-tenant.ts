/** Creates a new organization tenant via `org.createTenant` and switches to it. */
import { defineEffect } from '@migaia/part-host'
import {
  failAction,
  succeedAction,
  writeField,
  type IMutableStore
} from '../helpers/action-utils.ts'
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
  const locale = String(s.locale ?? 'zh')
  const tenantName = String(f.newTenantName ?? '').trim()
  if (tenantName === '') {
    failAction(ctx.stores.session, tConsole(locale, 'workspace.nameRequired'))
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
    failAction(ctx.stores.session, err)
    return
  }
  writeField(ctx.stores.forms, 'newTenantName', '')
  const createdId = res?.output?.tenant?.id
  if (createdId) {
    writeField(ctx.stores.session, 'activeTenant', createdId)
    saveLastTenant(createdId)
    succeedAction(ctx.stores.session, tConsole(locale, 'tenant.created'))
    navigateTo(`/t/${encodeURIComponent(createdId)}`)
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
