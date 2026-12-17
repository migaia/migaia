/**
 * Live browser end-to-end tests for the generated workshop console delivery flows against a real
 * `part-service` process and `ConsoleServer` in headless Chromium: sign up, login & session
 * persistence, team tenant/workspace/project creation, copy project, isolated build + publish to
 * dev, zero-rebuild promotion to prod, and rollback.
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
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

/** Live stack handle pairing a real catalog HTTP process and real console server. */
type ILiveDeliveryStack = {
  readonly catalogUrl: string
  readonly consoleUrl: string
}

/** Reserves an ephemeral free TCP port on `127.0.0.1` for the console server. */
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

/** Spawns `apps/part-service` `serve` and resolves its listening URL once printed on stdout. */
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
    const firstLine = stdoutBuffer.slice(0, newline).trim()
    settled = true
    const parsed = JSON.parse(firstLine) as { readonly url: string }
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

/** Boots a real `part-service` process and real `ConsoleServer` on ephemeral loopback ports. */
async function startLiveDeliveryStack(): Promise<ILiveDeliveryStack> {
  /** Temporary SQLite directory for catalog state. */
  const dataDir = mkdtempSync(join(tmpdir(), 'part-console-delivery-e2e-'))
  cleanups.push(() => {
    rmSync(dataDir, { recursive: true, force: true })
  })
  /** Provision a real console app client credential via `part-service app-client create`. */
  const clientRes = spawnSync(
    process.execPath,
    [CATALOG_MAIN, 'app-client', 'create', '--data', dataDir, '--app', 'console'],
    { encoding: 'utf8' }
  )
  expect(clientRes.status).toBe(0)
  /** Issued console app client credential. */
  const appClient = clientRes.stdout.trim()
  expect(appClient.length).toBeGreaterThan(0)

  /** Free loopback port assigned to `ConsoleServer`. */
  const consolePort = pickFreePort()
  /** Console origin passed to `part-service --app-origin`. */
  const consoleOrigin = `http://127.0.0.1:${consolePort}`
  /** Live catalog server URL. */
  const catalogUrl = await startCatalogProcess(dataDir, consoleOrigin)
  /** Real console server bundling `src/client/main.tsx` -> `src/generated/app.tsx`. */
  const consoleServer = new ConsoleServer({
    service: catalogUrl,
    appClient,
    dev: true
  })
  /** Live console server URL. */
  const consoleUrl = (await consoleServer.start(consolePort)).replace(/\/$/, '')
  cleanups.push(() => consoleServer.stop())

  return { catalogUrl, consoleUrl }
}

/** Registers a pageerror collector on `page` without nesting callbacks inside tests. */
function collectPageErrors(
  page: { on(event: 'pageerror', listener: (err: Error) => void): unknown },
  bucket: string[]
): void {
  page.on('pageerror', (err) => {
    bucket.push(err.message)
  })
}

/** Minimal Playwright page interface used by module-level browser helpers. */
type IBrowserPage = {
  evaluate<R, A>(fn: (arg: A) => Promise<R>, arg: A): Promise<R>
  waitForFunction<A>(
    fn: (arg: A) => Promise<boolean>,
    arg: A,
    options?: { readonly timeout?: number }
  ): Promise<unknown>
}

/** Issues a same-origin JSON request inside the authenticated Playwright browser page. */
async function browserApiJson<T>(
  page: IBrowserPage,
  path: string,
  method: 'GET' | 'POST' | 'PUT' = 'GET',
  body?: Readonly<Record<string, unknown>>
): Promise<{ readonly status: number; readonly data: T }> {
  return page.evaluate(
    async (req: {
      readonly path: string
      readonly method: string
      readonly body?: Readonly<Record<string, unknown>>
    }) => {
      const res = await fetch(req.path, {
        method: req.method,
        ...(req.body === undefined
          ? {}
          : {
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(req.body)
            })
      })
      return { status: res.status, data: (await res.json()) as T }
    },
    { path, method, ...(body === undefined ? {} : { body }) }
  )
}

/** Waits `ms` milliseconds between poll iterations. */
function delay(ms: number): Promise<void> {
  /** Deferred timer promise. */
  const deferred = Promise.withResolvers<void>()
  setTimeout(deferred.resolve, ms)
  return deferred.promise
}

