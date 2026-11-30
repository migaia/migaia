/**
 * Live Chromium jargon & localized-title crawl E2E for `apps/part-console` and `apps/part-editor`
 * across BOTH `zh` and `en` locales using general rules (Addendum 25 §2 Item 10 & Item 20).
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from 'playwright'
import { afterEach, describe, expect, it } from 'vitest'
import { ConsoleServer } from '../src/server.ts'

/** Repository root resolved from this test file. */
const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))

/** Entry script of `apps/part-catalog`. */
const CATALOG_MAIN = resolve(REPO_ROOT, 'apps/part-catalog/src/main.ts')

/** Approved Latin brand/domain tokens exempted from the general `zh` Latin-word rule. */
const ZH_APPROVED_BRANDS: ReadonlySet<string> = new Set([
  'tianshu',
  'demo',
  'acme',
  'react',
  'agent',
  'html',
  'css',
  'json',
  'yaml',
  'url',
  'api',
  'npm',
  'git',
  'ssh',
  'pat',
  'kpi',
  'id',
  'ids',
  'app',
  'dev',
  'org',
  'prod',
  'staging',
  'http',
  'https',
  'utf',
  'svg',
  'png',
  'jpg',
  'webp',
  'rgb',
  'hsl',
  'oklch',
  'rem',
  'px',
  'vh',
  'vw',
  'ctrl',
  'cmd',
  'esc',
  'alt',
  'tab',
  'shift',
  'enter',
  'space',
  'crawl',
  'tester',
  'example',
  'com',
  'main'
])

/** Forbidden jargon regexes checked across body, title, aria-label, title attr, and placeholder. */
const SHARED_JARGON: readonly RegExp[] = [
  /\((?:Model|Store|Derive|Context|Effect|Hook|Helper|Theme|Ship|Preset)\)/,
  /\b(?:defineXXX|definePart|semver|zero hand CSS|zero inline GLSL|Three-Tier Asset Governance)\b/i,
  /目录服务|工作树|19 类/,
  /\/Users\/|\/private\/var\/folders\//,
  /\b(?:shadcn|graphics|layout|router|studio|workbench|dom):[a-z][a-z0-9-]+\b/i,
  /\b[a-z0-9_/-]+\.(?:tsx?|jsx?|mjs|cjs|json|ya?ml)\b/i
]

/** Extra forbidden jargon patterns specific to Chinese copy. */
const ZH_JARGON: readonly RegExp[] = [/租户/, /\b[a-z]{2,}-[a-z0-9]{2,}(?:-[a-z0-9]+)*\b/]

/** Extra forbidden jargon patterns specific to English copy. */
const EN_JARGON: readonly RegExp[] = [/\btenant\b/i, /\(天枢\)/]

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

/** Collects visible text, title, and interactive accessibility attributes from the current page. */
async function collectPageStrings(page: Page): Promise<{
  readonly title: string
  readonly samples: readonly string[]
}> {
  return page.evaluate(() => {
    const out: string[] = []
    if (document.body) out.push(document.body.innerText)
    for (const el of Array.from(
      document.querySelectorAll('[aria-label], [title], [placeholder]')
    )) {
      const aria = el.getAttribute('aria-label')
      const ttl = el.getAttribute('title')
      const ph = el.getAttribute('placeholder')
      if (aria) out.push(aria)
      if (ttl) out.push(ttl)
      if (ph) out.push(ph)
    }
    return { title: document.title, samples: out }
  })
}

/** Scans collected strings against general jargon & untranslated-Latin rules. */
function findJargonHits(
  route: string,
  locale: 'zh' | 'en',
  title: string,
  samples: readonly string[]
): readonly string[] {
  const rules = [...SHARED_JARGON, ...(locale === 'zh' ? ZH_JARGON : EN_JARGON)]
  const hits: string[] = []
  for (const text of [title, ...samples]) {
    for (const rule of rules) {
      const m = rule.exec(text)
      if (m) hits.push(`${locale}:${route} matched ${rule.source} -> "${m[0]}"`)
    }
    if (locale === 'zh') {
      const latinRe = /\b[A-Za-z]{3,}\b/g
      let lm: RegExpExecArray | null = latinRe.exec(text)
      while (lm !== null) {
        const word = lm[0].toLowerCase()
        if (!ZH_APPROVED_BRANDS.has(word)) {
          hits.push(`${locale}:${route} untranslated Latin word -> "${lm[0]}"`)
          break
        }
        lm = latinRe.exec(text)
      }
    }
  }
  return hits
}

