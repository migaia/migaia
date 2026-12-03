/**
 * Security regression test for `/__preview/part-preview?part=` on `EditorServer`: verifies strict
 * allowlist validation against the project's declared part IDs, HTML escaping, HTTP 400/404
 * rejection for crafted XSS payloads, and zero `alert` dialogs in Chromium.
 */
import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { chromium, type Browser } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'
import { CatalogHeader } from '../src/text.ts'

/** Minimal valid project tree declaring one part `hero-btn`. */
const PROJECT_FILES: Readonly<Record<string, string>> = {
  'part.config.ts': `export default { name: 'xss-proj' }\n`,
  'pages/home.json': JSON.stringify({
    id: 'home',
    route: '/',
    title: 'Home',
    root: { id: 'root', part: 'hero-btn', props: { label: 'Hello' } }
  }),
  'parts/hero-btn/index.tsx': `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'HeroBtn', props: { label: 'string' }, examples: [{ label: 'Safe' }] })
export function HeroBtn(p: { label?: string }) { return <button>{p.label ?? 'Safe'}</button> }\n`
}

/** SHA-256 hex digest helper for stub catalog blobs. */
function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

/** Starts a tiny stub catalog server serving the project tree and editor session. */
async function startStubCatalog(): Promise<{
  readonly url: string
  readonly close: () => Promise<void>
}> {
  const blobs = new Map<string, string>()
  const entries = Object.entries(PROJECT_FILES).map(([path, content]) => {
    const hash = sha256(content)
    blobs.set(hash, content)
    return { path, hash, size: Buffer.byteLength(content, 'utf8') }
  })
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/cmd/editor.redeem') {
      res.writeHead(200, {
        'content-type': 'application/json',
        [CatalogHeader.sessionSet]: 'sid-xss-1',
        [CatalogHeader.sessionMaxAge]: '3600'
      })
      res.end(
        JSON.stringify({ output: { tenant: 'acme', workspace: 'main', project: 'xss-proj' } })
      )
      return
    }
    if (url.pathname === '/cmd/auth.me') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          output: {
            user: { id: 'u1', displayName: 'Tester' },
            editor: { tenant: 'acme', workspace: 'main', project: 'xss-proj' }
          }
        })
      )
      return
    }
    if (url.pathname.endsWith('/tree')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ rev: 1, files: entries }))
      return
    }
    const blobMatch = /\/tree\/blobs\/([a-f0-9]+)$/.exec(url.pathname)
    if (blobMatch) {
      const content = blobs.get(blobMatch[1] ?? '')
      if (content !== undefined) {
        res.writeHead(200, { 'content-type': 'application/octet-stream' })
        res.end(content)
        return
      }
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ output: { projects: [], commands: [{ name: 'draft.save' }] } }))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as { port: number }
  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

let sharedBrowser: Browser | null = null
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
})

afterAll(async () => {
  if (sharedBrowser) await sharedBrowser.close()
})

describe('EditorServer /__preview/part-preview XSS & allowlist hardening', () => {
  it('rejects crafted XSS part payloads with HTTP 400/404, emits zero <script>, and fires no dialog in Chromium', async () => {
    const catalog = await startStubCatalog()
    cleanups.push(() => catalog.close())

    const editor = new EditorServer({
      service: catalog.url,
      editorOrigin: 'http://127.0.0.1',
      appClient: 'test-secret'
    })
    const editorUrl = await editor.start(0)
    cleanups.push(() => editor.stop())
    const origin = new URL(editorUrl).origin

    const launch = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
      body: JSON.stringify({ ticket: 'tkt-xss' })
    })
    expect(launch.status).toBe(200)
    const cookie = (launch.headers.get('set-cookie') ?? '').split(';')[0] ?? ''

    // 1. Legacy `/__preview/part-preview?part=<xss>` and `/__preview/?part-preview=<xss>` rejected.
    const xssQuery = '%3C/title%3E%3Cscript%3Ealert(%22r26-xss%22)%3C/script%3E'
    const xssLegacy = await fetch(`${origin}/__preview/part-preview?part=${xssQuery}`, {
      headers: { cookie }
    })
    expect([400, 404]).toContain(xssLegacy.status)
    const xssLegacyBody = await xssLegacy.text()
    expect(xssLegacyBody).not.toContain('<script>')
    expect(xssLegacyBody).not.toContain('r26-xss')

    const xssRes = await fetch(`${origin}/__preview/?part-preview=${xssQuery}`, {
      headers: { cookie }
    })
    expect([400, 404]).toContain(xssRes.status)
    const xssBody = await xssRes.text()
    expect(xssBody).not.toContain('<script>')
    expect(xssBody).not.toContain('r26-xss')

    // 2. Unknown but syntactically valid part ID rejected with 404.
    const unknownRes = await fetch(`${origin}/__preview/?part-preview=nonexistent-part`, {
      headers: { cookie }
    })
    expect(unknownRes.status).toBe(404)

    // 3. Declared project part ID succeeds with HTTP 200 on the single Vite HMR preview runtime.
    const okRes = await fetch(`${origin}/__preview/?part-preview=hero-btn`, {
      headers: { cookie }
    })
    expect(okRes.status).toBe(200)
    const okHtml = await okRes.text()
    expect(okHtml).toContain('/__preview/@vite/client')
    expect(okHtml).toContain('_preview_entry.tsx')

    // 4. Chromium navigation to crafted XSS URL fires zero alert dialogs.
    if (!sharedBrowser) sharedBrowser = await chromium.launch({ headless: true })
    const context = await sharedBrowser.newContext()
    cleanups.push(() => context.close())
    await context.addCookies([
      {
        name: 'part_editor_sid',
        value: 'sid-xss-1',
        url: origin
      }
    ])
    const page = await context.newPage()
    const dialogs: string[] = []
    page.on('dialog', async (d) => {
      dialogs.push(d.message())
      await d.dismiss()
    })
    const navRes = await page.goto(`${origin}/__preview/?part-preview=${xssQuery}`, {
      waitUntil: 'domcontentloaded'
    })
    expect([400, 404]).toContain(navRes?.status())
    expect(dialogs).toEqual([])
  })
})
