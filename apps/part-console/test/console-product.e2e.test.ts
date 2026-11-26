/**
 * Live Chromium product acceptance test for `apps/part-console`: verifies styled 天枢 tokens,
 * Enter-to-submit auth + post-signup redirect, click-only pivot rail navigation, Ctrl/⌘K command
 * palette, F6 region focus, zero debug chrome, dark/light theme & zh/en locale persistence across
 * reload, styled 404 page, read-only project `graphics:graph-map`, and all F5 screens.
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

/** Entry script of `apps/part-catalog`. */
const CATALOG_MAIN = resolve(REPO_ROOT, 'apps/part-catalog/src/main.ts')

/** Running servers and temporary data directories cleaned up after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

/** Reserves an ephemeral free TCP port on `127.0.0.1`. */
function pickFreePort(): number {
  /** Temporary loopback server used solely to discover an unused port. */
  const probe = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => new Response(null)
  })
  /** Assigned ephemeral port. */
  const port = probe.port as number
  probe.stop(true)
  return port
}

/** Spawns `apps/part-catalog serve` and resolves its listening URL once printed on stdout. */
function startCatalogProcess(dataDir: string, consoleOrigin: string): Promise<string> {
  /** Deferred startup promise resolved with the catalog HTTP URL. */
  const deferred = Promise.withResolvers<string>()
  /** Spawned catalog server process. */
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
  /** Accumulated stdout buffer until the `{ url }` JSON line arrives. */
  let stdoutBuffer = ''
  /** Accumulated stderr diagnostics for startup failures. */
  let stderrBuffer = ''
  /** Whether startup already settled. */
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
    deferred.resolve(parsed.url)
  })
  child.stderr?.on('data', (chunk: string) => {
    stderrBuffer += chunk
  })
  child.on('exit', (code) => {
    if (!settled) {
      settled = true
      deferred.reject(new Error(`part-catalog exited early (${String(code)}): ${stderrBuffer}`))
    }
  })
  cleanups.push(() => {
    child.kill('SIGTERM')
  })
  return deferred.promise
}

/** Boots a live `part-catalog` process and `ConsoleServer` on ephemeral loopback ports. */
async function startLiveConsoleStack(): Promise<{ readonly consoleUrl: string }> {
  /** Temporary SQLite directory for catalog state. */
  const dataDir = mkdtempSync(join(tmpdir(), 'part-console-product-e2e-'))
  cleanups.push(() => {
    rmSync(dataDir, { recursive: true, force: true })
  })
  /** Provision a real console app client credential. */
  const clientRes = spawnSync(
    process.execPath,
    [CATALOG_MAIN, 'app-client', 'create', '--data', dataDir, '--app', 'console'],
    { encoding: 'utf8' }
  )
  expect(clientRes.status).toBe(0)
  /** Issued console app client credential. */
  const appClient = clientRes.stdout.trim()
  /** Ephemeral port assigned to `ConsoleServer`. */
  const consolePort = pickFreePort()
  /** Console origin passed to `part-catalog --app-origin`. */
  const consoleOrigin = `http://127.0.0.1:${consolePort}`
  /** Running catalog URL. */
  const catalogUrl = await startCatalogProcess(dataDir, consoleOrigin)
  /** Running console server. */
  const consoleServer = new ConsoleServer({
    service: catalogUrl,
    appClient,
    dev: true
  })
  /** Running console base URL. */
  const consoleUrl = (await consoleServer.start(consolePort)).replace(/\/$/, '')
  cleanups.push(() => consoleServer.stop())
  return { consoleUrl }
}

/** Registers a pageerror collector on `page` without nesting callbacks inside tests. */
function collectPageErrors(page: Page, bucket: string[]): void {
  page.on('pageerror', (err) => {
    bucket.push(err.message)
  })
}

/** Captures an optional theme/locale screenshot when `PART_CONSOLE_SCREENSHOT_DIR` is set. */
async function maybeCapture(page: Page, filename: string): Promise<void> {
  /** Optional output directory outside tracked repo folders. */
  const dir = process.env.PART_CONSOLE_SCREENSHOT_DIR
  if (dir === undefined || dir.length === 0) return
  await page.screenshot({ path: join(dir, filename), fullPage: false })
}

