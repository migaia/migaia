/** The single 404 answer of the editor server: same status, headers and bytes everywhere. */
import { NOT_FOUND_HTML } from './text.ts'

/** Bytes of the 404 page, encoded once. */
const NOT_FOUND_BYTES = new TextEncoder().encode(NOT_FOUND_HTML)

/** A fresh 404 response; `headers` only adds the cookie clearing when the session ended. */
export function notFound(headers: Readonly<Record<string, string>> = {}): Response {
  return new Response(NOT_FOUND_BYTES, {
    status: 404,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers }
  })
}
