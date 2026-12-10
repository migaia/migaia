/**
 * Integration test for Phase 7B-1: `EditorServer` + `CatalogWorkspaceManager` backed by the single
 * shared Vite dev pipeline (`startProjectViteDevServer` + `ViteDevServerPool`).
 *
 * Verifies:
 *
 * 1. `/__preview/` serves Vite-transformed HTML with `/__preview/@vite/client` (no Bun.build blob).
 * 2. HMR WebSocket upgrades on `/__preview/__vite_hmr` are proxied through `EditorServer` and deliver
 *    live Vite `connected` + `update` frames on `POST /__part/page/home`.
 * 3. Failed catalog `treePush` (409) rolls back the on-disk edit cleanly.
 * 4. `?part-preview=<id>&lang=zh` is served through the same Vite server with validation.
 * 5. A page write based before another author changed that page is refused, not applied.
 */
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { PREVIEW_HMR_WS_PATH } from '../src/catalog-workspace.ts'
import { EditorServer } from '../src/server.ts'
import { CatalogHeader } from '../src/text.ts'

/** Active servers/sockets cleaned up after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanups.length > 0) {
    /** Cleanup callback popped in LIFO order. */
    const fn = cleanups.pop()
    await fn?.()
  }
})

/** Computes sha256 hex digest matching catalog blob hashing. */
function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

/** Collects WebSocket JSON frames matching `predicate` until timeout. */
function waitForWsFrame(
  ws: WebSocket,
  predicate: (msg: Record<string, unknown>) => boolean,
  timeoutMs = 10_000
): Promise<Record<string, unknown>> {
  return new Promise((resolveFrame, rejectFrame) => {
    /** Timeout handle rejecting when no matching frame arrives in time. */
    const timer = setTimeout(() => {
      ws.removeEventListener('message', onMessage)
      rejectFrame(new Error(`Timed out after ${timeoutMs}ms waiting for HMR WS frame`))
    }, timeoutMs)
    /** Message listener inspecting incoming JSON HMR payloads. */
    function onMessage(event: MessageEvent): void {
      if (typeof event.data !== 'string') return
      try {
        const parsed = JSON.parse(event.data) as Record<string, unknown>
        if (predicate(parsed)) {
          clearTimeout(timer)
          ws.removeEventListener('message', onMessage)
          resolveFrame(parsed)
        }
      } catch {
        // Ignore non-JSON frames.
      }
    }
    ws.addEventListener('message', onMessage)
  })
}

/** Writes page `home` with banner `title` through the editor server, based on revision `base`. */
function writePage(origin: string, cookie: string, base: number, title: string): Promise<Response> {
  return fetch(`${origin}/__part/page/home?base=${base}`, {
    method: 'POST',
    headers: { cookie, origin: 'http://127.0.0.1', 'content-type': 'application/json' },
    body: JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'home-banner', part: 'banner', props: { title } }
    })
  })
}

/** Path below the preview base and timestamp of a home page update in `msg`, if it has one. */
function pageUpdateOf(
  msg: Record<string, unknown>
): { readonly path: string; readonly timestamp: number } | undefined {
  if (msg.type !== 'update' || !Array.isArray(msg.updates)) return undefined
  for (const update of msg.updates as { readonly path?: string; readonly timestamp?: number }[]) {
    if (update.path?.endsWith('/pages/home.tsx') && update.timestamp !== undefined) {
      return { path: update.path.replace(/^\/__preview/, ''), timestamp: update.timestamp }
    }
  }
  return undefined
}

/** Writes the home page with banner title `title`, with no base revision. */
function postHomeTitle(origin: string, cookie: string, title: string): Promise<Response> {
  return fetch(`${origin}/__part/page/home`, {
    method: 'POST',
    headers: { cookie, origin: 'http://127.0.0.1', 'content-type': 'application/json' },
    body: JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'home-banner', part: 'banner', props: { title } }
    })
  })
}

