/**
 * A46 visual review — the defects found in the 1440×900 zh/en screenshots of the console and the
 * editor, each pinned by a check a person would make on the screen: a card that fits, buttons that
 * cannot act on nothing, labels that say what they show, and zh screens without English labels. A
 * user copies the Demo's product admin into a fresh workspace, so every list starts empty except
 * the copy.
 */
import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createWorkspace,
  demoOrgId,
  HAN,
  openContext,
  signUp,
  startStack,
  type IStack,
  type IUser
} from './harness.ts'
import { copyDemoProject, openEditor, previewFrame } from './flows.ts'

let stack: IStack
let context: BrowserContext
let page: Page
let user: IUser
/** Console path of the user's copy of the Demo product admin. */
let project = ''

beforeAll(async () => {
  stack = await startStack()
  context = await openContext(stack, { locale: 'zh', theme: 'dark' })
  page = await context.newPage()
  user = await signUp(page, stack.consoleUrl, 'a46')
  await createWorkspace(page, 'shop')
  const demo = await demoOrgId(page)
  project = await copyDemoProject(page, stack.consoleUrl, demo, 'product-admin')
}, 240_000)

afterAll(async () => {
  await stack?.stop()
})

/** Opens console path `path` and waits until its data settled. */
async function visit(path: string): Promise<void> {
  await page.goto(`${stack.consoleUrl}${path}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
}

/** Texts of the visible elements whose own text is exactly `text`, with their left edge. */
async function exactTexts(text: string): Promise<{ x: number; y: number }[]> {
  return page.evaluate((wanted) => {
    /** Matches found so far. */
    const found: { x: number; y: number }[] = []
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (el.children.length > 0 || el.textContent?.trim() !== wanted) continue
      const box = el.getBoundingClientRect()
      if (box.width > 0 && box.height > 0) found.push({ x: box.x, y: box.y })
    }
    return found
  }, text)
}

describe('A46 console visual review', () => {
  it('centres a compact 404 card instead of a full-height column', async () => {
    await visit('/no-such-page')
    const card = page.locator('[data-node="not-found-card"]').first()
    const box = await card.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.height).toBeLessThan(420)
    expect(Math.abs(box!.x + box!.width / 2 - 720)).toBeLessThan(40)
  })

  it('loads every gallery image', async () => {
    await visit('/dev/gallery')
    const broken = await page.evaluate(() =>
      [...document.images]
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.currentSrc || img.src)
    )
    expect(broken).toEqual([])
  })

  it('names every gallery material and shows the dev hint as a note, not an error', async () => {
    await visit('/dev/gallery')
    const tiles = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>('[data-node^="gallery-"][data-node$="-tile"]')
      ].map((tile) => (tile.innerText ?? '').trim())
    )
    // The gallery shows every shader material; each tile carries a zh name under its canvas.
    expect(tiles.length).toBeGreaterThanOrEqual(19)
    for (const name of tiles) expect(name, name).toMatch(HAN)
    /** The hint node; the attributes sit on it or on the element it wraps. */
    const hint = '[data-node="gallery-alert"]'
    expect(await page.locator(`${hint}[role="alert"], ${hint} [role="alert"]`).count()).toBe(0)
    expect(await page.locator(`${hint}.ts-alert-info, ${hint} .ts-alert-info`).count()).toBe(1)
    const subtitle = await page.locator('[data-node="gallery-head-subtitle"]').first().innerText()
    expect(subtitle).not.toMatch(/10\s*个/)
  })

  it('offers no promote, rollback or restore that would act on nothing', async () => {
    await visit(`${project}/builds`)
    await expect
      .poll(() => page.locator('[data-testid="builds-promote-btn"]').isDisabled())
      .toBe(true)
    expect(await page.locator('[data-testid="builds-rollback-btn"]').isDisabled()).toBe(true)
    await visit(`${project}/history`)
    await page.locator('[data-node="history-empty"]').first().waitFor({ state: 'visible' })
    // The page lists no saved version, so it offers nothing to restore.
    expect(await page.locator('[data-testid="history-restore-btn"]').count()).toBe(0)
  })

  it('shows the selected data tab and lists only that tab’s kind', async () => {
    await visit(`${project}/data`)
    const tab = page.locator('[data-node="data-tab-resources-btn"] button').first()
    expect(await tab.getAttribute('aria-pressed')).toBe('true')
    expect(
      await page
        .locator('[data-node="data-tab-models-btn"] button')
        .first()
        .getAttribute('aria-pressed')
    ).toBe('false')
    // The tab lists data sources, stores and their logic, so its label names state too.
    expect((await tab.innerText()).trim()).toBe('资源与状态')
    const kinds = await page
      .locator('[data-node="data-resources-table"] tbody td:nth-child(2)')
      .allInnerTexts()
    expect(kinds.length).toBeGreaterThan(0)
    for (const kind of kinds) expect(['数据源', '状态仓库', '操作逻辑']).toContain(kind.trim())
  })

  it('names project assets 素材 in the zh side nav', async () => {
    await visit(project)
    const nav = await exactTexts('素材')
    expect(nav.filter((at) => at.x < 256)).toHaveLength(1)
  })

  it('labels the project map count as items, not as a kind', async () => {
    await visit(project)
    const kindValues = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('body *')]
        .filter((el) => el.children.length === 0 && el.textContent?.trim() === '类型')
        .map((el) => el.nextElementSibling?.textContent?.trim() ?? '')
    )
    for (const value of kindValues) expect(value, value).not.toMatch(/^\d+$/)
  })

  it('describes every project material', async () => {
    await visit(`${project}/materials`)
    const rows = page.locator('table tbody tr')
    await expect.poll(() => rows.count()).toBeGreaterThan(0)
    const descriptions = await rows.locator('td:nth-child(4)').allInnerTexts()
    expect(descriptions.filter((d) => d.trim() === '—' || d.trim() === '')).toEqual([])
  })

  it('shows the org material center without a stray scope label or a cut placeholder', async () => {
    await visit(`/t/${user.orgId}/governance`)
    expect((await exactTexts('组织')).filter((at) => at.x < 256)).toHaveLength(1)
    expect((await exactTexts('组织')).filter((at) => at.x > 256 && at.y > 60)).toEqual([])
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLInputElement>('main input[placeholder]')]
        .filter((input) => {
          const style = getComputedStyle(input)
          const ctx = document.createElement('canvas').getContext('2d')!
          ctx.font = style.font
          const room =
            input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
          return ctx.measureText(input.placeholder).width > room
        })
        .map((input) => input.placeholder)
    )
    expect(clipped).toEqual([])
  })

  it('translates the platform integration categories in zh', async () => {
    await visit('/platform')
    const categories = await page
      .locator('[data-node="platform-integrations-table"] tbody td:nth-child(2)')
      .allInnerTexts()
    expect(categories.length).toBeGreaterThan(0)
    for (const category of categories) expect(category, category).toMatch(HAN)
    // The platform page has no organization links, so the side nav names no organization group.
    expect((await exactTexts('组织')).filter((at) => at.x < 256)).toEqual([])
  })
})

describe('A46 editor visual review', () => {
  it('keeps the data tab free of raw address dumps and the zh preview free of English labels', async () => {
    await openEditor(page, stack.consoleUrl, project)
    await page.getByRole('tab', { name: '数据' }).first().click()
    await page.waitForTimeout(800)
    const dumps = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('body *')]
        .filter((el) => el.children.length === 0)
        .map((el) => (el.textContent ?? '').split('node:').length - 1)
        .filter((count) => count > 10)
    )
    expect(dumps).toEqual([])
    const text = await previewFrame(page).locator('body').innerText()
    expect(text).not.toMatch(/\b(Created|Download|Today|Velocity|Carts|View ID|FLAGSHIP|Theme)\b/)
    expect(text).not.toMatch(/^(Home|Orders)$/m)
  })

  it('lays out the en top bar without one control covering another', async () => {
    /** The signed-in session in an en browser. */
    const enContext = await stack.browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: 'dark',
      storageState: await context.storageState()
    })
    await enContext.addInitScript(() => localStorage.setItem('tianshu:locale', 'en'))
    /** Editor page of the en browser. */
    const enPage = await enContext.newPage()
    await openEditor(enPage, stack.consoleUrl, project)
    /** Left and right edges of the top bar's buttons and selects, left to right. */
    const spans = await enPage.evaluate(() => {
      /** Controls of the 48px top bar that hold no other control. */
      const controls = [...document.querySelectorAll<HTMLElement>('button, [role="combobox"]')]
        .filter((el) => el.querySelector('button, [role="combobox"]') === null)
        .map((el) => ({ box: el.getBoundingClientRect(), text: (el.innerText ?? '').trim() }))
        .filter(({ box }) => box.width > 0 && box.bottom <= 48)
        .map(({ box, text }) => ({ left: box.left, right: box.right, text }))
      return controls.sort((a, b) => a.left - b.left)
    })
    await enContext.close()
    expect(spans.length).toBeGreaterThan(8)
    /** Pairs of neighbours where the right one starts inside the left one. */
    const covered: string[] = []
    for (let i = 1; i < spans.length; i += 1) {
      if (spans[i]!.left < spans[i - 1]!.right - 1) {
        covered.push(`${spans[i - 1]!.text} | ${spans[i]!.text}`)
      }
    }
    expect(covered).toEqual([])
  })
})
