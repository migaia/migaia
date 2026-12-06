/**
 * Layout designer in the real editor stack: `part-service serve --dev` and `EditorServer` with a
 * fresh user, workspace and admin project, launched through an `editor.launch` ticket. The designer
 * is composed in editor metadata around the `studio:layout-board` surface; this drives every
 * control it wires: the grid and name fields (typed text committed on Enter or blur), the region
 * inspector (cell, kind, scale axis and size, rename), saving, applying the layout to a page, and
 * the removal confirmation of a region holding page content (cancel keeps it, confirm moves the
 * content).
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'

/** Monorepo root resolved relative to this test file. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
/** Real `part-service` CLI entry. */
const CATALOG_MAIN = join(REPO_ROOT, 'apps', 'part-service', 'src', 'main.ts')

let sharedBrowser: Browser | undefined
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
})

afterAll(async () => {
  if (sharedBrowser) {
    await sharedBrowser.close()
    sharedBrowser = undefined
  }
})

/** Runs a one-shot `part-service` CLI subcommand and returns trimmed stdout. */
async function runCatalogCli(args: readonly string[]): Promise<string> {
  return new Promise<string>((resolveOut, rejectOut) => {
    const proc = spawn('bun', [CATALOG_MAIN, ...args], {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let out = ''
    let err = ''
    proc.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString('utf8')
    })
    proc.stderr.on('data', (chunk: Buffer) => {
      err += chunk.toString('utf8')
    })
    proc.on('error', rejectOut)
    proc.on('exit', (code) => {
      if (code === 0) resolveOut(out.trim())
      else rejectOut(new Error(`part-service ${args.join(' ')} exited ${code}: ${err}`))
    })
  })
}

/** Spawns real `part-service serve --dev` on an ephemeral port. */
async function spawnCatalogDevServer(
  dataDir: string,
  consoleOrigin: string,
  editorOrigin: string
): Promise<{ readonly serviceUrl: string; readonly proc: ChildProcess }> {
  return new Promise((resolveReady, rejectReady) => {
    const proc = spawn(
      'bun',
      [
        CATALOG_MAIN,
        'serve',
        '--dev',
        '--data',
        dataDir,
        '--port',
        '0',
        '--app-origin',
        `console=${consoleOrigin}`,
        '--app-origin',
        `editor=${editorOrigin}`,
        '--allow-origin',
        consoleOrigin,
        '--allow-origin',
        editorOrigin
      ],
      { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    let stdoutBuf = ''
    let stderrBuf = ''
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        proc.kill('SIGTERM')
        rejectReady(new Error(`Timed out waiting for part-service serve --dev:\n${stderrBuf}`))
      }
    }, 30_000)
    proc.stdout.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8')
      for (const line of stdoutBuf.split('\n')) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('{')) continue
        try {
          const parsed = JSON.parse(trimmed) as { readonly url?: string }
          if (typeof parsed.url === 'string' && parsed.url.startsWith('http://')) {
            if (!settled) {
              settled = true
              clearTimeout(timer)
              resolveReady({ serviceUrl: parsed.url, proc })
            }
            return
          }
        } catch {
          // Wait for complete JSON line.
        }
      }
    })
    proc.stderr.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf8')
    })
    proc.on('error', (err) => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        rejectReady(err)
      }
    })
    proc.on('exit', (code) => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        rejectReady(new Error(`part-service exited early (${code}):\n${stderrBuf}`))
      }
    })
  })
}

