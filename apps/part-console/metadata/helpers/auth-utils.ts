/** Shared pure helpers for auth effects (email pattern, single-flight lock, preference hydration). */
import { defineHelper } from '@migaia/part-host'
import { writeField, type IMutableStore } from './action-utils.ts'
import { navigateTo, saveLastTenant } from './nav.ts'
import {
  applyThemeMode,
  readLocalePreference,
  readThemePreference,
  saveLocalePreference
} from './preferences.ts'

/** Simple email format matcher for client-side login/signup validation. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Shared single-flight submit lock state for login/signup effects. */
let authInFlight = false
let lastAuthSubmitAt = 0

/** Attempts to acquire the synchronous auth submit lock (returns false if duplicate/in-flight). */
export function acquireAuthLock(session: Record<string, unknown>): boolean {
  const now = Date.now()
  if (authInFlight || session.authSubmitting === true || now - lastAuthSubmitAt < 250) return false
  authInFlight = true
  lastAuthSubmitAt = now
  return true
}

/** Releases the synchronous auth submit lock. */
export function releaseAuthLock(): void {
  authInFlight = false
}

/** Restores per-user theme & locale preferences after authentication succeeds. */
export function hydrateUserPreferences(store: IMutableStore, userId: string): void {
  const userTheme = readThemePreference(userId)
  const userLocale = readLocalePreference(userId)
  applyThemeMode(userTheme)
  saveLocalePreference(userLocale, userId)
  writeField(store, 'theme', userTheme)
  writeField(store, 'locale', userLocale)
}

/**
 * Route a user goes to right after signing in: back to a pending invitation (the token kept from an
 * invitation link opened before signing in), else the organization picker when the user belongs to
 * several, else the only organization (the personal one when `tenantIds` is empty, whose id is the
 * user id passed as the last fallback by the caller).
 */
export function signedInTarget(
  session: Readonly<Record<string, unknown>>,
  tenantIds: readonly string[]
): string {
  /** Invitation opened before signing in. */
  const invite = String(session.pendingInvite ?? '').trim()
  if (invite !== '') return `/invite/${encodeURIComponent(invite)}`
  if (tenantIds.length > 1) return '/select-tenant'
  return `/t/${encodeURIComponent(tenantIds[0] ?? '')}`
}

/** Signed-in user the service returns from login, signup or password reset. */
export type ISignedInUser = { readonly id: string; readonly displayName?: string }

/** Catalog reader of the signed-in user's organizations. */
export type IMeReader = { me(args: Readonly<Record<string, unknown>>): Promise<unknown> }

/**
 * Finishes a sign-in the service already made (login, signup, password reset): records the user,
 * restores their preferences, reads their organizations and goes to `signedInTarget`. The only
 * organization becomes the active one; without any, the personal organization (id = user id).
 */
export async function enterSignedIn(
  session: IMutableStore,
  catalog: IMeReader,
  user: ISignedInUser,
  email: string
): Promise<void> {
  writeField(session, 'userId', user.id)
  writeField(session, 'email', email)
  writeField(session, 'displayName', user.displayName ?? '')
  hydrateUserPreferences(session, user.id)
  writeField(session, 'statusMessage', '')
  /** Organizations of the user. */
  const me = (await catalog.me({})) as
    | { readonly output?: { readonly tenants?: readonly { readonly id?: string }[] } }
    | undefined
  /** Ids of those organizations. */
  const tenantIds: string[] = []
  for (const t of me?.output?.tenants ?? [])
    if (typeof t?.id === 'string' && t.id !== '') tenantIds.push(t.id)
  /** Where to go. */
  const target = signedInTarget(session.get(), tenantIds.length > 0 ? tenantIds : [user.id])
  // The return to an invitation happens once; the invitation page keeps its own token.
  writeField(session, 'pendingInvite', '')
  if (target.startsWith('/t/')) {
    /** Only organization. */
    const only = tenantIds[0] ?? user.id
    writeField(session, 'activeTenant', only)
    saveLastTenant(only)
  }
  navigateTo(target)
}

export default defineHelper({})
