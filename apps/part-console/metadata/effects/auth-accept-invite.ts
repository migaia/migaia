/**
 * Accepts an organization invitation token via `org.acceptInvite` and enters the organization
 * joined. A visitor who is not signed in keeps the token: signing in or up comes back here.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { navigateTo, saveLastTenant } from '../helpers/nav.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  failAction,
  focusFieldById,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import {
  localizeCatalogError,
  ServiceCode,
  type ICatalogErrorEnvelope
} from '../helpers/error-messages.ts'
import { tConsole } from '../messages/console.ts'

/** Service answer of `org.acceptInvite`: the organization joined, or an error. */
type IAcceptResponse = ICatalogErrorEnvelope & {
  readonly output?: { readonly tenant?: { readonly id?: string; readonly name?: string } }
}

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
  // A second submit while the first runs is dropped; the button is disabled meanwhile.
  if (s.authSubmitting === true) return
  ctx.stores.session.setField('authSubmitting', true)
  try {
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/org.acceptInvite',
      payload: { token }
    })) as IAcceptResponse | undefined
    if ((res?.error?.code ?? res?.code) === ServiceCode.authRequired) {
      // Signing in or up comes back to this invitation once.
      ctx.stores.session.setField('pendingInvite', token)
      failAction(ctx.stores.session, tConsole(locale, 'auth.inviteSignInFirst'))
      return
    }
    const err = localizeCatalogError(res, locale)
    if (err !== undefined) {
      ctx.stores.session.setField('inviteTokenError', err)
      ctx.stores.session.setField('errorMessage', '')
      focusFieldById('invite-token')
      return
    }
    /** Organization joined. */
    const tenant = String(res?.output?.tenant?.id ?? '')
    ctx.stores.session.setField('inviteToken', '')
    ctx.stores.session.setField('pendingInvite', '')
    if (tenant === '') {
      failAction(ctx.stores.session, tConsole(locale, 'common.actionFailed'))
      return
    }
    ctx.stores.session.setField('activeTenant', tenant)
    saveLastTenant(tenant)
    succeedAction(
      ctx.stores.session,
      tConsole(locale, 'auth.inviteJoined').replace(
        '{name}',
        String(res?.output?.tenant?.name ?? '')
      )
    )
    navigateTo(`/t/${encodeURIComponent(tenant)}`, { preserveStatus: true })
  } finally {
    ctx.stores.session.setField('authSubmitting', false)
  }
}

export default defineEffect({
  run: 'runAuthAcceptInvite',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'auth-action-input',
  result: 'action-result'
})
