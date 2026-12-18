/**
 * Acceptance A07 — editor depth, phase 2 (Addendum 44): a typed binding picker over the project's
 * stores, derives, resources, contexts, messages, route params, template items and form fields; a
 * list template built from an array source; table columns from a source's item type; and a form
 * generated from a model whose validation shows in the preview. The old flat binding select and the
 * stub generators are gone. The UI contract (test ids) is defined in Addendum 44 §2.
 * Reviewer-owned; do not edit.
 */
import {} from 'node:fs'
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
import { readComposed } from '../composed-metadata.ts'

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
  await signUp(page, stack.consoleUrl, 'a07')
  await createWorkspace(page, 'shop')
  const demo = await demoOrgId(page)
  copyPath = await copyDemoProject(page, stack.consoleUrl, demo)
  storage = await context.storageState()
  await context.close()
}, 180_000)

afterAll(async () => {
  await stack?.stop()
})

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

/** Element with test id `id` in the editor document. */
function byTestId(page: Page, id: string): Locator {
  return page.locator(`[data-testid="${id}"]`).first()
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

/** Drags the palette item of part `partId` onto the outline row of `parentId`; returns the new id. */
async function dropPart(page: Page, partId: string, parentId: string): Promise<string> {
  const before = await page.locator('[data-outline-node]').count()
  await page
    .locator(`[data-palette-part="${partId}"]`)
    .first()
    .dragTo(page.locator(`[data-outline-node="${parentId}"]`).first())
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

/**
 * Presses the editor's undo button and waits for the edit to settle. The shipped editor is a
 * production build without `data-address` marks, so the button is found by its accessible name.
 */
async function undo(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: /^(撤销|Undo)$/ })
    .first()
    .click()
  await page.waitForTimeout(800)
}

/** Marks the preview window so a later check can tell whether it reloaded. */
async function markPreview(page: Page): Promise<void> {
  await previewFrame(page).evaluate(() => {
    ;(window as unknown as { __a07: string }).__a07 = 'kept'
  })
}

/** True when the preview window still carries the marker (no reload happened). */
async function previewKept(page: Page): Promise<boolean> {
  return previewFrame(page).evaluate(
    () => (window as unknown as { __a07?: string }).__a07 === 'kept'
  )
}

/** Trimmed text of every preview element rendered for node `id`. */
async function previewTexts(frame: Frame, id: string): Promise<string[]> {
  return (await frame.locator(`[data-node="${id}"]`).allInnerTexts()).map((t) => t.trim())
}

/** Trimmed header texts of the preview table `live-table`. */
async function tableHeaders(page: Page): Promise<string[]> {
  return (await previewFrame(page).locator('[data-node="live-table"] th').allInnerTexts()).map(
    (t) => t.trim()
  )
}

/** Picker row of the source with canonical label `label`. */
function leaf(page: Page, label: string): Locator {
  return page.locator(`[data-testid="binding-picker"] [data-binding="${label}"]`).first()
}

