/**
 * Addendum 27 §2.5 + Addendum 28 §2 Items 7–8 Editor capabilities Chromium test: opens a fresh
 * `admin`-style project in Chromium and verifies via real UI interactions:
 *
 * 1. Item 7: Catalog project record title (`Acme Orders App 副本`) takes priority over stale
 *    `part.project.json` title; 0 problems, 0 `"[object Object]"`, `$t` prop editing, responsive
 *    `1280` -> `390` switch, and live preview rendering.
 * 2. Layout editor: responsive flex/grid layout applied via Inspector persists to `PUT /tree`.
 * 3. Typed binding picker: binding a node prop to a declared store field via UI persists.
 * 4. List & form builders: model-driven form & table columns generation via UI persists.
 * 5. Page settings: editing page route & title via Page Settings panel persists.
 * 6. Overlays: toggling overlay open/close preview state in Inspector.
 * 7. States: editing `disabled` visual state className in Inspector persists.
 * 8. Outline reorder: reordering sibling nodes via Structure toolbar updates outline & persists.
 */
import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { chromium, type Browser } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'
import { CatalogHeader } from '../src/text.ts'

/** Fresh admin-style starter project with stale manifest title, store, model, `$t`, and 2 siblings. */
const ADMIN_FILES: Readonly<Record<string, string>> = {
  'part.project.json': JSON.stringify({
    id: 'orders',
    name: 'orders',
    title: 'Stale Manifest Title'
  }),
  'part.config.ts': `import { defineProjectConfig } from '@migaia/part-host'
export default defineProjectConfig({ plugins: ['shadcn'] })\n`,
  'messages/common.ts': `import { defineMessages } from '@migaia/part-host'
export const commonMessages = {
  en: { title: 'Orders Dashboard', subtitle: 'Live overview' },
  zh: { title: '订单管理台', subtitle: '实时概览' }
} as const
export default defineMessages({ defaultLocale: 'en', catalogs: 'commonMessages' })\n`,
  'models/order.ts': `import { defineModel } from '@migaia/part-host'
export default defineModel({
  fields: {
    id: { type: 'string', default: '' },
    customer: { type: 'string', default: '' },
    status: { type: 'string', default: '' }
  }
})\n`,
  'stores/orders-state.ts': `import { defineStore } from '@migaia/part-host'
export const initialOrders = { heading: 'Live Orders', search: '', rows: [] }
export default defineStore({
  initial: 'initialOrders',
  fields: { heading: 'string', search: 'string', rows: 'array' }
})\n`,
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
        },
        {
          id: 'orders-table',
          part: 'shadcn:table',
          props: { columns: [{ key: 'id', header: 'ID' }] }
        }
      ]
    }
  })
}

/** SHA-256 hex digest helper for stub catalog blobs. */
function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

/** Reads the full UTF-8 request body from an HTTP request. */
async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(Buffer.from(chunk as Uint8Array))
  return Buffer.concat(chunks).toString('utf8')
}

