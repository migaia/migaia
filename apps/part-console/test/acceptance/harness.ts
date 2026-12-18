/**
 * Reviewer-owned acceptance harness for the 天枢 platform. It starts a fresh catalog (with the Demo
 * org seeded), the console and the editor on free ports, and gives the acceptance tests shared
 * helpers that drive the product only through its real UI.
 *
 * The implementer must not edit anything under `test/acceptance/`. The reviewer locks these files
 * by hash; a changed file fails the round.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { ConsoleServer } from '../../src/server.ts'

/** Repository root resolved from this file. */
export const REPO_ROOT = resolve(fileURLToPath(new URL('../../../..', import.meta.url)))

/** Entry script of `apps/part-service`. */
const CATALOG_MAIN = resolve(REPO_ROOT, 'apps/part-service/src/main.ts')

/** Entry script of `apps/part-editor`. */
const EDITOR_MAIN = resolve(REPO_ROOT, 'apps/part-editor/src/main.ts')

/**
 * Screenshot folder of this run. It lives under the git-ignored `docs/` tree so the reviewer and
 * the implementer can open every image after a run.
 */
export const SHOT_DIR = resolve(
  // The main checkout (not a worktree) holds the shared, git-ignored handoff docs.
  resolve(
    spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: REPO_ROOT,
      encoding: 'utf8'
    }).stdout.trim(),
    '..'
  ),
  'docs/handoff/antigravity/acceptance',
  process.env.ACCEPTANCE_RUN ?? new Date().toISOString().replace(/[:.]/g, '-')
)

/** Running stack handed to every acceptance test. */
export type IStack = {
  readonly consoleUrl: string
  readonly editorUrl: string
  readonly catalogUrl: string
  readonly browser: Browser
  readonly stop: () => Promise<void>
}

/** Visible UI languages the product must support. */
export const Locale = { zh: 'zh', en: 'en' } as const
export type Locale = keyof typeof Locale

/** Colour schemes the product must support. */
export const Theme = { dark: 'dark', light: 'light' } as const
export type Theme = keyof typeof Theme

/** Problems collected from one page: page errors, console errors and failed requests. */
export type IPageProblems = {
  readonly pageErrors: string[]
  readonly consoleErrors: string[]
  readonly failedRequests: string[]
}

/** Reserves an ephemeral free TCP port on `127.0.0.1`. */
function pickFreePort(): number {
  const probe = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response(null) })
  const port = probe.port as number
  probe.stop(true)
  return port
}

/** Creates an app client id for `app` in the catalog data dir; fails on a non-zero exit. */
function createAppClient(dataDir: string, app: string): string {
  const res = spawnSync(
    process.execPath,
    [CATALOG_MAIN, 'app-client', 'create', '--data', dataDir, '--app', app],
    { encoding: 'utf8' }
  )
  if (res.status !== 0) throw new Error(`app-client create ${app} failed: ${res.stderr}`)
  return res.stdout.trim()
}

/** Starts `part-service serve --dev --seed-demo` and resolves with its URL once it prints it. */
function startCatalog(
  dataDir: string,
  consoleOrigin: string,
  editorOrigin: string
): Promise<{ readonly url: string; readonly child: ChildProcess }> {
  const deferred = Promise.withResolvers<{ readonly url: string; readonly child: ChildProcess }>()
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
      '--seed-demo',
      '--port',
      '0'
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  )
  /** Buffered stdout until the first JSON line arrives. */
  let stdout = ''
  /** Buffered stderr for the early-exit message. */
  let stderr = ''
  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => {
    stdout += chunk
    const nl = stdout.indexOf('\n')
    if (nl !== -1)
      deferred.resolve({ url: (JSON.parse(stdout.slice(0, nl)) as { url: string }).url, child })
  })
  child.stderr?.on('data', (chunk: string) => {
    stderr += chunk
  })
  child.on('exit', (code) =>
    deferred.reject(new Error(`part-service exited (${String(code)}): ${stderr}`))
  )
  return deferred.promise
}

/** Polls `url` until the server answers (any HTTP status) or 15 s pass. */
async function waitForServer(url: string): Promise<void> {
  for (let i = 0; i < 100; i += 1) {
    try {
      await fetch(url)
      return
    } catch {
      await Bun.sleep(150)
    }
  }
  throw new Error(`server did not start: ${url}`)
}

/** Starts the whole stack (catalog with Demo, console, editor) and a headless Chromium. */
export async function startStack(): Promise<IStack> {
  /** Fresh catalog data directory removed on stop. */
  const dataDir = mkdtempSync(join(tmpdir(), 'tianshu-acceptance-'))
  mkdirSync(SHOT_DIR, { recursive: true })
  const consoleClient = createAppClient(dataDir, 'console')
  const editorClient = createAppClient(dataDir, 'editor')
  const consolePort = pickFreePort()
  const editorPort = pickFreePort()
  const consoleUrl = `http://127.0.0.1:${consolePort}`
  const editorUrl = `http://127.0.0.1:${editorPort}`
  const catalog = await startCatalog(dataDir, consoleUrl, editorUrl)
  const consoleServer = new ConsoleServer({
    service: catalog.url,
    appClient: consoleClient,
    dev: true
  })
  await consoleServer.start(consolePort)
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
    { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PART_APP_CLIENT: editorClient } }
  )
  await waitForServer(editorUrl)
  const browser = await chromium.launch({ headless: true })
  return {
    consoleUrl,
    editorUrl,
    catalogUrl: catalog.url,
    browser,
    stop: async () => {
      await browser.close()
      editorChild.kill('SIGTERM')
      await consoleServer.stop()
      catalog.child.kill('SIGTERM')
      rmSync(dataDir, { recursive: true, force: true })
    }
  }
}