describe('A07 editor depth (phase 2)', () => {
  it('binds a prop through a typed, searchable picker and undoes it in one step', async () => {
    const page = await openCopy()
    await selectNode(page, 'live-table-caption')
    const frame = previewFrame(page)
    const original = (await previewTexts(frame, 'live-table-caption'))[0]
    expect(original).toBeTruthy()

    const button = byTestId(page, 'prop-bind-text')
    await button.click()
    const picker = byTestId(page, 'binding-picker')
    await picker.waitFor({ state: 'visible' })
    for (const kind of ['store', 'derive', 'resource', 'context', 't']) {
      const group = byTestId(page, `binding-group-${kind}`)
      await expect.poll(() => group.isVisible(), { timeout: 10_000 }).toBe(true)
      expect(await group.innerText(), kind).toMatch(HAN)
    }
    expect(await page.locator('[data-testid="binding-group-item"]').count()).toBe(0)

    await byTestId(page, 'binding-search').fill('loading')
    const loading = leaf(page, 'store:orders.loading')
    await loading.waitFor({ state: 'visible' })
    expect(await loading.locator('[data-testid="binding-leaf-type"]').innerText()).toBe('boolean')
    expect(await loading.getAttribute('aria-disabled')).toBe('true')
    expect(await leaf(page, 'derive:order-stats.count').count()).toBe(0)

    await byTestId(page, 'binding-search').fill('count')
    const count = leaf(page, 'derive:order-stats.count')
    await count.waitFor({ state: 'visible' })
    expect(await count.locator('[data-testid="binding-leaf-type"]').innerText()).toBe('number')
    await shot(page, 'a07-picker')
    await markPreview(page)
    await count.click()
    await picker.waitFor({ state: 'hidden' })
    expect(await button.innerText()).toContain('order-stats.count')
    await expect
      .poll(async () => (await previewTexts(previewFrame(page), 'live-table-caption'))[0], {
        timeout: 10_000
      })
      .toMatch(/^\d+$/)
    expect(await previewKept(page)).toBe(true)

    await undo(page)
    await expect
      .poll(async () => (await previewTexts(previewFrame(page), 'live-table-caption'))[0], {
        timeout: 10_000
      })
      .toBe(original)
    await page.context().close()
  }, 180_000)

  it('builds a list from an array source whose items bind through the item group', async () => {
    const page = await openCopy()
    await selectNode(page, 'live-content')
    const list = await dropPart(page, 'shadcn:stack', 'live-content')

    await byTestId(page, 'template-source').click()
    await byTestId(page, 'binding-picker').waitFor({ state: 'visible' })
    expect(await leaf(page, 'store:orders.loading').count()).toBe(0)
    await leaf(page, 'resource:order-list.list').click()
    await pick(byTestId(page, 'template-item-key'), /^id\b/)

    const name = await dropPart(page, 'shadcn:text', list)
    await byTestId(page, 'prop-bind-text').click()
    await byTestId(page, 'binding-group-item').waitFor({ state: 'visible' })
    const customer = leaf(page, '$item:customer')
    expect(await customer.locator('[data-testid="binding-leaf-type"]').innerText()).toBe('string')
    await customer.click()
    await expect
      .poll(async () => (await previewTexts(previewFrame(page), name)).sort(), { timeout: 15_000 })
      .toEqual(['Joe', 'Ken', 'Lin', 'Mia'])
    await shot(page, 'a07-template')

    await selectNode(page, list)
    const before = await page.locator('[data-outline-node]').count()
    await byTestId(page, 'template-empty').click()
    await expect
      .poll(() => page.locator('[data-outline-node]').count(), { timeout: 10_000 })
      .toBe(before + 1)
    await page.context().close()
  }, 180_000)

  it('writes table columns from the source item type', async () => {
    const page = await openCopy()
    await selectNode(page, 'live-table')
    const original = await tableHeaders(page)
    await byTestId(page, 'columns-from-source').click()
    await expect
      .poll(() => tableHeaders(page), { timeout: 10_000 })
      .toEqual(['id', 'customer', 'amount', 'status'])
    await shot(page, 'a07-columns')
    await undo(page)
    await expect.poll(() => tableHeaders(page), { timeout: 10_000 }).toEqual(original)
    await page.context().close()
  }, 180_000)

  it('generates a form from a model whose validation shows in the preview', async () => {
    const page = await openCopy()
    await selectNode(page, 'live-content')
    const before = await page.locator('[data-outline-node]').count()
    await pick(byTestId(page, 'form-model'), /order-draft|订单/)
    await pick(byTestId(page, 'form-submit-effect'), /load-orders|加载订单/)
    await byTestId(page, 'form-generate').click()
    await expect
      .poll(() => page.locator('[data-outline-node]').count(), { timeout: 10_000 })
      .toBeGreaterThanOrEqual(before + 15)
    expect(await page.locator('[data-testid="form-skipped"]').count()).toBe(0)

    const formId = await selectedId(page)
    const form = previewFrame(page).locator(`[data-node="${formId}"]`).first()
    await expect.poll(() => form.locator('input').count(), { timeout: 10_000 }).toBe(4)
    expect(await form.locator('input[type="number"]').count()).toBe(1)
    // The preview may render the generated form again after the write lands; a click on the copy
    // it replaces is lost, so submit again until the errors show. Submitting an invalid form twice
    // shows the same errors.
    await expect
      .poll(
        async () => {
          await form.locator('button').last().click({ timeout: 2_000 })
          return form.locator('input[aria-invalid="true"]').count()
        },
        { timeout: 10_000 }
      )
      .toBeGreaterThanOrEqual(2)
    await shot(page, 'a07-form-errors')

    await undo(page)
    await expect
      .poll(() => page.locator('[data-outline-node]').count(), { timeout: 10_000 })
      .toBe(before)
    await page.context().close()
  }, 180_000)

  it('has no flat binding select and no stub generators', () => {
    const editorPage = readComposed(join(REPO_ROOT, 'apps/part-editor/metadata/pages/editor.json'))
    for (const id of ['prop-field-bind', 'generator-form', 'generator-columns', 'generator-model'])
      expect(editorPage, id).not.toContain(`"id": "${id}"`)
  })
})
