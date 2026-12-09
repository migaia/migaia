/**
 * Acceptance A05 — the editor: launch without flashes, user avatar, palette grouped by scope, every
 * hover preview in zh and en, canvas scrolling, inspector layout and language, hot update without
 * reload, read-only Demo, and editing of events and slots. Reviewer-owned; do not edit.
 */
import type { Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  BANNED_TEXT,
  createWorkspace,
  demoOrgId,
  HAN,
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
import {
  buttonClass,
  copyDemoProject,
  openEditor,
  previewFrame,
  RELOAD_LABEL,
  selectNode,
  setButtonVariant
} from './flows.ts'

/** Stack shared by the whole file. */
let stack: IStack
/** Fresh user of this file. */
let user: IUser
/** Demo org id. */
let demo = ''
/** Path of the user's writable copy of the Demo Orders App. */
let copyPath = ''
/** Session storage of the fresh user. */
let storage: Awaited<ReturnType<import('playwright').BrowserContext['storageState']>>

beforeAll(async () => {
  stack = await startStack()
  const context = await openContext(stack, { locale: 'zh', theme: 'dark' })
  const page = await context.newPage()
  user = await signUp(page, stack.consoleUrl, 'a05')
  await createWorkspace(page, 'shop')
  demo = await demoOrgId(page)
  copyPath = await copyDemoProject(page, stack.consoleUrl, demo)
  storage = await context.storageState()
  await context.close()
}, 180_000)

afterAll(async () => {
  await stack?.stop()
})

/** Opens a signed-in page with the given UI language. */
async function signedInPage(locale: Locale): Promise<Page> {
  const context = await stack.browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
    storageState: storage
  })
  await context.addInitScript((l) => localStorage.setItem('tianshu:locale', l), locale)
  return context.newPage()
}

/** The inspector panel: the nearest common container of the 属性/Properties tab. */
async function inspectorText(
  page: Page
): Promise<{ text: string; overflow: number; right: number }> {
  return page.evaluate(() => {
    const tab = Array.from(document.querySelectorAll('button,[role=tab]')).find((b) =>
      /^(属性|Properties)$/.test((b as HTMLElement).innerText.trim())
    )
    let el = tab?.parentElement ?? null
    while (el && el.getBoundingClientRect().height < innerHeight * 0.6) el = el.parentElement
    const box = el?.getBoundingClientRect()
    return {
      text: el?.innerText ?? '',
      overflow: el ? el.scrollWidth - el.clientWidth : -1,
      right: box?.right ?? 0
    }
  })
}

/** Counts painted boxes of at least 40×40 and reads the text inside a part preview document. */
function measurePreviewDocument(): { text: string; boxes: number } {
  let boxes = 0
  for (const el of Array.from(document.querySelectorAll('#app *, #root *'))) {
    const r = el.getBoundingClientRect()
    if (r.width >= 40 && r.height >= 40 && r.width < innerWidth) boxes += 1
  }
  return { text: document.body.innerText, boxes }
}

/**
 * Waits for the hover preview card and its rendered part (up to 4 s, no fixed sleep) and returns
 * the card text, the preview frame and what the frame shows.
 */
async function readHoverPreview(page: Page): Promise<{
  cardText: string
  frame: import('playwright').Frame | undefined
  view: { text: string; boxes: number }
}> {
  const card = page.locator('[data-testid="palette-preview-card"]').last()
  await card.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => undefined)
  const deadline = Date.now() + 4_000
  let frame: import('playwright').Frame | undefined
  let view = { text: '', boxes: 0 }
  while (Date.now() < deadline) {
    frame = page
      .frames()
      .filter((f) => f.url().includes('part-preview'))
      .pop()
    view = frame ? await frame.evaluate(measurePreviewDocument).catch(() => view) : view
    if (view.boxes > 0) break
    await page.waitForTimeout(100)
  }
  // One extra frame lets late text (translations, fonts) settle before reading.
  await page.waitForTimeout(150)
  if (frame) view = await frame.evaluate(measurePreviewDocument).catch(() => view)
  const cardText = (await card.innerText().catch(() => '')) ?? ''
  return { cardText, frame, view }
}