describe('Live Console jargon & localized title crawl (zh + en)', () => {
  it('crawls all Console routes in both zh and en with zero jargon hits and localized titles', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'part-console-crawl-'))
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
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    const pageErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    /** Sign up a user so we can crawl both public and authenticated Demo routes. */
    await page.goto(`${consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await page.locator('[data-field-id="signup-email"]').fill('crawl@example.com')
    await page.locator('[data-field-id="signup-display-name"]').fill('Crawl Tester')
    await page.locator('[data-field-id="signup-org-name"]').fill('Crawl Org')
    await page.locator('[data-field-id="signup-password"]').fill('crawl-pass-12345')
    await page.locator('[data-testid="signup-submit"]').click()
    await page.waitForURL((u) => u.pathname.startsWith('/t/'), { timeout: 15_000 })

    /** Resolve own tenant id + seeded Demo tenant id via authenticated `POST /api/cmd/auth.me`. */
    const tenantIds = await page.evaluate(async () => {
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
      return { demo, own }
    })
    const demoTenantId = tenantIds.demo
    const ownTenantId = tenantIds.own
    expect(demoTenantId).not.toBe('')
    expect(ownTenantId).not.toBe('')

    /** Assert Item 1: left-rail first nav button sits directly under scope switcher (`top < 220`). */
    await page.goto(`${consoleUrl}/t/${demoTenantId}`, { waitUntil: 'networkidle' })
    const firstRailBtnTop = await page
      .locator('[data-testid="rail-scoped-primary"] button')
      .first()
      .evaluate((el) => el.getBoundingClientRect().top)
    expect(firstRailBtnTop).toBeGreaterThan(80)
    expect(firstRailBtnTop).toBeLessThan(220)

    const routes: readonly string[] = [
      '/forgot-reset',
      '/select-tenant',
      '/me',
      '/dev/gallery',
      '/unknown-404',
      `/t/${ownTenantId}`,
      `/t/${ownTenantId}/governance`,
      `/t/${ownTenantId}/members`,
      `/t/${ownTenantId}/presets`,
      `/t/${ownTenantId}/settings`,
      `/t/${ownTenantId}/audit`,
      `/t/${demoTenantId}`,
      `/t/${demoTenantId}/w/acme`,
      `/t/${demoTenantId}/w/acme/p/orders-app`,
      `/t/${demoTenantId}/w/acme/p/orders-app/materials`,
      `/t/${demoTenantId}/w/acme/p/orders-app/builds`,
      `/t/${demoTenantId}/w/acme/p/orders-app/data`,
      `/t/${demoTenantId}/w/acme/p/orders-app/history`,
      `/t/${demoTenantId}/w/acme/p/orders-app/assets`,
      `/t/${demoTenantId}/governance`,
      `/t/${demoTenantId}/members`,
      `/t/${demoTenantId}/presets`,
      `/t/${demoTenantId}/settings`,
      `/t/${demoTenantId}/audit`
    ]

    const allHits: string[] = []
    const badTitles: string[] = []
    for (const locale of ['zh', 'en'] as const) {
      const expectedBrand = locale === 'en' ? ' · Tianshu' : ' · 天枢'
      await page.evaluate((loc) => localStorage.setItem('tianshu:locale', loc), locale)
      for (const route of routes) {
        await page.goto(`${consoleUrl}${route}`, { waitUntil: 'networkidle' })
        await page.waitForTimeout(150)
        const { title, samples } = await collectPageStrings(page)
        allHits.push(...findJargonHits(route, locale, title, samples))
        if (!title.endsWith(expectedBrand) || title.includes(demoTenantId)) {
          badTitles.push(`${locale}:${route} -> "${title}"`)
        }
        if (route.endsWith('/orders-app') && /交付|Delivery/.test(title)) {
          badTitles.push(`${locale}:${route} had Delivery title -> "${title}"`)
        }
      }
    }

    /** Also crawl `/login` after signing out or in a fresh anonymous context. */
    const anonPage = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    for (const locale of ['zh', 'en'] as const) {
      await anonPage.goto(`${consoleUrl}/login`, { waitUntil: 'networkidle' })
      await anonPage.evaluate((loc) => localStorage.setItem('tianshu:locale', loc), locale)
      await anonPage.reload({ waitUntil: 'networkidle' })
      const { title, samples } = await collectPageStrings(anonPage)
      allHits.push(...findJargonHits('/login', locale, title, samples))
      const expectedBrand = locale === 'en' ? ' · Tianshu' : ' · 天枢'
      if (!title.endsWith(expectedBrand)) badTitles.push(`${locale}:/login -> "${title}"`)
    }
    await anonPage.close()

    expect(allHits).toEqual([])
    expect(badTitles).toEqual([])
    expect(pageErrors).toEqual([])
  }, 180_000)
})
