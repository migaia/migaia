/**
 * Ends the current session via `auth.logout`, clears local session state, and navigates to
 * `/login`.
 */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'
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
  const sessionStore = ctx.stores.session
  try {
    await ctx.resources.catalog.logout({})
  } catch {
    /* always clear local session even if server session already expired */
  }
  writeField(sessionStore, 'userId', '')
  writeField(sessionStore, 'email', '')
  writeField(sessionStore, 'displayName', '')
  writeField(sessionStore, 'activeTenant', '')
  writeField(sessionStore, 'activeWorkspace', '')
  writeField(sessionStore, 'activeProject', '')
  writeField(sessionStore, 'statusMessage', '')
  writeField(sessionStore, 'errorMessage', '')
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
