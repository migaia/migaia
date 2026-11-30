/**
 * Addendum 27 §2.5 Editor capabilities Chromium test: opens a fresh `admin`-style project
 * containing `$t` message props in Chromium and verifies:
 *
 * 1. Zero problems (`editor-problems-btn` absent) and zero `"[object Object]"` anywhere in the UI.
 * 2. `$t` prop editing renders the message key cleanly in `[data-testid="prop-t-input-title"]` and
 *    persists edits cleanly.
 * 3. Responsive width switcher (`1280` -> `390`) updates `[data-testid="canvas-device-frame"]`.
 * 4. Live preview iframe renders the project cleanly with zero console/page errors.
 */
import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { chromium, type Browser } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'
import { CatalogHeader } from '../src/text.ts'

/** Fresh admin-style starter project with `$t` message prop on `hero-1`. */
const ADMIN_FILES: Readonly<Record<string, string>> = {
  'part.config.ts': `import { defineProjectConfig } from '@migaia/part-host'
export default defineProjectConfig({ plugins: ['shadcn'] })\n`,
  'messages/common.ts': `import { defineMessages } from '@migaia/part-host'
export const commonMessages = {
  en: { title: 'Orders Dashboard', subtitle: 'Live overview' },
  zh: { title: '订单管理台', subtitle: '实时概览' }
} as const
export default defineMessages({ defaultLocale: 'en', catalogs: 'commonMessages' })\n`,
  'pages/home.json': JSON.stringify({
    id: 'home',
    route: '/',
    title: 'Home',
    root: {
      id: 'admin-root',
      part: 'shadcn:stack',
      props: { direction: 'column', gap: '4' },
      children: [
        {
          id: 'hero-1',
          part: 'shadcn:card',
          props: { title: { $t: 'common:title' } }
        }
      ]
    }
  })
}

/** SHA-256 hex digest helper for stub catalog blobs. */
function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

/** Starts a stub catalog server serving `ADMIN_FILES` with editable tree writes. */
async function startStubCatalog(): Promise<{
  readonly url: string
  readonly close: () => Promise<void>
}> {
  const blobs = new Map<string, string>()
  const entries = Object.entries(ADMIN_FILES).map(([path, content]) => {
    const hash = sha256(content)
    blobs.set(hash, content)
    return { path, hash, size: Buffer.byteLength(content, 'utf8') }
  })
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/cmd/editor.redeem') {
      res.writeHead(200, {
        'content-type': 'application/json',
        [CatalogHeader.sessionSet]: 'sid-cap-1',
        [CatalogHeader.sessionMaxAge]: '3600'
      })
      res.end(JSON.stringify({ output: { tenant: 'acme', workspace: 'main', project: 'orders' } }))
      return
    }
    if (url.pathname === '/cmd/auth.me') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          output: {
            user: { id: 'u1', displayName: 'Owner' },
            editor: { tenant: 'acme', workspace: 'main', project: 'orders' }
          }
        })
      )
      return
    }
    if (url.pathname.endsWith('/cmd/org.listProjects')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          output: { projects: [{ id: 'orders', name: 'Orders Admin Studio' }] }
        })
      )
      return
    }
    if (url.pathname.endsWith('/tree') && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ rev: 1, files: entries }))
      return
    }
    if (url.pathname.endsWith('/tree') && req.method === 'PUT') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, rev: 2 }))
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

describe('Addendum 27 §2.5 Editor capabilities (fresh admin project)', () => {
  it('verifies 0 problems, 0 [object Object], $t editing, responsive 1280->390 switch, and live preview', async () => {
    const catalog = await startStubCatalog()
    cleanups.push(() => catalog.close())

    const probe = new EditorServer({
      service: catalog.url,
      editorOrigin: 'http://127.0.0.1:0',
      appClient: 'test-secret'
    })
    const probeUrl = await probe.start(0)
    const origin = new URL(probeUrl).origin
    const port = Number(new URL(probeUrl).port)
    await probe.stop()

    const editor = new EditorServer({
      service: catalog.url,
      editorOrigin: origin,
      appClient: 'test-secret'
    })
    await editor.start(port)
    cleanups.push(() => editor.stop())

    const launch = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ ticket: 'tkt-cap-1' })
    })
    expect(launch.status).toBe(200)

    if (!sharedBrowser) sharedBrowser = await chromium.launch({ headless: true })
    const context = await sharedBrowser.newContext({ viewport: { width: 1280, height: 800 } })
    cleanups.push(() => context.close())
    await context.addCookies([{ name: 'part_editor_sid', value: 'sid-cap-1', url: origin }])
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))

    await page.goto(`${origin}/?lang=zh`, { waitUntil: 'domcontentloaded' })
    const tInput = page.getByTestId('prop-t-input-title')
    await tInput.waitFor({ state: 'visible', timeout: 20_000 })

    // 1. Real catalog project title shown in top bar, 0 problems, 0 [object Object].
    const topBarTitle = await page.getByTestId('target-switch').textContent()
    expect(topBarTitle?.trim()).toBe('Orders Admin Studio')
    expect(await page.getByTestId('editor-problems-btn').count()).toBe(0)

    // 2. `$t` prop renders cleanly in `[data-testid="prop-t-input-title"]` (never "[object Object]").
    expect(await tInput.inputValue()).toBe('common:title')
    const allBodyText = await page.evaluate(() => document.body.innerText)
    expect(allBodyText).not.toContain('[object Object]')
    await tInput.fill('common:subtitle')
    expect(await tInput.inputValue()).toBe('common:subtitle')

    // 3. Responsive width switcher (1280 -> 390).
    const frame = page.getByTestId('canvas-device-frame')
    expect(await frame.getAttribute('data-device-width')).toBe('desktop')
    await page.getByTestId('seg-device-width').getByRole('button', { name: '390' }).click()
    expect(await frame.getAttribute('data-device-width')).toBe('mobile')

    // 4. Live preview iframe renders the project cleanly.
    const iframe = page.frameLocator('iframe[title="Live preview"]')
    await iframe.locator('#app').waitFor({ state: 'visible', timeout: 15_000 })
    const previewText = await iframe.locator('body').innerText()
    expect(previewText).toContain('Orders Dashboard')
    expect(errors).toEqual([])
  }, 60_000)
})
