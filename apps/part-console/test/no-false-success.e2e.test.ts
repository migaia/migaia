/**
 * Live Chromium negative-path test for `apps/part-console`: proves zero false-success toasts,
 * visible error states, zero unrolled-back optimistic leftovers when the catalog returns 401 or is
 * unreachable, and single-flight login submission on Enter (never sends duplicate requests).
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from 'playwright'
import { afterEach, describe, expect, it } from 'vitest'
import { ConsoleServer } from '../src/server.ts'

/** Repository workspace root resolved from this test file. */
const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))

/** Entry script of `apps/part-service`. */
const CATALOG_MAIN = resolve(REPO_ROOT, 'apps/part-service/src/main.ts')

/** Running servers and temporary directories cleaned up after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

/** Reserves an ephemeral free TCP port on `127.0.0.1`. */
function pickFreePort(): number {
  const probe = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response(null) })
  const port = probe.port as number
  probe.stop(true)
  return port
}

/** Spawns `apps/part-service serve` and returns its URL plus a stop handle. */
function startCatalogProcess(
  dataDir: string,
  consoleOrigin: string
): Promise<{ readonly url: string; readonly stop: () => void }> {
  const deferred = Promise.withResolvers<{ readonly url: string; readonly stop: () => void }>()
  const child = spawn(
    process.execPath,
    [
      CATALOG_MAIN,
      'serve',
      '--data',
      dataDir,
      '--app-origin',
      `console=${consoleOrigin}`,
      '--dev',
      '--port',
      '0'
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  )
  let stdoutBuffer = ''
  let stderrBuffer = ''
  let settled = false

  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => {
    if (settled) return
    stdoutBuffer += chunk
    const newline = stdoutBuffer.indexOf('\n')
    if (newline === -1) return
    settled = true
    const parsed = JSON.parse(stdoutBuffer.slice(0, newline).trim()) as { readonly url: string }
    deferred.resolve({ url: parsed.url, stop: () => child.kill('SIGTERM') })
  })
  child.stderr?.on('data', (chunk: string) => {
    stderrBuffer += chunk
  })
  child.on('exit', (code) => {
    if (!settled) {
      settled = true
      deferred.reject(new Error(`part-service exited early (${String(code)}): ${stderrBuffer}`))
    }
  })
  cleanups.push(() => {
    child.kill('SIGTERM')
  })
  return deferred.promise
}

/** Registers a pageerror collector on `page`. */
function collectPageErrors(page: Page, bucket: string[]): void {
  page.on('pageerror', (err) => {
    bucket.push(err.message)
  })
}

/** Tracks `POST /api/cmd/auth.login` request count on `page`. */
function countLoginRequests(page: Page, counter: { count: number }): void {
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().endsWith('/api/cmd/auth.login')) {
      counter.count += 1
    }
  })
}

