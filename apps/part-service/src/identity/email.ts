import { CatalogFailure, Code } from '../failure.ts'
import { IdentityText } from '../text.ts'
import { codePoints, sha256Hex } from './crypto.ts'

/** Whitespace and control characters an email may not contain. */
const FORBIDDEN = /[\s\p{Cc}]/u

/**
 * Normalized email: trimmed, Unicode NFC, lower case. It must hold exactly one `@` with text on
 * both sides, at most 254 code points and no whitespace or control characters; otherwise
 * `COMMAND_INPUT_INVALID` with an issue on `field`.
 */
export function normalizeEmail(raw: string, field = 'email'): string {
  /** Normalized form. */
  const email = raw.trim().normalize('NFC').toLowerCase()
  /** Parts around `@`. */
  const parts = email.split('@')
  if (
    parts.length !== 2 ||
    parts[0] === '' ||
    parts[1] === '' ||
    codePoints(email) > 254 ||
    FORBIDDEN.test(email)
  )
    throw new CatalogFailure(Code.commandInputInvalid, {
      extra: { issues: [{ path: field, message: IdentityText.emailInvalid }] }
    })
  return email
}

/** Index key of a normalized email: its SHA-256, so keys never hold the address. */
export function emailKeyOf(email: string): string {
  return sha256Hex(email)
}
