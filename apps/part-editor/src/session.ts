/**
 * The `part_editor_sid` cookie: read, set (with the catalog's max age), slide and clear. The editor
 * keeps no session table; identity decides validity on every request.
 */
import { COOKIE_ATTRIBUTES, CatalogHeader, SESSION_COOKIE } from './text.ts'

/** Session id carried by a request's cookie, or undefined. Linear in the cookie header length. */
export function sessionOf(request: Request): string | undefined {
  /** Cookie header. */
  const header = request.headers.get('cookie') ?? ''
  for (const part of header.split(';')) {
    /** Name and value. */
    const [name, ...rest] = part.trim().split('=')
    if (name === SESSION_COOKIE) return rest.join('=') || undefined
  }
  return undefined
}

/** `Set-Cookie` value issuing or sliding the session. */
export function setCookie(session: string, maxAgeSeconds: string): string {
  return `${SESSION_COOKIE}=${session}; ${COOKIE_ATTRIBUTES}; Max-Age=${Number(maxAgeSeconds) | 0}`
}

/** `Set-Cookie` value clearing the session. */
export function clearCookie(): string {
  return `${SESSION_COOKIE}=; ${COOKIE_ATTRIBUTES}; Max-Age=0`
}

/** Cookie re-issue for a sliding answer (`Part-Session-Max-Age`), or no header. */
export function slideHeaders(session: string, answer: Response): Record<string, string> {
  /** New max age. */
  const maxAge = answer.headers.get(CatalogHeader.sessionMaxAge)
  return maxAge === null ? {} : { 'set-cookie': setCookie(session, maxAge) }
}
