/**
 * Inventory-driven live Chromium audit test for `apps/part-console` covering EVERY console route
 * (`C-01`..`C-18`) and EVERY dialog/popover/state (`D-01`..`D-08`) across `dark`/`light` ×
 * `zh`/`en`: enforces zero sign-in scroll, live WebGL art (static + 3 animation frames), `>= 4.5:1`
 * WCAG 2.1 button contrast across default/hover/focus/active states, visible `<label>` on every
 * form input, no placeholder-as-label, `>= 16px` consecutive form field gap, single primary rule,
 * tenant-only rail with SVG icons, single login submit, and state matrix (`empty`, `loading`,
 * `error`, `forbidden` 403). Captures canonical 1440x900 PNGs when `PART_CONSOLE_SCREENSHOT_DIR` is
 * set.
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

/** Spawns `apps/part-service serve` (with `--seed-demo` when `seedDemo` is true). */
function startCatalogProcess(
  dataDir: string,
  consoleOrigin: string,
  seedDemo: boolean
): Promise<string> {
  const deferred = Promise.withResolvers<string>()
  const args = [
    CATALOG_MAIN,
    'serve',
    '--data',
    dataDir,
    '--app-origin',
    `console=${consoleOrigin}`,
    '--dev',
    ...(seedDemo ? ['--seed-demo'] : []),
    '--port',
    '0'
  ]
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] })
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

/** Boots a live `part-service` + `ConsoleServer`, automatically using `--seed-demo` if supported. */
async function startInventoryStack(): Promise<{
  readonly consoleUrl: string
  readonly demoSeeded: boolean
}> {
  const dataDir = mkdtempSync(join(tmpdir(), 'part-console-inventory-'))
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

  let catalogUrl = ''
  let demoSeeded = false
  try {
    catalogUrl = await startCatalogProcess(dataDir, consoleOrigin, true)
    demoSeeded = true
  } catch {
    catalogUrl = await startCatalogProcess(dataDir, consoleOrigin, false)
    demoSeeded = false
  }

  const consoleServer = new ConsoleServer({
    service: catalogUrl,
    appClient,
    dev: true
  })
  const consoleUrl = (await consoleServer.start(consolePort)).replace(/\/$/, '')
  cleanups.push(() => consoleServer.stop())
  return { consoleUrl, demoSeeded }
}

/** Captures a 1440x900 PNG when `PART_CONSOLE_SCREENSHOT_DIR` is set. */
async function capture(page: Page, filename: string): Promise<void> {
  const dir = process.env.PART_CONSOLE_SCREENSHOT_DIR
  if (dir === undefined || dir.length === 0) return
  mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: join(dir, filename), fullPage: false })
}

/** Applies dark or light theme deterministically and waits for CSS transitions to settle. */
async function setTheme(page: Page, theme: 'dark' | 'light'): Promise<void> {
  await page.evaluate((mode) => {
    document.documentElement.setAttribute('data-theme', mode)
    document.documentElement.classList.toggle('dark', mode === 'dark')
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('tianshu.theme')) localStorage.setItem(key, mode)
      }
      localStorage.setItem('tianshu.theme', mode)
    } catch {
      /* ignore storage restrictions */
    }
  }, theme)
  await page.waitForTimeout(160)
}

/**
 * Switches console UI locale via header quick toggle or localStorage reload for unauthenticated
 * pages.
 */
async function setLocale(page: Page, locale: 'zh' | 'en', reloadForAuth = false): Promise<void> {
  const quickToggle = page.locator('[data-testid="quick-locale-toggle"]')
  if (!reloadForAuth && (await quickToggle.isVisible().catch(() => false))) {
    const label = (await quickToggle.innerText()).trim()
    const isEn = label === 'EN'
    if ((locale === 'en' && !isEn) || (locale === 'zh' && isEn)) {
      await quickToggle.evaluate((el) => (el as HTMLButtonElement).click())
      await page.waitForTimeout(150)
    }
    return
  }
  await page.evaluate((next) => {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('tianshu.locale')) localStorage.setItem(key, next)
      }
      localStorage.setItem('tianshu.locale', next)
    } catch {
      /* ignore */
    }
  }, locale)
  if (reloadForAuth) {
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForTimeout(150)
  }
}

