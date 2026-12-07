/** Answer of `/__preview/*` while the project preview is down, for example during a stack restart. */
import { PREVIEW_UNAVAILABLE_HTML, PREVIEW_UNAVAILABLE_TEXT } from './text.ts'

/** Fetch destinations of a page load: the top window or the preview frame. */
const PAGE_DESTINATIONS: ReadonlySet<string> = new Set(['document', 'iframe', 'frame'])

/**
 * Fallback answer of `request`: the fallback page for a page load (or a request without a fetch
 * destination), else a plain-text 503 so a script, style or module request fails as a load error.
 */
export function previewUnavailable(request: Request): Response {
  /** Fetch destination the browser sent, empty when absent. */
  const dest = request.headers.get('sec-fetch-dest') ?? ''
  if (dest === '' || PAGE_DESTINATIONS.has(dest)) {
    return new Response(PREVIEW_UNAVAILABLE_HTML, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' }
    })
  }
  return new Response(PREVIEW_UNAVAILABLE_TEXT, {
    status: 503,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }
  })
}
