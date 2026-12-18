/**
 * Acceptance A03 — every console page and shell control, signed in as a fresh user with their own
 * org, workspace and project plus read access to the Demo org. Reviewer-owned; do not edit.
 */
import type { Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  BANNED_TEXT,
  createWorkspace,
  demoOrgId,
  HAN,
  horizontalOverflow,
  missingArbitraryClasses,
  openContext,
  shot,
  signUp,
  startStack,
  watchProblems,
  ZH_BANNED_ENGLISH,
  type IStack,
  type IUser,
  type Locale
} from './harness.ts'

/** Stack shared by the whole file. */
let stack: IStack
/** Fresh user created once for this file. */
let user: IUser
/** Path of the user's own project created through the wizard. */
let ownProject = ''
/** Path of the user's own workspace. */
let ownWorkspace = ''
/** Demo org id visible to the user. */
let demo = ''
/** Stored session cookies of the fresh user, reused by every context. */
let storage: Awaited<ReturnType<import('playwright').BrowserContext['storageState']>>

beforeAll(async () => {
  stack = await startStack()
  const context = await openContext(stack, { locale: 'zh', theme: 'dark' })
  const page = await context.newPage()
  user = await signUp(page, stack.consoleUrl, 'a03')
  ownWorkspace = await createWorkspace(page, 'shop')
  await page.locator('[data-testid="workspace-create-project-btn"]').click()
  await page.locator('[data-field-id="create-proj-name"]').fill('Shop Admin')
  await page.locator('[data-testid="wizard-next-btn"]').click()
  await page.locator('[data-testid="wizard-next-btn"]').click()
  await page.locator('[data-testid="wizard-next-btn"]').click()
  await page.locator('[data-testid="wizard-next-btn"]').click()
  await page.locator('[data-testid="create-project-submit-btn"]').click()
  await page.waitForURL((u) => u.pathname.includes('/p/'), { timeout: 20_000 })
  ownProject = new URL(page.url()).pathname
  demo = await demoOrgId(page)
  storage = await context.storageState()
  await context.close()
}, 180_000)

afterAll(async () => {
  await stack?.stop()
})

/** Console routes of the user's own org, workspace and project. */
function ownRoutes(): Record<string, string> {
  const org = `/t/${user.orgId}`
  return {
    'org-overview': org,
    'org-materials': `${org}/governance`,
    'org-members': `${org}/members`,
    'org-presets': `${org}/presets`,
    'org-settings': `${org}/settings`,
    'org-audit': `${org}/audit`,
    profile: '/me',
    'select-org': '/select-tenant',
    workspace: ownWorkspace,
    'project-map': ownProject,
    'project-materials': `${ownProject}/materials`,
    'project-data': `${ownProject}/data`,
    'project-assets': `${ownProject}/assets`,
    'project-builds': `${ownProject}/builds`,
    'project-history': `${ownProject}/history`
  }
}

/** Console routes inside the read-only Demo org. */
function demoRoutes(): Record<string, string> {
  const p = `/t/${demo}/w/acme/p/orders-app`
  return {
    'demo-org': `/t/${demo}`,
    'demo-workspace': `/t/${demo}/w/acme`,
    'demo-map': p,
    'demo-materials': `${p}/materials`,
    'demo-data': `${p}/data`,
    'demo-builds': `${p}/builds`,
    'demo-history': `${p}/history`
  }
}

/** Material descriptions that only repeat scope and kind are invented data, not descriptions. */
const INVENTED_DESCRIPTION =
  /\n(项目|工作空间|组织|平台|Project|Workspace|Org|Platform) · [^\n]{2,12}\n/

