import { newToken, tokenHash } from '../tokens.ts'

/** Hex SHA-256 of a secret or text; the only form secrets are stored in. */
export function sha256Hex(text: string): string {
  return tokenHash(text)
}

/** New 32-byte random secret as base64url (sessions, tickets, invite and reset tokens). */
export function randomSecret(): string {
  return newToken()
}

/** Characters of a principal id after the first letter. */
const ID_TAIL = 'abcdefghijklmnopqrstuvwxyz0123456789'

/**
 * New principal id: 20 characters, first `[a-z]`, then 19 of `[a-z0-9]`, from random bytes (about
 * 103 bits). It matches the platform id syntax and carries no email, name or sequence.
 */
export function newPrincipalId(): string {
  /** Random bytes, one per character. */
  const bytes = crypto.getRandomValues(new Uint8Array(20))
  /** Characters collected. */
  let id = String.fromCharCode(97 + ((bytes[0] as number) % 26))
  for (let index = 1; index < 20; index += 1) id += ID_TAIL[(bytes[index] as number) % 36]
  return id
}

/** Public id of a session: the first 16 hex characters of its hash (listing only, never auth). */
export function publicIdOf(hash: string): string {
  return hash.slice(0, 16)
}

/** Count of Unicode code points. */
export function codePoints(text: string): number {
  /** Counted code points. */
  let count = 0
  for (const _ of text) count += 1
  return count
}

/** The text cut to at most `max` code points. */
export function truncateCodePoints(text: string, max: number): string {
  /** Collected code points. */
  const kept: string[] = []
  for (const point of text) {
    if (kept.length >= max) break
    kept.push(point)
  }
  return kept.join('')
}
