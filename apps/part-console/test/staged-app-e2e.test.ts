/**
 * Console-path Chromium E2E test for Addendum 28 §2 Item 1: drives fresh signup -> create workspace
 * & `admin` project -> Editor Publish -> Console Builds page `"打开预发应用"`
 * (`/api/t/.../envs/staging/`) -> Promote (`/envs/prod/`) -> 2nd build + Rollback (`/envs/prod/`),
 * asserting EVERY JS/CSS asset returns HTTP 200, `#root` renders real first-page content, and 0
 * console/page errors!
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type BrowserContext } from 'playwright'
import { afterEach, describe, expect, it } from 'vitest'
import { ConsoleServer } from '../src/server.ts'

/** Repository root resolved from this test file. */
const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))

/** Entry script of `apps/part-service`. */
const CATALOG_MAIN = resolve(REPO_ROOT, 'apps/part-service/src/main.ts')

/** Entry script of `apps/part-editor`. */
const EDITOR_MAIN = resolve(REPO_ROOT, 'apps/part-editor/src/main.ts')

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

/** Spawns `apps/part-service serve --dev` wired to Console and Editor origins. */
function startCatalogProcess(
  dataDir: string,
  consoleOrigin: string,
  editorOrigin: string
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
      '--app-origin',
      `editor=${editorOrigin}`,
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

/**
 * Opens a deployed app URL in a fresh tab and asserts all JS/CSS assets 200, `#root` non-empty, 0
 * errors.
 */
async function verifyDeployedApp(context: BrowserContext, url: string): Promise<number> {
  const appPage = await context.newPage()
  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  const badAssets: string[] = []
  appPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })
  appPage.on('pageerror', (err) => pageErrors.push(err.message))
  appPage.on('response', (res) => {
    const reqUrl = res.url()
    if ((reqUrl.endsWith('.js') || reqUrl.endsWith('.css')) && res.status() !== 200) {
      badAssets.push(`${res.status()} ${reqUrl}`)
    }
  })
  const docRes = await appPage.goto(url, { waitUntil: 'networkidle' })
  expect(docRes?.status()).toBe(200)
  await appPage.locator('#root').waitFor({ state: 'attached', timeout: 15_000 })
  await appPage.waitForFunction(
    () => (document.querySelector('#root')?.childElementCount ?? 0) > 0,
    undefined,
    { timeout: 15_000 }
  )
  /** Elements the app put on its page. */
  const mounted = await appPage.locator('#root *').count()
  await appPage.close()
  expect(badAssets).toEqual([])
  expect(consoleErrors).toEqual([])
  expect(pageErrors).toEqual([])
  return mounted
}