/** Polls `buildsUrl` until `envs.staging.buildId` is populated and distinct from `prevId`. */
async function waitForStagingBuild(
  page: IBrowserPage,
  buildsUrl: string,
  prevId = ''
): Promise<void> {
  /** Hard polling deadline. */
  const deadline = Date.now() + 15_000
  let lastSnapshot = ''
  while (Date.now() < deadline) {
    /** Latest delivery state from `/builds`. */
    const res = await browserApiJson<{
      readonly envs?: { readonly staging?: { readonly buildId?: string } }
      readonly builds?: readonly unknown[]
    }>(page, buildsUrl)
    lastSnapshot = JSON.stringify(res.data)
    /** Current `staging` build id. */
    const id = res.data.envs?.staging?.buildId
    if (id !== undefined && id !== '' && id !== prevId) return
    await delay(100)
  }
  expect.fail(`timed out waiting for staging build different from "${prevId}": ${lastSnapshot}`)
}

/** Polls `buildsUrl` until `envs.prod.buildId === expectedId`. */
async function waitForProdBuild(
  page: IBrowserPage,
  buildsUrl: string,
  expectedId: string
): Promise<void> {
  /** Hard polling deadline. */
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    /** Latest delivery state from `/builds`. */
    const res = await browserApiJson<{
      readonly envs?: { readonly prod?: { readonly buildId?: string } }
    }>(page, buildsUrl)
    if (res.data.envs?.prod?.buildId === expectedId) return
    await delay(100)
  }
  expect.fail(`timed out waiting for prod build "${expectedId}"`)
}

