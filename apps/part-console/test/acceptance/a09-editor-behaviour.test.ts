/**
 * Acceptance A09 — editor depth, phase 3b (Addendum 41): one page settings panel (route and its
 * parameters, guards, title and description as messages, layout, page-level stores, on-mount), an
 * event-chain step palette with a form per step type and drag ordering, an inline behaviour code
 * editor with generated types and "Open in VS Code", save-as-fragment with fragment parameters, and
 * overlays authored with their trigger slot and previewed open or closed on the canvas. Every
 * result is visible in the preview. The UI contract (test ids) is defined in Addendum 41 §4.
 * Reviewer-owned; do not edit.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Frame, Locator, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createWorkspace,
  demoOrgId,
  HAN,
  openContext,
  REPO_ROOT,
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
  await signUp(page, stack.consoleUrl, 'a09')
  await createWorkspace(page, 'shop')
  const demo = await demoOrgId(page)
  copyPath = await copyDemoProject(page, stack.consoleUrl, demo)
  storage = await context.storageState()
  await context.close()
}, 180_000)

afterAll(async () => {
  await stack?.stop()
})

/** The 17 step types of the event chain (Addendum 41 §3.2). */
const STEP_TYPES = [
  'effect',
  'set',
  'patch',
  'dispatch',
  'resource',
  'invalidate',
  'dialog',
  'locale',
  'theme',
  'title',
  'clipboard',
  'scrollTo',
  'navigate',
  'download',
  'submitForm',
  'validateForm',
  'setField',
  'all',
  'transaction'
] as const

/** A `vscode://file/<abs path>:<line>` link to a TypeScript source line. */
const VSCODE_LINE = /^vscode:\/\/file\/.+\.ts:\d+(?::\d+)?$/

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

/** Outline row of node `id`, a drop target that adds a child to the node. */
function outlineRow(page: Page, id: string): Locator {
  return page.locator(`[data-outline-node="${id}"]`).first()
}

/** Drags the palette item of part `partId` onto `target`; returns the new node id. */
async function dropPart(page: Page, partId: string, target: Locator): Promise<string> {
  const before = await page.locator('[data-outline-node]').count()
  await page.locator(`[data-palette-part="${partId}"]`).first().dragTo(target)
  await expect
    .poll(() => page.locator('[data-outline-node]').count(), { timeout: 10_000 })
    .toBe(before + 1)
  return selectedId(page)
}

/** Opens a combobox and picks the first option whose text matches `option`. */
async function pick(combobox: Locator, option: RegExp): Promise<void> {
  await combobox.click()
  await combobox.page().locator('[role="option"]').filter({ hasText: option }).first().click()
}

/** Texts of the options a combobox offers; closes it again. */
async function optionsOf(combobox: Locator): Promise<string[]> {
  await combobox.click()
  const texts = await combobox.page().locator('[role="option"]').allInnerTexts()
  await combobox.page().keyboard.press('Escape')
  return texts.map((t) => t.trim())
}

