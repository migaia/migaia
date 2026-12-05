/**
 * Verifies `EditorServer` `--dev` mode runs on the shared `@migaia/part-host/vite` Vite HMR dev
 * server (serving transformed HTML with `/@vite/client`, proxying dev modules only for
 * authenticated sessions, and relaying WebSocket upgrades on `EDITOR_DEV_HMR_WS_PATH`).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'
import { CatalogHeader, EDITOR_DEV_HMR_WS_PATH } from '../src/text.ts'

/** Active servers torn down after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanups.length > 0) {
    await cleanups.pop()?.()
  }
})

describe('EditorServer --dev shared Vite HMR host', () => {
  it('serves Vite-transformed editor HTML, proxies authenticated Vite modules, and relays HMR WebSocket', async () => {
    const catalog = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch(req) {
        const url = new URL(req.url)
        if (url.pathname === '/cmd/editor.redeem') {
          return Response.json(
            { output: { tenant: 'acme', workspace: 'main', project: 'orders-admin' } },
            {
              headers: {
                [CatalogHeader.sessionSet]: 'sid-dev-hmr-1',
                [CatalogHeader.sessionMaxAge]: '3600'
              }
            }
          )
        }
        if (url.pathname === '/cmd/auth.me') {
          return Response.json({
            output: {
              user: { id: 'u1', displayName: 'Dev User' },
              editor: { tenant: 'acme', workspace: 'main', project: 'orders-admin' }
            }
          })
        }
        return Response.json({ output: { url: null } })
      }
    })
    cleanups.push(() => catalog.stop(true))

    const editor = new EditorServer({
      service: `http://127.0.0.1:${catalog.port}`,
      editorOrigin: 'http://127.0.0.1',
      appClient: 'test-secret',
      dev: true
    })
    const editorUrl = await editor.start(0)
    cleanups.push(() => editor.stop())
    const origin = new URL(editorUrl).origin

    // Unauthenticated dev asset request must still return 404.
    const unauthedVite = await fetch(`${origin}/@vite/client`)
    expect(unauthedVite.status).toBe(404)

    const launchRes = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
      body: JSON.stringify({ ticket: 'tkt-dev-hmr' })
    })
    expect(launchRes.status).toBe(200)
    const cookie = (launchRes.headers.get('set-cookie') ?? '').split(';')[0] ?? ''

    // Authenticated page shell comes from Vite with `/@vite/client` and HMR entry.
    const pageRes = await fetch(`${origin}/`, { headers: { cookie } })
    expect(pageRes.status).toBe(200)
    const pageHtmlText = await pageRes.text()
    expect(pageHtmlText).toContain('/@vite/client')
    expect(pageHtmlText).toContain('_editor_dev_entry.tsx')
    // The entry is named from the origin root, so the shell served on a project path such as
    // `/t/<tenant>/w/<workspace>/p/<project>/e` still loads it.
    expect(pageHtmlText).toMatch(/src="\/_editor_dev_entry\.tsx"/)

    // The entry module transforms: its imports of the generated app resolve.
    const entryRes = await fetch(`${origin}/_editor_dev_entry.tsx`, { headers: { cookie } })
    expect(entryRes.status).toBe(200)
    // So does the generated dev editor page it imports.
    const pageModule = await fetch(`${origin}/.editor-dev-gen/studio/pages/editor.tsx`, {
      headers: { cookie }
    })
    /** Body of the page module, the Vite error page when it fails to transform. */
    const pageModuleText = await pageModule.text()
    expect(pageModule.status, pageModuleText.slice(0, 2000)).toBe(200)

    // Authenticated Vite client script is proxied cleanly.
    const clientRes = await fetch(`${origin}/@vite/client`, { headers: { cookie } })
    expect(clientRes.status).toBe(200)
    expect(await clientRes.text()).toContain(EDITOR_DEV_HMR_WS_PATH)
  }, 30_000)
})
