/**
 * Page writes name the revision the open page was loaded at, so the editor server can refuse a
 * whole page write based on a page another author changed since. The first state the editor loads
 * sets that revision; a later load does not move it (only an explicit adoption does).
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  adoptRevision,
  adoptedRevision,
  getState,
  writePage
} from '../metadata/resources/dev-server.ts'

/** Real fetch, restored after each test. */
const realFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = realFetch
})

/** Resource context whose http client answers with state at revision `rev`. */
function stateContext(rev: number) {
  return {
    http: { request: async () => ({ data: { rev, pages: [] } }) },
    signal: new AbortController().signal
  } as never
}

describe('page write base revision', () => {
  it('takes the first loaded revision and sends it with page writes', async () => {
    await getState({ project: 'acme/base-1' }, stateContext(7))
    await getState({ project: 'acme/base-1' }, stateContext(9))
    expect(await adoptedRevision({ project: 'acme/base-1' })).toEqual({ rev: 7 })
    /** Write URLs sent. */
    const urls: string[] = []
    globalThis.fetch = (async (input: string) => (
      urls.push(String(input)),
      Response.json({ ok: true })
    )) as typeof fetch
    await writePage({ project: 'acme/base-1', page: { id: 'home' } as never, immediate: true })
    await adoptRevision({ project: 'acme/base-1', rev: 9 })
    await writePage({ project: 'acme/base-1', page: { id: 'home' } as never, immediate: true })
    expect(urls.map((url) => new URL(url, 'http://x').searchParams.get('base'))).toEqual(['7', '9'])
  })

  it('sends no base before any revision is known (local dev)', async () => {
    /** Write URLs sent. */
    const urls: string[] = []
    globalThis.fetch = (async (input: string) => (
      urls.push(String(input)),
      Response.json({ ok: true })
    )) as typeof fetch
    await writePage({ project: 'acme/base-2', page: { id: 'home' } as never, immediate: true })
    expect(new URL(urls[0] ?? '', 'http://x').searchParams.has('base')).toBe(false)
  })
})