/** Calls a JSON catalog command over HTTP. */
async function catalogCmd(
  serviceUrl: string,
  path: string,
  body: Record<string, unknown>,
  headers: Record<string, string>
): Promise<{
  readonly status: number
  readonly body: Record<string, unknown>
  readonly headers: Headers
}> {
  const res = await fetch(`${serviceUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ input: body })
  })
  const parsed = (await res.json().catch(() => ({}))) as Record<string, unknown>
  return { status: res.status, body: parsed, headers: res.headers }
}

/** Extracts the one-time launch ticket from an `editor.launch` response. */
function extractLaunchTicket(body: Record<string, unknown>): string {
  const output = body.output as { readonly url?: string; readonly ticket?: string } | undefined
  if (typeof output?.ticket === 'string') return output.ticket
  if (typeof output?.url === 'string') {
    const hash = new URL(output.url).hash.replace(/^#/, '')
    const ticket = new URLSearchParams(hash).get('ticket')
    if (ticket) return ticket
  }
  throw new Error(`editor.launch returned no ticket: ${JSON.stringify(body)}`)
}

/** Types `value` into the field `testId` and commits it with `key` (Enter submits, Tab blurs). */
async function commitField(
  page: Page,
  testId: string,
  value: string,
  key: 'Enter' | 'Tab' = 'Enter'
): Promise<void> {
  await page.getByTestId(testId).fill(value)
  await page.getByTestId(testId).press(key)
}

describe('layout designer in the real editor', () => {
  it('edits, saves, applies and confirms removals through the metadata designer', async () => {
    const dataDir = realpathSync(mkdtempSync(join(tmpdir(), 'part-editor-cap-real-')))
    cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }))
    mkdirSync(dataDir, { recursive: true })

    const consoleOrigin = 'http://127.0.0.1:5173'
    const editorPortProbe = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: () => new Response()
    })
    const editorPort = editorPortProbe.port as number
    await editorPortProbe.stop(true)
    const editorOrigin = `http://127.0.0.1:${editorPort}`

    const consoleClient = await runCatalogCli([
      'app-client',
      'create',
      '--data',
      dataDir,
      '--app',
      'console'
    ])
    const editorClient = await runCatalogCli([
      'app-client',
      'create',
      '--data',
      dataDir,
      '--app',
      'editor'
    ])

    const { serviceUrl, proc } = await spawnCatalogDevServer(dataDir, consoleOrigin, editorOrigin)
    cleanups.push(async () => {
      proc.kill('SIGTERM')
      await new Promise<void>((done) => {
        const t = setTimeout(() => {
          proc.kill('SIGKILL')
          done()
        }, 3_000)
        proc.once('exit', () => {
          clearTimeout(t)
          done()
        })
      })
    })

    const editorServer = new EditorServer({
      service: serviceUrl,
      editorOrigin,
      appClient: editorClient
    })
    await editorServer.start(editorPort)
    cleanups.push(() => editorServer.stop())

    const consoleHeaders = { origin: consoleOrigin, 'ts-app-client': consoleClient }
    const signup = await catalogCmd(
      serviceUrl,
      '/cmd/auth.signup',
      { email: 'lin.wei@example.com', displayName: 'Lin Wei', password: 'password-123456' },
      consoleHeaders
    )
    expect(signup.status).toBe(200)
    const sid = signup.headers.get('ts-session-set') ?? ''
    const authedHeaders = { ...consoleHeaders, 'ts-authorization': `Session ${sid}` }

    const me = await catalogCmd(serviceUrl, '/cmd/auth.me', {}, authedHeaders)
    const tenants =
      (
        me.body as {
          readonly output?: {
            readonly tenants?: readonly {
              readonly id: string
              readonly name?: string
              readonly role?: string
            }[]
          }
        }
      ).output?.tenants ?? []
    const userTenant = tenants.find((t) => t.name !== 'Demo' && t.role !== 'member') ?? tenants[0]!

    const wsRes = await catalogCmd(
      serviceUrl,
      `/t/${userTenant.id}/cmd/org.createWorkspace`,
      { idempotencyKey: 'ws-shop-designer', id: 'shop', title: 'Shop' },
      authedHeaders
    )
    expect([200, 409]).toContain(wsRes.status)

    const projRes = await catalogCmd(
      serviceUrl,
      `/t/${userTenant.id}/w/shop/cmd/org.createProject`,
      {
        idempotencyKey: 'proj-shop-admin-designer',
        id: 'shop-admin',
        title: 'Shop Admin',
        preset: 'admin'
      },
      authedHeaders
    )
    expect(projRes.status).toBe(200)

    const launchRes = await catalogCmd(
      serviceUrl,
      `/t/${userTenant.id}/w/shop/cmd/editor.launch`,
      { project: 'shop-admin' },
      authedHeaders
    )
    expect(launchRes.status).toBe(200)
    const ticket = extractLaunchTicket(launchRes.body)

    if (!sharedBrowser) sharedBrowser = await chromium.launch({ headless: true })
    const context = await sharedBrowser.newContext({ viewport: { width: 1280, height: 900 } })
    cleanups.push(() => context.close())
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))

    await page.goto(`${editorOrigin}/launch?lang=zh#ticket=${encodeURIComponent(ticket)}`, {
      waitUntil: 'domcontentloaded'
    })
    // Ready once the outline lists the starter card the editor selects first.
    const starterCard = page.locator('[data-outline-node="hero-1"]').first()
    await starterCard.waitFor({ state: 'visible', timeout: 25_000 })
    /** Region tiles on the board. */
    const regions = page.locator('[data-testid="layout-region"]')

    // Open a new layout: the region inspector sits in the designer's side column.
    await page.getByTestId('editor-add-layout-btn').click()
    await page.getByTestId('layout-designer').waitFor({ state: 'visible', timeout: 10_000 })
    expect(
      await page
        .locator(
          '[data-testid="layout-designer"] [data-testid="layout-designer-aside"] [data-testid="layout-region-inspector"]'
        )
        .count()
    ).toBe(1)

    // Grid fields: the region count adds regions, the column count reshapes the board.
    await commitField(page, 'layout-region-count', '2')
    await expect.poll(() => regions.count(), { timeout: 5_000 }).toBe(2)
    await commitField(page, 'layout-columns', '6', 'Tab')
    await expect
      .poll(() => page.getByTestId('layout-board').getAttribute('style'), { timeout: 5_000 })
      .toContain('repeat(6,')

    // Region inspector: a typed span resizes the region through the grid engine.
    await regions.first().click()
    await expect
      .poll(() => page.getByTestId('region-id').inputValue(), { timeout: 5_000 })
      .toBe('region-1')
    await commitField(page, 'region-w', '3')
    await expect
      .poll(() => regions.first().evaluate((el) => (el as HTMLElement).style.gridColumn), {
        timeout: 5_000
      })
      .toBe('1 / span 3')

    // Kind, axis and minimum size of a scale region; renaming keeps it selected.
    await page.getByTestId('region-kind').click()
    await page.locator('[role="option"]').nth(2).click()
    await page.getByTestId('scale-axis-y').click()
    await expect
      .poll(() => page.getByTestId('scale-axis-y').getAttribute('aria-pressed'), { timeout: 5_000 })
      .toBe('true')
    await commitField(page, 'scale-min-width', '120')
    await expect.poll(() => page.getByTestId('scale-min-width').inputValue()).toBe('120')
    await commitField(page, 'region-id', 'main')
    await expect
      .poll(() => regions.evaluateAll((els) => els.map((e) => e.getAttribute('data-region-id'))))
      .toEqual(['main', 'region-2'])
    await expect.poll(() => page.getByTestId('region-id').inputValue()).toBe('main')

    // Names and save: the saved source appears with its path.
    await commitField(page, 'layout-name-en', 'Board', 'Tab')
    await commitField(page, 'layout-name-zh', '看板', 'Tab')
    await page.getByTestId('layout-save').click()
    await page.getByTestId('layout-code').waitFor({ state: 'visible', timeout: 15_000 })
    expect(await page.getByTestId('layout-code-path').innerText()).toBe('layouts/board.ts')

    // Apply to a page, so the primary region holds page content.
    await page.getByTestId('layout-apply-page').click()
    await page.locator('[role="option"]').filter({ hasText: 'settings' }).click()
    await expect
      .poll(() => page.getByTestId('layout-apply-page').innerText(), { timeout: 15_000 })
      .toBe('settings')

    // Deleting the primary region asks first; cancel keeps it, confirm moves the content.
    await regions.filter({ hasText: '放置页面内容' }).click()
    await page.getByTestId('region-delete').click()
    await page.locator('[role="alertdialog"]').waitFor({ state: 'visible', timeout: 5_000 })
    await page.getByTestId('layout-removal-cancel').click()
    await page.locator('[role="alertdialog"]').waitFor({ state: 'hidden', timeout: 5_000 })
    expect(await regions.count()).toBe(2)
    await page.getByTestId('region-delete').click()
    await page.getByTestId('layout-removal-confirm').click()
    await expect.poll(() => regions.count(), { timeout: 10_000 }).toBe(1)
    expect(await regions.first().innerText()).toContain('放置页面内容')

    // Closing returns the node inspector to its place.
    await page.getByTestId('layout-designer-close').click()
    await page.getByTestId('layout-designer').waitFor({ state: 'detached', timeout: 5_000 })
    expect(errors).toEqual([])
  })
})