/** Visits each route and collects every defect found on it. */
async function crawl(
  page: Page,
  routes: Record<string, string>,
  tag: string,
  locale: Locale,
  width: number
): Promise<string[]> {
  const failures: string[] = []
  for (const [name, route] of Object.entries(routes)) {
    await page.goto(`${stack.consoleUrl}${route}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(600)
    await shot(page, `a03-${tag}-${name}`)
    const text = await page.evaluate(() => document.body.innerText)
    if (/页面不存在|Page not found/.test(text)) failures.push(`${name}: not-found page at ${route}`)
    if (BANNED_TEXT.test(text))
      failures.push(`${name}: banned text "${text.match(BANNED_TEXT)?.[0]}"`)
    if (INVENTED_DESCRIPTION.test(`\n${text}\n`))
      failures.push(
        `${name}: invented description "${text.match(INVENTED_DESCRIPTION)?.[0]?.trim()}"`
      )
    if (locale === 'zh' && ZH_BANNED_ENGLISH.test(text))
      failures.push(`${name}: English in zh "${text.match(ZH_BANNED_ENGLISH)?.[0]}"`)
    if (locale === 'en' && !name.startsWith('demo') && HAN.test(text))
      failures.push(`${name}: Han text in en "${text.match(/\p{Script=Han}+/u)?.[0]}"`)
    const overflow = await horizontalOverflow(page)
    if (overflow > 0) failures.push(`${name}: horizontal overflow ${overflow}px at ${width}`)
    const missing = await missingArbitraryClasses(page)
    if (missing.length > 0)
      failures.push(`${name}: classes without CSS ${missing.slice(0, 5).join(' ')}`)
  }
  return failures
}

/** Removes browser resource-load lines; failed requests are asserted separately. */
function realConsoleErrors(errors: readonly string[]): string[] {
  return errors.filter((e) => !e.includes('Failed to load resource'))
}

describe('A03 console pages', () => {
  for (const [locale, theme, width, height] of [
    ['zh', 'dark', 1440, 900],
    ['zh', 'light', 1440, 900],
    ['en', 'dark', 1440, 900],
    ['zh', 'dark', 390, 844]
  ] as const) {
    it(`renders every page cleanly (${locale} ${theme} ${width})`, async () => {
      const context = await stack.browser.newContext({
        viewport: { width, height },
        colorScheme: theme,
        storageState: storage
      })
      await context.addInitScript(
        ({ l, t }) => {
          localStorage.setItem('tianshu:locale', l)
          localStorage.setItem('tianshu:theme', t)
        },
        { l: locale, t: theme }
      )
      const page = await context.newPage()
      const problems = watchProblems(page)
      const tag = `${locale}-${theme}-${width}`
      const failures = [
        ...(await crawl(page, ownRoutes(), tag, locale, width)),
        ...(await crawl(page, demoRoutes(), tag, locale, width))
      ]
      await context.close()
      expect(failures).toEqual([])
      expect(problems.pageErrors).toEqual([])
      expect(realConsoleErrors(problems.consoleErrors)).toEqual([])
      expect(problems.failedRequests).toEqual([])
    }, 300_000)
  }
})

describe('A03 shell controls', () => {
  it('navigates up, collapses the rail, shows the user menu, switches theme and language', async () => {
    const context = await stack.browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: 'dark',
      storageState: storage
    })
    await context.addInitScript(() => localStorage.setItem('tianshu:locale', 'zh'))
    const page = await context.newPage()
    const problems = watchProblems(page)

    // The trail goes up: project -> workspace -> org.
    await page.goto(`${stack.consoleUrl}${ownProject}/builds`, { waitUntil: 'networkidle' })
    await page.locator('[data-slot="breadcrumb-link"] a').nth(1).click()
    await page.waitForURL((u) => u.pathname === ownWorkspace, { timeout: 10_000 })
    await page.locator('[data-slot="breadcrumb-link"] a').nth(0).click()
    await page.waitForURL((u) => u.pathname === `/t/${user.orgId}`, { timeout: 10_000 })

    // The fold button hides the materials sidebar and brings it back.
    await page.goto(`${stack.consoleUrl}/t/${user.orgId}/governance`, { waitUntil: 'networkidle' })
    const rail = page.locator('[data-testid="shell-rail"]')
    const before = (await rail.boundingBox())?.width ?? 0
    expect(before).toBeGreaterThan(150)
    await page.locator('[data-testid="rail-toggle-btn"]').click()
    await page.waitForTimeout(500)
    expect((await rail.boundingBox())?.width ?? 0).toBeLessThan(4)
    await page.locator('[data-testid="rail-toggle-btn"]').click()
    await page.waitForTimeout(500)
    expect((await rail.boundingBox())?.width ?? 0).toBeGreaterThan(150)

    // Avatar shows the user's initial; the menu shows name and email.
    const trigger = page.locator('[data-testid="user-menu-trigger"]')
    expect((await trigger.innerText()).trim()).toBe(user.displayName.slice(0, 1).toUpperCase())
    await trigger.click()
    const menu = page.locator('[data-testid="user-menu"]')
    await menu.waitFor({ state: 'visible' })
    const menuText = await menu.innerText()
    expect(menuText).toContain(user.displayName)
    expect(menuText).toContain(user.email)
    await shot(page, 'a03-controls-user-menu')

    // Theme: switching to light makes the page background light.
    await menu.getByText('浅色', { exact: true }).click()
    await page.waitForTimeout(400)
    // Lightness 0..1 of the painted page background, from either an oklch() or an rgb() value.
    const lightness = await page.evaluate(() => {
      let el: Element | null = document.elementFromPoint(innerWidth / 2, innerHeight - 4)
      let bg = 'rgba(0, 0, 0, 0)'
      while (el && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) {
        bg = getComputedStyle(el).backgroundColor
        el = el.parentElement
      }
      const n = bg.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]
      return bg.startsWith('oklch') ? n[0]! : (n[0]! + n[1]! + n[2]!) / 765
    })
    expect(lightness).toBeGreaterThan(0.8)

    // Language: switching to English changes the document language and the visible chrome.
    if (!(await menu.isVisible())) await trigger.click()
    await menu.getByText('英文', { exact: true }).click()
    await page.waitForTimeout(600)
    expect(await page.evaluate(() => document.documentElement.lang)).toMatch(/^en/)
    expect(HAN.test(await page.locator('[data-testid="shell-nav"]').innerText())).toBe(false)

    // Platform admin is its own area, not the org materials page.
    await trigger.click()
    await page.locator('[data-testid="user-menu-platform-admin-btn"]').click()
    await page.waitForTimeout(1000)
    expect(new URL(page.url()).pathname).toMatch(/^\/(admin|platform)(\/|$)/)
    await shot(page, 'a03-controls-platform-admin')

    await context.close()
    expect(problems.pageErrors).toEqual([])
    expect(realConsoleErrors(problems.consoleErrors)).toEqual([])
  }, 120_000)
})
