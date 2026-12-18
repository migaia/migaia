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
     * 2. A project lives in a workspace: the org home offers no project entry, so create the workspace
     *    first, then start the project inside it. The wizard has no workspace choice.
     */
    expect(await page.locator('[data-testid="tenant-new-project-btn"]').count()).toBe(0)
    await page.locator('[data-testid="tenant-home-primary-btn"]').click()
    await page.getByPlaceholder('例如：商城').fill('商城')
    await page.locator('[data-testid="create-workspace-page"] .ts-disclosure-btn').click()
    await page.getByPlaceholder('例如：ws-01').fill('shop')
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()
    await page.waitForURL((url) => url.pathname === `${tenantPath}/w/shop`, { timeout: 10_000 })
    await page.locator('[data-testid="workspace-create-project-btn"]').click()
    /** The project wizard. */
    const wizard = page.locator('[data-testid="create-project-page"]')
    await wizard.waitFor({ state: 'visible' })
    expect(await wizard.locator('[data-testid="create-proj-workspace-select"]').count()).toBe(0)
    /** An empty package scope leaves the name unscoped; the field offers an example scope. */
    expect(await wizard.locator('input[name="newProjectScope"]').getAttribute('placeholder')).toBe(
      '例如：acme'
    )
    /** The stepper marks step 1 current and locks the steps ahead. */
    expect(
      await wizard.locator('[data-testid="wizard-step-1-btn"]').getAttribute('aria-current')
    ).toBe('step')
    for (const n of [2, 3, 4, 5])
      expect(await wizard.locator(`[data-testid="wizard-step-${n}-btn"]`).isDisabled()).toBe(true)
    /** Next with empty required fields stays on step 1, shows the error and focuses the name. */
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await wizard.getByText('请输入项目名称').waitFor({ state: 'visible' })
    expect(await page.locator('[data-testid="wizard-step-1-pane"]').isVisible()).toBe(true)
    expect(await page.evaluate(() => document.activeElement?.getAttribute('name'))).toBe(
      'newProjectTitle'
    )
    /** Typing a name fills the identifier until the identifier is edited. */
    await wizard.getByPlaceholder('例如：会员中心').fill('Orders Admin')
    expect(await wizard.getByPlaceholder('例如：app-01').inputValue()).toBe('orders-admin')
    await wizard.getByPlaceholder('例如：会员中心').fill('订单后台')
    await wizard.getByPlaceholder('例如：app-01').fill('orders')
    /** Step 2: preset. */
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-step-2-pane"]').waitFor({ state: 'visible' })
    /** A done step can be reopened from the stepper; steps ahead stay locked. */
    expect(await wizard.locator('[data-testid="wizard-step-4-btn"]').isDisabled()).toBe(true)
    await wizard.locator('[data-testid="wizard-step-1-btn"]').click()
    await page.locator('[data-testid="wizard-step-1-pane"]').waitFor({ state: 'visible' })
    expect(await wizard.getByPlaceholder('例如：app-01').inputValue()).toBe('orders')
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-step-2-pane"]').waitFor({ state: 'visible' })
    /**
     * Step 3: toolchain. Each job takes one tool from a group of choice cards (no switches); bun's
     * own formatter and type checker are offered once bun is the package manager. The alias list
     * grows with its add button, and its explanation sits behind an info icon.
     */
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-step-3-pane"]').waitFor({ state: 'visible' })
    expect(await wizard.getByRole('switch').count()).toBe(0)
    expect(await wizard.locator('[data-testid="tool-fmt-bun"]').isDisabled()).toBe(true)
    await wizard.locator('[data-testid="tool-pm-bun"]').click()
    await wizard.locator('[data-testid="tool-fmt-bun"]').click()
    await wizard.locator('[data-testid="tool-check-bun"]').click()
    for (const id of ['tool-pm-bun', 'tool-lint-oxlint', 'tool-fmt-bun', 'tool-check-bun'])
      expect(await wizard.locator(`[data-testid="${id}"]`).getAttribute('aria-checked'), id).toBe(
        'true'
      )
    expect(
      await wizard.locator('[data-testid="tool-fmt-oxfmt"]').getAttribute('aria-checked')
    ).toBe('false')
    await wizard.getByRole('button', { name: '路径别名说明' }).hover()
    await page
      .getByRole('tooltip')
      .filter({ hasText: 'Vite' })
      .first()
      .waitFor({ state: 'visible' })
    await wizard.getByRole('textbox', { name: '别名 1' }).fill('@/*')
    await wizard.getByRole('textbox', { name: '指向 1' }).fill('./*')
    await wizard.getByRole('button', { name: '添加别名' }).click()
    await wizard.getByRole('textbox', { name: '别名 2' }).fill('~/*')
    await wizard.getByRole('textbox', { name: '指向 2' }).fill('./src/*')
    /** Step 4: styles. The theme choice is a radio group; the code below follows the choice. */
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-step-4-pane"]').waitFor({ state: 'visible' })
    expect(await wizard.getByRole('button', { name: '混合模式' }).count()).toBe(0)
    /** Code of the picked theme strategy. */
    const example = wizard.locator('[data-testid="create-proj-theme-example"]')
    expect(await example.textContent()).toContain('var(--card-bg, var(--surface))')
    await wizard.getByRole('radio', { name: '全局样式' }).click()
    await example.getByText("background: 'var(--surface)'").waitFor({ state: 'visible' })
    await wizard.getByRole('radio', { name: '样式钩子' }).click()
    await example.getByText("background: 'var(--card-bg)'").waitFor({ state: 'visible' })
    /** Step 5: repository, a private registry and a git setting, then create. */
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-step-5-pane"]').waitFor({ state: 'visible' })
    await wizard.getByRole('button', { name: '添加源' }).click()
    await wizard.getByRole('textbox', { name: '作用域 1' }).fill('@acme')
    await wizard.getByRole('textbox', { name: '地址 1' }).fill('https://npm.acme.dev/')
    await wizard.getByRole('textbox', { name: '令牌变量 1' }).fill('ACME_NPM_TOKEN')
    await wizard.getByRole('button', { name: '添加配置' }).click()
    await wizard.getByRole('textbox', { name: '键 1' }).fill('core.autocrlf')
    await wizard.getByRole('textbox', { name: '值 1' }).fill('false')
    await page.locator('[data-testid="create-project-submit-btn"]').click()
    await page.getByText('项目已创建').first().waitFor({ timeout: 10_000 })
    await page.waitForURL((url) => url.pathname === `${tenantPath}/w/shop/p/orders`, {
      timeout: 10_000
    })

    /** 3. The project carries the chosen toolchain. */
    /** Tenant id of the journey org. */
    const tenantId = tenantPath.split('/')[2] ?? ''
    /** Written files of the new project, read through the service. */
    const written = await page.evaluate(async (t) => {
      /** Project base path. */
      const base = `/api/t/${t}/w/shop/p/orders`
      /** Tree listing. */
      const tree = (await (await fetch(`${base}/tree`, { credentials: 'include' })).json()) as {
        readonly files: readonly { readonly path: string; readonly hash: string }[]
      }
      /** Text of the files the toolchain writes, by path. */
      const text: Record<string, string> = {}
      for (const file of tree.files) {
        if (!['package.json', 'tsconfig.json', 'bunfig.toml', '.gitconfig'].includes(file.path))
          continue
        /** Blob answer. */
        const blob = await fetch(`${base}/tree/blobs/${encodeURIComponent(file.hash)}`)
        text[file.path] = await blob.text()
      }
      return {
        paths: tree.files.map((file) => file.path),
        pkg: JSON.parse(text['package.json'] ?? '{}') as Record<string, unknown>,
        tsconfig: JSON.parse(text['tsconfig.json'] ?? '{}') as Record<string, unknown>,
        bunfig: text['bunfig.toml'] ?? '',
        gitconfig: text['.gitconfig'] ?? ''
      }
    }, tenantId)
    expect(written.pkg.packageManager).toBe('bun@1.4.5')
    expect(written.pkg.devDependencies).toHaveProperty('oxlint')
    expect(written.pkg.devDependencies).not.toHaveProperty('oxfmt')
    expect(written.pkg.scripts).toMatchObject({ fmt: 'bun fmt src test', typecheck: 'bun check' })
    expect(written.paths).toEqual(expect.arrayContaining(['.oxlintrc.json', 'bunfig.toml']))
    expect(written.paths).not.toContain('.oxfmtrc.json')
    expect(written.tsconfig.compilerOptions).toMatchObject({
      paths: { '@/*': ['./*'], '~/*': ['./src/*'] }
    })
    expect(written.paths).not.toContain('.npmrc')
    expect(written.bunfig).toBe(
      '[install.scopes]\n"@acme" = { url = "https://npm.acme.dev/", token = "$ACME_NPM_TOKEN" }\n\n[fmt]\nsemi = false\nsingleQuote = true\ntrailingComma = "none"\nendOfLine = "lf"\n'
    )
    expect(written.gitconfig).toBe('[core]\n\tautocrlf = false\n')

    await page.goto(`${consoleUrl}${tenantPath}/w/shop`, { waitUntil: 'networkidle' })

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
    await page.locator('[data-console-region="nav"]').getByRole('link', { name: /构建/ }).click()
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