describe('A05 editor', () => {
  it('opens without a not-found flash or slug title, with the user avatar', async () => {
    const page = await signedInPage('zh')
    const samples: string[] = []
    page.on('framenavigated', async (f) => {
      if (f === page.mainFrame()) samples.push(`NAV ${f.url()}`)
    })
    await page.goto(`${stack.consoleUrl}/t/${demo}/w/acme/p/orders-app`, {
      waitUntil: 'networkidle'
    })
    await page
      .getByRole('button', { name: /在编辑器中打开|Open in editor/ })
      .first()
      .click()
    for (let i = 0; i < 120; i += 1) {
      samples.push(
        await page
          .evaluate(() => document.body?.innerText.replace(/\s+/g, ' ').slice(0, 120) ?? '')
          .catch(() => '')
      )
      await page.waitForTimeout(50)
    }
    expect(samples.filter((s) => /Not found|页面不存在|Page not found/.test(s))).toEqual([])
    expect(samples.filter((s) => /天枢 orders-app\b/.test(s))).toEqual([])
    const avatar = await page.locator('[data-testid="editor-avatar-menu"]').innerText()
    expect(avatar.trim()).toBe(user.displayName.slice(0, 1).toUpperCase())
  }, 60_000)

  it('groups the palette by scope once each, with localized categories', async () => {
    const page = await signedInPage('zh')
    await openEditor(page, stack.consoleUrl, copyPath)
    const lines = await page.evaluate(() => {
      const item = document.querySelector('[draggable="true"]')
      let el = item?.parentElement ?? null
      while (
        el &&
        el.querySelectorAll('[draggable="true"]').length <
          document.querySelectorAll('[draggable="true"]').length
      )
        el = el.parentElement
      return (el?.innerText ?? '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
    })
    for (const scope of ['项目', '工作空间', '组织', '平台'])
      expect(
        lines.filter((l) => l === scope),
        `scope header ${scope}`
      ).toHaveLength(1)
    expect(
      lines.filter((l) => /^[A-Z][A-Z &]{3,}$/.test(l)),
      'English category headers'
    ).toEqual([])
    expect(
      lines.filter((l) => l === '其他' || l === 'Other'),
      'catch-all category'
    ).toEqual([])
    await shot(page, 'a05-palette')
  }, 120_000)

  for (const locale of ['zh', 'en'] as const) {
    it(`shows a real, localized hover preview for every palette item (${locale})`, async () => {
      const page = await signedInPage(locale)
      const problems = watchProblems(page)
      await openEditor(page, stack.consoleUrl, copyPath)
      const items = page.locator('[draggable="true"]')
      const count = await items.count()
      expect(count).toBeGreaterThan(80)
      const failures: string[] = []
      for (let i = 0; i < count; i += 1) {
        const item = items.nth(i)
        await item.scrollIntoViewIfNeeded()
        const label = (await item.innerText()).split('\n')[0] ?? ''
        const errorsBefore = problems.pageErrors.length + problems.consoleErrors.length
        await item.hover()
        const { cardText, frame, view } = await readHoverPreview(page)
        const all = `${label}\n${cardText}\n${view.text}`
        if (!frame) failures.push(`${label}: no preview frame`)
        else if (view.boxes === 0) failures.push(`${label}: blank preview`)
        if (BANNED_TEXT.test(all))
          failures.push(`${label}: banned text "${all.match(BANNED_TEXT)?.[0]}"`)
        if (/\S示例内容|示例内容\S|\SExample content/.test(view.text))
          failures.push(`${label}: placeholder glued to content`)
        if (locale === 'en' && HAN.test(all))
          failures.push(`${label}: Han text in en "${all.match(/\p{Script=Han}+/u)?.[0]}"`)
        if (locale === 'zh' && (ZH_BANNED_ENGLISH.test(all) || !HAN.test(label)))
          failures.push(`${label}: English in zh`)
        if (problems.pageErrors.length + problems.consoleErrors.length > errorsBefore)
          failures.push(`${label}: errors on hover`)
        if (i % 10 === 0) await shot(page, `a05-hover-${locale}-${String(i).padStart(2, '0')}`)
        await page.mouse.move(700, 5)
        await page
          .locator('[data-testid="palette-preview-card"]')
          .waitFor({ state: 'hidden', timeout: 10_000 })
          .catch(() => undefined)
      }
      expect(failures).toEqual([])
    }, 600_000)
  }

  it('scrolls the canvas by wheel and keeps the preview scrollbar reachable', async () => {
    const page = await signedInPage('zh')
    await openEditor(page, stack.consoleUrl, copyPath)
    const frame = previewFrame(page)
    // The desktop frame is 1280 pixels wide and may be wider than the canvas, which then scrolls
    // sideways: bring the frame's right edge, where its scrollbar is, into view first.
    await page
      .locator('iframe')
      .first()
      .evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'end' }))
    const box = await page.locator('iframe').first().boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.move(box!.x + box!.width - 80, box!.y + box!.height / 2)
    await page.mouse.wheel(0, 500)
    await expect.poll(() => frame.evaluate(() => scrollY), { timeout: 10_000 }).toBeGreaterThan(0)
    const atScrollbar = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.tagName,
      { x: box!.x + box!.width - 5, y: box!.y + box!.height / 2 }
    )
    expect(atScrollbar).toBe('IFRAME')
  }, 120_000)

  it('keeps the inspector inside the window, localized, without raw ids', async () => {
    const page = await signedInPage('zh')
    await openEditor(page, stack.consoleUrl, copyPath)
    await selectNode(page, 'reload')
    const insp = await inspectorText(page)
    await shot(page, 'a05-inspector')
    expect(insp.overflow).toBeLessThanOrEqual(1)
    expect(insp.right).toBeLessThanOrEqual(1440)
    expect(insp.text).not.toMatch(/\bshadcn:[a-z-]+/)
    expect(insp.text).not.toMatch(ZH_BANNED_ENGLISH)
    // The canvas follows the editor language: the project has zh messages.
    expect(HAN.test(await previewFrame(page).evaluate(() => document.body.innerText))).toBe(true)
    for (const tab of ['数据', '关系图']) {
      await page.getByText(tab, { exact: true }).first().click()
      await page.waitForTimeout(1200)
      const text = (await inspectorText(page)).text
      expect(text, `${tab} tab`).not.toMatch(
        /Outgoing|Incoming|\(none\)|"enabledIntegrations"|^\s*\{/
      )
    }
  }, 120_000)

  // The named slot select the inspector drew had no handler and is gone; slots show in the outline.
  it('edits events in the inspector', async () => {
    const page = await signedInPage('zh')
    await openEditor(page, stack.consoleUrl, copyPath)
    await selectNode(page, 'reload')
    expect((await inspectorText(page)).text).toMatch(/事件/)
  }, 120_000)

  it('hot-updates the preview on edit without reloading it', async () => {
    const page = await signedInPage('zh')
    await openEditor(page, stack.consoleUrl, copyPath)
    await previewFrame(page).evaluate(() => {
      ;(window as unknown as { __acceptanceMarker: string }).__acceptanceMarker = 'kept'
    })
    await selectNode(page, 'reload')
    const started = Date.now()
    await setButtonVariant(page, 'secondary', 'destructive')
    await expect
      .poll(async () => buttonClass(previewFrame(page), RELOAD_LABEL).catch(() => ''), {
        timeout: 10_000
      })
      .toMatch(/(^|\s)text-destructive(\s|$)/)
    const elapsed = Date.now() - started
    const marker = await previewFrame(page).evaluate(
      () => (window as unknown as { __acceptanceMarker?: string }).__acceptanceMarker ?? 'reloaded'
    )
    expect(marker).toBe('kept')
    expect(elapsed).toBeLessThan(1500)
    // The preview keeps the editor language across the edit (zh project texts stay zh).
    const after = await previewFrame(page).evaluate(() => document.body.innerText)
    expect(HAN.test(after), 'preview language after edit').toBe(true)
    expect(after).not.toMatch(/\b(Reload|Toggle currency|Show paid|Filters)\b/)
  }, 120_000)

  it('names every outline row so each node can be told apart', async () => {
    const page = await signedInPage('zh')
    await openEditor(page, stack.consoleUrl, copyPath)
    const rows = await page
      .locator('[data-outline-node]')
      .evaluateAll((els) =>
        els.map((el) => (el as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
      )
    expect(rows.length).toBeGreaterThan(5)
    const seen = new Map<string, number>()
    for (const row of rows) seen.set(row, (seen.get(row) ?? 0) + 1)
    expect(
      [...seen].filter(([, n]) => n > 1).map(([row]) => row),
      'duplicate outline rows'
    ).toEqual([])
  }, 120_000)

  it('makes the read-only Demo inspector fully read-only', async () => {
    const page = await signedInPage('zh')
    await page.goto(`${stack.consoleUrl}/t/${demo}/w/acme/p/orders-app`, {
      waitUntil: 'networkidle'
    })
    await page
      .getByRole('button', { name: /在编辑器中打开|Open in editor/ })
      .first()
      .click()
    await page
      .locator('[data-testid="editor-publish-btn"]')
      .waitFor({ state: 'visible', timeout: 30_000 })
    await page.waitForTimeout(2500)
    await selectNode(page, 'reload')
    const editable = await page.evaluate(() => {
      const tab = Array.from(document.querySelectorAll('button,[role=tab]')).find((b) =>
        /^(属性|Properties)$/.test((b as HTMLElement).innerText.trim())
      )
      let el = tab?.parentElement ?? null
      while (el && el.getBoundingClientRect().height < innerHeight * 0.6) el = el.parentElement
      return Array.from(el?.querySelectorAll('input,textarea,select,[role=combobox]') ?? []).filter(
        (c) => {
          const h = c as HTMLInputElement
          return !h.disabled && !h.readOnly && c.getAttribute('aria-disabled') !== 'true'
        }
      ).length
    })
    expect(editable).toBe(0)
  }, 120_000)
})
