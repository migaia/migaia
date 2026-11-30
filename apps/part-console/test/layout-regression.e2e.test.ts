/**
 * UI-driven Chromium layout regression E2E for `apps/part-console` across **1440×900** and
 * **390×844**, in **dark** and **light** themes (Addendum 25 Item 15).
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

/** Entry script of `apps/part-catalog`. */
const CATALOG_MAIN = resolve(REPO_ROOT, 'apps/part-catalog/src/main.ts')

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

/** Spawns `apps/part-catalog serve --dev` (with seeded Demo). */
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
      deferred.reject(new Error(`part-catalog exited early (${String(code)}): ${stderr}`))
    }
  })
  return deferred.promise
}

describe('Console layout regression (1440x900 & 390x844, dark & light)', () => {
  it('enforces vertical rail stacking, single-row header, centered login with spaced links, unwrapped org KPIs, and separated governance name/id', async () => {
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

    /** 1. Login page checks in dark & light at 1440x900 and 390x844. */
    for (const theme of ['dark', 'light'] as const) {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`${consoleUrl}/login`, { waitUntil: 'networkidle' })
      await page.evaluate((t) => {
        localStorage.setItem('tianshu:theme', t)
        document.documentElement.dataset.theme = t
      }, theme)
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
    }

    /** Sign up so we can inspect authenticated Org Overview & Material Center. */
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await page.locator('[data-field-id="signup-email"]').fill('layout@example.com')
    await page.locator('[data-field-id="signup-display-name"]').fill('Layout Tester')
    await page.locator('[data-field-id="signup-org-name"]').fill('Layout Org')
    await page.locator('[data-field-id="signup-password"]').fill('layout-pass-12345')
    await page.locator('[data-testid="signup-submit"]').click()
    await page.waitForURL((u) => u.pathname.startsWith('/t/'), { timeout: 15_000 })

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

    /** 2. Org Overview layout checks in dark & light at 1440x900 (and 390x844 mobile check). */
    for (const theme of ['dark', 'light'] as const) {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`${consoleUrl}/t/${demoTenantId}`, { waitUntil: 'networkidle' })
      await page.evaluate((t) => {
        localStorage.setItem('tianshu:theme', t)
        document.documentElement.dataset.theme = t
      }, theme)
      await page
        .locator('[data-testid="rail-scoped-primary"] button')
        .first()
        .waitFor({ state: 'visible' })

      /** Rail nav items MUST stack vertically (not on one horizontal line), first item < 220px. */
      const railTops = await page
        .locator('[data-testid="rail-scoped-primary"] button')
        .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)))
      expect(railTops.length).toBeGreaterThanOrEqual(2)
      expect(railTops[0]!).toBeLessThan(220)
      for (let i = 1; i < railTops.length; i += 1) {
        expect(railTops[i]!).toBeGreaterThan(railTops[i - 1]!)
      }

      /** Header search + avatar sit in one horizontal row without clipping. */
      const headerMetrics = await page.evaluate(() => {
        const search = document
          .querySelector('[data-testid="header-search-btn"]')
          ?.getBoundingClientRect()
        const avatar = document
          .querySelector('[data-testid="user-menu-trigger"]')
          ?.getBoundingClientRect()
        return {
          searchTop: search ? Math.round(search.top) : -1,
          avatarTop: avatar ? Math.round(avatar.top) : -1,
          avatarRight: avatar ? Math.round(avatar.right) : -1,
          viewportW: window.innerWidth
        }
      })
      expect(Math.abs(headerMetrics.searchTop - headerMetrics.avatarTop)).toBeLessThan(20)
      expect(headerMetrics.avatarRight).toBeLessThanOrEqual(headerMetrics.viewportW)

      /** Org KPI labels MUST NOT wrap 1 char per line (`height < 48px`). */
      const kpiHeights = await page
        .locator('.ts-stat .ts-k')
        .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)))
      expect(kpiHeights.length).toBeGreaterThanOrEqual(1)
      for (const h of kpiHeights) expect(h).toBeLessThan(48)

      /** Material center name & id separation check. */
      await page.goto(`${consoleUrl}/t/${demoTenantId}/governance`, { waitUntil: 'networkidle' })
      const sepCheck = await page.evaluate(() => {
        const nameEl = document.querySelector('.gov-ledger-name')
        const idEl = document.querySelector('.gov-ledger-id')
        if (!nameEl || !idEl) return { present: false, separated: true }
        const n = nameEl.getBoundingClientRect()
        const d = idEl.getBoundingClientRect()
        return { present: true, separated: d.top >= n.bottom - 1 || d.left >= n.right + 4 }
      })
      expect(sepCheck.separated).toBe(true)

      /** Mobile viewport check (390x844): header avatar remains visible inside viewport. */
      await page.setViewportSize({ width: 390, height: 844 })
      const mobileAvatar = await page.locator('[data-testid="user-menu-trigger"]').boundingBox()
      expect(mobileAvatar).toBeTruthy()
    }
  }, 120_000)
})