/** Opens a browser context with the given viewport, colour scheme and stored UI preferences. */
export async function openContext(
  stack: IStack,
  opts: {
    readonly locale: Locale
    readonly theme: Theme
    readonly width?: number
    readonly height?: number
  }
): Promise<BrowserContext> {
  const context = await stack.browser.newContext({
    viewport: { width: opts.width ?? 1440, height: opts.height ?? 900 },
    colorScheme: opts.theme
  })
  await context.addInitScript(
    ({ locale, theme }) => {
      try {
        localStorage.setItem('tianshu:locale', locale)
        localStorage.setItem('tianshu:theme', theme)
      } catch {
        /* storage may be unavailable on about:blank */
      }
    },
    { locale: opts.locale, theme: opts.theme }
  )
  return context
}

/** Attaches problem collectors to a page; returns the live problem lists. */
export function watchProblems(page: Page): IPageProblems {
  const problems: IPageProblems = { pageErrors: [], consoleErrors: [], failedRequests: [] }
  page.on('pageerror', (err) => problems.pageErrors.push(`${page.url()} ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error')
      problems.consoleErrors.push(`${page.url()} ${msg.text().slice(0, 300)}`)
  })
  page.on('response', (res) => {
    if (res.status() >= 400)
      problems.failedRequests.push(`${res.status()} ${res.request().method()} ${res.url()}`)
  })
  return problems
}

/** Unique suffix for test data created in one run. */
export const RUN_ID = Date.now().toString(36)

/** A signed-up user: credentials plus the org id the console landed on. */
export type IUser = {
  readonly email: string
  readonly password: string
  readonly displayName: string
  readonly orgName: string
  readonly orgId: string
}

/** Signs up a fresh user through the sign-up page and waits for the org overview. */
export async function signUp(
  page: Page,
  consoleUrl: string,
  tag: string,
  displayName = 'Lin Wei'
): Promise<IUser> {
  const email = `${tag}-${RUN_ID}@example.com`
  const password = `Pw-${tag}-${RUN_ID}-long`
  const orgName = `${tag.toUpperCase()} Studio`
  await page.goto(`${consoleUrl}/signup`, { waitUntil: 'networkidle' })
  await page.locator('[data-field-id="signup-email"]').fill(email)
  await page.locator('[data-field-id="signup-display-name"]').fill(displayName)
  await page.locator('[data-field-id="signup-org-name"]').fill(orgName)
  await page.locator('[data-field-id="signup-password"]').fill(password)
  await page.locator('[data-testid="signup-submit"]').click()
  await page.waitForURL((u) => u.pathname.startsWith('/t/'), { timeout: 20_000 })
  await page.waitForLoadState('networkidle')
  return {
    email,
    password,
    displayName,
    orgName,
    orgId: new URL(page.url()).pathname.split('/')[2] ?? ''
  }
}

/** Reads the Demo org id visible to the signed-in user from the org switcher API used by the UI. */
export async function demoOrgId(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const res = await fetch('/api/cmd/auth.me', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    })
    const body = (await res.json()) as { output?: { tenants?: { id: string; name: string }[] } }
    return body.output?.tenants?.find((t) => t.name.startsWith('Demo'))?.id ?? ''
  })
}

/** Creates a workspace through the org overview's primary button and dialog. */
export async function createWorkspace(page: Page, name: string): Promise<string> {
  await page.locator('[data-testid="tenant-home-primary-btn"]').click()
  await page.locator('[data-field-id="create-ws-name"]').fill(name)
  await page.locator('[data-testid="create-workspace-submit-btn"]').click()
  await page.waitForURL((u) => u.pathname.includes('/w/'), { timeout: 15_000 })
  await page.waitForLoadState('networkidle')
  return new URL(page.url()).pathname
}

/** Saves a full-page screenshot of `page` under this run's folder. */
export async function shot(page: Page, name: string): Promise<string> {
  const file = join(SHOT_DIR, `${name}.png`)
  await page.screenshot({ path: file, fullPage: false })
  return file
}

/**
 * Returns every arbitrary-value or variant class used on the page (tokens containing `[`) that has
 * no generated CSS rule. A non-empty result means the styling pipeline silently dropped classes.
 */
export async function missingArbitraryClasses(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const selectors: string[] = []
    const stack: CSSRule[] = []
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        stack.push(...Array.from(sheet.cssRules))
      } catch {
        /* cross-origin sheet */
      }
    }
    while (stack.length > 0) {
      const rule = stack.pop() as CSSRule & { selectorText?: string; cssRules?: CSSRuleList }
      if (typeof rule.selectorText === 'string') selectors.push(rule.selectorText)
      if (rule.cssRules) stack.push(...Array.from(rule.cssRules))
    }
    const all = selectors.join('\n')
    const used = new Set<string>()
    for (const el of Array.from(document.querySelectorAll('[class]'))) {
      for (const cls of (el.getAttribute('class') ?? '').split(/\s+/))
        if (cls.includes('[')) used.add(cls)
    }
    return [...used].filter((cls) => !all.includes(`.${CSS.escape(cls)}`))
  })
}

/** Returns how far the document overflows the viewport horizontally (0 means no horizontal scroll). */
export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
}

/** Visible-text defects that must never reach a user, in any language. */
export const BANNED_TEXT = /\bundefined\b|\[object Object\]|\bNaN\b|\bSample\b|\bLorem\b/

/** English UI words that must not appear in zh chrome (outside user and demo data). */
export const ZH_BANNED_ENGLISH =
  /\b(Open Drawer|Open Dialog|Example content|No results|Select option|Loading\.\.\.|Outgoing|Incoming|Heads up|Accept terms|Toggle details)\b/

/** Han characters; en chrome of a user's own org must contain none. */
export const HAN = /\p{Script=Han}/u