/** Number of visible elements with an overlay role in the preview. */
async function visibleOverlays(frame: Frame): Promise<number> {
  return frame.evaluate(() => {
    let count = 0
    for (const el of Array.from(
      document.querySelectorAll('[role="dialog"], [role="alertdialog"]')
    )) {
      const box = el.getBoundingClientRect()
      if (box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden')
        count += 1
    }
    return count
  })
}

/** Clicks the preview element rendered for node `id` (the element itself or its first button). */
async function clickPreviewNode(frame: Frame, id: string): Promise<void> {
  const node = frame.locator(`[data-node="${id}"]`).first()
  const button = node.locator('button').first()
  if ((await node.evaluate((el) => el.matches('button'))) || (await button.count()) === 0)
    await node.click()
  else await button.click()
}

/**
 * Presses preview node `id`, waits for the one dialog it opens, reads its text and cancels it, so
 * the next press starts from a closed dialog. Returns the dialog text.
 */
async function openedDialogText(frame: Frame, id: string): Promise<string> {
  await clickPreviewNode(frame, id)
  await expect.poll(() => visibleOverlays(frame), { timeout: 10_000 }).toBe(1)
  /** Dialog the press opened. */
  const dialog = frame.locator('[role="dialog"], [role="alertdialog"]').first()
  /** Text of that dialog. */
  const text = (await dialog.textContent()) ?? ''
  await dialog
    .locator('button')
    .filter({ hasText: /Cancel|取消/ })
    .first()
    .click()
  await expect.poll(() => visibleOverlays(frame), { timeout: 10_000 }).toBe(0)
  return text
}

describe('A09 editor depth (phase 3b)', () => {
  it('edits route, guards, title, description, layout, stores and on-mount in one page panel', async () => {
    const page = await openCopy()
    await page.locator('[data-testid="editor-page-settings-btn"]').click()
    const panel = page.locator('[data-testid="page-settings"]')
    await panel.waitFor({ state: 'visible', timeout: 10_000 })
    const frame = previewFrame(page)

    // Title and description are messages; the preview document follows the active locale.
    await panel.locator('[data-testid="page-title-zh"]').fill('订单中心')
    await panel.locator('[data-testid="page-title-en"]').fill('Order hub')
    await panel.locator('[data-testid="page-title-en"]').press('Tab')
    await expect
      .poll(() => frame.evaluate(() => document.title), { timeout: 10_000 })
      .toContain('订单中心')
    await panel.locator('[data-testid="page-description-zh"]').fill('实时查看与筛选店铺订单')
    await panel
      .locator('[data-testid="page-description-en"]')
      .fill('Browse and filter shop orders live')
    await panel.locator('[data-testid="page-description-en"]').press('Tab')
    await expect
      .poll(
        () =>
          frame.evaluate(
            () => document.querySelector('meta[name="description"]')?.getAttribute('content') ?? ''
          ),
        { timeout: 10_000 }
      )
      .toBe('实时查看与筛选店铺订单')

    // Guards and on-mount pick effects by their localized titles, with a "none" choice.
    for (const id of ['page-guard', 'page-leave-guard', 'page-onmount']) {
      const options = await optionsOf(panel.locator(`[data-testid="${id}"]`))
      expect(options, id).toContain('无')
      expect(
        options.some((o) => o.includes('履约页权限守卫')),
        id
      ).toBe(true)
      expect(
        options.some((o) => o.includes('admin-route-guard')),
        id
      ).toBe(false)
    }
    expect(await panel.locator('[data-testid="page-onmount"]').innerText()).toContain(
      '加载订单列表'
    )
    expect(await optionsOf(panel.locator('[data-testid="page-layout"]'))).toContain('无')
    const code = panel.locator('[data-testid="code-page-metadata"]')
    await pick(panel.locator('[data-testid="page-leave-guard"]'), /履约页权限守卫/)
    await expect
      .poll(() => code.innerText(), { timeout: 10_000 })
      .toMatch(/"leaveGuard":\s*"admin-route-guard"/)
    await pick(panel.locator('[data-testid="page-leave-guard"]'), /^无$/)
    await expect.poll(() => code.innerText(), { timeout: 10_000 }).not.toMatch(/leaveGuard/)

    // Page-level stores.
    await pick(panel.locator('[data-testid="page-store-add"]'), /购物车/)
    await expect
      .poll(() => panel.locator('[data-testid="page-stores"]').innerText(), {
        timeout: 10_000
      })
      .toContain('购物车')

    // Route parameters come from the route.
    const route = panel.locator('[data-testid="page-route"]')
    expect(await route.inputValue()).toBe('/orders')
    await route.fill('/orders/:orderId')
    await route.press('Enter')
    await expect
      .poll(() => panel.locator('[data-testid="page-route-params"] [data-param]').count(), {
        timeout: 10_000
      })
      .toBe(1)
    expect(
      await panel.locator('[data-testid="page-route-params"] [data-param="orderId"]').count()
    ).toBe(1)
    const meta = await code.innerText()
    expect(meta).toMatch(/"route":\s*"\/orders\/:orderId"/)
    expect(meta).toMatch(/"\$t"/)
    expect(meta).not.toContain('"订单中心"')
    expect(meta).not.toContain('"实时查看与筛选店铺订单"')
    expect(meta).not.toMatch(/"root"/)
    await shot(page, 'a09-page-settings')
    await route.fill('/orders')
    await route.press('Enter')
    await expect
      .poll(() => panel.locator('[data-testid="page-route-params"] [data-param]').count(), {
        timeout: 10_000
      })
      .toBe(0)
  }, 180_000)

  it('adds any step type from a palette, edits it through its form and reorders by drag', async () => {
    const page = await openCopy()
    await selectNode(page, 'show-paid')
    const chain = page.locator(
      '[data-testid="inspector-section-interactions"] [data-testid="chain-press"]'
    )
    await chain.locator('[data-testid="step-add"]').click()
    const palette = page.locator('[data-testid="step-palette"]')
    await palette.waitFor({ state: 'visible', timeout: 10_000 })
    const types = await palette
      .locator('[data-step-type]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-step-type') ?? ''))
    expect([...types].sort()).toEqual([...STEP_TYPES].sort())
    for (const label of await palette.locator('[data-step-type]').allInnerTexts())
      expect(label, label).toMatch(HAN)
    await shot(page, 'a09-step-palette')
    await palette.locator('[data-step-type="dialog"]').click()

    const steps = chain.locator('[data-testid="event-step"]')
    await expect.poll(() => steps.count(), { timeout: 10_000 }).toBe(2)
    const dialogStep = chain.locator('[data-testid="event-step"][data-step-type="dialog"]')
    expect(await dialogStep.locator('[data-testid="step-arg-json"]').count()).toBe(0)
    await dialogStep.locator('[data-testid="step-arg-title-zh"]').fill('确认筛选')
    await dialogStep.locator('[data-testid="step-arg-title-en"]').fill('Confirm filter')
    await dialogStep.locator('[data-testid="step-arg-message-zh"]').fill('只看已支付订单？')
    await dialogStep.locator('[data-testid="step-arg-message-en"]').fill('Show paid orders only?')
    await dialogStep.locator('[data-testid="step-arg-message-en"]').press('Tab')
    await dialogStep.locator('[data-testid="step-more"]').click()
    for (const flow of ['step-when', 'step-then', 'step-else', 'step-catch'])
      expect(await dialogStep.locator(`[data-testid="${flow}"]`).count(), flow).toBe(1)

    // Drag the dialog step before the existing set step.
    await dialogStep.locator('[data-testid="step-drag-handle"]').dragTo(steps.first())
    await expect
      .poll(() => steps.first().getAttribute('data-step-type'), {
        timeout: 10_000
      })
      .toBe('dialog')

    const frame = previewFrame(page)
    // The preview applies the edits as hot updates, after the editor shows them: press until the
    // dialog the edited chain opens carries the edited title.
    await expect
      .poll(() => openedDialogText(frame, 'show-paid'), { timeout: 20_000 })
      .toContain('确认筛选')
  }, 180_000)

  it('edits an effect inline with its generated types, saves live and refuses broken source', async () => {
    const page = await openCopy()
    await selectNode(page, 'reload')
    const step = page.locator(
      '[data-testid="inspector-section-interactions"] [data-testid="chain-press"] [data-testid="event-step"][data-step-type="effect"]'
    )
    expect(await step.locator('[data-testid="step-open-source"]').getAttribute('href')).toMatch(
      VSCODE_LINE
    )
    await step.locator('[data-testid="step-edit-code"]').click()
    const panel = page.locator('[data-testid="behaviour-code"]')
    await panel.waitFor({ state: 'visible', timeout: 10_000 })
    expect(await panel.locator('[data-testid="behaviour-code-path"]').innerText()).toContain(
      'effects/load-orders.ts'
    )
    const types = await panel.locator('[data-testid="behaviour-code-types"]').innerText()
    expect(types).toContain('orders')
    expect(types).toContain('order-list')
    expect(
      await panel.locator('[data-testid="behaviour-open-vscode"]').getAttribute('href')
    ).toMatch(VSCODE_LINE)
    await shot(page, 'a09-behaviour-code')

    const original = readFileSync(
      join(REPO_ROOT, 'examples/orders-app/effects/load-orders.ts'),
      'utf8'
    )
    const editor = panel.locator('[data-testid="behaviour-code-editor"]')

    // Broken source is refused with a localized message and a line; nothing is written.
    await editor.fill(
      original.replace('export async function loadOrders(', 'export async function loadOrders((((')
    )
    await panel.locator('[data-testid="behaviour-code-save"]').click()
    const error = panel.locator('[data-testid="behaviour-code-error"]')
    await error.waitFor({ state: 'visible', timeout: 10_000 })
    expect(await error.innerText()).toMatch(HAN)
    expect(await error.innerText()).toMatch(/\d+/)
    await panel.locator('[data-testid="behaviour-code-revert"]').click()

    // A valid edit hot-updates the preview: the next click runs the new body.
    const marked = original.replace(
      'export async function loadOrders(ctx: IEffectContext) {',
      "export async function loadOrders(ctx: IEffectContext) {\n  document.body.dataset.a09 = 'edited'"
    )
    expect(marked).not.toBe(original)
    await editor.fill(marked)
    await panel.locator('[data-testid="behaviour-code-save"]').click()
    const frame = previewFrame(page)
    await expect
      .poll(
        async () => {
          await clickPreviewNode(frame, 'reload')
          return frame.evaluate(() => document.body.dataset.a09 ?? '')
        },
        { timeout: 15_000, interval: 1_000 }
      )
      .toBe('edited')
  }, 180_000)

  it('saves a selection as a named fragment and edits its parameters', async () => {
    const page = await openCopy()
    await selectNode(page, 'currency-toggle')
    await page
      .locator('[data-testid="canvas-selection-toolbar"] [data-action="wrap-fragment"]')
      .click()
    const dialog = page.locator('[data-testid="fragment-save-dialog"]')
    await dialog.waitFor({ state: 'visible', timeout: 10_000 })
    await dialog.locator('[data-testid="fragment-name-zh"]').fill('币种切换')
    await dialog.locator('[data-testid="fragment-name-en"]').fill('Currency switch')
    await expect
      .poll(() => dialog.locator('[data-testid="fragment-id"]').inputValue(), {
        timeout: 10_000
      })
      .toBe('currency-switch')
    await dialog.locator('[data-testid="fragment-save-confirm"]').click()
    await dialog.waitFor({ state: 'hidden', timeout: 10_000 })

    // The instance keeps the node id, so the outline row and the preview node stay addressable.
    expect(await page.locator('[data-outline-node="currency-toggle"]').count()).toBeGreaterThan(0)
    const list = page.locator('[data-testid="editor-fragments-list"]')
    await expect.poll(() => list.innerText(), { timeout: 10_000 }).toContain('币种切换')

    await list.getByText('币种切换').first().click()
    const fragmentEditor = page.locator('[data-testid="fragment-editor"]')
    await fragmentEditor.waitFor({ state: 'visible', timeout: 10_000 })
    await pick(fragmentEditor.locator('[data-testid="fragment-param-add"]'), /label|文字|标签/)
    await expect
      .poll(
        () =>
          fragmentEditor.locator('[data-testid="fragment-params"] [data-param="label"]').count(),
        {
          timeout: 10_000
        }
      )
      .toBe(1)

    await selectNode(page, 'currency-toggle')
    const content = page.locator('[data-testid="inspector-section-content"]')
    await content.locator('[data-testid="fragment-param-label-zh"]').fill('切换币种')
    await content.locator('[data-testid="fragment-param-label-en"]').fill('Switch currency')
    await content.locator('[data-testid="fragment-param-label-en"]').press('Tab')
    const frame = previewFrame(page)
    await expect
      .poll(
        () =>
          frame.evaluate(
            () => document.querySelector('[data-node="currency-toggle"]')?.textContent ?? ''
          ),
        { timeout: 10_000 }
      )
      .toContain('切换币种')
    await shot(page, 'a09-fragment')
  }, 180_000)

  it('authors an overlay from root, trigger and content parts and previews it open and closed', async () => {
    const page = await openCopy()
    const dialogId = await dropPart(page, 'shadcn:dialog', outlineRow(page, 'layout'))
    expect(dialogId).not.toBe('')
    const triggerId = await dropPart(page, 'shadcn:dialog-trigger', outlineRow(page, dialogId))
    const buttonId = await dropPart(page, 'shadcn:button', outlineRow(page, triggerId))
    const contentId = await dropPart(page, 'shadcn:dialog-content', outlineRow(page, dialogId))
    await dropPart(page, 'shadcn:dialog-title', outlineRow(page, contentId))
    expect(new Set([dialogId, triggerId, buttonId, contentId]).size).toBe(4)

    await selectNode(page, dialogId)
    const frame = previewFrame(page)
    await expect
      .poll(() => frame.locator(`[data-node="${buttonId}"]`).count(), {
        timeout: 10_000
      })
      .toBeGreaterThan(0)
    expect(await visibleOverlays(frame)).toBe(0)

    // The canvas toggle opens and closes the overlay in the preview only.
    const toggle = page.locator(
      '[data-testid="canvas-selection-toolbar"] [data-action="overlay-preview"]'
    )
    await toggle.click()
    await expect.poll(() => visibleOverlays(frame), { timeout: 10_000 }).toBe(1)
    expect(await toggle.getAttribute('aria-pressed')).toBe('true')
    await shot(page, 'a09-overlay')
    await toggle.click()
    await expect.poll(() => visibleOverlays(frame), { timeout: 10_000 }).toBe(0)

    // The authored trigger opens the overlay in the running preview.
    await clickPreviewNode(frame, buttonId)
    await expect.poll(() => visibleOverlays(frame), { timeout: 10_000 }).toBe(1)

    // The trigger and content are child parts of the root; the preview toggle wrote no open state.
    await page.getByText('代码', { exact: true }).first().click()
    const code = await page.locator('[data-testid="code-node-metadata"]').innerText()
    expect(code).toMatch(/"shadcn:dialog-trigger"[\s\S]*"shadcn:button"/)
    expect(code).toMatch(/"shadcn:dialog-content"[\s\S]*"shadcn:dialog-title"/)
    expect(code).not.toMatch(/"open":\s*true/)
  }, 180_000)
})
