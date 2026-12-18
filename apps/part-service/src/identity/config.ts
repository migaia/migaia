import type { IMailer } from './types.ts'
import { SIGN_IN, Time } from '../service-rules.ts'

/** Service configuration identity reads; fixed for the life of the process. */
export type IIdentityConfig = {
  /** Registered origins of the two apps; the editor origin is optional. */
  readonly origins: { readonly console: string; readonly editor?: string }
  /** Invite link lifetime in milliseconds (default 7 days, 1 s – 30 d). */
  readonly inviteTtlMs: number
  /** Reset and email change link lifetime in milliseconds (default 30 minutes, 1 s – 24 h). */
  readonly resetTtlMs: number
  /** Development mode: the local outbox and `dev.outbox` exist only here. */
  readonly dev: boolean
  /** Mail port, absent when no mailer is configured. */
  readonly mailer: IMailer | undefined
  /** Service clock in milliseconds. */
  readonly clock: () => number
}

/** Times and counts identity uses, from the `sign-in` rules; times in milliseconds. */
export const IdentityTime = {
  consoleSessionMs: SIGN_IN.console.lasts * Time.hour,
  consoleSlideMs: SIGN_IN.console.renewAfter * Time.minute,
  editorSessionMs: SIGN_IN.editor.lasts * Time.hour,
  editorSlideMs: SIGN_IN.editor.renewAfter * Time.minute,
  ticketMs: SIGN_IN.editor.ticket * Time.second,
  lockWindowMs: SIGN_IN.lock.time * Time.minute,
  lockAfter: SIGN_IN.lock.after,
  resetRepeatMs: SIGN_IN.reset.repeatAfter * Time.second,
  inviteKeepMs: SIGN_IN.invitation.keptAfter * Time.day,
  defaultInviteTtlMs: SIGN_IN.invitation.lasts * Time.day,
  defaultResetTtlMs: SIGN_IN.reset.lasts * Time.minute,
  maxInviteTtlMs: SIGN_IN.invitation.longest * Time.day,
  maxResetTtlMs: SIGN_IN.reset.longest * Time.hour,
  patLastUsedMs: SIGN_IN.personalToken.usedEvery * Time.minute,
  sweepMs: SIGN_IN.cleanUp.every * Time.minute
} as const

/** Unit multipliers of `<integer>s|m|h|d`. */
const UNIT_MS: Readonly<Record<string, number>> = {
  s: Time.second,
  m: Time.minute,
  h: Time.hour,
  d: Time.day
}

/** Milliseconds of a `<integer>s|m|h|d` duration within `[1 s, max]`, or undefined. */
export function parseDuration(text: string, max: number): number | undefined {
  /** Parsed parts. */
  const match = /^([0-9]+)([smhd])$/.exec(text)
  if (match === null) return undefined
  /** Duration. */
  const ms = Number(match[1]) * (UNIT_MS[match[2] as string] as number)
  return ms >= 1000 && ms <= max ? ms : undefined
}

/** True for an app origin `https:` or `http://localhost` / `http://127.0.0.1` with optional port. */
export function isAppOrigin(origin: string): boolean {
  return (
    /^https:\/\/[^/]+$/.test(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:[0-9]+)?$/.test(origin)
  )
}
