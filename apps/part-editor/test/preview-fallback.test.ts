/**
 * The editor answers `/__preview/*` with a fallback when the project preview is down, for example
 * while the stack restarts. Only a page load may get the fallback page: a script, style or module
 * request that receives HTML fails in the browser with a MIME type error instead of a plain load
 * failure the preview client retries.
 */
import { describe, expect, it } from 'vitest'
import { previewUnavailable } from '../src/preview-fallback.ts'

/** Request of `path` with the fetch destination `dest`. */
function requestOf(path: string, dest: string): Request {
  return new Request(`http://127.0.0.1:5174${path}`, { headers: { 'sec-fetch-dest': dest } })
}

describe('preview fallback while the preview is down', () => {
  it('gives the fallback page to a page load in the preview frame', async () => {
    const answer = previewUnavailable(requestOf('/__preview/', 'iframe'))
    expect(answer.headers.get('content-type')).toContain('text/html')
    expect(await answer.text()).toContain('preview-unavailable')
  })

  it('answers a module request with a 503 that is not HTML', async () => {
    const answer = previewUnavailable(requestOf('/__preview/src/main.tsx', 'script'))
    expect(answer.status).toBe(503)
    expect(answer.headers.get('content-type') ?? '').not.toContain('text/html')
  })
})