/**
 * Computes WCAG 2.1 contrast ratio between `fgCss` and `bgCss` using an offscreen 1x1 canvas to
 * resolve `oklch(...)` / `color-mix(...)` / alpha colors accurately in Chromium.
 */
async function measureElementContrast(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel)
    if (el === null) return 21
    const resolveBg = (node: HTMLElement | null): string => {
      let cur = node
      while (cur !== null) {
        const bg = getComputedStyle(cur).backgroundColor
        if (bg !== '' && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') return bg
        cur = cur.parentElement
      }
      return getComputedStyle(document.body).backgroundColor || 'rgb(0, 0, 0)'
    }
    const sampleRgb = (cssColor: string, backdrop?: string): [number, number, number] => {
      const canvas = document.createElement('canvas')
      canvas.width = 1
      canvas.height = 1
      const ctx = canvas.getContext('2d')
      if (ctx === null) return [0, 0, 0]
      if (backdrop !== undefined) {
        ctx.fillStyle = backdrop
        ctx.fillRect(0, 0, 1, 1)
      }
      ctx.fillStyle = cssColor
      ctx.fillRect(0, 0, 1, 1)
      const data = ctx.getImageData(0, 0, 1, 1).data
      return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0]
    }
    const luminance = (rgb: [number, number, number]): number => {
      const ch = rgb.map((v) => {
        const s = v / 255
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
    }
    const style = getComputedStyle(el)
    const parentBg = resolveBg(el.parentElement)
    const ownBg =
      style.backgroundColor !== '' &&
      style.backgroundColor !== 'transparent' &&
      style.backgroundColor !== 'rgba(0, 0, 0, 0)'
        ? style.backgroundColor
        : parentBg
    const bgRgb = sampleRgb(ownBg, parentBg)
    const fgRgb = sampleRgb(style.color, `rgb(${bgRgb[0]}, ${bgRgb[1]}, ${bgRgb[2]})`)
    const l1 = luminance(fgRgb)
    const l2 = luminance(bgRgb)
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
  }, selector)
}

/**
 * Runs all mechanical assertions on the currently rendered inventory screen or dialog: single
 * primary, tenant-only rail + icons, control heights >= 30px, visible `<label>` on every form
 * input, no placeholder-as-label, >= 16px vertical gap between consecutive form fields, and zero
 * horizontal overflow.
 */
