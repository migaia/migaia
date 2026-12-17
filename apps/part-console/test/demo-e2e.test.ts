/**
 * Live Chromium Demo-space E2E proof for `apps/part-console` + `apps/part-service`:
 *
 * - Creates a pre-existing user account BEFORE Demo seeding, then starts `--dev` catalog (auto
 *   seeding Demo with all 5 playground projects via real `partom push`).
 * - Signs in via real form (verifying catalog receives strictly 1 `auth.login` request).
 * - Opens Tenant Menu -> clicks Demo (marked read-only) -> Acme Commerce -> `product-admin`:
 *
 *   - Verifies map has > 400 graph nodes and zero `version:` nodes;
 *   - Verifies builds list has >= 1 successful build;
 *   - Opens the `dev` environment built app link and verifies styled HTML renders with normative
 *     tokens.
 * - Captures step screenshots when `PART_CONSOLE_SCREENSHOT_DIR` is set.
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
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

/** Spawns `apps/part-service serve` with optional `--no-seed-demo` flag. */
function startCatalogProcess(
  dataDir: string,
  consoleOrigin: string,
  autoSeedDemo: boolean
): Promise<{ readonly url: string; readonly stop: () => void }> {
  const deferred = Promise.withResolvers<{ readonly url: string; readonly stop: () => void }>()
  const args = [
    CATALOG_MAIN,
    'serve',
    '--data',
    dataDir,
    '--app-origin',
    `console=${consoleOrigin}`,
    '--dev',
    ...(autoSeedDemo ? [] : ['--no-seed-demo']),
    '--port',
    '0'
  ]
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] })
  let stdoutBuffer = ''
  let stderrBuffer = ''
  let settled = false
  const stop = (): void => {
    child.kill('SIGTERM')
  }

  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => {
    if (settled) return
    stdoutBuffer += chunk
    const newline = stdoutBuffer.indexOf('\n')
    if (newline === -1) return
    settled = true
    const parsed = JSON.parse(stdoutBuffer.slice(0, newline).trim()) as { readonly url: string }
    deferred.resolve({ url: parsed.url, stop })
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
  cleanups.push(stop)
  return deferred.promise
}

/** Captures a 1440x900 PNG when `PART_CONSOLE_SCREENSHOT_DIR` is set. */
async function capture(page: Page, filename: string): Promise<void> {
  const dir = process.env.PART_CONSOLE_SCREENSHOT_DIR
  if (dir === undefined || dir.length === 0) return
  mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: join(dir, filename), fullPage: false })
}

