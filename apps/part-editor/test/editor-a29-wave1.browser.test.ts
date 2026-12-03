/**
 * Addendum 29 Wave 1 Chromium tests (Items 1, 5, 6, 8):
 *
 * 1. Item 1: Zero `"Not found"` flash and zero raw slug (`orders-app`) flash during `/launch` (sampled
 *    every 50ms from navigation through initial editor load).
 * 2. Item 5: Canvas scrolling works via mouse wheel (before & after node selection) and `drop-overlay`
 *    leaves the iframe scrollbar uncovered on the right edge (`right-4`).
 * 3. Item 6: Editor avatar displays signed-in user's first letter (`"L"` for Lin Wei, never `"A"` for
 *    Acme) and opens the full user menu (name, email, theme, language, sign out).
 * 4. Item 8: Left-column outline pane (`outline-scroll-pane`) is scrollable with bottom clearance so
 *    the last outline row is never clipped behind `left-pane-resizer`.
 */
import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { chromium, type Browser } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'
import { CatalogHeader } from '../src/text.ts'

/** Tall project fixture with 12 sibling cards so both preview iframe and outline overflow. */
const TALL_CHILDREN = Array.from({ length: 12 }, (_, idx) => ({
  id: `card-${idx + 1}`,
  part: 'shadcn:card',
  style: { minHeight: '220px' },
  props: { title: `Section ${idx + 1}` }
}))

const TALL_FILES: Readonly<Record<string, string>> = {
  'part.project.json': JSON.stringify({
    id: 'orders',
    name: 'orders',
    title: 'Acme Orders App'
  }),
  'part.config.ts': `import { defineProjectConfig } from '@migaia/part-host'
export default defineProjectConfig({ plugins: ['shadcn'] })\n`,
  'pages/home.json': JSON.stringify({
    id: 'home',
    route: '/',
    title: 'Home',
    root: {
      id: 'tall-root',
      part: 'shadcn:stack',
      props: { direction: 'column', gap: '4' },
      children: TALL_CHILDREN
    }
  })
}

/** SHA-256 hex digest helper. */
function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