/** Starts a stub catalog server serving `ADMIN_FILES` and recording every `PUT /tree` page write. */
async function startStubCatalog(): Promise<{
  readonly url: string
  readonly writtenPages: Record<string, unknown>[]
  readonly close: () => Promise<void>
}> {
  const blobs = new Map<string, string>()
  let entries = Object.entries(ADMIN_FILES).map(([path, content]) => {
    const hash = sha256(content)
    blobs.set(hash, content)
    return { path, hash, size: Buffer.byteLength(content, 'utf8') }
  })
  let rev = 1
  const writtenPages: Record<string, unknown>[] = []

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (url.pathname === '/cmd/editor.redeem') {
        res.writeHead(200, {
          'content-type': 'application/json',
          [CatalogHeader.sessionSet]: 'sid-cap-1',
          [CatalogHeader.sessionMaxAge]: '3600'
        })
        res.end(
          JSON.stringify({ output: { tenant: 'acme', workspace: 'main', project: 'orders' } })
        )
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
            output: { items: [{ id: 'orders', title: 'Acme Orders App 副本', name: 'orders' }] }
          })
        )
        return
      }
      if (url.pathname.endsWith('/tree') && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ rev, files: entries }))
        return
      }
      if (url.pathname.endsWith('/tree') && req.method === 'PUT') {
        const raw = await readBody(req)
        try {
          const body = JSON.parse(raw) as {
            readonly changes?: readonly { readonly path?: string; readonly content?: string }[]
          }
          for (const change of body.changes ?? []) {
            if (typeof change.path === 'string' && typeof change.content === 'string') {
              const hash = sha256(change.content)
              blobs.set(hash, change.content)
              entries = [
                ...entries.filter((e) => e.path !== change.path),
                { path: change.path, hash, size: Buffer.byteLength(change.content, 'utf8') }
              ]
              if (change.path === 'pages/home.json') {
                writtenPages.push(JSON.parse(change.content) as Record<string, unknown>)
              }
            }
          }
        } catch {
          // Ignore malformed test body.
        }
        rev += 1
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, output: { rev }, rev }))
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
    })()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as { port: number }
  return {
    url: `http://127.0.0.1:${addr.port}`,
    writtenPages,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

/** Polls until `writtenPages` contains a page satisfying `predicate`. */
async function waitForPersistedPage(
  writtenPages: readonly Record<string, unknown>[],
  predicate: (page: Record<string, unknown>) => boolean,
  timeoutMs = 10_000
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    for (let i = writtenPages.length - 1; i >= 0; i -= 1) {
      const candidate = writtenPages[i]!
      if (predicate(candidate)) return candidate
    }
    await new Promise((r) => setTimeout(r, 80))
  }
  throw new Error(`Timed out waiting for persisted page write (writes=${writtenPages.length})`)
}

let sharedBrowser: Browser | null = null
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
})

afterAll(async () => {
  if (sharedBrowser) await sharedBrowser.close()
})