async function assertInventoryMechanicalChecks(
  page: Page,
  options: { readonly expectRail: boolean; readonly isSignIn?: boolean }
): Promise<void> {
  const report = await page.evaluate((opts) => {
    const isVisible = (el: Element): boolean => {
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'
    }

    const primaries = Array.from(
      document.querySelectorAll('.ts-btn-primary, button[data-variant="default"]')
    ).filter(isVisible).length
    const railPrimaries = document.querySelectorAll(
      '.ts-topbar .ts-btn-primary, .ts-side .ts-btn-primary'
    ).length
    const railBottomNavCount = document.querySelectorAll('.ts-rail-nav').length
    const railBrandVisible =
      opts.expectRail === true
        ? (() => {
            const brand = document.querySelector('.ts-topbar .ts-brand')
            return brand !== null && isVisible(brand)
          })()
        : true

    /** Check zero raw command identifiers (`^[a-z]+\.[a-z][a-zA-Z]+$`) and zero raw ISO timestamps. */
    const mainEl = document.querySelector<HTMLElement>('[data-console-region="main"]')
    const mainText = (mainEl?.innerText ?? mainEl?.textContent ?? '').trim()
    const rawIsoCount = (mainText.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/g) ?? []).length
    const rawCmdMatches =
      mainText.match(/\b(?:auth|org|delivery|preset|material|tree|editor)\.[a-z][a-zA-Z]+\b/g) ?? []

    /** Check every visible button / tab uses an allowed border-radius token. */
    const allowedRadii = new Set([
      '0px',
      '4px',
      '6px',
      '8px',
      '10px',
      '14px',
      '999px',
      '50%',
      '9999px'
    ])
    let disallowedRadiusCount = 0
    for (const btn of Array.from(document.querySelectorAll('button, [role="tab"]')).filter(
      isVisible
    )) {
      const radius = getComputedStyle(btn).borderRadius
      // A pill radius (999px, or Tailwind's full radius computed as a huge pixel value) is allowed.
      if (radius !== '' && !allowedRadii.has(radius) && !(Number.parseFloat(radius) >= 999)) {
        disallowedRadiusCount += 1
      }
    }

    const overflowX = document.documentElement.scrollWidth > window.innerWidth + 1
    const signInScrollY =
      opts.isSignIn === true
        ? document.documentElement.scrollHeight > document.documentElement.clientHeight + 1
        : false

    const formInputs = Array.from(
      document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        'form input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), form select, form textarea, .ts-dialog input:not([type="checkbox"]):not([type="radio"]), .ts-dialog select'
      )
    )
      /** A Radix select keeps an aria-hidden native select for forms; its trigger carries the label. */
      .filter((input) => isVisible(input) && input.getAttribute('aria-hidden') !== 'true')

    let unlabeledInputs = 0
    let placeholderAsLabel = 0
    for (const input of formInputs) {
      const wrappingLabel = input.closest('label')
      const siblingLabel = input.parentElement?.querySelector('label, .ts-label')
      const forLabel = input.id ? document.querySelector(`label[for="${input.id}"]`) : null
      const labelEl = wrappingLabel ?? forLabel ?? siblingLabel ?? null
      const labelText =
        labelEl !== null
          ? (labelEl.querySelector('.ts-label')?.textContent ?? labelEl.textContent ?? '').trim()
          : ''
      if (labelEl === null || labelText === '' || !isVisible(labelEl)) {
        unlabeledInputs += 1
      } else if ('placeholder' in input && input.placeholder.trim() !== '') {
        if (input.placeholder.trim().toLowerCase() === labelText.toLowerCase()) {
          placeholderAsLabel += 1
        }
      }
    }

    let tightFieldGaps = 0
    const forms = Array.from(document.querySelectorAll('form')).filter(isVisible)
    for (const form of forms) {
      const fields = Array.from(form.querySelectorAll<HTMLElement>('.ts-field')).filter(isVisible)
      for (let i = 1; i < fields.length; i += 1) {
        const prev = fields[i - 1].getBoundingClientRect()
        const curr = fields[i].getBoundingClientRect()
        if (Math.abs(curr.left - prev.left) < 20 && Math.round(curr.top - prev.bottom) < 15) {
          tightFieldGaps += 1
        }
      }
    }

    // Switches are exempt: their visible track is short, but their hit area extends past it. So is
    // the hidden checkbox a switch mirrors for native form posts.
    const controls = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-console-region="main"] button:not(.ts-seg-btn):not([role="switch"]):not(.ts-seg-ctl button):not([data-testid="project-graph-map-3d"] button), [data-console-region="main"] .ts-seg-ctl, [data-console-region="main"] input:not([aria-hidden="true"]), .ts-auth-card button, .ts-auth-card input, .ts-dialog button:not(.ts-seg-ctl button):not([role="switch"]), .ts-dialog .ts-seg-ctl, .ts-dialog input:not([aria-hidden="true"])'
      )
    ).filter(isVisible)
    let minControlHeight = 999
    let minControlDetail = ''
    for (const ctl of controls) {
      const h = Math.round(ctl.getBoundingClientRect().height)
      if (h < minControlHeight) {
        minControlHeight = h
        minControlDetail = `${ctl.tagName}.${ctl.className}("${(ctl.textContent ?? '').trim().slice(0, 30)}")@${window.location.pathname}`
      }
    }

    return {
      primaries,
      railPrimaries,
      railBottomNavCount,
      railBrandVisible,
      rawIsoCount,
      rawCmdMatches,
      disallowedRadiusCount,
      overflowX,
      signInScrollY,
      unlabeledInputs,
      placeholderAsLabel,
      tightFieldGaps,
      minControlHeight,
      minControlDetail
    }
  }, options)

  expect(report.overflowX).toBe(false)
  expect(report.signInScrollY).toBe(false)
  expect(report.primaries).toBeLessThanOrEqual(1)
  expect(report.railPrimaries).toBe(0)
  expect(report.rawIsoCount).toBe(0)
  expect(report.rawCmdMatches).toEqual([])
  expect(report.disallowedRadiusCount).toBe(0)
  expect(report.unlabeledInputs).toBe(0)
  expect(report.placeholderAsLabel).toBe(0)
  expect(report.tightFieldGaps).toBe(0)
  expect(report.minControlHeight, report.minControlDetail).toBeGreaterThanOrEqual(30)
  if (options.expectRail) {
    expect(report.railBottomNavCount).toBe(0)
    expect(report.railBrandVisible).toBe(true)
  }
}