/** Starts a stub catalog returning `Lin Wei <lin.wei@example.com>` and `TALL_FILES`. */
async function startStubCatalog(): Promise<{
  readonly url: string
  readonly close: () => Promise<void>
}> {
  const blobs = new Map<string, string>()
  const entries = Object.entries(TALL_FILES).map(([path, content]) => {
    const hash = sha256(content)
    blobs.set(hash, content)
    return { path, hash, size: Buffer.byteLength(content, 'utf8') }
  })
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/cmd/editor.redeem') {
      res.writeHead(200, {
        'content-type': 'application/json',
        [CatalogHeader.sessionSet]: 'sid-a29-1',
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
            user: { id: 'u1', displayName: 'Lin Wei', email: 'lin.wei@example.com' },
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
          output: { items: [{ id: 'orders', title: 'Acme Orders App', name: 'orders' }] }
        })
      )
      return
    }
    if (url.pathname.endsWith('/tree') && req.method === 'GET') {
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
    res.end(JSON.stringify({ output: { items: [], commands: [{ name: 'draft.save' }] } }))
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

describe('Addendum 29 Wave 1 (Items 1, 5, 6, 8)', () => {
  it('proves zero Not found / slug flash on /launch, canvas wheel + uncovered scrollbar, user avatar menu, and outline scroll clearance', async () => {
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

    if (!sharedBrowser) sharedBrowser = await chromium.launch({ headless: true })
    const context = await sharedBrowser.newContext({ viewport: { width: 1280, height: 800 } })
    cleanups.push(() => context.close())
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))

    // Item 1: Sample document.body.innerText every 50ms throughout `/launch#ticket=...`
    const samples: string[] = []
    let sampling = true
    const sampler = (async () => {
      while (sampling) {
        const text = await page.evaluate(() => document.body?.innerText ?? '').catch(() => '')
        if (text.length > 0) samples.push(text)
        await new Promise((r) => setTimeout(r, 50))
      }
    })()

    await page.goto(`${origin}/launch?lang=zh#ticket=tkt-a29-1`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="target-switch"]')?.textContent?.trim() ===
        'Acme Orders App',
      undefined,
      { timeout: 20_000 }
    )
    sampling = false
    await sampler

    for (const sample of samples) {
      expect(sample.toLowerCase()).not.toContain('not found')
      expect(sample).not.toContain('orders-app')
    }

    // Item 6: Avatar displays signed-in user initial ("L" for Lin Wei, NOT "A" for Acme) + full menu.
    const avatarBtn = page.getByTestId('editor-avatar-menu')
    expect((await avatarBtn.textContent())?.trim()).toBe('L')
    await avatarBtn.click()
    const popover = page.getByTestId('editor-avatar-popover')
    await popover.waitFor({ state: 'visible' })
    expect((await page.getByTestId('editor-avatar-name').textContent())?.trim()).toBe('Lin Wei')
    expect((await page.getByTestId('editor-avatar-email').textContent())?.trim()).toBe(
      'lin.wei@example.com'
    )
    await page.getByTestId('editor-signout-btn').waitFor({ state: 'visible' })
    await avatarBtn.click()

    // Item 5: Canvas wheel scroll (before & after node selection) + drop-overlay leaves scrollbar uncovered.
    const iframeEl = page.locator('iframe[data-testid="live-preview-iframe"]')
    await iframeEl.waitFor({ state: 'visible', timeout: 15_000 })
    const frameHandle = await iframeEl.elementHandle()
    const frame = await frameHandle!.contentFrame()
    await frame!.waitForFunction(() => document.documentElement.scrollHeight > 1200, undefined, {
      timeout: 15_000
    })

    // The editor opens in interact mode; select mode puts the overlay over the preview.
    await page
      .locator('[data-testid="seg-mode"]')
      .getByRole('button', { name: /^(选择|Select)$/ })
      .click()
    const overlayBox = await page.getByTestId('drop-overlay').boundingBox()
    const iframeBox = await iframeEl.boundingBox()
    expect(overlayBox).not.toBeNull()
    expect(iframeBox).not.toBeNull()
    // Overlay stops at least 12px before iframe right edge so native scrollbar is uncovered.
    expect(
      iframeBox!.x + iframeBox!.width - (overlayBox!.x + overlayBox!.width)
    ).toBeGreaterThanOrEqual(12)

    // Wheel scroll before selecting a different node
    await page.mouse.move(overlayBox!.x + 120, overlayBox!.y + 120)
    await page.mouse.wheel(0, 320)
    await frame!.waitForFunction(() => window.scrollY > 100, undefined, { timeout: 5_000 })

    // Select a node and verify wheel scroll continues working
    await page.locator('[data-outline-node="card-2"]').click()
    const yBefore = await frame!.evaluate(() => window.scrollY)
    await page.mouse.move(overlayBox!.x + 120, overlayBox!.y + 120)
    await page.mouse.wheel(0, 300)
    await frame!.waitForFunction((prev) => window.scrollY > prev + 50, yBefore, { timeout: 5_000 })

    // Item 8: Left outline pane scrolls cleanly with bottom clearance above resize handle.
    const outlinePane = page.getByTestId('outline-scroll-pane')
    const overflowY = await outlinePane.evaluate((el) => getComputedStyle(el).overflowY)
    expect(['auto', 'scroll']).toContain(overflowY)
    await outlinePane.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    const lastNodeBox = await page.locator('[data-outline-node="card-12"]').boundingBox()
    const resizerBox = await page.getByTestId('left-pane-resizer').boundingBox()
    expect(lastNodeBox).not.toBeNull()
    expect(resizerBox).not.toBeNull()
    expect(lastNodeBox!.y + lastNodeBox!.height).toBeLessThanOrEqual(resizerBox!.y + 1)

    expect(errors).toEqual([])
  }, 60_000)
})
