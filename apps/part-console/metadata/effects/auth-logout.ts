/**
 * Ends the current session via `auth.logout`, clears local session state, and navigates to
 * `/login`.
 */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo, saveLastTenant } from '../helpers/preferences.ts'

type IAuthLogoutCtx = {
  readonly stores: { readonly session: IMutableStore }
  readonly resources: {
    readonly catalog: { logout(args: Readonly<Record<string, unknown>>): Promise<unknown> }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Logs out of the catalog session and resets client session state. */
export async function runAuthLogout(ctx: IAuthLogoutCtx): Promise<void> {
  try {
    await ctx.resources.catalog.logout({})
  } catch {
    /* always clear local session even if server session already expired */
  }
  ctx.stores.session.setField('userId', '')
  ctx.stores.session.setField('email', '')
  ctx.stores.session.setField('displayName', '')
  ctx.stores.session.setField('activeTenant', '')
  ctx.stores.session.setField('activeWorkspace', '')
  ctx.stores.session.setField('activeProject', '')
  ctx.stores.session.setField('statusMessage', '')
  ctx.stores.session.setField('errorMessage', '')
  // Tokens from mailed links belong to whoever opened them, not to the next account.
  ctx.stores.session.setField('pendingInvite', '')
  ctx.stores.session.setField('inviteToken', '')
  ctx.stores.session.setField('resetToken', '')
  saveLastTenant('')
  navigateTo('/login')
}

export default defineEffect({
  run: 'runAuthLogout',
  writes: ['session'],
  resources: ['catalog'],
  input: 'auth-action-input',
  result: 'action-result'
})
