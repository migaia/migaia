/**
 * A12 — the program's whole acceptance on the real stack. A user copies the Demo's product admin in
 * the console, edits it in the editor only (a dropped part, a bound prop, an aria name, a state
 * style and an event chain step), and every edit reaches the live preview without reloading it: the
 * preview window's marker and the text typed into the search field survive. The editor's own check
 * reports no error and its relation tab names the readers and handlers of the edit. The copy is
 * published, staged and promoted; the built production artifact carries no dev markers, metadata or
 * `define*` calls; a rollback serves the previous build again. The copy is then switched to
 * TanStack Router in the editor's project settings and the staged app still routes its pages.
 * Reviewer-owned; do not edit.
 */
import type { BrowserContext, Locator, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createWorkspace,
  demoOrgId,
  openContext,
  shot,
  signUp,
  startStack,
  watchProblems,
  type IStack
} from './harness.ts'
import { copyDemoProject, openEditor, previewFrame, publish, selectNode } from './flows.ts'

/** Text typed into the preview's product search field; it must survive every edit. */
const TYPED = 'aurora'

/** Preview state after an edit that did not reload the preview. */
const KEPT = { marker: 'kept', typed: TYPED }

/** Strings that only dev builds or metadata carry; none may reach the production artifact. */
const DEV_ONLY: readonly RegExp[] = [
  /data-node=/,
  /devRecord/,
  /define(Project|Store|Derive|Effect|Model|Part|Page|Messages|Resource|Context)\w*\(/,
  /"root":\s*\{"id"/,
  /part\.project\.json/
]

/** Stack shared by the whole file. */
let stack: IStack
/** Browser context of the signed-up user. */
let context: BrowserContext
/** The editor page, in zh. */
let page: Page
/** Console path of the product admin copy. */
let project = ''
/** URL of the editor's own `/__part/state` request for the opened copy. */
let stateUrl = ''

beforeAll(async () => {
  stack = await startStack()
  context = await openContext(stack, { locale: 'zh', theme: 'dark' })
  page = await context.newPage()
  await page.setViewportSize({ width: 1600, height: 1000 })
  await signUp(page, stack.consoleUrl, 'a12')
  await createWorkspace(page, 'shop')
  const demo = await demoOrgId(page)
  project = await copyDemoProject(page, stack.consoleUrl, demo, 'product-admin')
  page.on('response', (res) => {
    if (res.url().includes('/__part/state?project=')) stateUrl = res.url()
  })
  await openEditor(page, stack.consoleUrl, project)
}, 240_000)

afterAll(async () => {
  await stack?.stop()
})

/** Element with test id `id` in the editor document. */
function byTestId(id: string): Locator {
  return page.locator(`[data-testid="${id}"]`).first()
}

/** Opens a combobox and picks the first option whose text matches `option`. */
async function pick(combobox: Locator, option: RegExp): Promise<void> {
  await combobox.click()
  await page.locator('[role="option"]').filter({ hasText: option }).first().click()
  await page.waitForTimeout(400)
}

/** Shows the right-rail tab labelled `label`. */
async function railTab(label: RegExp): Promise<void> {
  await page.locator('[role="tab"]').filter({ hasText: label }).first().click()
  await page.waitForTimeout(400)
}

/**
 * The preview window's marker and the search field's text; both survive an edit that does not
 * reload.
 */
async function previewState(): Promise<{ readonly marker?: string; readonly typed?: string }> {
  return previewFrame(page).evaluate(() => {
    const input = document.querySelector('[data-node="filter-search"] input, input[type="search"]')
    return {
      marker: (window as unknown as { __a12?: string }).__a12,
      typed: (input as HTMLInputElement | null)?.value
    }
  })
}

/**
 * The served production `index.html` and every script and stylesheet the app loads, joined in load
 * order. The app is opened in a tab of the signed-in user, as a person opens it, so the document
 * and assets come with the same credentials the console uses.
 */
async function prodArtifact(prodUrl: string): Promise<string> {
  const app = await context.newPage()
  /** Bodies of the document and its scripts and stylesheets. */
  const bodies: Promise<string>[] = []
  app.on('response', (res) => {
    const url = res.url()
    if (url === prodUrl || /\.(js|css)(\?|$)/.test(url)) bodies.push(res.text().catch(() => ''))
  })
  // The Demo app keeps an order event stream open, so the network never goes idle: wait for the
  // page to render instead, by which time its route chunks have loaded.
  const doc = await app.goto(prodUrl, { waitUntil: 'load' })
  expect(doc?.status(), prodUrl).toBe(200)
  await app.waitForFunction(
    () => (document.querySelector('#root')?.textContent ?? '').trim().length > 0,
    undefined,
    { timeout: 20_000 }
  )
  const texts = await Promise.all(bodies)
  await app.close()
  expect(texts.length).toBeGreaterThan(1)
  return texts.join('\n')
}

/** Text of the app served at `url` once its root renders. */
async function appText(url: string): Promise<string> {
  const app = await context.newPage()
  const errors: string[] = []
  app.on('pageerror', (e) => errors.push(e.message))
  // An open event stream keeps the network busy; the root text below is the ready signal.
  await app.goto(url, { waitUntil: 'load' })
  await app.waitForFunction(
    () => (document.querySelector('#root')?.textContent ?? '').trim().length > 0,
    undefined,
    { timeout: 20_000 }
  )
  const text = await app.locator('#root').innerText()
  await app.close()
  expect(errors).toEqual([])
  return text
}

/** Href of the staged app link on the builds page. */
async function stagedUrl(): Promise<string> {
  await page.goto(`${stack.consoleUrl}${project}/builds`, { waitUntil: 'networkidle' })
  const href = await byTestId('builds-open-staged-link').getAttribute('href')
  expect(href).toContain('/envs/staging/')
  return `${stack.consoleUrl}${href ?? ''}`
}

describe('A12 program acceptance on the real stack', () => {
  it('edits the product admin in the editor with live, state-keeping preview updates', async () => {
    const problems = watchProblems(page)
    await pick(byTestId('page-switch'), /Product List|商品目录/)
    await page.locator('[data-outline-node="filter-search"]').first().waitFor({ timeout: 15_000 })
    const frame = previewFrame(page)
    await frame.locator('input[type="search"]').first().fill(TYPED)
    await frame.evaluate(() => {
      ;(window as unknown as { __a12: string }).__a12 = 'kept'
    })

    /**
     * Preview texts equal to the typed search before the badge shows it; product rows that only
     * contain it (brand "Aurora") load at their own pace and are not counted.
     */
    const typedBefore = await frame.getByText(TYPED, { exact: true }).count()

    // A dropped badge, its text bound to the search filter.
    const before = await page.locator('[data-outline-node]').count()
    await page
      .locator('[data-palette-part="shadcn:badge"]')
      .first()
      .dragTo(page.locator('[data-outline-node="products-filters-card-content"]').first())
    await expect
      .poll(() => page.locator('[data-outline-node]').count(), { timeout: 10_000 })
      .toBe(before + 1)
    await byTestId('prop-bind-text').click()
    const picker = byTestId('binding-picker')
    await picker.waitFor({ state: 'visible', timeout: 10_000 })
    await picker.locator('[data-binding="store:products-filter.search"]').first().click()
    await picker.waitFor({ state: 'hidden', timeout: 10_000 })
    await expect
      .poll(() => frame.getByText(TYPED, { exact: true }).count(), { timeout: 10_000 })
      .toBe(typedBefore + 1)
    expect(await previewState()).toEqual(KEPT)

    // An aria name and a hover style on the search field.
    await selectNode(page, 'filter-search')
    const a11y = byTestId('inspector-section-accessibility')
    await a11y.locator('[data-testid="aria-label-zh"]').fill('搜索商品')
    await a11y.locator('[data-testid="aria-label-en"]').fill('Search products')
    await a11y.locator('[data-testid="aria-label-en"]').press('Tab')
    await expect
      .poll(
        () =>
          frame.evaluate(
            () =>
              document
                .querySelector('[data-node="filter-search"] input, input[type="search"]')
                ?.getAttribute('aria-label') ?? ''
          ),
        { timeout: 10_000 }
      )
      .toMatch(/搜索商品|Search products/)
    const appearance = byTestId('inspector-section-appearance')
    await appearance.locator('[data-testid="state-tab-hover"]').click()
    await appearance.locator('[data-testid="state-style-opacity"]').click()
    await page.locator('[role="option"]').filter({ hasText: /50/ }).first().click()
    await page.waitForTimeout(800)
    expect(await previewState()).toEqual(KEPT)

    // An event chain step on the builtin "new product" button.
    await selectNode(page, 'btn-new-product-builtin')
    const chain = page.locator(
      '[data-testid="inspector-section-interactions"] [data-testid="chain-press"]'
    )
    const steps = await chain.locator('[data-testid="event-step"]').count()
    await chain.locator('[data-testid="step-add"]').first().click()
    await byTestId('step-palette').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="step-palette"] [data-step-type="clipboard"]').first().click()
    await expect
      .poll(() => chain.locator('[data-testid="event-step"]').count(), { timeout: 10_000 })
      .toBe(steps + 1)
    await page.waitForTimeout(800)
    expect(await previewState()).toEqual(KEPT)

    // The editor's own check of the copy reports no error.
    expect(stateUrl).toContain('/__part/state?project=')
    const checkUrl = stateUrl.replace('/__part/state?', '/__part/check?')
    const check = await page.evaluate(async (url) => {
      const res = await fetch(url)
      return (await res.json()) as unknown
    }, checkUrl)
    const findings = (
      Array.isArray(check) ? check : ((check as { findings?: unknown[] }).findings ?? [])
    ) as { level?: string }[]
    expect(findings.filter((f) => f.level === 'error')).toEqual([])

    // The relation tab names the store the search field reads and the effect its change runs.
    await selectNode(page, 'filter-search')
    await railTab(/^(关系图|Graph)$/)
    const graph = byTestId('editor-graph-inspector')
    await graph.waitFor({ state: 'visible', timeout: 10_000 })
    const relations = await graph.innerText()
    expect(relations).toContain('products-filter')
    expect(relations).toContain('product-actions')
    await railTab(/^(属性|Inspect)$/)
    await shot(page, 'a12-editor')
    expect(problems.pageErrors).toEqual([])
  }, 300_000)

  it('publishes, promotes a clean production artifact and rolls it back', async () => {
    expect(await publish(page)).toBe(200)
    const staged = await stagedUrl()
    expect(await appText(staged)).toBeTruthy()
    await byTestId('builds-promote-btn').click()
    await byTestId('confirm-action-submit').click()
    await page.waitForTimeout(1500)
    const prodUrl = `${stack.consoleUrl}/api${project}/envs/prod/`
    const v1 = await prodArtifact(prodUrl)
    for (const pattern of DEV_ONLY) expect(v1, String(pattern)).not.toMatch(pattern)

    // A second build with one more edit, promoted, then rolled back to the first.
    await openEditor(page, stack.consoleUrl, project)
    await pick(byTestId('page-switch'), /Product List|商品目录/)
    await selectNode(page, 'filter-search')
    const a11y = byTestId('inspector-section-accessibility')
    await a11y.locator('[data-testid="aria-label-zh"]').fill('查找商品')
    await a11y.locator('[data-testid="aria-label-en"]').fill('Find products')
    await a11y.locator('[data-testid="aria-label-en"]').press('Tab')
    await page.waitForTimeout(800)
    expect(await publish(page)).toBe(200)
    await stagedUrl()
    await byTestId('builds-promote-btn').click()
    await byTestId('confirm-action-submit').click()
    await page.waitForTimeout(1500)
    const v2 = await prodArtifact(prodUrl)
    expect(v2).not.toBe(v1)
    await byTestId('builds-rollback-btn').click()
    await byTestId('confirm-action-submit').click()
    await page.waitForTimeout(1500)
    expect(await prodArtifact(prodUrl)).toBe(v1)
    await shot(page, 'a12-builds')
  }, 300_000)

  it('switches the copy to TanStack Router in project settings and still routes its pages', async () => {
    await openEditor(page, stack.consoleUrl, project)
    await pick(byTestId('project-router-select'), /TanStack/)
    await expect
      .poll(() => byTestId('project-router-select').innerText(), { timeout: 10_000 })
      .toMatch(/TanStack/)
    expect(await publish(page)).toBe(200)
    const staged = await stagedUrl()
    const productsText = await appText(new URL('products', staged).href)
    expect(productsText).toMatch(/Products Catalog|商品/)
    await shot(page, 'a12-tanstack')
  }, 300_000)
})
