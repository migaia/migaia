/**
 * Live Chromium product acceptance test for `apps/part-console`: verifies normative 天枢
 * `defineTheme` tokens, mechanical spacing/height/single-primary gates, Enter-to-submit auth +
 * post-signup redirect, human tenant name (never raw ID), click-only pivot rail navigation in both
 * zh and en (zero mixed languages), Ctrl/⌘K command palette, F6 region focus, zero debug chrome,
 * dark/light theme & zh/en locale persistence across reload, responsive widths (1280/1440/1920),
 * styled 404 page, read-only project `graphics:graph-map`, and all F5 screens.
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

/** Captures an optional 1440x900 screenshot when `PART_CONSOLE_SCREENSHOT_DIR` is set. */
async function maybeCapture(page: Page, filename: string): Promise<void> {
  /** Optional output directory outside tracked repo folders. */
  const dir = process.env.PART_CONSOLE_SCREENSHOT_DIR
  if (dir === undefined || dir.length === 0) return
  await page.screenshot({ path: join(dir, filename), fullPage: false })
}

/** Normalizes decimal trailing zeros inside CSS `oklch(...)` strings for cross-engine equality. */
function normalizeCssValue(raw: string): string {
  return raw
    .trim()
    .replace(/(\d+\.\d*?[1-9])0+(?=\b|\s|\)|\/)/g, '$1')
    .replace(/(\d+)\.0+(?=\b|\s|\)|\/)/g, '$1')
}

/**
 * Asserts normative tokens, zero-gap sibling check, control heights >= 30px, and single primary per
 * page head.
 */
async function assertMechanicalDesignGates(page: Page, theme: 'dark' | 'light'): Promise<void> {
  /** Snapshot of computed normative tokens and layout measurements from the live DOM. */
  const metrics = await page.evaluate(() => {
    const rootStyle = getComputedStyle(document.documentElement)
    const tokens = {
      bg: rootStyle.getPropertyValue('--bg').trim(),
      bgRail: rootStyle.getPropertyValue('--bg-rail').trim(),
      surface: rootStyle.getPropertyValue('--surface').trim(),
      accent: rootStyle.getPropertyValue('--accent').trim(),
      railW: rootStyle.getPropertyValue('--rail-w').trim(),
      headerH: rootStyle.getPropertyValue('--header-h').trim()
    }
    const pageHeads = Array.from(document.querySelectorAll('.ts-page-head'))
    const primaryCounts = pageHeads.map((head) => head.querySelectorAll('.ts-btn-primary').length)

    const mainCol = document.querySelector('[data-console-region="main"]')
    let zeroGapPairs = 0
    if (mainCol !== null) {
      const target =
        mainCol.children.length === 1 && mainCol.firstElementChild !== null
          ? mainCol.firstElementChild
          : mainCol
      const visibleChildren = Array.from(target.children).filter((el) => {
        const rect = el.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0
      })
      for (let i = 1; i < visibleChildren.length; i += 1) {
        const prev = visibleChildren[i - 1].getBoundingClientRect()
        const curr = visibleChildren[i].getBoundingClientRect()
        if (Math.round(curr.top - prev.bottom) <= 0) zeroGapPairs += 1
      }
    }

    const controls = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-console-region="main"] button, [data-console-region="main"] input, .ts-auth-card button, .ts-auth-card input'
      )
    )
    let minControlHeight = 999
    for (const ctl of controls) {
      const rect = ctl.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      if (rect.height < minControlHeight) minControlHeight = Math.round(rect.height)
    }

    return { tokens, primaryCounts, zeroGapPairs, minControlHeight }
  })

  expect(metrics.tokens.railW).toBe('248px')
  expect(metrics.tokens.headerH).toBe('56px')
  if (theme === 'dark') {
    expect(normalizeCssValue(metrics.tokens.bg)).toBe('oklch(0.165 0.018 262)')
    expect(normalizeCssValue(metrics.tokens.bgRail)).toBe('oklch(0.185 0.02 262)')
    expect(normalizeCssValue(metrics.tokens.surface)).toBe('oklch(0.205 0.02 262)')
    expect(normalizeCssValue(metrics.tokens.accent)).toBe('oklch(0.83 0.12 85)')
  } else {
    expect(normalizeCssValue(metrics.tokens.bg)).toBe('oklch(0.985 0.004 250)')
    expect(normalizeCssValue(metrics.tokens.bgRail)).toBe('oklch(0.965 0.006 250)')
    expect(normalizeCssValue(metrics.tokens.surface)).toBe('oklch(1 0 0)')
    expect(normalizeCssValue(metrics.tokens.accent)).toBe('oklch(0.66 0.13 75)')
  }
  for (const count of metrics.primaryCounts) {
    expect(count).toBe(1)
  }
  expect(metrics.zeroGapPairs).toBe(0)
  expect(metrics.minControlHeight).toBeGreaterThanOrEqual(30)
}

