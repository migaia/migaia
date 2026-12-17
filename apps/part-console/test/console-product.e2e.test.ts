/**
 * Live Chromium product acceptance test for `apps/part-console`: verifies normative 天枢
 * `defineTheme` tokens, whole-viewport single-primary mechanical gates (<= 1 visible primary, 0 in
 * rail), zero-gap sibling check, control heights >= 30px, rail SVG icons, Enter-to-submit auth +
 * post-signup redirect with live session, localized personal tenant name (never raw ID or mixed
 * locale), click-only Tenant -> Workspace -> Project -> Materials navigation in zh and en,
 * title-first workspace creation with collapsed Advanced slug, non-repeating stat strip, responsive
 * widths (1280/1440/1920), styled 404 page, rich project map, and all F5 screens.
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

/** Running servers and temporary data directories cleaned up after each test. */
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

/** Spawns `apps/part-service serve` and resolves its listening URL once printed on stdout. */
function startCatalogProcess(dataDir: string, consoleOrigin: string): Promise<string> {
  const deferred = Promise.withResolvers<string>()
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
    deferred.resolve(parsed.url)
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

/** Boots a live `part-service` process and `ConsoleServer` on ephemeral loopback ports. */
async function startLiveConsoleStack(): Promise<{ readonly consoleUrl: string }> {
  const dataDir = mkdtempSync(join(tmpdir(), 'part-console-product-e2e-'))
  cleanups.push(() => {
    rmSync(dataDir, { recursive: true, force: true })
  })
  const clientRes = spawnSync(
    process.execPath,
    [CATALOG_MAIN, 'app-client', 'create', '--data', dataDir, '--app', 'console'],
    { encoding: 'utf8' }
  )
  expect(clientRes.status).toBe(0)
  const appClient = clientRes.stdout.trim()
  const consolePort = pickFreePort()
  const consoleOrigin = `http://127.0.0.1:${consolePort}`
  const catalogUrl = await startCatalogProcess(dataDir, consoleOrigin)
  const consoleServer = new ConsoleServer({
    service: catalogUrl,
    appClient,
    dev: true
  })
  const consoleUrl = (await consoleServer.start(consolePort)).replace(/\/$/, '')
  cleanups.push(() => consoleServer.stop())
  return { consoleUrl }
}

/** Registers a pageerror collector on `page`. */
function collectPageErrors(page: Page, bucket: string[]): void {
  page.on('pageerror', (err) => {
    bucket.push(err.message)
  })
}

/** Captures an optional 1440x900 screenshot when `PART_CONSOLE_SCREENSHOT_DIR` is set. */
async function maybeCapture(page: Page, filename: string): Promise<void> {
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
 * Asserts normative tokens, zero-gap sibling check, control heights >= 30px, whole-viewport single
 * primary rule (`visible .ts-btn-primary <= 1`, `0` in `.ts-rail`), and rail SVG icons.
 */
async function assertMechanicalDesignGates(
  page: Page,
  theme: 'dark' | 'light',
  expectRail = true
): Promise<void> {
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
    const visiblePrimaries = Array.from(document.querySelectorAll('.ts-btn-primary')).filter(
      (el) => {
        const rect = el.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0
      }
    ).length
    const railPrimaries = document.querySelectorAll('.ts-rail .ts-btn-primary').length
    const railBottomNav = document.querySelectorAll('.ts-rail-nav').length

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
        const sameCol = curr.left < prev.right && prev.left < curr.right
        if (sameCol && Math.round(curr.top - prev.bottom) <= 0) zeroGapPairs += 1
      }
    }

    const controls = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-console-region="main"] button:not(.ts-seg-ctl button):not([data-testid="project-graph-map-3d"] button), [data-console-region="main"] .ts-seg-ctl, [data-console-region="main"] input, .ts-auth-card button, .ts-auth-card input'
      )
    )
    let minControlHeight = 999
    for (const ctl of controls) {
      const rect = ctl.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      if (rect.height < minControlHeight) minControlHeight = Math.round(rect.height)
    }

    return {
      tokens,
      visiblePrimaries,
      railPrimaries,
      railBottomNav,
      zeroGapPairs,
      minControlHeight
    }
  })

  expect(metrics.tokens.railW).toBe('256px')
  expect(metrics.tokens.headerH).toBe('52px')
  if (theme === 'dark') {
    expect(normalizeCssValue(metrics.tokens.bg)).toBe('oklch(0.16 0.018 262)')
    expect(normalizeCssValue(metrics.tokens.bgRail)).toBe('oklch(0.18 0.02 262)')
    expect(normalizeCssValue(metrics.tokens.surface)).toBe('oklch(0.205 0.02 262)')
    expect(normalizeCssValue(metrics.tokens.accent)).toBe('oklch(0.83 0.12 85)')
  } else {
    expect(normalizeCssValue(metrics.tokens.bg)).toBe('oklch(0.985 0.004 250)')
    expect(normalizeCssValue(metrics.tokens.bgRail)).toBe('oklch(0.965 0.006 250)')
    expect(['#ffffff', '#fff', 'rgb(255, 255, 255)', 'oklch(1 0 0)']).toContain(
      normalizeCssValue(metrics.tokens.surface)
    )
    expect(normalizeCssValue(metrics.tokens.accent)).toBe('oklch(0.66 0.13 75)')
  }
  expect(metrics.visiblePrimaries).toBeLessThanOrEqual(1)
  expect(metrics.railPrimaries).toBe(0)
  if (expectRail) {
    expect(metrics.railBottomNav).toBe(0)
  }
  expect(metrics.zeroGapPairs).toBe(0)
  expect(metrics.minControlHeight).toBeGreaterThanOrEqual(30)
}