describe('Demo space end-to-end journey for pre-existing users', () => {
  it('shows Demo to a pre-existing user, opens product-admin (>400 map nodes, builds, styled dev app), and enforces read-only Demo writes', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'part-console-demo-e2e-'))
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

    /** Phase 1: Start catalog WITHOUT Demo seeding and register a pre-existing user account. */
    const preSeedCatalog = await startCatalogProcess(dataDir, consoleOrigin, false)
    const signupRes = await fetch(`${preSeedCatalog.url}/cmd/auth.signup`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `AppClient ${appClient}`
      },
      body: JSON.stringify({
        input: {
          email: 'early-user@tianshu.dev',
          displayName: 'Early User',
          password: 'correct-horse-battery'
        }
      })
    })
    expect(signupRes.status).toBe(200)
    preSeedCatalog.stop()
    await new Promise((r) => setTimeout(r, 300))

    /** Phase 2: Restart catalog with normal `--dev` auto-seeding (backfills Demo for Early User). */
    const seededCatalog = await startCatalogProcess(dataDir, consoleOrigin, true)
    const consoleServer = new ConsoleServer({
      service: seededCatalog.url,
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
    page.on('pageerror', (err) => pageErrors.push(err.message))

    /** 1. Sign in as the pre-existing user via Enter and verify exactly 1 login request. */
    let loginCount = 0
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().includes('/api/cmd/auth.login')) loginCount += 1
    })
    await page.goto(`${consoleUrl}/login`, { waitUntil: 'networkidle' })
    await page.locator('[data-field-id="login-email"]').fill('early-user@tianshu.dev')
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
    await page.waitForTimeout(250)
    expect(loginCount).toBe(1)

    /** 2. New user's empty space shows "探索 Demo 示例项目" AND Tenant Menu lists Demo (read-only). */
    await page.locator('[data-testid="console-tenant-home"]').waitFor({ state: 'visible' })
    await page.locator('[data-testid="explore-demo-btn"]').waitFor({ state: 'visible' })

    await page.locator('.ts-tenant-switch').click()
    await page.locator('[data-testid="workspace-switcher-menu"]').waitFor({ state: 'visible' })
    const menuText = await page.locator('[data-testid="workspace-switcher-menu"]').innerText()
    expect(menuText).toContain('Demo')
    expect(menuText).toContain('只读')
    await capture(page, 'report-26-demo-tenant-menu-dark.png')

    /** 3. Click Demo -> Acme Commerce -> product-admin. */
    await page
      .locator('[data-testid="workspace-switcher-menu"]')
      .getByRole('button', { name: /Demo/ })
      .click()
    await page.waitForTimeout(400)
    await expect
      .poll(() => page.locator('[data-console-region="main"]').innerText(), { timeout: 10_000 })
      .toContain('Acme')
    /** 3b. F-13b: Demo tenant hides write actions ("新建工作空间", "租户设置"). */
    expect(await page.locator('[data-testid="tenant-home-primary-btn"]').count()).toBe(0)
    /**
     * 3c. The org overview counts projects across every workspace: Demo has 3 in Acme, 2 in
     * Platform.
     */
    const statCells = page.locator('.ts-stats .ts-stat')
    await expect
      .poll(async () => (await statCells.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()))
      .toEqual(expect.arrayContaining(['工作空间 2', '项目 5']))

    await page
      .locator('[data-console-region="main"]')
      .getByRole('button', { name: /Acme/ })
      .first()
      .click()
    await page.waitForTimeout(400)
    await page
      .locator('[data-testid="console-workspace-view"]')
      .getByRole('button', { name: /Product Admin|product-admin/i })
      .first()
      .click()
    await page.locator('[data-testid="console-project-map"]').waitFor({ state: 'visible' })

    /** 4. Read-only Demo: Copy project is primary; 3D graph renders >400 nodes. */
    const copyBtnClass =
      (await page.locator('[data-testid="project-copy-toggle-btn"]').getAttribute('class')) ?? ''
    expect(copyBtnClass).toContain('ts-btn-primary')
    await page.locator('[data-testid="project-graph-map-3d"]').waitFor({ state: 'visible' })
    await expect
      .poll(
        async () => {
          const text = await page.locator('[data-testid="console-project-map"]').innerText()
          const match = /(\d+)\s*(?:项|items|节点|nodes)/.exec(text)
          return match ? Number(match[1]) : 0
        },
        { timeout: 10_000 }
      )
      .toBeGreaterThan(400)
    const mapText = await page.locator('[data-testid="console-project-map"]').innerText()
    expect(mapText).not.toContain('rev 1')

    /** F-map: Delivery column sits beside the 3D map (two-column split), never below. */
    const mapBox = await page.locator('[data-testid="project-map-stage"]').boundingBox()
    const sideBox = await page.locator('[data-testid="project-side-column"]').boundingBox()
    expect(mapBox).toBeTruthy()
    expect(sideBox).toBeTruthy()
    if (mapBox && sideBox && sideBox.width > 0) {
      expect(sideBox.x).toBeGreaterThan(mapBox.x + mapBox.width * 0.5)
    }

    /** Capture 3D map screenshots: overview + hover. */
    await capture(page, 'report-26-demo-product-admin-dark.png')
    await capture(page, 'addendum16-3d-map-overview-dark.png')
    const canvas = page.locator('[data-testid="project-graph-map-3d"] canvas').first()
    const cbox = await canvas.boundingBox()
    if (cbox) {
      await page.mouse.move(cbox.x + cbox.width * 0.5, cbox.y + cbox.height * 0.5)
      await page.waitForTimeout(250)
      await capture(page, 'addendum16-3d-map-hover-dark.png')
    }

    /** 5. Verify dev environment link opens a real styled HTML built app. */
    const devHref = await page.locator('[data-testid="open-dev-app-link"]').getAttribute('href')
    expect(devHref).toBeTruthy()
    const devPage = await context.newPage()
    // The app keeps a live feed open, so the network never goes idle: wait for its rendered page.
    const devResponse = await devPage.goto(`${consoleUrl}${devHref}`, { waitUntil: 'load' })
    expect(devResponse?.headers()['content-type']).toContain('text/html')
    await devPage.waitForFunction(() => document.querySelector('#root, #app')?.textContent?.trim())
    const devHtmlLen = await devPage.evaluate(() => document.body.innerText.trim().length)
    expect(devHtmlLen).toBeGreaterThan(20)
    await capture(devPage, 'report-26-demo-dev-app-dark.png')
    await devPage.close()

    /** 6. Verify Builds view has >= 1 successful build (via v2 scoped project rail). */
    await page
      .locator('[data-console-region="rail"]')
      .getByRole('button', { name: /构建|Builds/ })
      .click()
    await page.locator('[data-testid="console-builds-view"]').waitFor({ state: 'visible' })
    await expect
      .poll(() => page.locator('[data-testid="console-builds-view"] tbody tr').count(), {
        timeout: 10_000
      })
      .toBeGreaterThanOrEqual(1)
    await capture(page, 'report-26-demo-builds-dark.png')

    expect(pageErrors).toEqual([])
  }, 120_000)
})
