/** Completes a password reset via `auth.resetPassword` and navigates back to `/login`. */
import { defineEffect } from '@migaia/part-host'
import {
  failAction,
  focusFieldById,
  writeField,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { navigateTo, saveLastTenant } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type IAuthResetCtx = {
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

/** Validates reset token & new password, submits `auth.resetPassword`, and navigates to `/login`. */
export async function runAuthReset(ctx: IAuthResetCtx): Promise<void> {
  const sessionStore = ctx.stores.session
  const s = sessionStore.get()
  const locale = String(s.locale ?? 'zh')
  const token = String(s.resetToken ?? '').trim()
  const password = String(s.resetPassword ?? '')
  const tokenErr = token === '' ? tConsole(locale, 'auth.errTokenRequired') : ''
  const passErr = password.length < 8 ? tConsole(locale, 'auth.errSignupPasswordShort') : ''
  writeField(sessionStore, 'resetTokenError', tokenErr)
  writeField(sessionStore, 'resetPasswordError', passErr)
  if (tokenErr !== '' || passErr !== '') {
    writeField(sessionStore, 'errorMessage', '')
    focusFieldById(tokenErr !== '' ? 'reset-token' : 'reset-password')
    return
  }
  const res = (await ctx.resources.catalog.mutate({
    path: '/api/cmd/auth.resetPassword',
    payload: { token, password }
  })) as ICatalogErrorEnvelope | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    failAction(sessionStore, err)
    return
  }
  writeField(sessionStore, 'errorMessage', '')
  writeField(sessionStore, 'statusMessage', '')
  saveLastTenant('')
  navigateTo('/login')
}

export default defineEffect({
  run: 'runAuthReset',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'auth-action-input',
  result: 'action-result'
})
