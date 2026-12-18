/**
 * UI-driven Chromium layout regression E2E for `apps/part-console` across **1440×900** and
 * **390×844**, in **dark** and **light** themes (Addendum 25 Item 15, Addendum 26 Item 13, Addendum
 * 27 §1.1): uses the REAL UI theme toggle, fails immediately on missing elements, and enforces
 * `scrollWidth <= 390` on mobile Org Overview & Project Map.
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { afterEach, describe, expect, it } from 'vitest'
import { ConsoleServer } from '../src/server.ts'

/** Repository root resolved from this test file. */
const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))

/** Entry script of `apps/part-service`. */
const CATALOG_MAIN = resolve(REPO_ROOT, 'apps/part-service/src/main.ts')

/** Cleanup callbacks executed after each test. */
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

/** Spawns `apps/part-service serve --dev` (with seeded Demo). */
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
  let stdout = ''
  let stderr = ''
  let settled = false
  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => {
    if (settled) return
    stdout += chunk
    const nl = stdout.indexOf('\n')
    if (nl === -1) return
    settled = true
    const parsed = JSON.parse(stdout.slice(0, nl).trim()) as { readonly url: string }
    deferred.resolve({ url: parsed.url, stop: () => void child.kill('SIGTERM') })
  })
  child.stderr?.on('data', (chunk: string) => {
    stderr += chunk
  })
  child.on('exit', (code) => {
    if (!settled) {
      settled = true
      deferred.reject(new Error(`part-service exited early (${String(code)}): ${stderr}`))
    }
  })
  return deferred.promise
}