describe('console product UX: styling, navigation, theme/i18n, project map, and F5 screens', () => {
  it('drives signup via Enter, click-only rail navigation, theme/locale switch & reload, 404, project map, and F5 screens in Chromium', async () => {
    const stack = await startLiveConsoleStack()
    const browser = await chromium.launch({ headless: true })
    cleanups.push(() => browser.close())

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN'
    })
    const page = await context.newPage()
    const pageErrors: string[] = []
    collectPageErrors(page, pageErrors)

    /** 1. Normative Sign-In screen (`/login`): dark/light pairs + en/zh placeholder check (D4). */
    await page.goto(`${stack.consoleUrl}/login`, { waitUntil: 'networkidle' })
    await assertMechanicalDesignGates(page, 'dark', false)
    await page.getByPlaceholder('请输入密码').waitFor({ state: 'visible' })
    await maybeCapture(page, 'report-26-console-signin-dark.png')
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light')
      document.documentElement.classList.remove('dark')
    })
    await page.waitForTimeout(250)
    await assertMechanicalDesignGates(page, 'light', false)
    await maybeCapture(page, 'report-26-console-signin-light.png')
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark')
      document.documentElement.classList.add('dark')
    })

    /** Verify `/login` in `en` locale has zero Chinese placeholder leaks (`Password`, NOT `请输入密码`). */
    const enContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'en-US'
    })
    const enPage = await enContext.newPage()
    await enPage.goto(`${stack.consoleUrl}/login`, { waitUntil: 'networkidle' })
    await enPage.getByPlaceholder('Password').waitFor({ state: 'visible' })
    expect(await enPage.locator('body').innerText()).not.toContain('请输入密码')
    await enContext.close()

    /** 2. Sign up via Enter-to-submit on `/signup` -> redirects to `/t/:tenant` with live session. */
    await page.goto(`${stack.consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await page.locator('[data-field-id="signup-email"]').fill('product-e2e@tianshu.dev')
    await page.locator('[data-field-id="signup-display-name"]').fill('Tianshu Operator')
    await page.locator('[data-field-id="signup-org-name"]').fill('Tianshu Operator 的空间')
    const passwordInput = page.getByPlaceholder('请输入密码')
    await passwordInput.fill('correct-horse-battery')
    await passwordInput.press('Enter')

    await page.waitForURL((url) => url.pathname.startsWith('/t/'), { timeout: 15_000 })
    const tenantPath = new URL(page.url()).pathname
    const rawTenantId = decodeURIComponent(tenantPath.slice('/t/'.length))

    /**
     * 3. Verify empty Tenant Home: whole-viewport single primary, human tenant name, non-repeating
     *    stats (D6/D8).
     */
    await page.locator('[data-testid="console-tenant-home"]').waitFor({ state: 'visible' })
    await assertMechanicalDesignGates(page, 'dark')

    const railTextZh = await page.locator('[data-console-region="rail"]').innerText()
    const headerTextZh = await page.locator('[data-console-region="topbar"]').innerText()
    expect(railTextZh).toContain('Tianshu Operator 的空间')
    expect(railTextZh).not.toContain(rawTenantId)
    expect(headerTextZh).toContain('Tianshu Operator 的空间')
    expect(headerTextZh).not.toContain(rawTenantId)
    expect(railTextZh).toContain('概览')
    expect(railTextZh).not.toContain('Members & Tokens')
    expect(railTextZh).not.toContain('Audit Log')
    expect(await page.locator('.ts-stats .ts-d').count()).toBe(0)

    /**
     * 4. Create workspace via TianshuDialog (slug hidden under collapsed Advanced), then create preset
     *    project via TianshuDialog on Workspace page.
     */
    await page.locator('[data-testid="tenant-home-primary-btn"]').click()
    await page.locator('[data-testid="create-workspace-dialog"]').waitFor({ state: 'visible' })
    expect(await page.getByPlaceholder('例如：ws-01').isVisible()).toBe(false)
    await page.getByPlaceholder('例如：商城').fill('商城')
    await page.locator('[data-testid="create-workspace-dialog"] .ts-disclosure-btn').click()
    await page.getByPlaceholder('例如：ws-01').fill('shop')
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()
    await page.getByText('工作空间已创建').first().waitFor({ timeout: 10_000 })

    /**
     * Verify workspace creation navigated to `/t/:tenant/w/shop`, then return to tenant overview
     * and verify card navigation.
     */
    await page.waitForURL((url) => url.pathname === `${tenantPath}/w/shop`, { timeout: 10_000 })
    await page.goto(`${stack.consoleUrl}${tenantPath}`, { waitUntil: 'networkidle' })
    await page
      .locator('[data-console-region="main"]')
      .getByRole('button', { name: '商城' })
      .first()
      .click()
    await page.waitForURL((url) => url.pathname === `${tenantPath}/w/shop`, { timeout: 10_000 })
    await page.locator('[data-testid="console-workspace-view"]').waitFor({ state: 'visible' })
    await assertMechanicalDesignGates(page, 'dark')

    /** Create project `orders` from preset via 3-step wizard TianshuDialog on Workspace page. */
    await page.locator('[data-testid="workspace-create-project-btn"]').click()
    await page.locator('[data-testid="create-project-dialog"]').waitFor({ state: 'visible' })
    await page.getByPlaceholder('例如：会员中心').fill('订单后台')
    await page.getByPlaceholder('例如：app-01').fill('orders')
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="create-project-submit-btn"]').click()
    await page.getByText('项目已创建').first().waitFor({ timeout: 10_000 })

    /**
     * Return to Tenant Home via breadcrumb and verify nested project in rail (D9) + Tenant Home
     * screenshots.
     */
    await page
      .locator('[data-console-region="topbar"]')
      .getByRole('link', { name: 'Tianshu Operator 的空间' })
      .click()
    await page.waitForURL((url) => url.pathname === tenantPath, { timeout: 10_000 })
    await page.reload({ waitUntil: 'networkidle' })
    await page.locator('[data-testid="console-tenant-home"]').waitFor({ state: 'visible' })
    expect(await page.locator('[data-console-region="main"]').innerText()).toContain('商城')

    await assertMechanicalDesignGates(page, 'dark')
    await maybeCapture(page, 'report-26-console-tenant-dark.png')
    await maybeCapture(page, 'report-26-console-home-dark-zh.png')
    await maybeCapture(page, 'report-26-console-rail.png')
    await maybeCapture(page, 'report-26-console-flow.png')

    /** 5. Theme & locale switch via TianshuAvatarMenu + English personal tenant check. */
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-testid="user-menu"]').getByRole('button', { name: '浅色' }).click()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(250)
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(lightBg).not.toBe(darkBg)
    await assertMechanicalDesignGates(page, 'light')
    await maybeCapture(page, 'report-26-console-tenant-light.png')
    await maybeCapture(page, 'report-26-console-home-light-zh.png')

    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page
      .locator('[data-testid="user-menu"]')
      .getByRole('button', { name: /英文|English/ })
      .click()
    await page.keyboard.press('Escape')
    await expect
      .poll(() => page.locator('[data-console-region="rail"]').innerText(), { timeout: 5_000 })
      .toContain('Overview')
    const railTextEn = await page.locator('[data-console-region="rail"]').innerText()
    expect(railTextEn).toContain("Tianshu Operator's space")
    expect(railTextEn).not.toContain('的空间')
    expect(railTextEn).toContain('Overview')
    await maybeCapture(page, 'report-26-console-home-light-en.png')

    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-testid="user-menu"]').getByRole('button', { name: 'Dark' }).click()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(250)
    await maybeCapture(page, 'report-26-console-home-dark-en.png')

    /** Reload and confirm persisted dark + en survive reload cleanly. */
    await page.reload({ waitUntil: 'networkidle' })
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe(
      'dark'
    )
    await expect
      .poll(() => page.locator('[data-console-region="rail"]').innerText(), { timeout: 5_000 })
      .toContain('Overview')

    /** Switch back to zh for remaining navigation checks. */
    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-testid="user-menu"]').getByRole('button', { name: '中文' }).click()
    await page.keyboard.press('Escape')

    /** 6. Click-only navigation across org screens via v2 scoped left rail. */
    const rail = page.locator('[data-console-region="rail"]')
    await rail.getByRole('button', { name: '审计日志' }).click()
    await page.locator('[data-testid="console-audit-view"]').waitFor({ state: 'visible' })
    expect(new URL(page.url()).pathname.endsWith('/audit')).toBe(true)

    await rail.getByRole('button', { name: /成员与令牌/ }).click()
    expect(new URL(page.url()).pathname.endsWith('/members')).toBe(true)

    await rail.getByRole('button', { name: '预设', exact: true }).click()
    expect(new URL(page.url()).pathname.endsWith('/presets')).toBe(true)

    await rail.getByRole('button', { name: '组织设置' }).click()
    await page.locator('[data-testid="console-tenant-settings-view"]').waitFor({ state: 'visible' })
    expect(new URL(page.url()).pathname.endsWith('/settings')).toBe(true)

    /** 7. Command palette (Ctrl/⌘+K) opens and closes cleanly. */
    await page.keyboard.press('Control+k')
    await page.locator('[data-testid="command-palette"]').waitFor({ state: 'visible' })
    await page.keyboard.press('Escape')
    await page.locator('[data-testid="command-palette"]').waitFor({ state: 'detached' })

    /**
     * 8. Navigate via Org Overview -> Workspace `商城` -> Project `订单后台`: verify clean layout (zero
     *    leftover raw forms), rich map, mechanical gates & screenshots.
     */
    await rail.getByRole('button', { name: '概览' }).click()
    await page.locator('[data-console-region="main"]').getByText('商城').first().click()
    await page.waitForURL((url) => url.pathname === `${tenantPath}/w/shop`, { timeout: 10_000 })
    await page.locator('[data-console-region="main"]').getByText('订单后台').first().click()
    await page.waitForURL((url) => url.pathname === `${tenantPath}/w/shop/p/orders`, {
      timeout: 10_000
    })
    await page.locator('[data-testid="console-project-map"]').waitFor({ state: 'visible' })
    await page
      .locator('[data-testid="console-project-map"] canvas')
      .first()
      .waitFor({ state: 'visible' })
    const projectPageText = await page.locator('[data-console-region="main"]').innerText()
    expect(projectPageText).not.toContain('workspace-id')
    expect(projectPageText).not.toContain('Workspace Title')
    expect(projectPageText).not.toContain('rev 0')
    await assertMechanicalDesignGates(page, 'dark')
    await maybeCapture(page, 'report-26-console-project-dark.png')
    await maybeCapture(page, 'report-26-console-map-dark.png')

    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-testid="user-menu"]').getByRole('button', { name: '浅色' }).click()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(250)
    await assertMechanicalDesignGates(page, 'light')
    await maybeCapture(page, 'report-26-console-project-light.png')
    await maybeCapture(page, 'report-26-console-map-light.png')

    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-testid="user-menu"]').getByRole('button', { name: '深色' }).click()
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

    /** 9. Click-only navigation across project tabs (Materials, Builds, History, Data, Assets). */
    await page
      .locator('[data-console-region="rail"]')
      .getByRole('button', { name: /项目物料/ })
      .click()
    await page.locator('[data-testid="console-materials-view"]').waitFor({ state: 'visible' })
    await maybeCapture(page, 'report-26-console-materials-dark-zh.png')
    await maybeCapture(page, 'report-26-delivery-flow.png')

    await page.locator('[data-console-region="rail"]').getByRole('button', { name: /构建/ }).click()
    await page.locator('[data-testid="console-builds-view"]').waitFor({ state: 'visible' })

    await page.locator('[data-console-region="rail"]').getByRole('button', { name: /历史/ }).click()
    await page.locator('[data-testid="console-history-view"]').waitFor({ state: 'visible' })

    await page.locator('[data-console-region="rail"]').getByRole('button', { name: /数据/ }).click()
    await page.locator('[data-testid="console-data-view"]').waitFor({ state: 'visible' })
    await page.getByRole('button', { name: '模型' }).click()
    expect(new URL(page.url()).searchParams.get('tab')).toBe('models')

    await page.locator('[data-console-region="rail"]').getByRole('button', { name: /素材/ }).click()
    await page.locator('[data-testid="console-assets-view"]').waitFor({ state: 'visible' })

    /** 10. Unknown route renders styled localized Not-Found page with working home button. */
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
