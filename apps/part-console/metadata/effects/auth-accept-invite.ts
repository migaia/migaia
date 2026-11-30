/** Accepts an organization invitation token via `org.acceptInvite`. */
import { defineEffect } from '@migaia/part-host'
import {
  failAction,
  focusFieldById,
  succeedAction,
  writeField,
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
  const sessionStore = ctx.stores.session
  const s = sessionStore.get()
  const locale = String(s.locale ?? 'zh')
  const token = String(s.inviteToken ?? '').trim()
  const tokenErr = token === '' ? tConsole(locale, 'auth.errTokenRequired') : ''
  writeField(sessionStore, 'inviteTokenError', tokenErr)
  if (tokenErr !== '') {
    writeField(sessionStore, 'errorMessage', '')
    focusFieldById('invite-token')
    return
  }
  const res = (await ctx.resources.catalog.mutate({
    path: '/api/cmd/org.acceptInvite',
    payload: { token }
  })) as ICatalogErrorEnvelope | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    failAction(sessionStore, err)
    return
  }
  succeedAction(sessionStore, tConsole(locale, 'auth.inviteTitle'))
}

export default defineEffect({
  run: 'runAuthAcceptInvite',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'auth-action-input',
  result: 'action-result'
})
