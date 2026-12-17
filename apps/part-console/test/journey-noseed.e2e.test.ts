/**
 * No-seed click-only live Chromium journey test for `apps/part-console` + `apps/part-service` +
 * `apps/part-editor`: starts from an empty data directory and executes the full product flow by
 * clicking only — sign up (no re-login) -> create workspace -> navigate to workspace -> create
 * project from preset -> open project home (rich map + delivery) -> open editor via console ->
 * reload (state persists, still signed in) -> return to console -> build -> promote -> rollback ->
 * log out -> log in. Fails on ANY unexpected 4xx/5xx HTTP response, pageerror, or console.error.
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

/** Entry script of `apps/part-editor`. */
const EDITOR_MAIN = resolve(REPO_ROOT, 'apps/part-editor/src/main.ts')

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

/** Spawns `apps/part-service serve` with both console and editor app origins. */
function startCatalogProcess(
  dataDir: string,
  consoleOrigin: string,
  editorOrigin: string
): Promise<string> {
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
      '--app-origin',
      `editor=${editorOrigin}`,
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

/** Spawns `apps/part-editor serve` on `port` against `catalogUrl` and resolves its listening URL. */
function startEditorProcess(
  catalogUrl: string,
  editorOrigin: string,
  appClient: string,
  port: number
): Promise<string> {
  const deferred = Promise.withResolvers<string>()
  const child = spawn(
    process.execPath,
    [
      EDITOR_MAIN,
      'serve',
      '--service',
      catalogUrl,
      '--editor-origin',
      editorOrigin,
      '--port',
      String(port)
    ],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PART_APP_CLIENT: appClient }
    }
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
    deferred.resolve(parsed.url.replace(/\/$/, ''))
  })
  child.stderr?.on('data', (chunk: string) => {
    stderrBuffer += chunk
  })
  child.on('exit', (code) => {
    if (!settled) {
      settled = true
      deferred.reject(new Error(`part-editor exited early (${String(code)}): ${stderrBuffer}`))
    }
  })
  cleanups.push(() => {
    child.kill('SIGTERM')
  })
  return deferred.promise
}

/** Attaches strict listeners recording any 4xx/5xx HTTP response, pageerror, or console.error. */
function attachStrictErrorCollectors(
  page: Page,
  editorLaunchUrl: string,
  badResponses: string[],
  pageErrors: string[],
  consoleErrors: string[]
): void {
  page.on('response', (res) => {
    const status = res.status()
    /**
     * Editor's anti-enumeration `/launch` shell intentionally answers 404 before `#ticket=`
     * redemption.
     */
    if (status === 404 && res.request().method() === 'GET' && res.url() === editorLaunchUrl) {
      return
    }
    if (status >= 400) {
      badResponses.push(`${status} ${res.request().method()} ${res.url()}`)
    }
  })
  page.on('pageerror', (err) => {
    pageErrors.push(err.message)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      /** Ignore the browser's built-in resource log for the intentional 404 `/launch` shell. */
      if (msg.text().includes('status of 404')) return
      consoleErrors.push(msg.text())
    }
  })
}