describe('Console layout regression (1440x900 & 390x844, dark & light)', () => {
  it('enforces vertical rail stacking, single-row header, centered login with spaced links, single-line org KPIs (<44px), separated governance name/id, and zero 390px mobile overflow', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'part-console-layout-'))
    cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }))

    const clientRes = spawnSync(
      process.execPath,
      [CATALOG_MAIN, 'app-client', 'create', '--data', dataDir, '--app', 'console'],
      { encoding: 'utf8' }
    )
    expect(clientRes.status).toBe(0)
    const appClient = clientRes.stdout.trim()

    const consolePort = pickFreePort()
    const consoleUrl = `http://127.0.0.1:${consolePort}`
    const catalog = await startCatalogProcess(dataDir, consoleUrl)
    cleanups.push(() => catalog.stop())

    const consoleServer = new ConsoleServer({ service: catalog.url, appClient, dev: true })
    await consoleServer.start(consolePort)
    cleanups.push(() => consoleServer.stop())

    const browser = await chromium.launch({ headless: true })
    cleanups.push(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

    /** 1. Login page checks at 1440x900 and 390x844. */
    await page.goto(`${consoleUrl}/login`, { waitUntil: 'networkidle' })
    const loginBox = await page.locator('[data-testid="login-glass-card"]').boundingBox()
    expect(loginBox).toBeTruthy()
    if (loginBox) {
      expect(loginBox.y).toBeGreaterThan(80)
      expect(loginBox.y + loginBox.height).toBeLessThan(860)
    }
    const signupLink = await page.locator('a[href="/signup"]').first().boundingBox()
    const forgotLink = await page.locator('a[href="/forgot-reset"]').first().boundingBox()
    expect(signupLink).toBeTruthy()
    expect(forgotLink).toBeTruthy()
    if (signupLink && forgotLink) {
      expect(forgotLink.x - (signupLink.x + signupLink.width)).toBeGreaterThan(12)
    }
    await page.setViewportSize({ width: 390, height: 844 })
    const mobileCard = await page.locator('[data-testid="login-glass-card"]').boundingBox()
    expect(mobileCard).toBeTruthy()
    if (mobileCard) expect(mobileCard.width).toBeGreaterThan(260)

    /** 2. Sign up so we can inspect authenticated Org Overview, Project Map, & Material Center. */
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await page.evaluate(() => localStorage.setItem('tianshu:locale', 'zh'))
    await page.reload({ waitUntil: 'networkidle' })
    await page.locator('[data-field-id="signup-email"]').fill('layout@example.com')
    await page.locator('[data-field-id="signup-display-name"]').fill('Layout Tester')
    await page.locator('[data-field-id="signup-org-name"]').fill('Layout Org')
    await page.locator('[data-field-id="signup-password"]').fill('layout-pass-12345')
    await page.locator('[data-testid="signup-submit"]').click()
    await page.waitForURL((u) => u.pathname.startsWith('/t/'), { timeout: 15_000 })
    /** Overview path of the org the sign-up created. */
    const ownOrgPath = new URL(page.url()).pathname

    const demoTenantId = await page.evaluate(async () => {
      const res = await fetch('/api/cmd/auth.me', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}'
      })
      const body = (await res.json()) as {
        readonly output?: { readonly tenants?: readonly { id: string; name: string }[] }
      }
      return (
        (body.output?.tenants ?? []).find((t) => t.name === 'Demo' || t.id === 'demo')?.id ?? ''
      )
    })
    expect(demoTenantId).not.toBe('')

    /**
     * 2b. The org switcher opens its menu as a floating panel right under the switcher button,
     * drawn over the rail navigation, not appended at the bottom of the rail.
     */
    await page.goto(`${consoleUrl}/t/${demoTenantId}`, { waitUntil: 'networkidle' })
    await page.locator('.ts-tenant-switch').click()
    const switcherMenu = page.locator('[data-testid="workspace-switcher-menu"]')
    await switcherMenu.waitFor({ state: 'visible' })
    const switchBox = await page.locator('.ts-tenant-switch').boundingBox()
    const menuBox = await switcherMenu.boundingBox()
    expect(switchBox).toBeTruthy()
    expect(menuBox).toBeTruthy()
    if (switchBox && menuBox) {
      expect(menuBox.y).toBeGreaterThanOrEqual(switchBox.y + switchBox.height - 1)
      expect(menuBox.y).toBeLessThan(switchBox.y + switchBox.height + 16)
      expect(Math.abs(menuBox.x - switchBox.x)).toBeLessThan(16)
    }
    expect(
      await switcherMenu.evaluate((el) => {
        const style = getComputedStyle(el)
        return style.position === 'absolute' || style.position === 'fixed'
      })
    ).toBe(true)
    /** The menu is drawn on top, not clipped: its lower half is what a click there reaches. */
    expect(
      await switcherMenu.evaluate((el) => {
        const box = el.getBoundingClientRect()
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height * 0.75)
        return hit !== null && el.contains(hit)
      })
    ).toBe(true)
    /**
     * The switcher switches workspaces only: organizations are switched from the user menu, and the
     * org pages already sit in the rail, so the menu repeats neither.
     */
    expect(await switcherMenu.innerText()).not.toContain('切换组织')
    expect(await switcherMenu.innerText()).not.toContain('组织设置')
    await page.keyboard.press('Escape')
    await switcherMenu.waitFor({ state: 'hidden' })

    /**
     * 2c. The org overview does not repeat the org name or the viewer's role: the breadcrumb and
     * the switcher already show both. Its heading names the page, and creating a workspace sits on
     * the workspace section it adds to.
     */
    await page.goto(`${consoleUrl}${ownOrgPath}`, { waitUntil: 'networkidle' })
    const overviewHeading = page.locator('[data-console-region="main"] h1')
    expect((await overviewHeading.innerText()).trim()).toBe('概览')
    expect(
      await page
        .locator('[data-testid="tenant-workspaces-panel"] [data-testid="tenant-home-primary-btn"]')
        .count()
    ).toBe(1)

    /** 2d. The user menu lists the organizations, marks the current one and switches on click. */
    await page.locator('[data-testid="user-menu-trigger"]').click()
    const orgList = page.locator('[data-testid="user-menu-orgs"]')
    await orgList.waitFor({ state: 'visible' })
    const orgRows = orgList.locator('[data-slot="nav-item"]')
    expect(await orgRows.count()).toBeGreaterThanOrEqual(2)
    expect(await orgList.locator('[aria-current="page"]').innerText()).toContain('Layout Org')
    await orgRows.filter({ hasText: 'Demo' }).click()
    await page.waitForURL((u) => u.pathname === `/t/${demoTenantId}`)
    await orgList.waitFor({ state: 'hidden' })

    /**
     * 3. Authenticated Org Overview, Material Center, & Project Map in dark & light via REAL UI
     *    toggle.
     */
    for (const theme of ['dark', 'light'] as const) {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`${consoleUrl}/t/${demoTenantId}`, { waitUntil: 'networkidle' })
      /** Switch theme through the real user-menu theme radio choices. */
      await page.locator('[data-testid="user-menu-trigger"]').click()
      const themeBtnText = theme === 'dark' ? '深色' : '浅色'
      await page
        .locator('[aria-label="外观主题"]')
        .getByRole('radio', { name: themeBtnText })
        .click()
      await page.keyboard.press('Escape')
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme)

      await page
        .locator('[data-testid="rail-scoped-primary"] [data-slot="nav-item"]')
        .first()
        .waitFor({ state: 'visible' })

      /** Rail nav items MUST stack vertically (not on one horizontal line), first item < 220px. */
      const railTops = await page
        .locator('[data-testid="rail-scoped-primary"] [data-slot="nav-item"]')
        .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)))
      expect(railTops.length).toBeGreaterThanOrEqual(2)
      expect(railTops[0]!).toBeLessThan(220)
      for (let i = 1; i < railTops.length; i += 1) {
        expect(railTops[i]!).toBeGreaterThan(railTops[i - 1]!)
      }

      /** Header search + avatar sit in one horizontal row without clipping. */
      const headerMetrics = await page.evaluate(() => {
        const search = document
          .querySelector('[data-testid="cmd-palette-trigger"]')
          ?.getBoundingClientRect()
        const avatar = document
          .querySelector('[data-testid="user-menu-trigger"]')
          ?.getBoundingClientRect()
        return {
          searchPresent: Boolean(search),
          avatarPresent: Boolean(avatar),
          searchTop: search ? Math.round(search.top) : -1,
          avatarTop: avatar ? Math.round(avatar.top) : -1,
          avatarRight: avatar ? Math.round(avatar.right) : -1,
          viewportW: window.innerWidth
        }
      })
      expect(headerMetrics.searchPresent).toBe(true)
      expect(headerMetrics.avatarPresent).toBe(true)
      expect(Math.abs(headerMetrics.searchTop - headerMetrics.avatarTop)).toBeLessThan(20)
      expect(headerMetrics.avatarRight).toBeLessThanOrEqual(headerMetrics.viewportW)

      /** Org KPI labels MUST stay single-line (`height < 44px`). */
      const kpiHeights = await page
        .locator('.ts-stat .ts-k')
        .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)))
      expect(kpiHeights.length).toBeGreaterThanOrEqual(4)
      for (const h of kpiHeights) expect(h).toBeLessThan(44)

      /** Mobile 390x844 Org Overview MUST NOT overflow horizontally (`scrollWidth <= 390`). */
      await page.setViewportSize({ width: 390, height: 844 })
      const mobileOrgScrollW = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(mobileOrgScrollW).toBeLessThanOrEqual(390)

      /** Mobile 390x844 Project Map MUST NOT overflow horizontally (`scrollWidth <= 390`). */
      await page.goto(`${consoleUrl}/t/${demoTenantId}/w/acme/p/orders-app`, {
        waitUntil: 'networkidle'
      })
      const mobileProjScrollW = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(mobileProjScrollW).toBeLessThanOrEqual(390)

      /** Material center name & id separation check (FAILS if elements missing). */
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`${consoleUrl}/t/${demoTenantId}/governance`, { waitUntil: 'networkidle' })
      await page.locator('.gov-ledger-name').first().waitFor({ state: 'visible', timeout: 10_000 })
      const sepCheck = await page.evaluate(() => {
        const nameEl = document.querySelector('.gov-ledger-name')
        const idEl = document.querySelector('.gov-ledger-id')
        if (!nameEl || !idEl) return { present: false, separated: false }
        const n = nameEl.getBoundingClientRect()
        const d = idEl.getBoundingClientRect()
        return { present: true, separated: d.top >= n.bottom - 1 || d.left >= n.right + 4 }
      })
      expect(sepCheck.present).toBe(true)
      expect(sepCheck.separated).toBe(true)
    }

    /** 4. Addendum 29 Item 11: rail toggle (`☰`) collapses and restores the desktop rail. */
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${consoleUrl}/t/${demoTenantId}`, { waitUntil: 'networkidle' })
    const railExpandedBox = await page.locator('[data-testid="shell-rail"]').boundingBox()
    expect(railExpandedBox).toBeTruthy()
    expect(railExpandedBox!.width).toBeGreaterThan(180)
    await page.locator('[data-testid="rail-toggle-btn"]').click()
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-testid="console-shell"]')
          ?.getAttribute('data-rail-collapsed') === 'true',
      { timeout: 5_000 }
    )
    const railCollapsedBox = await page.locator('[data-testid="shell-rail"]').boundingBox()
    expect(railCollapsedBox === null || railCollapsedBox.width === 0).toBe(true)
    await page.locator('[data-testid="rail-toggle-btn"]').click()
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-testid="console-shell"]')
          ?.getAttribute('data-rail-collapsed') === 'false',
      { timeout: 5_000 }
    )
    const railRestoredBox = await page.locator('[data-testid="shell-rail"]').boundingBox()
    expect(railRestoredBox).toBeTruthy()
    expect(railRestoredBox!.width).toBeGreaterThan(180)

    /** 5. Addendum 29 Item 10: `← parent` rail link navigates Project -> Workspace -> Org. */
    await page.goto(`${consoleUrl}/t/${demoTenantId}/w/acme/p/orders-app`, {
      waitUntil: 'networkidle'
    })
    await page
      .locator('[data-testid="rail-up-link"]')
      .waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="rail-up-link"]').click()
    await page.waitForURL((u) => u.pathname === `/t/${demoTenantId}/w/acme`, { timeout: 10_000 })
    await page
      .locator('[data-testid="rail-up-link"]')
      .waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="rail-up-link"]').click()
    await page.waitForURL((u) => u.pathname === `/t/${demoTenantId}`, { timeout: 10_000 })
  }, 120_000)
})