describe('Addendum 27 §2.5 & Addendum 28 §2 Items 7–8 Editor capabilities', () => {
  it('verifies catalog title priority, $t editing, responsive switch, layout, binding, form/columns, page settings, overlay, states, and outline reorder', async () => {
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
    const context = await sharedBrowser.newContext({ viewport: { width: 1280, height: 900 } })
    cleanups.push(() => context.close())
    await context.addCookies([{ name: 'part_editor_sid', value: 'sid-cap-1', url: origin }])
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))

    await page.goto(`${origin}/?lang=zh`, { waitUntil: 'domcontentloaded' })
    const tInput = page.getByTestId('prop-t-input-title')
    await tInput.waitFor({ state: 'visible', timeout: 20_000 })

    // 0. Item 7: Real catalog record title takes priority over stale `part.project.json` title.
    const topBarTitle = await page.getByTestId('target-switch').textContent()
    expect(topBarTitle?.trim()).toBe('Acme Orders App 副本')
    expect(await page.getByTestId('editor-problems-btn').count()).toBe(0)

    // 1. `$t` prop renders cleanly (never "[object Object]") and edits cleanly.
    expect(await tInput.inputValue()).toBe('common:title')
    const allBodyText = await page.evaluate(() => document.body.innerText)
    expect(allBodyText).not.toContain('[object Object]')
    await tInput.fill('common:subtitle')
    expect(await tInput.inputValue()).toBe('common:subtitle')

    // 2. Responsive width switcher (1280 -> 390) + live preview iframe.
    const frame = page.getByTestId('canvas-device-frame')
    expect(await frame.getAttribute('data-device-width')).toBe('desktop')
    await page.getByTestId('seg-device-width').getByRole('button', { name: '390' }).click()
    expect(await frame.getAttribute('data-device-width')).toBe('mobile')

    const iframe = page.frameLocator('iframe[title="Live preview"]')
    await iframe.locator('#app').waitFor({ state: 'visible', timeout: 15_000 })
    expect(await iframe.locator('body').innerText()).toContain('Orders Dashboard')

    // 3. Layout editor: apply responsive layout on selected node and verify persistence.
    const expressive = page.getByTestId('studio-expressive-inspector')
    await expressive.waitFor({ state: 'visible', timeout: 10_000 })
    await expressive.getByRole('button', { name: /应用到 desktop|Apply to desktop/ }).click()
    await waitForPersistedPage(catalog.writtenPages, (p) => {
      const root = p.root as {
        readonly children?: readonly {
          readonly style?: Record<string, unknown>
          readonly data?: Record<string, unknown>
        }[]
      }
      return (
        root.children?.[0]?.style?.display === 'flex' &&
        typeof root.children?.[0]?.data?.['responsive-desktop'] === 'string'
      )
    })

    // 4. States: set `disabled` state className via Inspector and verify persistence.
    await expressive.getByRole('button', { name: 'disabled', exact: true }).click()
    await expressive.getByLabel('State className').fill('opacity-50')
    await expressive.getByRole('button', { name: /保存|Set/ }).click()
    await waitForPersistedPage(catalog.writtenPages, (p) => {
      const root = p.root as {
        readonly children?: readonly {
          readonly className?: string
          readonly data?: Record<string, unknown>
        }[]
      }
      return (
        root.children?.[0]?.data?.['state-disabled'] === 'opacity-50' &&
        (root.children?.[0]?.className ?? '').includes('disabled:opacity-50')
      )
    })

    // 5. Overlays: toggle overlay preview open and closed.
    const overlayBtn = expressive.getByRole('button', { name: /预览浮层打开|Preview Overlay/ })
    await overlayBtn.click()
    await expressive.getByRole('button', { name: /关闭浮层预览|Close Overlay/ }).waitFor({
      state: 'visible'
    })

    // 6. List & form builders: map model columns on `orders-table` and generate model form on `hero-1`.
    await page.locator('[data-outline-node="orders-table"]').click()
    await expressive.getByRole('button', { name: /映射列|Cols/ }).click()
    await waitForPersistedPage(catalog.writtenPages, (p) => {
      const root = p.root as {
        readonly children?: readonly { readonly props?: { readonly columns?: unknown[] } }[]
      }
      return (
        Array.isArray(root.children?.[1]?.props?.columns) &&
        root.children[1].props.columns.length >= 2
      )
    })
    await page.locator('[data-outline-node="hero-1"]').click()
    await expressive.getByRole('button', { name: /生成表单|Form/ }).click()
    await waitForPersistedPage(catalog.writtenPages, (p) => {
      const root = p.root as {
        readonly children?: readonly { readonly form?: { readonly model?: string } }[]
      }
      return root.children?.[0]?.form?.model === 'order'
    })

    // 7. Page settings: edit route & title and verify persistence.
    const pageSettings = page.getByTestId('studio-page-settings')
    await pageSettings.getByLabel('Page route').fill('/orders-overview')
    await pageSettings.getByLabel('Page title').fill('Orders Overview')
    await pageSettings.getByRole('button', { name: /保存页面设置|Save Page Settings/ }).click()
    await waitForPersistedPage(
      catalog.writtenPages,
      (p) => p.route === '/orders-overview' && p.title === 'Orders Overview'
    )

    // 8. Typed binding picker: bind `hero-1` title prop to `orders-state.heading`.
    const propRowSelect = page
      .locator('label[for="prop-input-title"]')
      .locator('..')
      .getByRole('combobox')
    await propRowSelect.click()
    await page.getByRole('option', { name: /orders-state\.heading/ }).click()
    await waitForPersistedPage(catalog.writtenPages, (p) => {
      const root = p.root as {
        readonly children?: readonly {
          readonly bind?: { readonly title?: { readonly store?: string; readonly select?: string } }
        }[]
      }
      return (
        root.children?.[0]?.bind?.title?.store === 'orders-state' &&
        root.children?.[0]?.bind?.title?.select === 'heading'
      )
    })

    // 9. Outline reorder: move `hero-1` down past `orders-table` and verify outline + persistence.
    await page.getByTestId('btn-node-move-down').click()
    await waitForPersistedPage(catalog.writtenPages, (p) => {
      const root = p.root as { readonly children?: readonly { readonly id: string }[] }
      return root.children?.[0]?.id === 'orders-table' && root.children?.[1]?.id === 'hero-1'
    })
    await page.waitForFunction(() => {
      const ids = Array.from(document.querySelectorAll('[data-outline-node]')).map((el) =>
        el.getAttribute('data-outline-node')
      )
      return ids.indexOf('orders-table') >= 0 && ids.indexOf('orders-table') < ids.indexOf('hero-1')
    })

    expect(errors).toEqual([])
  }, 60_000)
})
