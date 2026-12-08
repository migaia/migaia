/**
 * Completes a password reset via `auth.resetPassword`. The service signs the user in with a new
 * session, so the effect enters the console like a login does.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { failAction, focusFieldById, type IMutableStore } from '../helpers/action-utils.ts'
import { enterSignedIn } from '../helpers/auth-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/** Service answer of `auth.resetPassword`: the signed-in user, or an error. */
type IResetResponse = ICatalogErrorEnvelope & {
  readonly output?: {
    readonly user?: { readonly id?: string; readonly displayName?: string; readonly email?: string }
  }
}

/** Service code of a reset link that is unknown, used or expired. */
const RESET_LINK_INVALID = 'RESET_LINK_INVALID'

type IAuthResetCtx = {
  readonly stores: { readonly session: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(args: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
      me(args: Readonly<Record<string, unknown>>): Promise<unknown>
    }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Validates reset token & new password, submits `auth.resetPassword`, then enters the console. */
export async function runAuthReset(ctx: IAuthResetCtx): Promise<void> {
  const s = ctx.stores.session.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const token = String(s.resetToken ?? '').trim()
  const password = String(s.resetPassword ?? '')
  const tokenErr = token === '' ? tConsole(locale, 'auth.errTokenRequired') : ''
  const passErr = password.length < 8 ? tConsole(locale, 'auth.errSignupPasswordShort') : ''
  ctx.stores.session.setField('resetTokenError', tokenErr)
  ctx.stores.session.setField('resetPasswordError', passErr)
  if (tokenErr !== '' || passErr !== '') {
    ctx.stores.session.setField('errorMessage', '')
    focusFieldById(tokenErr !== '' ? 'forgot-token' : 'forgot-new-password')
    return
  }
  // A second submit while the first runs is dropped; the button is disabled meanwhile.
  if (s.authSubmitting === true) return
  ctx.stores.session.setField('authSubmitting', true)
  try {
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.resetPassword',
      payload: { token, password }
    })) as IResetResponse | undefined
    const err = localizeCatalogError(res, locale)
    if (err !== undefined) {
      // A rejected token is the link's fault: show it on the token field the user can fix.
      if ((res?.error?.code ?? res?.code) === RESET_LINK_INVALID) {
        ctx.stores.session.setField('resetTokenError', err)
        ctx.stores.session.setField('errorMessage', '')
        focusFieldById('forgot-token')
      } else failAction(ctx.stores.session, err)
      return
    }
    /** User the reset signed in. */
    const user = res?.output?.user
    if (user?.id === undefined || user.id === '') {
      failAction(ctx.stores.session, tConsole(locale, 'common.actionFailed'))
      return
    }
    ctx.stores.session.setField('resetToken', '')
    ctx.stores.session.setField('resetPassword', '')
    await enterSignedIn(
      ctx.stores.session,
      ctx.resources.catalog,
      { id: user.id, displayName: user.displayName ?? '' },
      String(user.email ?? '')
    )
  } finally {
    ctx.stores.session.setField('authSubmitting', false)
  }
}

export default defineEffect({
  run: 'runAuthReset',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'auth-action-input',
  result: 'action-result'
})
