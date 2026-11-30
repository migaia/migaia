/** Shared pure helpers for auth effects (email pattern, single-flight lock, preference hydration). */
import { defineHelper } from '@migaia/part-host'
import { writeField, type IMutableStore } from './action-utils.ts'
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

export default defineHelper({})
