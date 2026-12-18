/**
 * Acceptance A06 — editor depth, phase 1 (Addendum 38): the inspector is organized in sections,
 * structure operations live on the canvas, and layout, responsive overrides, interaction states,
 * accessibility labels and inline zh/en text are edited through controls, with every result visible
 * in the preview without a reload. The UI contract (test ids) is defined in Addendum 38.
 * Reviewer-owned; do not edit.
 */
import type { Frame, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createWorkspace,
  demoOrgId,
  HAN,
  openContext,
  shot,
  signUp,
  startStack,
  type IStack
} from './harness.ts'
import { copyDemoProject, openEditor, previewFrame, selectNode } from './flows.ts'

/** Stack shared by the whole file. */
let stack: IStack
/** Path of the user's writable copy of the Demo Orders App. */
let copyPath = ''
/** Session storage of the fresh user. */
let storage: Awaited<ReturnType<import('playwright').BrowserContext['storageState']>>

beforeAll(async () => {
  stack = await startStack()
  const context = await openContext(stack, { locale: 'zh', theme: 'dark' })
  const page = await context.newPage()
  await signUp(page, stack.consoleUrl, 'a06')
  await createWorkspace(page, 'shop')
  const demo = await demoOrgId(page)
  copyPath = await copyDemoProject(page, stack.consoleUrl, demo)
  storage = await context.storageState()
  await context.close()
}, 180_000)

afterAll(async () => {
  await stack?.stop()
})

/** Inspector sections in their required order (Addendum 38 §2.1). */
const SECTIONS = [
  'content',
  'layout',
  'data',
  'interactions',
  'appearance',
  'accessibility',
  'advanced'
] as const

/** Opens the editor on the user's Demo copy in zh. */
async function openCopy(): Promise<Page> {
  const context = await stack.browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
    storageState: storage
  })
  await context.addInitScript(() => localStorage.setItem('tianshu:locale', 'zh'))
  const page = await context.newPage()
  await openEditor(page, stack.consoleUrl, copyPath)
  return page
}

/** Marks the preview window so a reload can be detected. */
async function markPreview(page: Page): Promise<void> {
  await previewFrame(page).evaluate(() => {
    ;(window as unknown as { __a06: string }).__a06 = 'kept'
  })
}

/** True when the preview window still carries the marker (no reload happened). */
async function previewKept(page: Page): Promise<boolean> {
  return previewFrame(page).evaluate(
    () => (window as unknown as { __a06?: string }).__a06 === 'kept'
  )
}

/** Computed style property of the preview element rendered for node `id`. */
async function nodeStyle(frame: Frame, id: string, prop: string): Promise<string> {
  return frame.evaluate(
    ({ id, prop }) => {
      const el = document.querySelector(`[data-node="${id}"]`)
      return el ? getComputedStyle(el).getPropertyValue(prop) : 'missing'
    },
    { id, prop }
  )
}

/** Id of the currently selected node, read from the last canvas breadcrumb. */
async function selectedId(page: Page): Promise<string> {
  const crumbs = await page.locator('[data-testid="canvas-breadcrumbs"]').innerText()
  return (
    crumbs
      .split(/\s*[›>/]\s*/)
      .map((s) => s.trim())
      .filter(Boolean)
      .pop() ?? ''
  )
}

/** Drags the palette item whose first line is `label` onto the outline row of `targetId`. */
async function dropOnOutline(page: Page, label: string, targetId: string): Promise<string> {
  const before = await page.locator('[data-outline-node]').count()
  await page
    .locator('[draggable="true"]')
    .filter({ hasText: new RegExp(`^${label}`) })
    .first()
    .dragTo(page.locator(`[data-outline-node="${targetId}"]`).first())
  await expect
    .poll(() => page.locator('[data-outline-node]').count(), { timeout: 10_000 })
    .toBe(before + 1)
  return selectedId(page)
}

