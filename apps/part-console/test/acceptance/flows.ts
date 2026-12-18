/**
 * Shared user flows for the acceptance tests: copy the Demo project, open the editor from the
 * console, edit a node through the inspector, publish, and read a deployed app. Every step goes
 * through the visible UI. Reviewer-owned; do not edit.
 */
import { expect } from 'vitest'
import type { BrowserContext, Frame, Page } from 'playwright'

/**
 * Copies Demo project `projectId` (the Orders App by default) into the user's own workspace with
 * the dialog defaults.
 */
export async function copyDemoProject(
  page: Page,
  consoleUrl: string,
  demo: string,
  projectId = 'orders-app'
): Promise<string> {
  await page.goto(`${consoleUrl}/t/${demo}/w/acme/p/${projectId}`, { waitUntil: 'networkidle' })
  await page
    .getByRole('button', { name: /复制项目|Copy project/ })
    .first()
    .click()
  const dialog = page.locator('[role="dialog"]')
  await dialog.waitFor({ state: 'visible' })
  await dialog
    .getByRole('button', { name: /确认复制|Copy/ })
    .last()
    .click()
  await page.waitForURL((u) => u.pathname.includes(`/p/${projectId}-copy`), { timeout: 30_000 })
  await page.waitForLoadState('networkidle')
  return new URL(page.url()).pathname
}

/**
 * Clicks "open in editor" on a project page and waits until the editor shows its publish button.
 * Switches the canvas to interact mode, so the acceptance cases can use the page in the preview.
 */
export async function openEditor(
  page: Page,
  consoleUrl: string,
  projectPath: string
): Promise<void> {
  await page.goto(`${consoleUrl}${projectPath}`, { waitUntil: 'networkidle' })
  await page
    .getByRole('button', { name: /在编辑器中打开|Open in editor/ })
    .first()
    .click()
  await page.waitForURL((u) => u.pathname.endsWith('/e'), { timeout: 30_000 })
  await page
    .locator('[data-testid="editor-publish-btn"]')
    .waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(2500)
  await page.getByTestId('bar-mode-select').click()
  await page.getByRole('option', { name: /^(交互|Interact) \(/ }).click()
}

/** The editor's page preview frame (not a palette hover preview). */
export function previewFrame(page: Page): Frame {
  const frame = page
    .frames()
    .find(
      (f) =>
        f !== page.mainFrame() &&
        f.url().includes('/__preview') &&
        !f.url().includes('part-preview')
    )
  if (frame === undefined) throw new Error('editor preview frame not found')
  return frame
}

/** Selects an outline node by its node id. */
export async function selectNode(page: Page, nodeId: string): Promise<void> {
  await page.locator(`[data-outline-node="${nodeId}"]`).first().click()
  await page.waitForTimeout(800)
}

/**
 * Button variant tokens and the display words a localized inspector may show for them. The
 * inspector may show the token, a label, or both; the test accepts any of them so the product never
 * has to shape its labels or accessible names around this test.
 */
const VARIANT_WORDS: Readonly<Record<string, string>> = {
  secondary: 'secondary|次要|次级',
  destructive: 'destructive|危险|破坏|警示'
}

/** Visible label of the Demo's reload button in en or zh (either wording the Demo may use). */
export const RELOAD_LABEL = /^(Reload|Reload orders|刷新|刷新订单)$/

/** Changes the selected button's visual variant through the inspector's variant select. */
export async function setButtonVariant(page: Page, from: string, to: string): Promise<void> {
  await page
    .getByRole('combobox')
    .filter({ hasText: new RegExp(VARIANT_WORDS[from] ?? from, 'i') })
    .last()
    .click()
  await page
    .getByRole('option', { name: new RegExp(VARIANT_WORDS[to] ?? to, 'i') })
    .first()
    .click()
}

/** Class list of the first button whose label matches `label` inside `frame`. */
export async function buttonClass(frame: Frame | Page, label: RegExp): Promise<string> {
  return frame.evaluate((src) => {
    const re = new RegExp(src)
    return (
      Array.from(document.querySelectorAll('button')).find((b) => re.test(b.innerText.trim()))
        ?.className ?? ''
    )
  }, label.source)
}

/** Publishes from the editor and returns the publish response status. */
export async function publish(page: Page): Promise<number> {
  const res = page.waitForResponse(
    (r) => r.url().includes('/api/publish') && r.request().method() === 'POST',
    { timeout: 120_000 }
  )
  await page.locator('[data-testid="editor-publish-btn"]').click()
  return (await res).status()
}

/**
 * Opens a deployed app in a new tab, asserts every JS/CSS asset loads and the root renders without
 * errors, and returns the class of its reload button (empty when absent).
 */
export async function readDeployedApp(
  context: BrowserContext,
  url: string
): Promise<{ text: string; reloadClass: string }> {
  const app = await context.newPage()
  const bad: string[] = []
  app.on('pageerror', (e) => bad.push(`pageerror ${e.message}`))
  app.on('console', (m) => {
    if (m.type() === 'error') bad.push(`console ${m.text()}`)
  })
  app.on('response', (r) => {
    if (/\.(js|css)(\?|$)/.test(r.url()) && r.status() !== 200) bad.push(`${r.status()} ${r.url()}`)
  })
  const doc = await app.goto(url, { waitUntil: 'networkidle' })
  expect(doc?.status()).toBe(200)
  await app.waitForFunction(
    () => (document.querySelector('#root')?.textContent ?? '').trim().length > 0,
    undefined,
    { timeout: 20_000 }
  )
  const text = await app.locator('#root').innerText()
  const reloadClass = await buttonClass(app, RELOAD_LABEL)
  await app.close()
  expect(bad).toEqual([])
  return { text, reloadClass }
}