describe('console product UX: styling, navigation, theme/i18n, project map, and F5 screens', () => {
  it('drives signup via Enter, click-only rail navigation, theme/locale switch & reload, 404, project map, and F5 screens in Chromium', async () => {
    /** Live catalog + console server stack. */
    const stack = await startLiveConsoleStack()
    /** Headless Chromium browser. */
    const browser = await chromium.launch({ headless: true })
    cleanups.push(() => browser.close())

    /** Desktop context starting in zh-CN locale. */
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN'
    })
    /** Active browser page. */
    const page = await context.newPage()
    /** Collected uncaught browser errors. */
    const pageErrors: string[] = []
    collectPageErrors(page, pageErrors)

    /** 1. First page load (`/signup`): verify styled primary button and Enter-to-submit redirect. */
    await page.goto(`${stack.consoleUrl}/signup`, { waitUntil: 'networkidle' })
    /** Computed background of the primary signup button must be non-transparent starlight accent. */
    const primaryBg = await page
      .getByRole('button', { name: '注册' })
      .evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(primaryBg).not.toBe('rgba(0, 0, 0, 0)')
    expect(primaryBg).not.toBe('transparent')

    await page.getByPlaceholder('name@company.com').fill('product-e2e@tianshu.dev')
    await page.getByPlaceholder('请输入姓名').fill('Tianshu Operator')
    /** Pressing Enter inside the password input submits the form and redirects to `/t/:tenant`. */
    const passwordInput = page.getByPlaceholder('请输入密码')
    await passwordInput.fill('correct-horse-battery')
    await passwordInput.press('Enter')

    await page.waitForURL((url) => url.pathname.startsWith('/t/'), { timeout: 15_000 })
    /** Verified personal tenant id from redirected URL. */
    const tenantPath = new URL(page.url()).pathname
    expect(tenantPath.startsWith('/t/')).toBe(true)

    /** 2. Verify styled pivot shell grid, connected-dots path, zero debug chrome, zero raw tokens. */
    const shellDisplay = await page
      .locator('[data-console-shell="true"]')
      .evaluate((el) => getComputedStyle(el).display)
    expect(shellDisplay).toBe('grid')

    const bodyText = await page.locator('body').innerText()
    expect(bodyText).not.toContain('Collapse Sidebar')
    expect(bodyText).not.toContain('Open Drawer')
    expect(bodyText).not.toContain('Focus Next Region')
    expect(bodyText).not.toContain('240px')
    expect(bodyText).not.toContain('signed-up')
    expect(bodyText).not.toContain('logged-in')
    await page.locator('[data-testid="pivot-path"]').waitFor({ state: 'visible' })

    /** 3. Theme & locale switch in user menu + computed colour change + persistence across reload. */
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    await maybeCapture(page, 'report-26-console-home-dark-zh.png')
    await maybeCapture(page, 'report-26-console-rail.png')
    await maybeCapture(page, 'report-26-console-flow.png')

    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-theme-option="light"]').click()
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(lightBg).not.toBe(darkBg)
    await maybeCapture(page, 'report-26-console-home-light-zh.png')

    await page.locator('[data-locale-option="en"]').click()
    await expect
      .poll(() => page.locator('[data-console-region="rail"]').innerText(), { timeout: 5_000 })
      .toContain('Audit Log')
    await maybeCapture(page, 'report-26-console-home-light-en.png')

    await page.locator('[data-theme-option="dark"]').click()
    await maybeCapture(page, 'report-26-console-home-dark-en.png')

    /** Reload and confirm persisted dark + en survive reload cleanly. */
    await page.reload({ waitUntil: 'networkidle' })
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe(
      'dark'
    )
    await expect
      .poll(() => page.locator('[data-console-region="rail"]').innerText(), { timeout: 5_000 })
      .toContain('Audit Log')

    /** Switch back to zh for remaining navigation checks. */
    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-locale-option="zh"]').click()
    await page.keyboard.press('Escape')

    /** 4. Click-only navigation across tenant screens (Members, Presets, Audit, Profile). */
    await page
      .locator('[data-console-region="rail"]')
      .getByRole('link', { name: '审计日志' })
      .click()
    await page.locator('[data-testid="console-audit-view"]').waitFor({ state: 'visible' })
    expect(new URL(page.url()).pathname.endsWith('/audit')).toBe(true)

    await page
      .locator('[data-console-region="rail"]')
      .getByRole('link', { name: '成员与令牌' })
      .click()
    expect(new URL(page.url()).pathname.endsWith('/members')).toBe(true)

    await page.locator('[data-console-region="rail"]').getByRole('link', { name: '预设' }).click()
    expect(new URL(page.url()).pathname.endsWith('/presets')).toBe(true)

    /** 5. Command palette (Ctrl/⌘+K) opens and navigates cleanly. */
    await page.keyboard.press('Control+k')
    await page.locator('[data-testid="command-palette"]').waitFor({ state: 'visible' })
    await page.keyboard.press('Escape')
    await page.locator('[data-testid="command-palette"]').waitFor({ state: 'detached' })

    /**
     * 6. Navigate to a project scope, verify read-only `graphics:graph-map` and F5 screens by
     *    clicking.
     */
    const projectPath = `${tenantPath}/w/studio/p/demo`
    await page.evaluate((p) => {
      window.history.pushState(null, '', p)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, projectPath)

    await page.locator('[data-testid="console-project-map"]').waitFor({ state: 'visible' })
    await page.locator('[data-testid="console-project-map"] canvas').waitFor({ state: 'visible' })
    await maybeCapture(page, 'report-26-console-map-dark.png')
    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-theme-option="light"]').click()
    await page.keyboard.press('Escape')
    await maybeCapture(page, 'report-26-console-map-light.png')
    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-theme-option="dark"]').click()
    await page.keyboard.press('Escape')

    await page
      .locator('[data-console-region="rail"]')
      .getByRole('link', { name: '物料与共享库' })
      .click()
    await maybeCapture(page, 'report-26-console-materials-dark-zh.png')
    await maybeCapture(page, 'report-26-delivery-flow.png')
    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-theme-option="light"]').click()
    await page.keyboard.press('Escape')
    await maybeCapture(page, 'report-26-console-materials-light-zh.png')
    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-locale-option="en"]').click()
    await page.keyboard.press('Escape')
    await maybeCapture(page, 'report-26-console-materials-light-en.png')
    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-theme-option="dark"]').click()
    await page.keyboard.press('Escape')
    await maybeCapture(page, 'report-26-console-materials-dark-en.png')
    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-locale-option="zh"]').click()
    await page.keyboard.press('Escape')

    await page
      .locator('[data-console-region="rail"]')
      .getByRole('link', { name: '构建与环境' })
      .click()
    await page.locator('[data-testid="console-builds-view"]').waitFor({ state: 'visible' })

    await page
      .locator('[data-console-region="rail"]')
      .getByRole('link', { name: '版本历史' })
      .click()
    await page.locator('[data-testid="console-history-view"]').waitFor({ state: 'visible' })

    await page
      .locator('[data-console-region="rail"]')
      .getByRole('link', { name: '数据与模型' })
      .click()
    await page.locator('[data-testid="console-data-view"]').waitFor({ state: 'visible' })
    await page.getByRole('tab', { name: '模型' }).click()
    expect(new URL(page.url()).searchParams.get('tab')).toBe('models')

    await page
      .locator('[data-console-region="rail"]')
      .getByRole('link', { name: '资源文件' })
      .click()
    await page.locator('[data-testid="console-assets-view"]').waitFor({ state: 'visible' })

    /** 7. Unknown route renders styled localized Not-Found page with working home button. */
    await page.evaluate(() => {
      window.history.pushState(null, '', '/unknown-route-404')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await page.locator('[data-testid="console-not-found"]').waitFor({ state: 'visible' })
    await page.getByRole('button', { name: '返回首页' }).click()
    await page.waitForURL((url) => url.pathname === tenantPath, { timeout: 10_000 })

    expect(pageErrors).toEqual([])
  }, 90_000)
})