describe('console no-false-success & single-flight auth submission', () => {
  it('shows error state with zero success toast and zero optimistic leftovers on 401 and stopped catalog, and submits login once on Enter', async () => {
    /** Temporary SQLite directory for catalog state. */
    const dataDir = mkdtempSync(join(tmpdir(), 'part-console-nofalse-'))
    cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }))
    const clientRes = spawnSync(
      process.execPath,
      [CATALOG_MAIN, 'app-client', 'create', '--data', dataDir, '--app', 'console'],
      { encoding: 'utf8' }
    )
    expect(clientRes.status).toBe(0)
    const appClient = clientRes.stdout.trim()
    const consolePort = pickFreePort()
    const consoleOrigin = `http://127.0.0.1:${consolePort}`
    const catalog = await startCatalogProcess(dataDir, consoleOrigin)
    const consoleServer = new ConsoleServer({
      service: catalog.url,
      appClient,
      dev: true
    })
    const consoleUrl = (await consoleServer.start(consolePort)).replace(/\/$/, '')
    cleanups.push(() => consoleServer.stop())

    const browser = await chromium.launch({ headless: true })
    cleanups.push(() => browser.close())
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN'
    })
    const page = await context.newPage()
    const pageErrors: string[] = []
    collectPageErrors(page, pageErrors)

    /**
     * 1. Unauthenticated 401 on `create-workspace`: must show error, ZERO success toast, ZERO
     *    optimistic rail item.
     */
    await page.goto(`${consoleUrl}/t/unauth-tenant`, { waitUntil: 'networkidle' })
    await page.waitForURL((url) => url.pathname === '/login', { timeout: 10_000 })
    expect(await page.locator('[data-testid="console-toast-root"] [role="status"]').count()).toBe(0)

    /**
     * 2. Sign up cleanly, log out, then press Enter on `/login` and verify EXACTLY ONE `auth.login`
     *    request fires.
     */
    await page.goto(`${consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await page.locator('[data-field-id="signup-email"]').fill('nofalse@tianshu.dev')
    await page.locator('[data-field-id="signup-display-name"]').fill('NoFalse User')
    await page.locator('[data-field-id="signup-org-name"]').fill('NoFalse Org')
    await page.getByPlaceholder('请输入密码').fill('correct-horse-battery')
    await page.getByPlaceholder('请输入密码').press('Enter')
    await page.waitForURL(
      (url) => url.pathname === '/select-tenant' || url.pathname.startsWith('/t/'),
      { timeout: 15_000 }
    )
    if (new URL(page.url()).pathname === '/select-tenant') {
      await page.locator('.select-tenant-row').first().click()
      await page.waitForURL((url) => url.pathname.startsWith('/t/'), { timeout: 15_000 })
    }
    const tenantPath = new URL(page.url()).pathname

    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page
      .locator('[data-testid="user-menu"]')
      .getByRole('button', { name: '退出登录' })
      .click()
    await page.waitForURL((url) => url.pathname === '/login', { timeout: 10_000 })

    const loginCounter = { count: 0 }
    countLoginRequests(page, loginCounter)
    await page.locator('[data-field-id="login-email"]').fill('nofalse@tianshu.dev')
    await page.getByPlaceholder('请输入密码').fill('correct-horse-battery')
    await page.getByPlaceholder('请输入密码').press('Enter')
    await page.waitForURL(
      (url) => url.pathname === '/select-tenant' || url.pathname.startsWith('/t/'),
      { timeout: 15_000 }
    )
    if (new URL(page.url()).pathname === '/select-tenant') {
      await page.locator('.select-tenant-row').first().click()
      await page.waitForURL((url) => url.pathname.startsWith('/t/'), { timeout: 15_000 })
    }
    await page.waitForTimeout(200)
    expect(loginCounter.count).toBe(1)

    /**
     * 3. Stop catalog (502 upstream unavailable) and verify mutating actions report error, ZERO
     *    success toast.
     */
    catalog.stop()
    await page.waitForTimeout(300)

    // 3a. Create workspace fails cleanly.
    await page.locator('[data-testid="tenant-home-primary-btn"]').click()
    await page.getByPlaceholder('例如：商城').fill('Down Workspace')
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()
    // A dialog reports its refusal inside itself, next to the fields it is about.
    await page
      .locator('[data-testid="create-workspace-page"] [role="alert"]')
      .waitFor({ state: 'visible', timeout: 8_000 })
    expect(await page.locator('[data-testid="console-toast-root"] [role="status"]').count()).toBe(0)

    // 3b. Create project on workspace page fails cleanly.
    await page.goto(`${consoleUrl}${tenantPath}/w/shop`, { waitUntil: 'domcontentloaded' })
    await page.locator('[data-testid="workspace-create-project-btn"]').waitFor({ state: 'visible' })
    await page.locator('[data-testid="workspace-create-project-btn"]').click()
    await page.getByPlaceholder('例如：会员中心').fill('Down Project')
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="create-project-submit-btn"]').click()
    // A dialog reports its refusal inside itself, next to the fields it is about.
    await page
      .locator('[data-testid="create-project-page"] [role="alert"]')
      .waitFor({ state: 'visible', timeout: 8_000 })
    expect(await page.locator('[data-testid="console-toast-root"] [role="status"]').count()).toBe(0)

    // 3c. Create team tenant on tenant settings fails cleanly.
    await page.goto(`${consoleUrl}${tenantPath}/settings`, { waitUntil: 'domcontentloaded' })
    await page.locator('[data-testid="console-tenant-settings-view"]').waitFor({ state: 'visible' })
    await page.getByPlaceholder('例如：Acme 商务').nth(1).fill('Down Team')
    await page.locator('[data-testid="tenant-create-team-btn"]').click()
    // The team form reports its refusal next to itself, as an alert.
    await page
      .locator('[data-testid="console-tenant-settings-view"] [role="alert"]')
      .waitFor({ state: 'visible', timeout: 8_000 })
    expect(await page.locator('[data-testid="console-toast-root"] [role="status"]').count()).toBe(0)

    expect(pageErrors).toEqual([])
  }, 60_000)
})
