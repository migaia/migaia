/** Sends the reader to the sign-in page when a request finds the browser session gone. */
import { defineHelper } from '@migaia/part-host'
import { navigateTo } from './nav.ts'

/** Public auth endpoints whose 401 responses should stay on the auth form instead of redirecting. */
const PUBLIC_AUTH_ENDPOINTS: ReadonlySet<string> = new Set([
  '/api/cmd/auth.login',
  '/api/cmd/auth.signup',
  '/api/cmd/auth.requestPasswordReset',
  '/api/cmd/auth.resetPassword'
])

/** Auth error codes indicating an expired or missing browser session. */
const SESSION_EXPIRED_CODES: ReadonlySet<string> = new Set([
  'AUTH_REQUIRED',
  'SESSION_EXPIRED',
  'UNAUTHENTICATED',
  'UNAUTHORIZED',
  'HTTP_401'
])

/**
 * Whether refusal `errCode` of `path` means the browser session is gone (a 401 without a code reads
 * as `HTTP_401`). A 401 with another code, such as a wrong current password on the profile page,
 * refuses only that request.
 */
export function isSessionLoss(path: string, errCode: string): boolean {
  return !PUBLIC_AUTH_ENDPOINTS.has(path) && SESSION_EXPIRED_CODES.has(errCode)
}

/** Redirects protected console routes back to `/login` when the session is missing or expired. */
export function redirectOnExpiredSession(path: string, errCode: string): void {
  if (!isSessionLoss(path, errCode)) return
  if (typeof globalThis.location !== 'object') return
  const p = globalThis.location.pathname
  if (
    p === '/login' ||
    p === '/signup' ||
    p === '/forgot-reset' ||
    p.startsWith('/invite/') ||
    p.startsWith('/reset/') ||
    p === '/dev/gallery'
  ) {
    return
  }
  navigateTo('/login')
}

export default defineHelper({})