describe('EditorServer catalog Vite HMR proxy and rollback', () => {
  it('proxies /__preview/ HTTP and HMR WebSocket frames and rolls back failed catalog pushes', async () => {
    /** In-memory catalog file store (`path -> content`). */
    const files = new Map<string, string>([
      ['part.project.json', JSON.stringify({ org: 'acme', project: 'hmr-app', title: 'HMR App' })],
      [
        'parts/banner/index.tsx',
        [
          `import { definePart } from '@migaia/part-host'`,
          `export default definePart({ component: 'Banner', props: { title: 'string' }, events: [] })`,
          `export function Banner(props: { readonly title?: string }) {`,
          `  return <div data-testid="banner">{props.title}</div>`,
          `}`,
          ''
        ].join('\n')
      ],
      [
        'pages/home.json',
        JSON.stringify({
          id: 'home',
          route: '/',
          root: { id: 'home-banner', part: 'banner', props: { title: 'Initial Title' } }
        })
      ]
    ])
    /** Monotonic catalog tree revision. */
    let rev = 1
    /** Bodies the catalog received on `POST .../agent/focus`. */
    const focusBodies: unknown[] = []
    /** Path and body of each view and preview problem the catalog received. */
    const presencePosts: [string, unknown][] = []
    /** When true, `PUT .../tree` returns 409 to test rollback. */
    let rejectNextPush = false

    /** Stateful catalog stub serving tree read, blob read, and tree push. */
    const catalog = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(req) {
        const url = new URL(req.url)
        if (url.pathname === '/cmd/editor.redeem') {
          /** Ticket redeemed: each person launches with their own. */
          const ticket = ((await req.json()) as { readonly input?: { readonly ticket?: string } })
            .input?.ticket
          return Response.json(
            { output: { tenant: 't1', workspace: 'acme', project: 'hmr-app' } },
            {
              headers: {
                [CatalogHeader.sessionSet]: ticket === 'tkt-hmr-2' ? 'sid-hmr-2' : 'sid-hmr-1',
                [CatalogHeader.sessionMaxAge]: '3600'
              }
            }
          )
        }
        if (url.pathname === '/cmd/auth.me') {
          return Response.json({
            output: {
              user: { id: 'u1', displayName: 'Lin Wei' },
              editor: { tenant: 't1', workspace: 'acme', project: 'hmr-app' }
            }
          })
        }
        if (url.pathname === '/t/t1/w/acme/p/hmr-app/tree' && req.method === 'GET') {
          const list = [...files.entries()].map(([path, content]) => ({
            path,
            hash: sha256(content),
            size: Buffer.byteLength(content)
          }))
          return Response.json({ output: { rev, files: list } })
        }
        if (url.pathname.startsWith('/t/t1/w/acme/p/hmr-app/tree/blobs/') && req.method === 'GET') {
          const hash = url.pathname.split('/').pop() ?? ''
          for (const content of files.values()) {
            if (sha256(content) === hash) {
              return new Response(content, {
                headers: { 'content-type': 'application/octet-stream' }
              })
            }
          }
          return new Response('not found', { status: 404 })
        }
        if (url.pathname === '/t/t1/w/acme/p/hmr-app/tree' && req.method === 'PUT') {
          if (rejectNextPush) {
            rejectNextPush = false
            return Response.json(
              { error: { code: 'CONFLICT', message: 'rev conflict' } },
              { status: 409 }
            )
          }
          const body = (await req.json()) as {
            readonly changes?: readonly { readonly path: string; readonly content: string }[]
          }
          for (const ch of body.changes ?? []) {
            files.set(ch.path, ch.content)
          }
          rev += 1
          return Response.json({ output: { rev } })
        }
        if (url.pathname === '/t/t1/w/acme/p/hmr-app/agent/focus' && req.method === 'POST') {
          focusBodies.push(await req.json())
          return Response.json({ ok: true })
        }
        if (
          (url.pathname === '/t/t1/w/acme/p/hmr-app/agent/viewing' ||
            url.pathname === '/t/t1/w/acme/p/hmr-app/preview/problem') &&
          req.method === 'POST'
        ) {
          presencePosts.push([
            url.pathname.slice('/t/t1/w/acme/p/hmr-app/'.length),
            await req.json()
          ])
          return Response.json({ ok: true })
        }
        if (url.pathname === '/t/t1/w/acme/p/hmr-app/tree/changes' && req.method === 'GET') {
          return Response.json({ items: [{ rev: 2, authorKind: 'agent', undoable: true }] })
        }
        if (url.pathname === '/t/t1/w/acme/p/hmr-app/tree/undo' && req.method === 'POST') {
          presencePosts.push(['tree/undo', await req.json()])
          return Response.json({ code: 'PROJECT_REVISION_CONFLICT' }, { status: 409 })
        }
        if (url.pathname === '/t/t1/w/acme/p/hmr-app/preview/problems' && req.method === 'GET') {
          return Response.json({ cursor: 1, items: [], after: url.searchParams.get('after') })
        }
        if (url.pathname === '/t/t1/w/acme/p/hmr-app/agent/activity' && req.method === 'GET') {
          return Response.json({
            cursor: 2,
            items: [
              {
                seq: 2,
                type: 'read',
                tool: 'graph_node',
                addresses: [url.searchParams.get('after')]
              }
            ]
          })
        }
        return Response.json({ output: { url: null } })
      }
    })
    cleanups.push(() => catalog.stop(true))

    /** Running `EditorServer` in cloud mode (no `--dev-server`). */
    const editor = new EditorServer({
      service: `http://127.0.0.1:${catalog.port}`,
      editorOrigin: 'http://127.0.0.1',
      appClient: 'test-secret',
      maxPreviewSlots: 2
    })
    const editorUrl = await editor.start(0)
    cleanups.push(() => editor.stop())
    const origin = new URL(editorUrl).origin

    // 1. Launch editor session.
    const launchRes = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
      body: JSON.stringify({ ticket: 'tkt-hmr-1' })
    })
    expect(launchRes.status).toBe(200)
    const cookie = (launchRes.headers.get('set-cookie') ?? '').split(';')[0] ?? ''

    // 2. `/__preview/` serves Vite-transformed HTML with `/__preview/@vite/client`.
    const htmlRes = await fetch(`${origin}/__preview/`, { headers: { cookie } })
    expect(htmlRes.status).toBe(200)
    const html = await htmlRes.text()
    expect(html).toContain('/__preview/@vite/client')

    // 3. `?part-preview=` validation and serving through the same Vite server.
    const validPartRes = await fetch(`${origin}/__preview/?part-preview=banner&lang=zh`, {
      headers: { cookie }
    })
    expect(validPartRes.status).toBe(200)
    const missingPartRes = await fetch(`${origin}/__preview/?part-preview=no-such-part&lang=zh`, {
      headers: { cookie }
    })
    expect(missingPartRes.status).toBe(404)

    // 4. Open proxied HMR WebSocket through `EditorServer` (`/__preview/__vite_hmr`).
    const wsUrl = `${origin.replace(/^http/, 'ws')}/__preview${PREVIEW_HMR_WS_PATH}`
    const ws = new WebSocket(wsUrl, {
      protocols: ['vite-hmr'],
      headers: { cookie }
    } as unknown as string[])
    cleanups.push(() => ws.close())

    const connected = await waitForWsFrame(ws, (msg) => msg.type === 'connected')
    expect(connected.type).toBe('connected')

    // Pre-warm the generated page module in Vite's module graph so Vite emits an HMR update on edit.
    const pageModRes = await fetch(`${origin}/__preview/.preview-gen/acme/hmr-app/pages/home.tsx`, {
      headers: { cookie }
    })
    expect(pageModRes.status).toBe(200)

    // 5. Mutate `pages/home.json` via `POST /__part/page/home` and assert live HMR `update` frame.
    const updatePromise = waitForWsFrame(
      ws,
      (msg) => msg.type === 'update' || msg.type === 'full-reload'
    )
    /** Wait for the hot update of the edited page itself. */
    const firstPageFrame = waitForWsFrame(ws, (msg) => pageUpdateOf(msg) !== undefined)
    const updatedPage = JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'home-banner', part: 'banner', props: { title: 'Hot Updated Title' } }
    })
    const writeRes = await fetch(`${origin}/__part/page/home`, {
      method: 'POST',
      headers: {
        cookie,
        origin: 'http://127.0.0.1',
        'content-type': 'application/json'
      },
      body: updatedPage
    })
    expect(writeRes.status).toBe(200)
    const hmrFrame = await updatePromise
    expect(hmrFrame.type).toBe('update')

    // 5a. A hot update the browser fetches late, after a newer edit, still gets the page it was sent
    // for: the editor passes the HMR client's referrer through to Vite.
    /** Path and timestamp of the first page update. */
    const firstUpdate = pageUpdateOf(await firstPageFrame)!
    /** Wait for the update of the second edit. */
    const secondFrame = waitForWsFrame(ws, (msg) => pageUpdateOf(msg) !== undefined)
    expect((await postHomeTitle(origin, cookie, 'Second Hot Title')).status).toBe(200)
    await secondFrame
    /** Late fetch of the first update, as Vite's HMR client sends it. */
    const lateFirst = await fetch(
      `${origin}/__preview${firstUpdate.path}?t=${firstUpdate.timestamp}`,
      {
        headers: { cookie, referer: `${origin}/__preview/@vite/client` }
      }
    )
    /** Page code the late fetch received. */
    const lateCode = await lateFirst.text()
    expect(lateCode).toContain('Hot Updated Title')
    expect(lateCode).not.toContain('Second Hot Title')
    /** Wait for the update that restores the first title. */
    const restoredFrame = waitForWsFrame(ws, (msg) => pageUpdateOf(msg) !== undefined)
    expect((await postHomeTitle(origin, cookie, 'Hot Updated Title')).status).toBe(200)
    await restoredFrame

    // 6. Failed catalog push (409) restores pre-edit content on disk.
    rejectNextPush = true
    const conflictRes = await fetch(`${origin}/__part/page/home`, {
      method: 'POST',
      headers: {
        cookie,
        origin: 'http://127.0.0.1',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'home-banner', part: 'banner', props: { title: 'Should Roll Back' } }
      })
    })
    expect(conflictRes.status).toBe(409)
    const stateRes = await fetch(`${origin}/__part/state`, { headers: { cookie } })
    const stateBody = (await stateRes.json()) as {
      readonly pages: readonly { readonly root: { readonly props?: { readonly title?: string } } }[]
      readonly routers?: readonly string[]
      readonly rev?: number
    }
    expect(stateBody.pages[0]?.root.props?.title).toBe('Hot Updated Title')

    // 6a. An unknown studio API route answers JSON, not the preview fallback page.
    const unknownRes = await fetch(`${origin}/__part/no-such-route`, { headers: { cookie } })
    expect(unknownRes.status).toBe(404)
    expect(unknownRes.headers.get('content-type') ?? '').toContain('application/json')

    // 6b. Creating a page that exists is refused and leaves it as it was.
    const dupRes = await fetch(`${origin}/__part/page`, {
      method: 'POST',
      headers: { cookie, origin: 'http://127.0.0.1', 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'home' })
    })
    expect(dupRes.status).toBe(409)
    expect(((await dupRes.json()) as { readonly error?: string }).error).toBe(
      'Page already exists: home'
    )
    const afterDup = (await (
      await fetch(`${origin}/__part/state`, { headers: { cookie } })
    ).json()) as typeof stateBody
    expect(afterDup.pages[0]?.root.props?.title).toBe('Hot Updated Title')

    // 6c. A whole-page write that the project check fails (a part no plugin registers) is refused
    // before it reaches the catalog: the catalog page, the revision and the workspace stay as they
    // were, and the project reports no error.
    /** Catalog page and revision before the refused write. */
    const beforeBad = { page: files.get('pages/home.json'), rev }
    const badRes = await fetch(`${origin}/__part/page/home`, {
      method: 'POST',
      headers: { cookie, origin: 'http://127.0.0.1', 'content-type': 'application/json' },
      body: JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'home-banner', part: 'no-such-part', props: { title: 'Bad' } }
      })
    })
    expect(badRes.status).toBe(422)
    /** Refusal body. */
    const badBody = (await badRes.json()) as { readonly ok?: boolean; readonly error?: string }
    expect(badBody.ok).toBe(false)
    expect(badBody.error).toContain('no-such-part')
    expect({ page: files.get('pages/home.json'), rev }).toEqual(beforeBad)
    /** State after the refused write. */
    const afterBad = (await (
      await fetch(`${origin}/__part/state`, { headers: { cookie } })
    ).json()) as typeof stateBody & { readonly error?: string }
    expect(afterBad.pages[0]?.root.props?.title).toBe('Hot Updated Title')
    expect(afterBad.error).toBeUndefined()
    // The catalog state reports router engines like the local dev state; this project's plugins
    // register none, so the editor offers no router switch.
    expect(stateBody.routers).toEqual([])
    expect(stateBody.rev).toBe(rev)

    // 7. Another author (an agent through the catalog MCP) edits the tree. The editor's revision
    // check reports the new revision, syncs the workspace, and the preview receives an HMR frame;
    // the next state carries the agent's page and revision.
    files.set(
      'pages/home.json',
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'home-banner', part: 'banner', props: { title: 'Agent Title' } }
      })
    )
    rev += 1
    const agentUpdate = waitForWsFrame(
      ws,
      (msg) => msg.type === 'update' || msg.type === 'full-reload'
    )
    const revRes = await fetch(`${origin}/__part/rev`, { headers: { cookie } })
    expect(revRes.status).toBe(200)
    expect(await revRes.json()).toEqual({ rev })
    await agentUpdate
    const agentState = (await (
      await fetch(`${origin}/__part/state`, { headers: { cookie } })
    ).json()) as typeof stateBody
    expect(agentState.rev).toBe(rev)
    expect(agentState.pages[0]?.root.props?.title).toBe('Agent Title')

    // 8. Presence goes through the catalog: the focus a person sets reaches it, and the agent's
    // activity is read from it after the editor's cursor.
    const focusRes = await fetch(`${origin}/__part/agent/focus`, {
      method: 'POST',
      headers: { cookie, origin: 'http://127.0.0.1', 'content-type': 'application/json' },
      body: JSON.stringify({ address: 'node:home/home-banner' })
    })
    expect(focusRes.status).toBe(200)
    expect(focusBodies).toEqual([{ address: 'node:home/home-banner' }])
    const activity = (await (
      await fetch(`${origin}/__part/agent/activity?after=1`, { headers: { cookie } })
    ).json()) as {
      readonly cursor: number
      readonly items: readonly { readonly addresses: unknown }[]
    }
    expect(activity.cursor).toBe(2)
    expect(activity.items[0]?.addresses).toEqual(['1'])
    // The page and selection the person views, and problems the preview (same origin) reports,
    // reach the catalog, where the hosted MCP reads them. A problem names the app route, not the
    // editor's preview proxy path.
    for (const [path, body] of [
      ['/__part/agent/viewing', { page: 'home', selected: ['node:home/home-banner'] }],
      ['/__part/preview/problem', { kind: 'error', message: 'boom', page: '/__preview/orders' }]
    ] as const) {
      /** Forward answer. */
      const forwarded = await fetch(`${origin}${path}`, {
        method: 'POST',
        headers: { cookie, origin: 'http://127.0.0.1', 'content-type': 'application/json' },
        body: JSON.stringify(body)
      })
      expect(forwarded.status).toBe(200)
    }
    expect(presencePosts).toEqual([
      ['agent/viewing', { page: 'home', selected: ['node:home/home-banner'] }],
      ['preview/problem', { kind: 'error', message: 'boom', page: '/orders' }]
    ])
    expect(
      await (
        await fetch(`${origin}/__part/preview/problems?after=3`, { headers: { cookie } })
      ).json()
    ).toEqual({ cursor: 1, items: [], after: '3' })
    // Who changed what, and undo of one revision, come from the catalog too; a refusal keeps its
    // status.
    expect(await (await fetch(`${origin}/__part/changes`, { headers: { cookie } })).json()).toEqual(
      { items: [{ rev: 2, authorKind: 'agent', undoable: true }] }
    )
    /** Refused undo. */
    const undo = await fetch(`${origin}/__part/changes/undo`, {
      method: 'POST',
      headers: { cookie, origin: 'http://127.0.0.1', 'content-type': 'application/json' },
      body: JSON.stringify({ rev: 2 })
    })
    expect(undo.status).toBe(409)
    expect(presencePosts.at(-1)).toEqual(['tree/undo', { rev: 2 }])

    // 9. A page write names the revision the editor last adopted. A write based before the agent
    // changed that page is refused and leaves the agent page; one based on it, or a later write
    // after the agent changed another file, is kept.
    /** Revision at which the agent edited the page. */
    const agentRev = rev
    const stale = await writePage(origin, cookie, agentRev - 1, 'Stale Human Title')
    expect(stale.status).toBe(409)
    expect(((await stale.json()) as { readonly code?: string }).code).toBe('PAGE_CONFLICT')
    expect(JSON.parse(files.get('pages/home.json') ?? '{}').root.props.title).toBe('Agent Title')
    expect((await writePage(origin, cookie, agentRev, 'Human Title')).status).toBe(200)
    files.set('notes.md', 'agent note\n')
    rev += 1
    expect((await writePage(origin, cookie, agentRev, 'Human Title 2')).status).toBe(200)
    expect(JSON.parse(files.get('pages/home.json') ?? '{}').root.props.title).toBe('Human Title 2')

    // 10. Another person on the same editor server counts as another author too.
    const otherLaunch = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
      body: JSON.stringify({ ticket: 'tkt-hmr-2' })
    })
    /** Cookie of the second person. */
    const otherCookie = (otherLaunch.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    expect(otherCookie).not.toBe(cookie)
    expect((await writePage(origin, otherCookie, rev, 'Other Person Title')).status).toBe(200)
    expect((await writePage(origin, cookie, agentRev, 'Human Title 3')).status).toBe(409)
    expect(JSON.parse(files.get('pages/home.json') ?? '{}').root.props.title).toBe(
      'Other Person Title'
    )

    // Creating a unit whose id is taken is refused and leaves the existing unit as it was.
    /** Source of the first errors unit. */
    const firstErrors = `import { defineErrors } from '@migaia/part-host'\n\nexport default defineErrors({ source: 'shop.orders', codes: { LOCKED: 'Locked' } })\n`
    /** Sends `source` as new errors unit `orders`. */
    const createErrors = (source: string) =>
      fetch(`${origin}/__part/unit`, {
        method: 'POST',
        headers: { cookie, origin: 'http://127.0.0.1', 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'errors', id: 'orders', source })
      })
    expect((await createErrors(firstErrors)).status).toBe(200)
    /** Answer to the second create of the same id. */
    const again = await createErrors(firstErrors.replace('Locked', 'Replaced'))
    expect(again.status).toBe(409)
    expect(files.get('errors/orders.ts')).toContain("'Locked'")
  }, 30_000)
})