describe('no-seed click-only live journey (signup -> workspace -> project -> editor -> delivery -> logout -> login)', () => {
  it('completes the full product journey from an empty data dir with zero unexpected 4xx/5xx or console errors', async () => {
    /** Empty SQLite data directory (zero pre-seeded data). */
    const dataDir = mkdtempSync(join(tmpdir(), 'part-console-journey-noseed-'))
    cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }))

    const consoleClientRes = spawnSync(
      process.execPath,
      [CATALOG_MAIN, 'app-client', 'create', '--data', dataDir, '--app', 'console'],
      { encoding: 'utf8' }
    )
    expect(consoleClientRes.status).toBe(0)
    const editorClientRes = spawnSync(
      process.execPath,
      [CATALOG_MAIN, 'app-client', 'create', '--data', dataDir, '--app', 'editor'],
      { encoding: 'utf8' }
    )
    expect(editorClientRes.status).toBe(0)

    const consolePort = pickFreePort()
    const editorPort = pickFreePort()
    const consoleOrigin = `http://127.0.0.1:${consolePort}`
    const editorOrigin = `http://127.0.0.1:${editorPort}`
    const catalogUrl = await startCatalogProcess(dataDir, consoleOrigin, editorOrigin)

    const consoleServer = new ConsoleServer({
      service: catalogUrl,
      appClient: consoleClientRes.stdout.trim(),
      dev: true
    })
    const consoleUrl = (await consoleServer.start(consolePort)).replace(/\/$/, '')
    cleanups.push(() => consoleServer.stop())

    const editorUrl = await startEditorProcess(
      catalogUrl,
      editorOrigin,
      editorClientRes.stdout.trim(),
      editorPort
    )

    const browser = await chromium.launch({ headless: true })
    cleanups.push(() => browser.close())
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN'
    })
    const page = await context.newPage()

    const badResponses: string[] = []
    const pageErrors: string[] = []
    const consoleErrors: string[] = []
    attachStrictErrorCollectors(
      page,
      `${editorUrl}/launch`,
      badResponses,
      pageErrors,
      consoleErrors
    )

    /** 1. Sign up (no re-login) -> lands on `/t/:tenant` with live session & 200 audit.list. */
    await page.goto(`${consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await page.locator('[data-field-id="signup-email"]').fill('journey@tianshu.dev')
    await page.locator('[data-field-id="signup-display-name"]').fill('Journey User')
    await page.locator('[data-field-id="signup-org-name"]').fill('Journey Org')
    await page.getByPlaceholder('请输入密码').fill('correct-horse-battery')
    await page.getByPlaceholder('请输入密码').press('Enter')
    await page.waitForURL(
      (url) => url.pathname === '/select-tenant' || url.pathname.startsWith('/t/'),
      { timeout: 15_000 }
    )
    if (new URL(page.url()).pathname === '/select-tenant') {
      await page.locator('.select-tenant-row', { hasText: 'Journey Org' }).first().click()
      await page.waitForURL((url) => url.pathname.startsWith('/t/'), { timeout: 15_000 })
    }
    const tenantPath = new URL(page.url()).pathname

    /**
     * 2. Start a project from the org home: with no workspace yet, "新建项目" first creates one, then
     *    lands on it with the project wizard already open.
     */
    await page.locator('[data-testid="tenant-new-project-btn"]').click()
    await page.locator('[data-testid="create-workspace-dialog"]').waitFor({ state: 'visible' })
    await page.getByPlaceholder('例如：商城').fill('商城')
    await page.locator('[data-testid="create-workspace-dialog"] .ts-disclosure-btn').click()
    await page.getByPlaceholder('例如：ws-01').fill('shop')
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()
    await page.getByText('工作空间已创建').first().waitFor({ timeout: 10_000 })

    /** 3. The new workspace page opens with the project wizard; create a project from a preset. */
    await page.waitForURL((url) => url.pathname === `${tenantPath}/w/shop`, { timeout: 10_000 })
    await page.locator('[data-testid="create-project-dialog"]').waitFor({ state: 'visible' })
    await page.getByPlaceholder('例如：会员中心').fill('订单后台')
    await page.getByPlaceholder('例如：app-01').fill('orders')
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="create-project-submit-btn"]').click()
    await page.getByText('项目已创建').first().waitFor({ timeout: 10_000 })

    /** 3b. With a workspace present, "新建项目" on the org home asks which workspace to use. */
    await page.goto(`${consoleUrl}${tenantPath}`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid="tenant-new-project-btn"]').click()
    await page
      .locator('[data-testid="pick-project-workspace-dialog"]')
      .waitFor({ state: 'visible' })
    await page
      .locator('[data-testid="pick-project-workspace-dialog"]')
      .getByRole('button', { name: '商城' })
      .click()
    await page.waitForURL((url) => url.pathname === `${tenantPath}/w/shop`, { timeout: 10_000 })
    await page.locator('[data-testid="create-project-dialog"]').waitFor({ state: 'visible' })
    await page.keyboard.press('Escape')
    await page.locator('[data-testid="create-project-dialog"]').waitFor({ state: 'hidden' })

    /** 4. Open Project Home by clicking project card -> verify rich preset map & delivery pipeline. */
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: '订单后台' }).first().click()
    await page.waitForURL((url) => url.pathname === `${tenantPath}/w/shop/p/orders`, {
      timeout: 10_000
    })
    await page.locator('[data-testid="console-project-map"]').waitFor({ state: 'visible' })
    const mapText = await page.locator('[data-testid="console-project-map"]').innerText()
    expect(mapText).not.toContain('rev 0')

    /** 5. Click "在编辑器中打开" -> launches real ticket-authenticated editor on `editorUrl`. */
    await page.locator('[data-testid="project-home-primary-btn"]').click()
    await page.waitForURL((url) => url.origin === editorUrl && url.pathname.endsWith('/e'), {
      timeout: 15_000
    })
    /** Reload editor page: session and route persist cleanly. */
    await page.reload({ waitUntil: 'domcontentloaded' })
    expect(new URL(page.url()).origin).toBe(editorUrl)

    /** 6. Return to console -> click Builds project tab -> build -> promote -> rollback (confirm). */
    await page.goto(`${consoleUrl}${tenantPath}/w/shop/p/orders`, { waitUntil: 'networkidle' })
    await page.locator('[data-console-region="rail"]').getByRole('button', { name: /构建/ }).click()
    await page.locator('[data-testid="builds-trigger-btn"]').click()
    await page.getByText('已触发隔离构建').first().waitFor({ timeout: 15_000 })

    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: '晋升到生产环境' }).first().click()
    await page.locator('[data-testid="confirm-action-submit"]').click()
    await page.getByText('环境已晋升').first().waitFor({ timeout: 10_000 })

    await page.locator('[data-testid="builds-trigger-btn"]').click()
    await page.getByText('已触发隔离构建').first().waitFor({ timeout: 15_000 })
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: '晋升到生产环境' }).first().click()
    await page.locator('[data-testid="confirm-action-submit"]').click()
    await page.getByText('环境已晋升').first().waitFor({ timeout: 10_000 })
    await page.locator('[data-testid="builds-rollback-btn"]').first().click()
    await page.locator('[data-testid="confirm-action-submit"]').click()
    await page.getByText('环境已回滚').first().waitFor({ timeout: 10_000 })

    /** 7. Log out via avatar menu -> log back in on `/login` -> workspace & project persist. */
    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page
      .locator('[data-testid="user-menu"]')
      .getByRole('button', { name: '退出登录' })
      .click()
    await page.waitForURL((url) => url.pathname === '/login', { timeout: 10_000 })

    let loginPosts = 0
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().includes('/api/cmd/auth.login')) loginPosts += 1
    })
    await page.locator('[data-field-id="login-email"]').fill('journey@tianshu.dev')
    await page.getByPlaceholder('请输入密码').fill('correct-horse-battery')
    await page.getByPlaceholder('请输入密码').press('Enter')
    await page.waitForURL(
      (url) => url.pathname === '/select-tenant' || url.pathname.startsWith('/t/'),
      { timeout: 15_000 }
    )
    if (new URL(page.url()).pathname === '/select-tenant') {
      await page.locator('.select-tenant-row', { hasText: 'Journey Org' }).first().click()
      await page.waitForURL((url) => url.pathname.startsWith('/t/'), { timeout: 15_000 })
    }
    await page.waitForTimeout(200)
    expect(loginPosts).toBe(1)
    await page.locator('[data-testid="console-tenant-home"]').waitFor({ state: 'visible' })
    await expect
      .poll(() => page.locator('[data-console-region="main"]').innerText(), { timeout: 5_000 })
      .toContain('商城')
    await page
      .locator('[data-console-region="main"]')
      .getByRole('button', { name: '商城' })
      .first()
      .click()
    await expect
      .poll(() => page.locator('[data-console-region="main"]').innerText(), { timeout: 5_000 })
      .toContain('订单后台')

    expect(badResponses).toEqual([])
    expect(pageErrors).toEqual([])
    expect(consoleErrors).toEqual([])
  }, 120_000)
})