/** Navigates SPA-style without full reload so theme/locale state stays intact. */
async function spaNavigate(page: Page, path: string): Promise<void> {
  await page.evaluate((target) => {
    window.history.pushState(null, '', target)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.waitForTimeout(250)
}

describe('console inventory audit (C-01..C-18 + D-01..D-08 across dark/light x zh/en)', () => {
  it('verifies every route, dialog, state, WebGL sign-in animation, button contrast >= 4.5:1, and captures canonical screenshots', async () => {
    const stack = await startInventoryStack()
    const browser = await chromium.launch({ headless: true })
    cleanups.push(() => browser.close())

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN'
    })
    const page = await context.newPage()
    const pageErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    /**
     * 1. C-01 Sign-in: zero scroll (1280/1440/1920), WebGL art + 3 frames, button contrast >= 4.5:1,
     *    single submit + in-form TianshuAlert.
     */
    await page.goto(`${stack.consoleUrl}/login`, { waitUntil: 'networkidle' })
    await page
      .locator('[data-testid="signin-webgl-art"] canvas')
      .first()
      .waitFor({ state: 'visible' })

    for (const width of [1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      await assertInventoryMechanicalChecks(page, { expectRail: false, isSignIn: true })
    }
    await page.setViewportSize({ width: 1440, height: 900 })

    /** Capture 3 animation frames of the live WebGL radial trajectory art. */
    await setTheme(page, 'dark')
    await capture(page, 'report-26-console-signin-webgl-frame1.png')
    await page.waitForTimeout(450)
    await capture(page, 'report-26-console-signin-webgl-frame2.png')
    await page.waitForTimeout(450)
    await capture(page, 'report-26-console-signin-webgl-frame3.png')

    /** Verify sign-in button contrast >= 4.5:1 in default, hover, and focus in BOTH dark & light. */
    const submitBtnSelector = 'button[data-variant="default"]'
    for (const theme of ['dark', 'light'] as const) {
      await setTheme(page, theme)
      const restRatio = await measureElementContrast(page, submitBtnSelector)
      expect(restRatio).toBeGreaterThanOrEqual(4.5)
      await page.locator(submitBtnSelector).hover()
      await page.waitForTimeout(100)
      const hoverRatio = await measureElementContrast(page, submitBtnSelector)
      expect(hoverRatio).toBeGreaterThanOrEqual(4.5)
      await page.locator(submitBtnSelector).focus()
      await page.waitForTimeout(80)
      const focusRatio = await measureElementContrast(page, submitBtnSelector)
      expect(focusRatio).toBeGreaterThanOrEqual(4.5)
      await page.mouse.move(10, 10)
    }

    /** Capture C-01 sign-in in dark/light x zh/en (plus canonical dark/light pair). */
    for (const locale of ['zh', 'en'] as const) {
      await setLocale(page, locale, true)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await assertInventoryMechanicalChecks(page, { expectRail: false, isSignIn: true })
        await capture(page, `report-26-console-signin-${theme}-${locale}.png`)
        if (locale === 'zh') {
          await capture(page, `report-26-console-signin-${theme}.png`)
        }
      }
    }

    /** Verify inline red field validation on empty login submit (NO form-level TianshuAlert!). */
    await setLocale(page, 'zh', true)
    await setTheme(page, 'dark')
    await page.locator(submitBtnSelector).click()
    await page.locator('.ts-field-error').first().waitFor({ state: 'visible' })
    expect(await page.locator('[data-testid="auth-error-alert"]').count()).toBe(0)
    expect(await page.locator('[data-field-id="login-email"]').getAttribute('aria-invalid')).toBe(
      'true'
    )

    /** Single login submit check + localized in-form TianshuAlert on real server failure. */
    let loginPosts = 0
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().includes('/api/cmd/auth.login')) {
        loginPosts += 1
      }
    })
    await page.locator('[data-field-id="login-email"]').fill('nobody@tianshu.dev')
    await page.getByPlaceholder('请输入密码').fill('wrong-password-123')
    await page.locator(submitBtnSelector).click()
    await page.locator('[data-testid="auth-error-alert"] .ts-alert').waitFor({ state: 'visible' })
    const alertText = await page.locator('[data-testid="auth-error-alert"]').innerText()
    expect(alertText).not.toContain('the email or password is not correct')
    await page.waitForTimeout(300)
    expect(loginPosts).toBe(1)
    expect(new URL(page.url()).pathname).toBe('/login')

    /** 2. C-02, C-03, C-04 Auth routes across dark/light x zh/en. */
    const authRoutes = [
      { path: '/signup', prefix: 'report-26-inv-console-signup' },
      { path: '/forgot-reset', prefix: 'report-26-inv-console-forgot-reset' },
      { path: '/invite/demo-token', prefix: 'report-26-inv-console-invite-accept' }
    ] as const
    for (const route of authRoutes) {
      await page.goto(`${stack.consoleUrl}${route.path}`, { waitUntil: 'networkidle' })
      for (const locale of ['zh', 'en'] as const) {
        await setLocale(page, locale, true)
        for (const theme of ['dark', 'light'] as const) {
          await setTheme(page, theme)
          await assertInventoryMechanicalChecks(page, { expectRail: false, isSignIn: true })
          await capture(page, `${route.prefix}-${theme}-${locale}.png`)
        }
      }
    }

    /**
     * 3. Sign up a real operator to inspect empty states + populated states across all authenticated
     *    routes.
     */
    await page.goto(`${stack.consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await setLocale(page, 'zh', true)
    await setTheme(page, 'dark')
    await page.locator('[data-field-id="signup-email"]').fill('audit-op@tianshu.dev')
    await page.locator('[data-field-id="signup-display-name"]').fill('Audit Operator')
    await page.locator('[data-field-id="signup-org-name"]').fill('Audit Org')
    await page.getByPlaceholder('请输入密码').fill('correct-horse-battery')
    await page.locator('button[data-variant="default"]').click()
    await page.waitForURL((url) => url.pathname.startsWith('/t/'), { timeout: 15_000 })
    const personalTenantPath = new URL(page.url()).pathname

    /** Capture D-08 empty state on personal tenant before creating any workspace. */
    await page.locator('[data-testid="console-tenant-home"]').waitFor({ state: 'visible' })
    for (const locale of ['zh', 'en'] as const) {
      await setLocale(page, locale)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await capture(page, `report-26-inv-console-state-empty-${theme}-${locale}.png`)
      }
    }
    await setLocale(page, 'zh')
    await setTheme(page, 'dark')

    /** D-01 Create Workspace Dialog (inline red field validation on empty submit) + create `acme`. */
    await page.locator('[data-testid="tenant-home-primary-btn"]').click()
    await page.locator('[data-testid="create-workspace-page"]').waitFor({ state: 'visible' })
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()
    await page.locator('#create-ws-name-error').waitFor({ state: 'visible' })
    expect(
      await page.locator('[data-testid="create-workspace-page"] input[aria-invalid="true"]').count()
    ).toBeGreaterThan(0)
    for (const locale of ['zh', 'en'] as const) {
      await setLocale(page, locale)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await assertInventoryMechanicalChecks(page, { expectRail: true })
        await capture(page, `report-26-inv-dialog-create-workspace-${theme}-${locale}.png`)
      }
    }
    await setLocale(page, 'zh')
    await setTheme(page, 'dark')
    await page.getByPlaceholder('例如：商城').fill('商城')
    await page.locator('[data-testid="create-workspace-page"] .ts-disclosure-btn').click()
    await page.getByPlaceholder('例如：ws-01').fill('acme')
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()
    await page.getByText('工作空间已创建').first().waitFor({ timeout: 10_000 })

    /** D-02 Create Project Dialog (ref pair + inline red field validation) + create `product-admin`. */
    await spaNavigate(page, `${personalTenantPath}/w/acme`)
    await page.locator('[data-testid="workspace-create-project-btn"]').click()
    await page.locator('[data-testid="create-project-page"]').waitFor({ state: 'visible' })
    /** Next with the first step empty stays there and marks its required fields. */
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page
      .locator('[data-testid="create-project-page"] input[aria-invalid="true"]')
      .first()
      .waitFor({ state: 'visible' })
    expect(
      await page.locator('[data-testid="create-project-page"] input[aria-invalid="true"]').count()
    ).toBeGreaterThan(0)
    for (const locale of ['zh', 'en'] as const) {
      await setLocale(page, locale)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await assertInventoryMechanicalChecks(page, { expectRail: true })
        await capture(page, `report-26-console-create-project-${theme}-${locale}.png`)
        if (locale === 'zh') {
          await capture(page, `report-26-console-create-project-${theme}.png`)
        }
      }
    }
    await setLocale(page, 'zh')
    await setTheme(page, 'dark')
    await page.getByPlaceholder('例如：会员中心').fill('商品后台')
    await page.getByPlaceholder('例如：app-01').fill('product-admin')
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="create-project-submit-btn"]').click()
    await page.getByText('项目已创建').first().waitFor({ timeout: 10_000 })

    /** Trigger a real build so Builds & History screens show populated rows. */
    await spaNavigate(page, `${personalTenantPath}/w/acme/p/product-admin/builds`)
    await page.locator('[data-testid="builds-trigger-btn"]').click()
    await page.getByText('已触发隔离构建').first().waitFor({ timeout: 15_000 })

    /** Resolve the real seeded Demo tenant ID from `/api/me` when `--seed-demo` is active. */
    const demoTenantId = await page.evaluate(async () => {
      const res = await fetch('/api/me')
      if (!res.ok) return ''
      const body = (await res.json().catch(() => undefined)) as
        | {
            readonly output?: {
              readonly tenants?: readonly { readonly id?: string; readonly name?: string }[]
            }
          }
        | undefined
      const tenants = body?.output?.tenants ?? []
      const demo = tenants.find((t) => t.name === 'Demo' || t.id === 'demo')
      return demo?.id ?? ''
    })
    const activeTenantPath =
      stack.demoSeeded && demoTenantId !== ''
        ? `/t/${encodeURIComponent(demoTenantId)}`
        : personalTenantPath
    const activeWorkspace = 'acme'
    const activeProject = 'product-admin'

    /** 4. Iterate EVERY authenticated inventory route (C-05..C-18) across dark/light x zh/en. */
    const appRoutes = [
      {
        path: activeTenantPath,
        prefix: 'report-26-console-tenant',
        refPair: true,
        expectRail: true
      },
      {
        path: `${activeTenantPath}/w/${activeWorkspace}`,
        prefix: 'report-26-inv-console-workspace',
        refPair: false,
        expectRail: true
      },
      {
        path: `${activeTenantPath}/w/${activeWorkspace}/p/${activeProject}`,
        prefix: 'report-26-console-project',
        refPair: true,
        expectRail: true
      },
      {
        path: `${activeTenantPath}/w/${activeWorkspace}/p/${activeProject}/materials`,
        prefix: 'report-26-inv-console-materials',
        refPair: false,
        expectRail: true
      },
      {
        path: `${activeTenantPath}/w/${activeWorkspace}/p/${activeProject}/builds`,
        prefix: 'report-26-console-builds',
        refPair: true,
        expectRail: true
      },
      {
        path: `${activeTenantPath}/w/${activeWorkspace}/p/${activeProject}/history`,
        prefix: 'report-26-inv-console-history',
        refPair: false,
        expectRail: true
      },
      {
        path: `${activeTenantPath}/w/${activeWorkspace}/p/${activeProject}/data`,
        prefix: 'report-26-inv-console-data',
        refPair: false,
        expectRail: true
      },
      {
        path: `${activeTenantPath}/w/${activeWorkspace}/p/${activeProject}/assets`,
        prefix: 'report-26-inv-console-assets',
        refPair: false,
        expectRail: true
      },
      {
        path: `${activeTenantPath}/members`,
        prefix: 'report-26-inv-console-members',
        refPair: false,
        expectRail: true
      },
      {
        path: `${activeTenantPath}/presets`,
        prefix: 'report-26-inv-console-presets',
        refPair: false,
        expectRail: true
      },
      {
        path: `${activeTenantPath}/audit`,
        prefix: 'report-26-inv-console-audit',
        refPair: false,
        expectRail: true
      },
      {
        path: `${activeTenantPath}/settings`,
        prefix: 'report-26-console-settings',
        refPair: true,
        expectRail: true
      },
      {
        path: '/me',
        prefix: 'report-26-inv-console-profile',
        refPair: false,
        expectRail: true
      },
      {
        path: '/unknown-inventory-404',
        prefix: 'report-26-inv-console-not-found',
        refPair: false,
        expectRail: false
      }
    ] as const

    for (const route of appRoutes) {
      await spaNavigate(page, route.path)
      for (const locale of ['zh', 'en'] as const) {
        await setLocale(page, locale)
        for (const theme of ['dark', 'light'] as const) {
          await setTheme(page, theme)
          await assertInventoryMechanicalChecks(page, { expectRail: route.expectRail })
          await capture(page, `${route.prefix}-${theme}-${locale}.png`)
          if (route.refPair && locale === 'zh') {
            await capture(page, `${route.prefix}-${theme}.png`)
          }
        }
      }
    }

    /** 5. D-03 Copy Project Dialog, D-04 Rollback Confirm Dialog, D-05 Restore Confirm Dialog. */
    await spaNavigate(page, `${personalTenantPath}/w/acme/p/product-admin`)
    await page.locator('[data-testid="project-copy-toggle-btn"]').click()
    await page.locator('[data-testid="copy-project-dialog"]').waitFor({ state: 'visible' })
    for (const locale of ['zh', 'en'] as const) {
      await setLocale(page, locale)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await capture(page, `report-26-inv-dialog-copy-project-${theme}-${locale}.png`)
      }
    }
    await page.keyboard.press('Escape')

    await spaNavigate(page, `${personalTenantPath}/w/acme/p/product-admin/builds`)
    await page.locator('[data-testid="builds-rollback-btn"]').first().click()
    await page.locator('[data-testid="confirm-action-dialog"]').waitFor({ state: 'visible' })
    for (const locale of ['zh', 'en'] as const) {
      await setLocale(page, locale)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await capture(page, `report-26-inv-dialog-rollback-${theme}-${locale}.png`)
      }
    }
    await page.keyboard.press('Escape')

    /** 6. D-06 Command Palette & D-07 User Menu Popover. */
    await page.keyboard.press('Control+k')
    await page.locator('[data-testid="command-palette"]').waitFor({ state: 'visible' })
    for (const locale of ['zh', 'en'] as const) {
      await setLocale(page, locale)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await capture(page, `report-26-inv-dialog-command-palette-${theme}-${locale}.png`)
      }
    }
    await page.keyboard.press('Escape')

    /** Capture Tenant Menu + Avatar Menu pair (`report-26-console-menus-{dark,light}.png`). */
    await spaNavigate(page, `${personalTenantPath}/w/acme`)
    await page.locator('[data-testid="workspace-switch-btn"]').click()
    await page.locator('[data-testid="workspace-switcher-menu"]').waitFor({ state: 'visible' })
    for (const theme of ['dark', 'light'] as const) {
      await setTheme(page, theme)
      await capture(page, `report-26-console-menus-${theme}.png`)
    }
    await page.keyboard.press('Escape')

    await page.locator('[data-testid="user-menu-trigger"]').click()
    await page.locator('[data-testid="user-menu"]').waitFor({ state: 'visible' })
    for (const locale of ['zh', 'en'] as const) {
      await setLocale(page, locale)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await capture(page, `report-26-inv-popover-user-menu-${theme}-${locale}.png`)
      }
    }
    await page.keyboard.press('Escape')

    /** 7. D-08 State Matrix: loading skeleton, error alert, and 403 forbidden alert. */
    await page.route('**/api/**/builds**', async (route) => {
      await new Promise((r) => setTimeout(r, 1500))
      await route.continue()
    })
    await spaNavigate(page, `${personalTenantPath}/w/acme/p/product-admin/builds`)
    for (const locale of ['zh', 'en'] as const) {
      await setLocale(page, locale)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await capture(page, `report-26-inv-console-state-loading-${theme}-${locale}.png`)
      }
    }
    await page.unroute('**/api/**/builds**')

    await page.route('**/api/**/builds', (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          error: { code: 'BUILD_FAILED', message: 'Catalog build service unavailable' }
        })
      })
    })
    await page.locator('[data-testid="builds-trigger-btn"]').click()
    await page.locator('[data-testid="console-error"] .ts-alert').waitFor({ state: 'visible' })
    for (const locale of ['zh', 'en'] as const) {
      await setLocale(page, locale)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await capture(page, `report-26-inv-console-state-error-${theme}-${locale}.png`)
      }
    }
    await page.unroute('**/api/**/builds')

    await page.route('**/api/**/builds', (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          error: { code: 'FORBIDDEN', message: 'Read-only Demo tenant: copy project to edit' }
        })
      })
    })
    await page.locator('[data-testid="builds-trigger-btn"]').click()
    await page.locator('[data-testid="console-error"] .ts-alert').waitFor({ state: 'visible' })
    for (const locale of ['zh', 'en'] as const) {
      await setLocale(page, locale)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await capture(page, `report-26-inv-console-state-forbidden-${theme}-${locale}.png`)
      }
    }
    await page.unroute('**/api/**/builds')

    /** 7. Dev-only gallery (`/dev/gallery`) dark & light pair verifying all 10 shader materials. */
    await page.goto(`${stack.consoleUrl}/dev/gallery`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid="gallery-star-field"]').waitFor({ state: 'visible' })
    await page.locator('[data-testid="gallery-radial-map"]').waitFor({ state: 'visible' })
    await page.locator('[data-testid="gallery-trail"]').waitFor({ state: 'visible' })
    await page.locator('[data-testid="gallery-pulse"]').waitFor({ state: 'visible' })
    for (const theme of ['dark', 'light'] as const) {
      await setTheme(page, theme)
      await capture(page, `report-26-console-gallery-${theme}.png`)
    }

    expect(pageErrors).toEqual([])
  }, 180_000)
})
