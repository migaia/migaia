/** Creates a personal access token via `auth.createPersonalToken`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { succeedAction, type IMutableStore } from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { tConsole } from '../messages/console.ts'

type IAuthCreatePatCtx = {
  readonly stores: { readonly session: IMutableStore; readonly forms: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(args: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Submits `auth.createPersonalToken` for the active tenant. */
export async function runAuthCreatePat(ctx: IAuthCreatePatCtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(String(s.activeTenant ?? ''))}/cmd/auth.createPersonalToken`,
    payload: { name: String(f.tokenName ?? '') }
  })) as ICatalogErrorEnvelope | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    ctx.stores.session.setField('errorMessage', err)
    return
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'profile.tokenCreated'))
}

export default defineEffect({
  run: 'runAuthCreatePat',
  reads: ['session', 'forms'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'auth-action-input',
  result: 'action-result'
})