describe('Console-path staged/prod/rollback static app E2E (Addendum 28 Item 1)', () => {
  it('publishes from Editor and serves real React app through Console /api/.../envs/staging/, promote /envs/prod/, and rollback', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'part-console-staged-'))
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
    const consoleUrl = `http://127.0.0.1:${consolePort}`
    const editorPort = pickFreePort()
    const editorUrl = `http://127.0.0.1:${editorPort}`
    const catalog = await startCatalogProcess(dataDir, consoleUrl, editorUrl)
    cleanups.push(() => catalog.stop())

    const consoleServer = new ConsoleServer({
      service: catalog.url,
      appClient: consoleClientRes.stdout.trim(),
      dev: true
    })
    await consoleServer.start(consolePort)
    cleanups.push(() => consoleServer.stop())

    const editorChild = spawn(
      process.execPath,
      [
        EDITOR_MAIN,
        'serve',
        '--service',
        catalog.url,
        '--editor-origin',
        editorUrl,
        '--port',
        String(editorPort)
      ],
      {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PART_APP_CLIENT: editorClientRes.stdout.trim() }
      }
    )
    cleanups.push(() => void editorChild.kill('SIGTERM'))
    for (let i = 0; i < 60; i += 1) {
      try {
        const probe = await fetch(editorUrl)
        if (probe.ok || probe.status === 302 || probe.status === 404) break
      } catch {
        // Wait for editor startup.
      }
      await new Promise((r) => setTimeout(r, 150))
    }

    const browser = await chromium.launch({ headless: true })
    cleanups.push(() => browser.close())
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()

    /** 1. Sign up fresh user & create workspace `shop` + `admin` project `Shop Admin`. */
    await page.goto(`${consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await page.evaluate(() => localStorage.setItem('tianshu:locale', 'zh'))
    await page.reload({ waitUntil: 'networkidle' })
    await page.locator('[data-field-id="signup-email"]').fill('staged@example.com')
    await page.locator('[data-field-id="signup-display-name"]').fill('Staged Tester')
    await page.locator('[data-field-id="signup-org-name"]').fill('Staged Org')
    await page.locator('[data-field-id="signup-password"]').fill('staged-pass-12345')
    await page.locator('[data-testid="signup-submit"]').click()
    await page.waitForURL((u) => u.pathname.startsWith('/t/'), { timeout: 15_000 })

    const ownTenantId = new URL(page.url()).pathname.split('/')[2] ?? ''
    expect(ownTenantId).not.toBe('')

    await page.locator('[data-testid="tenant-home-primary-btn"]').click()
    await page.locator('[data-field-id="create-ws-name"]').fill('shop')
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()
    await page.waitForURL((u) => u.pathname.includes(`/t/${ownTenantId}/w/`), { timeout: 15_000 })

    await page.locator('[data-testid="workspace-create-project-btn"]').click()
    await page.locator('[data-field-id="create-proj-name"]').fill('Shop Admin')
    await page.locator('[data-field-id="create-proj-slug"]').fill('shop-admin')
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="create-project-submit-btn"]').click()
    await page.waitForURL((u) => u.pathname.endsWith('/p/shop-admin'), { timeout: 15_000 })
    const projPath = new URL(page.url()).pathname

    /** 2. Open in Editor & click `发布` -> assert HTTP 200 build. */
    const openEditorUrl = await page.evaluate(
      async ({ tid }) => {
        const res = await fetch(`/api/t/${tid}/w/shop/cmd/editor.launch`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ input: { project: 'shop-admin' } })
        })
        const body = (await res.json()) as {
          readonly output?: { readonly url?: string }
          readonly url?: string
        }
        return body.output?.url ?? body.url ?? ''
      },
      { tid: ownTenantId }
    )
    expect(openEditorUrl).not.toBe('')
    const editorPage = await context.newPage()
    await editorPage.goto(openEditorUrl, { waitUntil: 'domcontentloaded' })
    const publishBtn = editorPage.locator('[data-testid="editor-publish-btn"]')
    await publishBtn.waitFor({ state: 'visible', timeout: 20_000 })
    const publishResPromise = editorPage.waitForResponse(
      (r) => r.url().includes('/api/publish') && r.request().method() === 'POST',
      { timeout: 30_000 }
    )
    await publishBtn.click()
    const publishRes = await publishResPromise
    expect(publishRes.status()).toBe(200)
    await editorPage.close()

    /** 3. Console Builds page -> verify `"打开预发应用"` link & open staged app (`/api/.../envs/staging/`). */
    await page.goto(`${consoleUrl}${projPath}/builds`, { waitUntil: 'networkidle' })
    const stagedLink = page.locator('[data-testid="builds-open-staged-link"]')
    await stagedLink.waitFor({ state: 'visible', timeout: 15_000 })
    const stagedHref = await stagedLink.getAttribute('href')
    expect(stagedHref).toContain('/envs/staging/')
    const stagingNodes = await verifyDeployedApp(context, `${consoleUrl}${stagedHref}`)
    expect(stagingNodes).toBeGreaterThan(0)

    /** 4. Promote to Prod -> open `/api/.../envs/prod/` and assert all assets 200 & `#root` renders. */
    await page.locator('[data-testid="builds-promote-btn"]').click()
    await page.locator('[data-testid="confirm-action-submit"]').click()
    await page.waitForTimeout(800)
    const prodUrl = `${consoleUrl}/api${projPath}/envs/prod/`
    const prodNodes = await verifyDeployedApp(context, prodUrl)
    expect(prodNodes).toBeGreaterThan(0)

    /** 5. Enqueue 2nd build + Rollback -> verify `/api/.../envs/prod/` still renders with 0 errors. */
    await page.locator('[data-testid="builds-trigger-btn"]').click()
    await page.waitForTimeout(1500)
    await page.locator('[data-testid="builds-rollback-btn"]').click()
    await page.locator('[data-testid="confirm-action-submit"]').click()
    await page.waitForTimeout(800)
    const rollbackNodes = await verifyDeployedApp(context, prodUrl)
    expect(rollbackNodes).toBeGreaterThan(0)
  }, 180_000)
})