describe('generated console delivery browser flows (copy project, builds, env pointers)', () => {
  it('executes signup, login, tenant/workspace/project creation, copy project, isolated build, promote, and rollback in Chromium', async () => {
    /** Live catalog + generated console server stack. */
    const stack = await startLiveDeliveryStack()
    /** Headless Chromium browser instance. */
    const browser = await chromium.launch()
    cleanups.push(() => browser.close())

    /** Isolated browser context preserving HttpOnly session cookies. */
    const context = await browser.newContext({ locale: 'zh-CN' })
    const page = await context.newPage()
    /** Uncaught browser errors collected during the session. */
    const pageErrors: string[] = []
    collectPageErrors(page, pageErrors)

    // 1. Sign up on `/signup` and confirm redirect to `/t/:tenant` and HttpOnly session cookie.
    await page.goto(`${stack.consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await page.locator('[data-field-id="signup-email"]').fill('alice@tianshu.dev')
    await page.locator('[data-field-id="signup-display-name"]').fill('Alice')
    await page.locator('[data-field-id="signup-org-name"]').fill('Alice Org')
    await page.getByPlaceholder('请输入密码').fill('correct-horse-battery')
    await page.getByRole('button', { name: '注册' }).click()
    await page.waitForURL(
      (url) => url.pathname === '/select-tenant' || url.pathname.startsWith('/t/'),
      { timeout: 15_000 }
    )
    if (new URL(page.url()).pathname === '/select-tenant') {
      await page.locator('.select-tenant-row').first().click()
      await page.waitForURL((url) => url.pathname.startsWith('/t/'), { timeout: 15_000 })
    }

    /** Authenticated user returned by `auth.me` using the HttpOnly console cookie. */
    const meAfterSignup = await browserApiJson<{
      readonly output?: { readonly user?: { readonly id: string; readonly email: string } }
    }>(page, '/api/cmd/auth.me', 'POST', { input: {} })
    expect(meAfterSignup.status).toBe(200)
    expect(meAfterSignup.data.output?.user?.email).toBe('alice@tianshu.dev')
    /** Personal tenant id of the signed-up user. */
    const personalTenant = meAfterSignup.data.output?.user?.id as string
    expect(personalTenant).toBeTruthy()

    // 2. Log out, log back in via `/login`, and verify session persists across navigation.
    await browserApiJson(page, '/api/cmd/auth.logout', 'POST', { input: {} })
    await page.goto(`${stack.consoleUrl}/login`, { waitUntil: 'networkidle' })
    await page.locator('[data-field-id="login-email"]').fill('alice@tianshu.dev')
    await page.getByPlaceholder('请输入密码').fill('correct-horse-battery')
    await page.getByRole('button', { name: '登录' }).click()
    await page.waitForURL(
      (url) => url.pathname === '/select-tenant' || url.pathname.startsWith('/t/'),
      { timeout: 15_000 }
    )
    if (new URL(page.url()).pathname === '/select-tenant') {
      await page.locator('.select-tenant-row').first().click()
      await page.waitForURL((url) => url.pathname.startsWith('/t/'), { timeout: 15_000 })
    }

    // 3. Create team tenant on `/t/:tenant/settings` (tenant settings moved off tenant home).
    await page.goto(`${stack.consoleUrl}/t/${encodeURIComponent(personalTenant)}/settings`, {
      waitUntil: 'networkidle'
    })
    await page.locator('[data-field-id="settings-new-team-name"]').fill('Acme Team')
    await page.locator('[data-testid="tenant-create-team-btn"]').click()
    await page.waitForURL(
      (url) => url.pathname.startsWith('/t/') && !url.pathname.endsWith('/settings'),
      { timeout: 10_000 }
    )

    /** Verify created team tenant via `auth.me` tenants list. */
    const meWithTenants = await browserApiJson<{
      readonly output?: {
        readonly tenants?: readonly { readonly id: string; readonly name: string }[]
      }
    }>(page, '/api/cmd/auth.me', 'POST', { input: {} })
    /** Team tenant id created above. */
    let teamTenant = personalTenant
    for (const item of meWithTenants.data.output?.tenants ?? []) {
      if (item.name === 'Acme Team') {
        teamTenant = item.id
        break
      }
    }
    expect(teamTenant).not.toBe(personalTenant)

    // 4. Create workspace `shop` on Tenant Home, project `orders` on Workspace Home, seed tree, and copy to `orders-copy`.
    await page.goto(`${stack.consoleUrl}/t/${encodeURIComponent(teamTenant)}`, {
      waitUntil: 'networkidle'
    })
    await page.locator('[data-testid="tenant-home-primary-btn"]').click()
    await page.getByPlaceholder('例如：商城').fill('Shop Workspace')
    await page.locator('[data-testid="create-workspace-dialog"] .ts-disclosure-btn').click()
    await page.getByPlaceholder('例如：ws-01').fill('shop')
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()
    await page.getByText('工作空间已创建').first().waitFor({ timeout: 10_000 })

    await page.goto(`${stack.consoleUrl}/t/${encodeURIComponent(teamTenant)}/w/shop`, {
      waitUntil: 'networkidle'
    })
    await page.locator('[data-testid="workspace-create-project-btn"]').click()
    await page.getByPlaceholder('例如：会员中心').fill('Orders App')
    await page.getByPlaceholder('例如：app-01').fill('orders')
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="create-project-submit-btn"]').click()
    await page.getByText('项目已创建').first().waitFor({ timeout: 10_000 })

    /** Push rev 2 source files on top of preset-seeded rev 1 before copying and building. */
    const treePath = `/api/t/${encodeURIComponent(teamTenant)}/w/shop/p/orders/tree`
    const curTree = await browserApiJson<{ readonly rev?: number }>(page, treePath, 'GET')
    const baseRev = curTree.data.rev ?? 1
    const push1 = await browserApiJson<{ readonly ok?: boolean; readonly rev?: number }>(
      page,
      treePath,
      'PUT',
      {
        base: baseRev,
        changes: [
          {
            path: 'parts/order-card.tsx',
            content:
              "import { definePart } from '@migaia/part-host'\nexport function OrderCard() { return <div data-version=\"v1\">v1</div> }\nexport default definePart({ component: 'OrderCard', props: {} })\n"
          },
          {
            path: 'pages/home.json',
            content: JSON.stringify({
              id: 'home',
              route: '/',
              title: 'Home',
              root: { id: 'home-root', part: 'order-card' }
            })
          }
        ]
      }
    )
    expect(push1.status).toBe(200)
    expect(push1.data.rev).toBe(baseRev + 1)

    await page.goto(`${stack.consoleUrl}/t/${encodeURIComponent(teamTenant)}/w/shop/p/orders`, {
      waitUntil: 'networkidle'
    })
    await page.locator('[data-testid="project-copy-toggle-btn"]').click()
    await page.getByPlaceholder('例如：订单后台副本').fill('Orders Copy')
    await page.getByPlaceholder('例如：app-02').fill('orders-copy')
    await page.locator('[data-testid="copy-project-submit-btn"]').click()
    await page.getByText('项目已复制').first().waitFor({ timeout: 10_000 })

    /** Copied project tree must be readable immediately through the console relay. */
    const copiedTree = await browserApiJson<{
      readonly rev: number
      readonly files: readonly { readonly path: string }[]
    }>(page, `/api/t/${encodeURIComponent(teamTenant)}/w/shop/p/orders-copy/tree`)
    expect(copiedTree.status).toBe(200)
    expect(copiedTree.data.rev).toBe(1)
    expect(copiedTree.data.files.length).toBeGreaterThanOrEqual(2)

    // 5. Open `/builds` delivery page: build v1 -> promote prod -> build v2 -> promote prod -> rollback prod.
    await page.goto(
      `${stack.consoleUrl}/t/${encodeURIComponent(teamTenant)}/w/shop/p/orders/builds`,
      { waitUntil: 'networkidle' }
    )
    /** Builds endpoint path for verifying delivery state transitions. */
    const buildsPath = `/api/t/${encodeURIComponent(teamTenant)}/w/shop/p/orders/builds`

    // Trigger build 1 (builds + publishes to `staging`), then promote `staging -> prod`.
    await page.locator('[data-testid="builds-trigger-btn"]').click()
    await waitForStagingBuild(page, buildsPath)
    /** Build state after build 1 + staging publish. */
    const afterBuild1 = await browserApiJson<{
      readonly builds: readonly { readonly id: string; readonly artifactHash: string }[]
      readonly envs: {
        readonly staging?: { readonly buildId: string; readonly artifactHash: string }
        readonly prod?: { readonly buildId: string; readonly artifactHash: string }
      }
    }>(page, buildsPath)
    expect(afterBuild1.data.builds).toHaveLength(1)
    /** First build id & artifact hash. */
    const b1Id = afterBuild1.data.envs.staging?.buildId as string
    const b1Hash = afterBuild1.data.envs.staging?.artifactHash as string
    expect(b1Id).toBeTruthy()
    expect(b1Hash).toMatch(/^[0-9a-f]{64}$/)

    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: '晋升到生产环境' }).first().click()
    await page.locator('[data-testid="confirm-action-submit"]').click()
    await waitForProdBuild(page, buildsPath, b1Id)

    // Push rev 3, trigger build 2 (staging), promote v2 to prod, then rollback prod back to v1.
    const push2 = await browserApiJson<{ readonly rev?: number }>(page, treePath, 'PUT', {
      base: baseRev + 1,
      changes: [
        {
          path: 'parts/order-card.tsx',
          content:
            "import { definePart } from '@migaia/part-host'\nexport function OrderCard() { return <div data-version=\"v2\">v2</div> }\nexport default definePart({ component: 'OrderCard', props: {} })\n"
        }
      ]
    })
    expect(push2.status).toBe(200)
    expect(push2.data.rev).toBe(baseRev + 2)

    await page.locator('[data-testid="builds-trigger-btn"]').click()
    await waitForStagingBuild(page, buildsPath, b1Id)
    const afterBuild2 = await browserApiJson<{
      readonly builds: readonly { readonly id: string; readonly artifactHash: string }[]
      readonly envs: {
        readonly staging?: { readonly buildId: string; readonly artifactHash: string }
      }
    }>(page, buildsPath)
    /** Second build id & artifact hash. */
    const b2Id = afterBuild2.data.envs.staging?.buildId as string
    const b2Hash = afterBuild2.data.envs.staging?.artifactHash as string
    expect(b2Id).not.toBe(b1Id)
    expect(b2Hash).not.toBe(b1Hash)

    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: '晋升到生产环境' }).first().click()
    await page.locator('[data-testid="confirm-action-submit"]').click()
    await waitForProdBuild(page, buildsPath, b2Id)

    await page.locator('[data-testid="builds-rollback-btn"]').first().click()
    await page.locator('[data-testid="confirm-action-submit"]').click()
    await waitForProdBuild(page, buildsPath, b1Id)

    /** Final delivery state proves zero rebuild on promote and exact v1 restoration on rollback. */
    const finalState = await browserApiJson<{
      readonly builds: readonly { readonly id: string }[]
      readonly envs: {
        readonly staging?: { readonly buildId: string; readonly artifactHash: string }
        readonly prod?: { readonly buildId: string; readonly artifactHash: string }
      }
    }>(page, buildsPath)
    expect(finalState.data.builds).toHaveLength(2)
    expect(finalState.data.envs.prod?.buildId).toBe(b1Id)
    expect(finalState.data.envs.prod?.artifactHash).toBe(b1Hash)
    expect(pageErrors).toEqual([])
  }, 60_000)
})
