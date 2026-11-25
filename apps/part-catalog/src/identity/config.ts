import type { IMailer } from './types.ts'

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

/** Default lifetimes and limits identity uses; fixed by the program, not configurable. */
export const IdentityTime = {
  minute: 60 * 1000,
  hour: 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000,
  consoleSessionMs: 7 * 24 * 60 * 60 * 1000,
  consoleSlideMs: 60 * 60 * 1000,
  editorSessionMs: 8 * 60 * 60 * 1000,
  editorSlideMs: 5 * 60 * 1000,
  ticketMs: 60 * 1000,
  lockWindowMs: 15 * 60 * 1000,
  lockAfter: 5,
  resetRepeatMs: 60 * 1000,
  inviteKeepMs: 30 * 24 * 60 * 60 * 1000,
  defaultInviteTtlMs: 7 * 24 * 60 * 60 * 1000,
  defaultResetTtlMs: 30 * 60 * 1000,
  maxInviteTtlMs: 30 * 24 * 60 * 60 * 1000,
  maxResetTtlMs: 24 * 60 * 60 * 1000,
  patLastUsedMs: 60 * 60 * 1000,
  sweepMs: 60 * 60 * 1000
} as const

/** Unit multipliers of `<integer>s|m|h|d`. */
const UNIT_MS: Readonly<Record<string, number>> = { s: 1000, m: 60000, h: 3600000, d: 86400000 }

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