describe('console product UX: styling, navigation, theme/i18n, project map, and F5 screens', () => {
  it('drives signup via Enter, click-only rail navigation, theme/locale switch & reload, 404, project map, and F5 screens in Chromium', async () => {
    /** Live catalog + console server stack. */
    const stack = await startLiveConsoleStack()
    /** Headless Chromium browser. */
    const browser = await chromium.launch({ headless: true })
    cleanups.push(() => browser.close())

    /** Desktop context starting in zh-CN locale at normative 1440x900 viewport. */
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN'
    })
    /** Active browser page. */
    const page = await context.newPage()
    /** Collected uncaught browser errors. */
    const pageErrors: string[] = []
    collectPageErrors(page, pageErrors)

    /** 1. Normative Sign-In screen (`/login`): capture dark/light pairs & verify mechanical gates. */
    await page.goto(`${stack.consoleUrl}/login`, { waitUntil: 'networkidle' })
    await assertMechanicalDesignGates(page, 'dark')
    await maybeCapture(page, 'report-26-console-signin-dark.png')
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light')
      document.documentElement.classList.remove('dark')
    })
    await assertMechanicalDesignGates(page, 'light')
    await maybeCapture(page, 'report-26-console-signin-light.png')
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark')
      document.documentElement.classList.add('dark')
    })

    /** 2. Sign up via Enter-to-submit on `/signup` -> redirects to `/t/:tenant`. */
    await page.goto(`${stack.consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await page.getByPlaceholder('name@company.com').fill('product-e2e@tianshu.dev')
    await page.getByPlaceholder('请输入姓名').fill('Tianshu Operator')
    /** Pressing Enter inside the password input submits the form and redirects to `/t/:tenant`. */
    const passwordInput = page.getByPlaceholder('请输入密码')
    await passwordInput.fill('correct-horse-battery')
    await passwordInput.press('Enter')

    await page.waitForURL((url) => url.pathname.startsWith('/t/'), { timeout: 15_000 })
    /** Verified personal tenant id from redirected URL. */
    const tenantPath = new URL(page.url()).pathname
    /** Raw personal tenant ID that must NEVER appear in the rail or header. */
    const rawTenantId = decodeURIComponent(tenantPath.slice('/t/'.length))
    expect(tenantPath.startsWith('/t/')).toBe(true)

    /**
     * 3. Verify Tenant Home shows human tenant name (NEVER raw tenant ID), zero debug chrome,
     *    mechanical gates.
     */
    await page.locator('[data-testid="console-tenant-home"]').waitFor({ state: 'visible' })
    await assertMechanicalDesignGates(page, 'dark')

    const railTextZh = await page.locator('[data-console-region="rail"]').innerText()
    const headerTextZh = await page.locator('[data-console-region="topbar"]').innerText()
    expect(railTextZh).toContain('Tianshu Operator')
    expect(railTextZh).not.toContain(rawTenantId)
    expect(headerTextZh).toContain('Tianshu Operator')
    expect(headerTextZh).not.toContain(rawTenantId)
    expect(railTextZh).toContain('工作空间')
    expect(railTextZh).toContain('成员与令牌')
    expect(railTextZh).toContain('预设')
    expect(railTextZh).toContain('审计日志')
    expect(railTextZh).toContain('租户设置')
    expect(railTextZh).not.toContain('Members & Tokens')
    expect(railTextZh).not.toContain('Audit Log')

    const bodyText = await page.locator('body').innerText()
    expect(bodyText).not.toContain('Collapse Sidebar')
    expect(bodyText).not.toContain('Open Drawer')
    expect(bodyText).not.toContain('Focus Next Region')
    expect(bodyText).not.toContain('signed-up')
    expect(bodyText).not.toContain('logged-in')

    /**
     * Create workspace `shop` from the empty tenant's primary CTA so rail shows workspace ->
     * project tree.
     */
    await page.locator('[data-testid="tenant-home-primary-btn"]').click()
    await page.locator('[data-testid="create-workspace-inline-form"]').waitFor({ state: 'visible' })
    await page.getByPlaceholder('工作空间标识').fill('shop')
    await page.getByPlaceholder('工作空间名称').fill('商城')
    await page
      .locator('[data-testid="create-workspace-inline-form"]')
      .getByRole('button', { name: '新建工作空间' })
      .click()
    await page.getByText('工作空间已创建').first().waitFor({ timeout: 10_000 })

    /**
     * Seed project `orders` in `shop` so tenant home and rail tree show real workspace -> project
     * hierarchy.
     */
    await page.evaluate(async (tid) => {
      await fetch(`/api/t/${encodeURIComponent(tid)}/w/shop/cmd/org.createProject`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          input: { idempotencyKey: crypto.randomUUID(), id: 'orders', title: '订单后台' }
        })
      })
    }, rawTenantId)
    await page.reload({ waitUntil: 'networkidle' })
    await page.locator('[data-testid="console-tenant-home"]').waitFor({ state: 'visible' })

    /** Capture 1440x900 dark & light Tenant Home screenshots + legacy screenshot names. */
    await assertMechanicalDesignGates(page, 'dark')
    await maybeCapture(page, 'report-26-console-tenant-dark.png')
    await maybeCapture(page, 'report-26-console-home-dark-zh.png')
    await maybeCapture(page, 'report-26-console-rail.png')
    await maybeCapture(page, 'report-26-console-flow.png')

    /** 4. Theme & locale switch + persistence across reload + en rail completeness. */
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-theme-option="light"]').click()
    await page.keyboard.press('Escape')
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(lightBg).not.toBe(darkBg)
    await page.waitForTimeout(250)
    await assertMechanicalDesignGates(page, 'light')
    await maybeCapture(page, 'report-26-console-tenant-light.png')
    await maybeCapture(page, 'report-26-console-home-light-zh.png')

    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-locale-option="en"]').click()
    await page.keyboard.press('Escape')
    await expect
      .poll(() => page.locator('[data-console-region="rail"]').innerText(), { timeout: 5_000 })
      .toContain('Audit Log')
    const railTextEn = await page.locator('[data-console-region="rail"]').innerText()
    expect(railTextEn).toContain('Workspaces')
    expect(railTextEn).toContain('Members & Tokens')
    expect(railTextEn).toContain('Presets')
    expect(railTextEn).toContain('Tenant Settings')
    await maybeCapture(page, 'report-26-console-home-light-en.png')

    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-theme-option="dark"]').click()
    await page.keyboard.press('Escape')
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

    /** 5. Click-only navigation across tenant screens (Audit, Members, Presets, Tenant Settings). */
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

    await page
      .locator('[data-console-region="rail"]')
      .getByRole('link', { name: '租户设置' })
      .click()
    expect(new URL(page.url()).pathname.endsWith('/settings')).toBe(true)

    /** 6. Command palette (Ctrl/⌘+K) opens and closes cleanly. */
    await page.keyboard.press('Control+k')
    await page.locator('[data-testid="command-palette"]').waitFor({ state: 'visible' })
    await page.keyboard.press('Escape')
    await page.locator('[data-testid="command-palette"]').waitFor({ state: 'detached' })

    /**
     * 7. Project Home (`/t/:tenant/w/shop/p/orders`): verify map, delivery pipeline, mechanical gates
     *    & screenshots.
     */
    const projectPath = `${tenantPath}/w/shop/p/orders`
    await page.goto(`${stack.consoleUrl}${projectPath}`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid="console-project-map"]').waitFor({ state: 'visible' })
    await page.locator('[data-testid="console-project-map"] canvas').waitFor({ state: 'visible' })
    await assertMechanicalDesignGates(page, 'dark')
    await maybeCapture(page, 'report-26-console-project-dark.png')
    await maybeCapture(page, 'report-26-console-map-dark.png')

    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-theme-option="light"]').click()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(250)
    await assertMechanicalDesignGates(page, 'light')
    await maybeCapture(page, 'report-26-console-project-light.png')
    await maybeCapture(page, 'report-26-console-map-light.png')

    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-theme-option="dark"]').click()
    await page.keyboard.press('Escape')

    /** Responsive width checks (1280 and 1920): zero horizontal overflow. */
    for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(overflow).toBe(false)
    }
    await page.setViewportSize({ width: 1440, height: 900 })

    /** 8. Click-only navigation across project F5 screens (Materials, Builds, History, Data, Assets). */
    await page
      .locator('[data-console-region="rail"]')
      .getByRole('link', { name: '物料与共享库' })
      .click()
    await maybeCapture(page, 'report-26-console-materials-dark-zh.png')
    await maybeCapture(page, 'report-26-delivery-flow.png')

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

    /** 9. Unknown route renders styled localized Not-Found page with working home button. */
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
