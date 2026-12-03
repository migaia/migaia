/** Accepts an organization invitation token via `org.acceptInvite`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  failAction,
  focusFieldById,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { tConsole } from '../messages/console.ts'

type IAuthAcceptInviteCtx = {
  readonly stores: { readonly session: IMutableStore }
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

/** Validates invitation token and submits `org.acceptInvite`. */
export async function runAuthAcceptInvite(ctx: IAuthAcceptInviteCtx): Promise<void> {
  const s = ctx.stores.session.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const token = String(s.inviteToken ?? '').trim()
  const tokenErr = token === '' ? tConsole(locale, 'auth.errTokenRequired') : ''
  ctx.stores.session.setField('inviteTokenError', tokenErr)
  if (tokenErr !== '') {
    ctx.stores.session.setField('errorMessage', '')
    focusFieldById('invite-token')
    return
  }
  const res = (await ctx.resources.catalog.mutate({
    path: '/api/cmd/org.acceptInvite',
    payload: { token }
  })) as ICatalogErrorEnvelope | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    failAction(ctx.stores.session, err)
    return
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'auth.inviteTitle'))
}

export default defineEffect({
  run: 'runAuthAcceptInvite',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'auth-action-input',
  result: 'action-result'
})