describe('A06 editor depth (phase 1)', () => {
  it('groups the inspector into ordered sections and moves structure operations to the canvas', async () => {
    const page = await openCopy()
    await selectNode(page, 'reload')
    const ids = await page
      .locator('[data-testid^="inspector-section-"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid') ?? ''))
    expect(ids).toEqual(SECTIONS.map((s) => `inspector-section-${s}`))
    for (const s of SECTIONS) {
      const header = await page
        .locator(`[data-testid="inspector-section-${s}"] [data-testid="section-title"]`)
        .innerText()
      expect(HAN.test(header), `section ${s} title "${header}"`).toBe(true)
    }
    const inspectorButtons = await page
      .locator('[data-testid="studio-expressive-inspector"] button')
      .allInnerTexts()
    expect(
      inspectorButtons.filter((t) => /^(上移|下移|复制|包裹片段|多选)$/.test(t.trim()))
    ).toEqual([])
    const toolbar = page.locator('[data-testid="canvas-selection-toolbar"]')
    for (const action of ['move-up', 'move-down', 'duplicate', 'wrap-fragment', 'delete']) {
      expect(await toolbar.locator(`[data-action="${action}"]`).count(), action).toBe(1)
    }
    await page.locator('[data-outline-node="reload"]').first().click({ button: 'right' })
    const menu = page.locator('[role="menu"]')
    await menu.waitFor({ state: 'visible', timeout: 10_000 })
    expect(await menu.innerText()).toMatch(/上移[\s\S]*下移[\s\S]*复制[\s\S]*包裹为片段|包裹片段/)
    await page.keyboard.press('Escape')
    await shot(page, 'a06-sections')
  }, 120_000)

  it('shows a localized tooltip for every top-bar and canvas toolbar control', async () => {
    const page = await openCopy()
    await selectNode(page, 'reload')
    const controls = page.locator(
      '[data-testid="editor-topbar"] button, [data-testid="canvas-selection-toolbar"] button'
    )
    const count = await controls.count()
    expect(count).toBeGreaterThan(10)
    const missing: string[] = []
    for (let i = 0; i < count; i += 1) {
      const control = controls.nth(i)
      if (!(await control.isVisible())) continue
      const name = (await control.getAttribute('aria-label')) ?? (await control.innerText())
      await control.hover()
      const tip = page.locator('[role="tooltip"]').last()
      const shown = await tip
        .waitFor({ state: 'visible', timeout: 1_500 })
        .then(() => true)
        .catch(() => false)
      const text = shown ? await tip.innerText() : ''
      if (!shown || !HAN.test(text)) missing.push(`${name.trim()}: "${text}"`)
      await page.mouse.move(700, 450)
    }
    expect(missing).toEqual([])
  }, 180_000)

  it('builds a flex row with token gaps by drag and controls, live and without reload', async () => {
    const page = await openCopy()
    const stackId = await dropOnOutline(page, '堆叠布局', 'layout')
    expect(stackId).not.toBe('')
    const first = await dropOnOutline(page, '按钮', stackId)
    await dropOnOutline(page, '按钮', stackId)
    expect(first).not.toBe(stackId)
    await selectNode(page, stackId)
    await markPreview(page)
    const layout = page.locator('[data-testid="inspector-section-layout"]')
    await layout.locator('[data-testid="layout-direction-row"]').click()
    await layout.locator('[data-testid="layout-gap"]').click()
    const gapOptions = await page.locator('[role="option"]').allInnerTexts()
    expect(gapOptions.length).toBeGreaterThan(3)
    await page.locator('[role="option"]').filter({ hasText: /24/ }).first().click()
    await layout.locator('[data-testid="layout-align-center"]').click()
    expect(await layout.locator('[data-testid="layout-gap"] input').count(), 'free gap input').toBe(
      0
    )
    const frame = previewFrame(page)
    await expect
      .poll(() => nodeStyle(frame, stackId, 'flex-direction'), { timeout: 10_000 })
      .toBe('row')
    expect(await nodeStyle(frame, stackId, 'row-gap')).toBe('24px')
    expect(await nodeStyle(frame, stackId, 'align-items')).toBe('center')
    expect(
      await frame.evaluate(
        (id) => document.querySelectorAll(`[data-node="${id}"] button`).length,
        stackId
      )
    ).toBe(2)
    expect(await previewKept(page)).toBe(true)
    await shot(page, 'a06-flex-row')
  }, 180_000)

  it('keeps a responsive override per device width, including visibility', async () => {
    const page = await openCopy()
    const stackId = await dropOnOutline(page, '堆叠布局', 'layout')
    const buttonId = await dropOnOutline(page, '按钮', stackId)
    await dropOnOutline(page, '按钮', stackId)
    await selectNode(page, stackId)
    const layout = page.locator('[data-testid="inspector-section-layout"]')
    await layout.locator('[data-testid="layout-direction-row"]').click()
    await page.locator('[data-testid="bar-device-width-select"]').click()
    await page.getByRole('option', { name: /390/ }).click()
    expect(await page.locator('[data-testid="responsive-breakpoint"]').innerText()).toMatch(
      /\p{Script=Han}/u
    )
    await layout.locator('[data-testid="layout-direction-column"]').click()
    await selectNode(page, buttonId)
    await page
      .locator('[data-testid="inspector-section-layout"] [data-testid="responsive-hidden"]')
      .click()
    const frame = previewFrame(page)
    await expect
      .poll(() => nodeStyle(frame, stackId, 'flex-direction'), { timeout: 10_000 })
      .toBe('column')
    expect(await nodeStyle(frame, buttonId, 'display')).toBe('none')
    await shot(page, 'a06-responsive-390')
    await page.locator('[data-testid="bar-device-width-select"]').click()
    await page.getByRole('option', { name: /1280/ }).click()
    await expect
      .poll(() => nodeStyle(frame, stackId, 'flex-direction'), { timeout: 10_000 })
      .toBe('row')
    expect(await nodeStyle(frame, buttonId, 'display')).not.toBe('none')
    await shot(page, 'a06-responsive-1280')
  }, 180_000)

  it('edits and previews interaction states on the canvas', async () => {
    const page = await openCopy()
    await selectNode(page, 'reload')
    const appearance = page.locator('[data-testid="inspector-section-appearance"]')
    await appearance.locator('[data-testid="state-tab-hover"]').click()
    await appearance.locator('[data-testid="state-style-opacity"]').click()
    await page.locator('[role="option"]').filter({ hasText: /50/ }).first().click()
    await appearance.locator('[data-testid="state-preview"]').click()
    const frame = previewFrame(page)
    await expect.poll(() => nodeStyle(frame, 'reload', 'opacity'), { timeout: 10_000 }).toBe('0.5')
    await appearance.locator('[data-testid="state-tab-disabled"]').click()
    await appearance.locator('[data-testid="state-preview"]').click()
    await expect
      .poll(
        () =>
          frame.evaluate(() => {
            const el = document.querySelector('[data-node="reload"]')
            const button = el?.matches('button') ? el : el?.querySelector('button')
            return (button as HTMLButtonElement | null)?.disabled ?? false
          }),
        { timeout: 10_000 }
      )
      .toBe(true)
    await shot(page, 'a06-states')
  }, 120_000)

  it('edits text and accessible names as zh/en messages, never as literals', async () => {
    const page = await openCopy()
    await selectNode(page, 'reload')
    await markPreview(page)
    const content = page.locator('[data-testid="inspector-section-content"]')
    const zh = content.locator('[data-testid="text-i18n-zh"]').first()
    await zh.fill('刷新列表')
    await zh.press('Tab')
    const frame = previewFrame(page)
    await expect
      .poll(
        () =>
          frame.evaluate(() => document.querySelector('[data-node="reload"]')?.textContent ?? ''),
        { timeout: 10_000 }
      )
      .toContain('刷新列表')
    expect(await content.locator('[data-testid="text-i18n-en"]').first().inputValue()).toMatch(
      /[A-Za-z]/
    )
    const a11y = page.locator('[data-testid="inspector-section-accessibility"]')
    await a11y.locator('[data-testid="aria-label-zh"]').fill('重新加载订单')
    await a11y.locator('[data-testid="aria-label-en"]').fill('Reload orders')
    await a11y.locator('[data-testid="aria-label-en"]').press('Tab')
    await expect
      .poll(
        () =>
          frame.evaluate(() => {
            const el = document.querySelector('[data-node="reload"]')
            const button = el?.matches('button') ? el : el?.querySelector('button')
            return button?.getAttribute('aria-label') ?? ''
          }),
        { timeout: 10_000 }
      )
      .toBe('重新加载订单')
    expect(await previewKept(page)).toBe(true)
    await page.getByText('代码', { exact: true }).first().click()
    const code = await page.locator('[data-testid="code-node-metadata"]').innerText()
    expect(code).toMatch(/"\$t"/)
    expect(code).not.toContain('"刷新列表"')
    expect(code).not.toContain('"重新加载订单"')
    await shot(page, 'a06-i18n')
  }, 120_000)
})
