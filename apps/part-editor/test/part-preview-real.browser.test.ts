/**
 * Real single-part preview browser test: verifies that `/__preview/?part-preview=<id>` renders ONLY
 * the requested part (across platform `shadcn:*`, `graphics:*`, `layout:*`, and project-local parts
 * including a throwing `crash-box`) inside the project's single preview runtime — NEVER rendering
 * the full project page — and that distinct parts produce distinct rendered DOM.
 */
import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { chromium, type Browser } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'
import { CatalogHeader } from '../src/text.ts'

/** Project declaring platform plugins + 2 project-local parts (`hero-cta`, `crash-box`). */
const PROJECT_FILES: Readonly<Record<string, string>> = {
  'part.config.ts': `import { defineProjectConfig } from '@migaia/part-host'
export default defineProjectConfig({
  plugins: ['shadcn', 'graphics', 'layout']
})\n`,
  'pages/orders.json': JSON.stringify({
    id: 'orders',
    route: '/',
    title: 'Orders',
    root: {
      id: 'orders-root',
      part: 'shadcn:card',
      props: { title: 'Built from pages/orders.json FULL_PAGE_SENTINEL' }
    }
  }),
  'parts/hero-cta/index.tsx': `import { definePart } from '@migaia/part-host'
export default definePart({
  component: 'HeroCta',
  props: { label: 'string' },
  editor: { examples: [{ label: 'PROJECT_HERO_CTA_EXAMPLE' }] }
})
export function HeroCta(p: { label?: string }) {
  return <button data-testid="hero-cta-el">{p.label ?? 'CTA'}</button>
}\n`,
  'parts/crash-box/index.tsx': `import { definePart } from '@migaia/part-host'
export default definePart({
  component: 'CrashBox',
  props: { shouldCrash: 'boolean' },
  editor: { examples: [{ shouldCrash: true }] }
})
export function CrashBox(p: { shouldCrash?: boolean }) {
  if (p.shouldCrash) throw new Error('Simulated part crash')
  return <div>Healthy</div>
}\n`
}

/** SHA-256 hex digest helper for stub catalog blobs. */
function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

/** Starts a stub catalog server serving `PROJECT_FILES` and editor auth/publish endpoints. */
async function startStubCatalog(): Promise<{
  readonly url: string
  readonly publishCalls: { readonly project: string; readonly env: string }[]
  readonly close: () => Promise<void>
}> {
  const blobs = new Map<string, string>()
  const entries = Object.entries(PROJECT_FILES).map(([path, content]) => {
    const hash = sha256(content)
    blobs.set(hash, content)
    return { path, hash, size: Buffer.byteLength(content, 'utf8') }
  })
  const publishCalls: { readonly project: string; readonly env: string }[] = []

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/cmd/editor.redeem') {
      res.writeHead(200, {
        'content-type': 'application/json',
        [CatalogHeader.sessionSet]: 'sid-preview-real-1',
        [CatalogHeader.sessionMaxAge]: '3600'
      })
      res.end(
        JSON.stringify({ output: { tenant: 'acme', workspace: 'main', project: 'orders-demo' } })
      )
      return
    }
    if (url.pathname === '/cmd/auth.me') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          output: {
            user: { id: 'u1', displayName: 'Tester' },
            editor: { tenant: 'acme', workspace: 'main', project: 'orders-demo' }
          }
        })
      )
      return
    }
    if (url.pathname.endsWith('/cmd/build.enqueue')) {
      const chunks: Buffer[] = []
      req.on('data', (c: Buffer) => chunks.push(c))
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
          readonly project?: string
          readonly env?: string
          readonly input?: { readonly project?: string; readonly env?: string }
        }
        publishCalls.push({
          project: body.project ?? body.input?.project ?? '',
          env: body.env ?? body.input?.env ?? ''
        })
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            output: {
              id: 'bld-1',
              status: 'succeeded',
              stagedUrl: '/t/acme/w/main/p/orders-demo/envs/staging'
            }
          })
        )
      })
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
    publishCalls,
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

describe('Single-part preview runtime & real Editor Publish', () => {
  it('renders 10 distinct parts via /__preview/?part-preview=<id> without full Orders page and publishes via /api/publish', async () => {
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
      body: JSON.stringify({ ticket: 'tkt-real-preview' })
    })
    expect(launch.status).toBe(200)

    if (!sharedBrowser) sharedBrowser = await chromium.launch({ headless: true })
    const context = await sharedBrowser.newContext({ viewport: { width: 1280, height: 800 } })
    cleanups.push(() => context.close())
    await context.addCookies([
      { name: 'part_editor_sid', value: 'sid-preview-real-1', url: origin }
    ])
    const page = await context.newPage()

    // 1. Open Editor and click real Publish button -> hits POST /api/publish -> catalog build.enqueue.
    await page.goto(`${origin}/?lang=zh`, { waitUntil: 'domcontentloaded' })
    await page.getByTestId('editor-publish-btn').waitFor({ state: 'visible', timeout: 20_000 })
    await page.getByTestId('editor-publish-btn').click()
    await page.waitForFunction(
      () => document.querySelector('[data-write-phase="saved"]') !== null,
      { timeout: 10_000 }
    )
    expect(catalog.publishCalls).toEqual([{ project: 'orders-demo', env: 'staging' }])

    const stateCheck = await page.evaluate(async () => {
      const r = await fetch('/__part/state')
      return (await r.json()) as { readonly error?: string }
    })
    expect(stateCheck.error).toBeUndefined()

    const pageErrors: string[] = []
    page.on('pageerror', (e) => pageErrors.push(e.message))

    // 2. Verify 10 distinct parts (platform shadcn, graphics, layout, project-local + crash-box)
    // render ONLY that single part inside the project's preview runtime (never FULL_PAGE_SENTINEL).
    const parts = [
      'shadcn:button',
      'shadcn:badge',
      'shadcn:input',
      'shadcn:card',
      'shadcn:tabs',
      'shadcn:switch',
      'graphics:dot-grid',
      'layout:splitter',
      'hero-cta',
      'crash-box'
    ]
    const signatures = new Set<string>()
    for (const partId of parts) {
      const res = await page.goto(
        `${origin}/__preview/?part-preview=${encodeURIComponent(partId)}`,
        { waitUntil: 'networkidle' }
      )
      expect(res?.status()).toBe(200)
      if (pageErrors.length > 0) throw new Error(`Page errors: ${pageErrors.join(' | ')}`)
      await page
        .locator(`[data-testid="single-part-preview-root"][data-part-id="${partId}"]`)
        .waitFor({ state: 'visible', timeout: 5_000 })
      const bodyText = await page.evaluate(() => document.body.innerText)
      expect(bodyText).not.toContain('FULL_PAGE_SENTINEL')
      expect(bodyText).not.toContain('Built from pages/orders.json')
      if (partId === 'hero-cta') {
        expect(bodyText).toContain('PROJECT_HERO_CTA_EXAMPLE')
      }
      if (partId === 'crash-box') {
        await page.getByTestId('single-part-preview-error').waitFor({ state: 'visible' })
      }
      const html = await page.locator('[data-testid="single-part-preview-root"]').innerHTML()
      signatures.add(html)
    }
    // Every single one of the 10 parts rendered distinct DOM.
    expect(signatures.size).toBe(10)
  }, 60_000)
})
