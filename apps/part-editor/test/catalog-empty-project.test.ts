/**
 * A project created empty in the console opens in the editor and takes its first page:
 *
 * - The catalog lists no files for it, yet the editor still opens a workspace for it instead of
 *   answering that the project tree is unavailable;
 * - Adding a page pushes the new page file, with the starter `part.config.ts` so its root part
 *   resolves, and the project checks clean;
 * - Adding a store creates the missing `stores/` folder, and adding it again is refused as JSON.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'
import { CatalogHeader } from '../src/text.ts'

/** Cleanups run after each case, last first. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
})

/** Base path of the project in the catalog stub. */
const PROJECT = '/t/t1/w/acme/p/blank'

describe('empty catalog project', () => {
  it('opens with no files and pushes its first page', async () => {
    /** Paths each tree push carried. */
    const pushed: string[][] = []
    /** Tree revision. */
    let rev = 1
    /** Catalog stub: the project exists but has no files yet. */
    const catalog = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(req) {
        const url = new URL(req.url)
        if (url.pathname === '/cmd/editor.redeem') {
          return Response.json(
            { output: { tenant: 't1', workspace: 'acme', project: 'blank' } },
            {
              headers: {
                [CatalogHeader.sessionSet]: 'sid-blank',
                [CatalogHeader.sessionMaxAge]: '3600'
              }
            }
          )
        }
        if (url.pathname === '/cmd/auth.me') {
          return Response.json({
            output: {
              user: { id: 'u1', displayName: 'Lin Wei' },
              editor: { tenant: 't1', workspace: 'acme', project: 'blank' }
            }
          })
        }
        if (url.pathname === `${PROJECT}/tree` && req.method === 'GET') {
          return Response.json({ output: { rev, files: [] } })
        }
        if (url.pathname === `${PROJECT}/tree` && req.method === 'PUT') {
          /** Pushed changes. */
          const body = (await req.json()) as {
            readonly changes?: readonly { readonly path: string }[]
          }
          pushed.push((body.changes ?? []).map((change) => change.path))
          rev += 1
          return Response.json({ output: { rev } })
        }
        return Response.json({ output: {} })
      }
    })
    cleanups.push(() => catalog.stop(true))
    /** Editor in cloud mode. */
    const editor = new EditorServer({
      service: `http://127.0.0.1:${catalog.port}`,
      editorOrigin: 'http://127.0.0.1',
      appClient: 'test-secret',
      maxPreviewSlots: 1
    })
    /** Editor origin. */
    const origin = new URL(await editor.start(0)).origin
    cleanups.push(() => editor.stop())
    /** Launch answer carrying the session cookie. */
    const launch = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
      body: JSON.stringify({ ticket: 'tkt-blank' })
    })
    expect(launch.status).toBe(200)
    /** Session cookie. */
    const cookie = (launch.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    /** Project list of the opened workspace. */
    const projects = await fetch(`${origin}/__part/projects`, { headers: { cookie } })
    expect(projects.status).toBe(200)
    /** First page creation. */
    const created = await fetch(`${origin}/__part/page`, {
      method: 'POST',
      headers: { cookie, origin: 'http://127.0.0.1', 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'home', route: '/', title: 'Home' })
    })
    expect(created.status).toBe(200)
    expect(((await created.json()) as { ok: boolean; error?: string }).error).toBeUndefined()
    expect(pushed.flat()).toEqual(expect.arrayContaining(['pages/home.json', 'part.config.ts']))
    /** Store creation request for `auth`. */
    const storeRequest = {
      method: 'POST',
      headers: { cookie, origin: 'http://127.0.0.1', 'content-type': 'application/json' },
      body: JSON.stringify({ config: { scope: 'app' }, create: true })
    }
    /** First store creation. */
    const store = await fetch(`${origin}/__part/store/auth?project=acme%2Fblank`, storeRequest)
    expect([store.status, await store.json()]).toEqual([200, expect.objectContaining({ ok: true })])
    expect(pushed.flat()).toContain('stores/auth.ts')
    /** Second creation of the same store. */
    const again = await fetch(`${origin}/__part/store/auth?project=acme%2Fblank`, storeRequest)
    /** Its answer. */
    const refusal = (await again.json()) as { ok: boolean; error?: string }
    expect([again.status, refusal.ok]).toEqual([400, false])
    expect(refusal.error).toContain('auth')
  }, 60_000)
})
