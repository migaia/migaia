/**
 * UI-driven Chromium E2E test covering the Addendum 25 §1 core user loop in `apps/part-console`:
 * sign up -> create workspace (route navigation) -> create project via 3-step wizard (real step
 * isolation + route navigation) -> Builds page ("构建", disabled Promote/Rollback before success,
 * trigger build, open log viewer) -> Material Center (create Theme material with structured default
 * & HTTP 200) -> Copy Demo project dialog (target org & workspace + prefilled title/slug).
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

describe('Addendum 25 §1 Console user flows (UI-driven Chromium E2E)', () => {
  it('completes signup -> create workspace -> 3-step project wizard -> builds & logs -> create theme material -> copy Demo dialog', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'part-console-a25-'))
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

    /** 1. Sign up in `zh` locale. */
    await page.goto(`${consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await page.evaluate(() => localStorage.setItem('tianshu:locale', 'zh'))
    await page.reload({ waitUntil: 'networkidle' })
    await page.locator('[data-field-id="signup-email"]').fill('a25@example.com')
    await page.locator('[data-field-id="signup-display-name"]').fill('Flow Tester')
    await page.locator('[data-field-id="signup-org-name"]').fill('Flow Org')
    await page.locator('[data-field-id="signup-password"]').fill('flow-pass-12345')
    await page.locator('[data-testid="signup-submit"]').click()
    await page.waitForURL((u) => u.pathname.startsWith('/t/'), { timeout: 15_000 })

    const { ownTenantId, demoTenantId } = await page.evaluate(async () => {
      const res = await fetch('/api/cmd/auth.me', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}'
      })
      const body = (await res.json()) as {
        readonly output?: { readonly tenants?: readonly { id: string; name: string }[] }
      }
      const list = body.output?.tenants ?? []
      const demo = list.find((t) => t.name === 'Demo' || t.id === 'demo')?.id ?? ''
      const own = list.find((t) => t.id !== demo)?.id ?? ''
      return { ownTenantId: own, demoTenantId: demo }
    })
    expect(ownTenantId).not.toBe('')
    expect(demoTenantId).not.toBe('')

    /** 2. Create Workspace -> verify immediate route navigation (Item 7). */
    await page.goto(`${consoleUrl}/t/${ownTenantId}`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid="tenant-home-primary-btn"]').click()
    await page.locator('[data-field-id="create-ws-name"]').fill('Core Workspace')
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()
    await page.waitForURL((u) => u.pathname.includes(`/t/${ownTenantId}/w/`), { timeout: 15_000 })
    const wsUrl = new URL(page.url()).pathname
    expect(wsUrl).toMatch(new RegExp(`^/t/${ownTenantId}/w/[a-z0-9-]+$`))

    /** 3. Create Project via REAL 5-step wizard (Item 6 + Item 7). */
    await page.locator('[data-testid="workspace-create-project-btn"]').click()
    await page.locator('[data-testid="wizard-step-1-pane"]').waitFor({ state: 'visible' })
    expect(await page.locator('[data-testid="wizard-step-2-pane"]').isVisible()).toBe(false)
    expect(await page.locator('[data-testid="wizard-step-3-pane"]').isVisible()).toBe(false)
    expect(await page.locator('[data-testid="wizard-step-4-pane"]').isVisible()).toBe(false)
    /** Slug & Scope fields are directly visible in Step 1. */
    await page.locator('[data-field-id="create-proj-name"]').fill('Orders Portal')
    await page.locator('[data-field-id="create-proj-slug"]').fill('orders-portal')
    await page.locator('[data-field-id="create-proj-scope"]').fill('acme')

    /** Advance to Step 2: ONLY Step 2 visible. */
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-step-2-pane"]').waitFor({ state: 'visible' })
    expect(await page.locator('[data-testid="wizard-step-1-pane"]').isVisible()).toBe(false)
    expect(await page.locator('[data-testid="wizard-step-3-pane"]').isVisible()).toBe(false)

    /** Advance to Step 3 (toolchain): ONLY Step 3 visible. */
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-step-3-pane"]').waitFor({ state: 'visible' })
    expect(await page.locator('[data-testid="wizard-step-2-pane"]').isVisible()).toBe(false)
    expect(await page.locator('[data-testid="wizard-step-4-pane"]').isVisible()).toBe(false)

    /**
     * Advance to Step 4: ONLY Step 4 visible, manifest preview uses `@acme/orders-portal` without
     * `esbuild`.
     */
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-step-4-pane"]').waitFor({ state: 'visible' })
    expect(await page.locator('[data-testid="wizard-step-1-pane"]').isVisible()).toBe(false)
    expect(await page.locator('[data-testid="wizard-step-3-pane"]').isVisible()).toBe(false)
    expect(await page.locator('[data-testid="derived-manifest-preview"]').count()).toBe(0)
    await page.locator('[data-testid="wizard-advanced-toggle"]').click()
    const manifestPreview = await page
      .locator('[data-testid="derived-manifest-preview"]')
      .innerText()
    expect(manifestPreview).toContain('@acme/orders-portal')
    expect(manifestPreview).not.toContain('esbuild')

    /** Step 5 (repository and config) holds the create button. */
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-step-5-pane"]').waitFor({ state: 'visible' })
    expect(await page.locator('[data-testid="wizard-step-4-pane"]').isVisible()).toBe(false)

    /** Submit wizard -> verify immediate navigation to project route (Item 7). */
    await page.locator('[data-testid="create-project-submit-btn"]').click()
    await page.waitForURL((u) => u.pathname.endsWith('/p/orders-portal'), { timeout: 15_000 })
    const projPath = new URL(page.url()).pathname

    /**
     * 4. Builds page: `"构建"`, Promote/Rollback disabled initially, trigger build & open log viewer
     *    (Item 4).
     */
    await page.goto(`${consoleUrl}${projPath}/builds`, { waitUntil: 'networkidle' })
    const buildBtn = page.locator('[data-testid="builds-trigger-btn"]')
    await buildBtn.waitFor({ state: 'visible' })
    expect((await buildBtn.innerText()).trim()).toBe('构建')
    expect(await page.locator('[data-testid="builds-promote-btn"]').isDisabled()).toBe(true)
    expect(await page.locator('[data-testid="builds-rollback-btn"]').isDisabled()).toBe(true)

    await buildBtn.click()
    await page.locator('table tbody tr').first().waitFor({ state: 'visible', timeout: 15_000 })
    await page.locator('table tbody tr').first().click()
    await page.locator('[data-testid="build-log-dialog"]').waitFor({ state: 'visible' })
    const logText = await page.locator('[data-testid="build-log-text"]').innerText()
    expect(logText.trim().length).toBeGreaterThan(0)

    /**
     * 5. Material Center: structured default, no `"元数据"`, no raw JSON preview, Theme save HTTP 200
     *    (Item 5).
     */
    await page.goto(`${consoleUrl}/t/${ownTenantId}/governance`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid="governance-create-btn"]').click()
    await page.locator('[data-testid="gov-structured-editor"]').waitFor({ state: 'visible' })
    const modalText = await page.locator('[role="dialog"]').innerText()
    expect(modalText).not.toContain('元数据')
    expect(modalText).not.toContain('自动解析的元数据预览')
    expect(await page.locator('[data-field-id="gov-draft-spec"]').count()).toBe(0)

    const upsertPromise = page.waitForResponse(
      (r) => r.url().includes('governance.upsert') && r.request().method() === 'POST'
    )
    await page.locator('[data-field-id="gov-draft-name"]').fill('Brand Night Theme')
    await page.locator('[data-testid="gov-save-asset-btn"]').click()
    const upsertRes = await upsertPromise
    expect(upsertRes.status()).toBe(200)

    /** 6. Copy Demo project into own workspace via UI dialog (Item 1). */
    const ownWsId = wsUrl.split('/').pop() ?? 'main'
    await page.goto(`${consoleUrl}/t/${demoTenantId}/w/acme/p/orders-app`, {
      waitUntil: 'networkidle'
    })
    await page.locator('[data-testid="project-copy-toggle-btn"]').click()
    await page.locator('[data-field-id="copy-proj-title"]').waitFor({ state: 'visible' })
    expect(await page.locator('[aria-label="目标组织"]').isVisible()).toBe(true)
    expect(await page.locator('[aria-label="目标工作空间"]').isVisible()).toBe(true)
    const prefilledTitle = await page.locator('[data-field-id="copy-proj-title"]').inputValue()
    const prefilledSlug = await page.locator('[data-field-id="copy-proj-slug"]').inputValue()
    expect(prefilledTitle).toContain('副本')
    expect(prefilledSlug.length).toBeGreaterThan(0)
    const copyResPromise = page.waitForResponse(
      (r) => r.url().includes('/copy') && r.request().method() === 'POST'
    )
    await page.locator('[data-testid="copy-project-submit-btn"]').click()
    const copyRes = await copyResPromise
    if (copyRes.status() !== 200) {
      throw new Error(`copy failed (${copyRes.status()}) ${copyRes.url()}: ${await copyRes.text()}`)
    }
    expect(copyRes.status()).toBe(200)
    await page.waitForURL((u) => u.pathname.startsWith(`/t/${ownTenantId}/w/${ownWsId}/p/`), {
      timeout: 15_000
    })
  }, 120_000)
})
