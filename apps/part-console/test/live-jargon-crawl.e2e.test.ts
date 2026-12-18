/**
 * Live Chromium jargon & localized-title crawl E2E for `apps/part-console` and `apps/part-editor`
 * across BOTH `zh` and `en` locales using general rules (Addendum 25 §2 Item 10 & Item 20).
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_PLATFORM_INTEGRATIONS } from '@migaia/part-host'
import { chromium, type Page } from 'playwright'
import { afterEach, describe, expect, it } from 'vitest'
import { ConsoleServer } from '../src/server.ts'

/**
 * Fixed compile-time catalog of platform integration brand names rendered on Materials and Editor
 * cards, sorted once at module load.
 */
const PLATFORM_INTEGRATION_NAMES_RE = new RegExp(
  `\\b(?:${DEFAULT_PLATFORM_INTEGRATIONS.map((entry) => entry.name)
    .toSorted((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})\\b`,
  'gi'
)

/** Repository root resolved from this test file. */
const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))

/** Entry script of `apps/part-service`. */
const CATALOG_MAIN = resolve(REPO_ROOT, 'apps/part-service/src/main.ts')

/**
 * Approved Latin brand/domain tokens exempted from the general `zh` Latin-word rule (Item 10). The
 * browser and system names name a signed-in device on the profile page; they are product names, not
 * untranslated copy.
 */
const ZH_APPROVED_BRANDS: ReadonlySet<string> = new Set([
  'tianshu',
  'demo',
  'acme',
  'agent',
  'chrome',
  'edge',
  'firefox',
  'safari',
  'opera',
  'macos',
  'windows',
  'android',
  'ios',
  'linux',
  // Libraries behind the plugins a preset row names.
  'zustand',
  'jotai',
  'tanstack',
  'ahooks',
  'echarts',
  'recharts',
  'vega'
])

/** Forbidden jargon regexes checked across body, title, aria-label, title attr, and placeholder. */
const SHARED_JARGON: readonly RegExp[] = [
  /\((?:Model|Store|Derive|Context|Effect|Hook|Helper|Theme|Ship|Preset)\)/,
  /\b(?:defineXXX|definePart|semver|zero hand CSS|zero inline GLSL|Three-Tier Asset Governance)\b/i,
  /目录服务|工作树|19 类/,
  /\/Users\/|\/private\/var\/folders\//,
  /\b[a-z][a-z0-9_-]+:[a-z][a-z0-9_-]+\b/i,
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

/** Spawns `apps/part-service serve --dev` (with seeded Demo). */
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
 * Collects visible UI copy, title, and accessibility attributes (excluding intentional monospace
 * `<code>`/`<pre>` identifiers).
 */
async function collectPageStrings(page: Page): Promise<{
  readonly title: string
  readonly samples: readonly string[]
}> {
  return page.evaluate(() => {
    const out: string[] = []
    if (document.body) {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      const chunks: string[] = []
      let current = walker.nextNode()
      while (current !== null) {
        const parent = current.parentElement
        const text = (current.textContent ?? '').trim()
        /** Skip English translation cells in the bilingual i18n message matrix table (`英文` column). */
        const cell = parent?.closest('td') ?? null
        const table = cell?.closest('table') ?? null
        const isEnMessageCell =
          cell !== null &&
          table !== null &&
          cell.matches('td:last-child') &&
          /^(?:英文|English)$/.test(
            (table.querySelector('thead tr th:last-child')?.textContent ?? '').trim()
          )
        if (
          text.length > 0 &&
          parent !== null &&
          !isEnMessageCell &&
          parent.closest('code, pre, .ts-mono, .font-mono, script, style, noscript') === null &&
          (typeof parent.checkVisibility !== 'function' || parent.checkVisibility())
        ) {
          chunks.push(text)
        }
        current = walker.nextNode()
      }
      out.push(chunks.join('\n'))
    }
    for (const el of Array.from(
      document.querySelectorAll('[aria-label], [title], [placeholder]')
    )) {
      const aria = el.getAttribute('aria-label')
      const ttl = el.getAttribute('title')
      const ph = el.getAttribute('placeholder')
      const isMonoToken = el.closest('code, pre, .ts-mono, .font-mono') !== null
      if (aria) out.push(aria)
      if (ttl && !isMonoToken) out.push(ttl)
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
    const editorPort = pickFreePort()
    const editorUrl = `http://127.0.0.1:${editorPort}`
    const catalog = await startCatalogProcess(dataDir, consoleUrl, editorUrl)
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
    await page.locator('[data-field-id="signup-display-name"]').fill('巡检用户')
    await page.locator('[data-field-id="signup-org-name"]').fill('巡检组织')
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

    /** The first page link sits in the single-row top bar. */
    await page.goto(`${consoleUrl}/t/${demoTenantId}`, { waitUntil: 'networkidle' })
    const firstRailBtnTop = await page
      .locator('[data-testid="shell-nav"] [data-slot="nav-item"]')
      .first()
      .evaluate((el) => el.getBoundingClientRect().top)
    expect(firstRailBtnTop).toBeLessThan(52)

    const routes: readonly string[] = [
      '/forgot-reset',
      '/select-tenant',
      '/me',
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
        /**
         * Strip user email, platform library brand names & seeded Demo entities before checking
         * `zh` UI chrome.
         */
        const cleanedSamples = samples.map((s) =>
          s
            .replace(/crawl@example\.com/gi, '')
            .replace(PLATFORM_INTEGRATION_NAMES_RE, '')
            .replace(
              /\b(?:E-Commerce Admin|Ecommerce Admin|Minimal Part App|Acme Commerce|Platform Presets|Tianshu Platform|Tianshu Studio|Commerce|Platform|Orders App|Product Admin|Enterprise Admin|UI Library|ui-lib|orders-app|product-admin|ecommerce-admin|minimal-app|section-counter|orders|HTTP|ORD)\b/gi,
              ''
            )
        )
        const cleanedTitle = title.replace(
          /\b(?:Acme Commerce|Commerce|Platform|Orders App|Product Admin|UI Library|orders-app|product-admin)\b/gi,
          ''
        )
        allHits.push(...findJargonHits(route, locale, cleanedTitle, cleanedSamples))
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

    /** Also drive `apps/part-editor` tabs (`属性`, `代码`, `数据`, `关系图`) in `zh` (Item 10). */
    const editorClientRes = spawnSync(
      process.execPath,
      [CATALOG_MAIN, 'app-client', 'create', '--data', dataDir, '--app', 'editor'],
      { encoding: 'utf8' }
    )
    expect(editorClientRes.status).toBe(0)
    const editorChild = spawn(
      process.execPath,
      [
        resolve(REPO_ROOT, 'apps/part-editor/src/main.ts'),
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
        // Wait for editor server startup.
      }
      await new Promise((r) => setTimeout(r, 150))
    }
    const openEditorUrl = await page.evaluate(
      async ({ tid }) => {
        const res = await fetch(`/api/t/${tid}/w/acme/cmd/editor.launch`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ input: { project: 'orders-app' } })
        })
        const body = (await res.json()) as {
          readonly output?: { readonly url?: string }
          readonly url?: string
        }
        return body.output?.url ?? body.url ?? ''
      },
      { tid: demoTenantId }
    )
    expect(openEditorUrl).not.toBe('')
    const editorPage = await context.newPage()
    await editorPage.addInitScript(() => {
      localStorage.setItem('tianshu:locale', 'zh')
      localStorage.setItem('part-editor:locale', 'zh')
    })
    await editorPage.goto(openEditorUrl, { waitUntil: 'domcontentloaded' })
    await editorPage
      .locator('[role="tab"], button', { hasText: '属性' })
      .first()
      .waitFor({ state: 'visible', timeout: 20_000 })
    for (const tabLabel of ['属性', '代码', '数据', '关系图'] as const) {
      const tabBtn = editorPage.locator('[role="tab"], button', { hasText: tabLabel }).first()
      if ((await tabBtn.count()) > 0) {
        await tabBtn.click()
        await editorPage.waitForTimeout(150)
      }
      const { title, samples } = await collectPageStrings(editorPage)
      const cleanedEditorSamples = samples.map((s) =>
        s
          .replace(PLATFORM_INTEGRATION_NAMES_RE, '')
          .replace(
            /\b(?:node|fragment|page|store|derive|effect|resource|model|part):[a-z0-9_/:.-]+/gi,
            ''
          )
          .replace(
            /\b(?:Acme Commerce|Orders App|orders-app|order-draft|orders|section-counter|ui-lib|Product Admin|src)\b/gi,
            ''
          )
      )
      allHits.push(
        ...findJargonHits(
          `editor:${tabLabel}`,
          'zh',
          title.replace(/Orders App|orders-app/gi, ''),
          cleanedEditorSamples
        )
      )
    }
    await editorPage.close()

    expect(allHits).toEqual([])
    expect(badTitles).toEqual([])
    expect(pageErrors).toEqual([])
  }, 180_000)
})
