/**
 * Acceptance A10 — the proof phase (Addendum 45): a person builds three real pages of the Demo
 * Orders App copy in the editor by drag-and-drop and forms only (an order list with a filter,
 * pagination and a detail dialog; an order form generated from a model; a responsive dashboard with
 * stat cards and a chart), creating the units they need with the editor's unit creator. The pages
 * then behave in the preview, and the metadata the editor wrote equals hand-written metadata
 * (`fixtures/a10/`) once node ids and message keys are replaced by tree position and message text.
 * The test never writes the project: it only reads `/__part/state` for the diff. Reviewer-owned; do
 * not edit.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Frame, Locator, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createWorkspace,
  demoOrgId,
  HAN,
  openContext,
  shot,
  SHOT_DIR,
  signUp,
  startStack,
  type IStack
} from './harness.ts'
import { copyDemoProject, openEditor, previewFrame, selectNode } from './flows.ts'

/** Directory of the hand-written reference metadata. */
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'a10')

/** A unit the editor is expected to create: its kind, id and the source typed into the creator. */
type IUnitFixture = { readonly kind: string; readonly id: string; readonly source: string }

/** Message catalogs of the reference pages, by locale. */
type IMessageFixture = {
  readonly zh: Readonly<Record<string, string>>
  readonly en: Readonly<Record<string, string>>
}

/** A unit as `/__part/state` lists it. */
type IStateUnit = {
  readonly kind: string
  readonly id: string
  /** For a messages unit, `locales` holds the scanned catalogs by locale. */
  readonly config?: { readonly locales?: Partial<IMessageFixture> }
}

/** The part of `/__part/state` the diff reads. */
type IProjectState = {
  readonly pages: readonly Record<string, unknown>[]
  readonly units: readonly IStateUnit[]
}

/** Units in creation order. */
const UNITS = JSON.parse(readFileSync(join(FIXTURES, 'units.json'), 'utf8')) as IUnitFixture[]

/** Reference message catalogs. */
const MESSAGES = JSON.parse(
  readFileSync(join(FIXTURES, 'messages.json'), 'utf8')
) as IMessageFixture

/** Localized label of each unit kind the creator offers. */
const KIND_LABELS: Readonly<Record<string, RegExp>> = {
  store: /^(状态仓库|Store)$/,
  derive: /^(派生计算|Derive)$/,
  effect: /^(副作用|Effect)$/
}

/** Stack shared by the whole file. */
let stack: IStack
/** The one editor page every step of the file drives, in zh. */
let page: Page
/** URL of the editor's own `/__part/state` request for the opened project. */
let stateUrl = ''

beforeAll(async () => {
  stack = await startStack()
  const context = await openContext(stack, { locale: 'zh', theme: 'dark' })
  const setup = await context.newPage()
  await signUp(setup, stack.consoleUrl, 'a10')
  await createWorkspace(setup, 'shop')
  const demo = await demoOrgId(setup)
  const copyPath = await copyDemoProject(setup, stack.consoleUrl, demo)
  const storage = await context.storageState()
  await context.close()

  const editor = await stack.browser.newContext({
    viewport: { width: 1600, height: 1000 },
    colorScheme: 'dark',
    storageState: storage
  })
  await editor.addInitScript(() => localStorage.setItem('tianshu:locale', 'zh'))
  page = await editor.newPage()
  page.on('response', (res) => {
    if (res.url().includes('/__part/state?project=')) stateUrl = res.url()
  })
  await openEditor(page, stack.consoleUrl, copyPath)
}, 240_000)

afterAll(async () => {
  await stack?.stop()
})

/** Element with test id `id` in the editor document. */
function byTestId(id: string): Locator {
  return page.locator(`[data-testid="${id}"]`).first()
}

/** Shows the right-rail tab labelled `label` (the inspector, the data tab, ...). */
async function railTab(label: RegExp): Promise<void> {
  await page.locator('[role="tab"]').filter({ hasText: label }).first().click()
  await page.waitForTimeout(400)
}

/** Id of the currently selected node, read from the last canvas breadcrumb. */
async function selectedId(): Promise<string> {
  const crumbs = await byTestId('canvas-breadcrumbs').innerText()
  return (
    crumbs
      .split(/\s*[›>/]\s*/)
      .map((s) => s.trim())
      .filter(Boolean)
      .pop() ?? ''
  )
}

/** Drags the palette item of part `partId` onto the outline row of `parentId`; returns the new id. */
async function dropPart(partId: string, parentId: string): Promise<string> {
  const before = await page.locator('[data-outline-node]').count()
  await page
    .locator(`[data-palette-part="${partId}"]`)
    .first()
    .dragTo(page.locator(`[data-outline-node="${parentId}"]`).first())
  await expect
    .poll(() => page.locator('[data-outline-node]').count(), { timeout: 10_000 })
    .toBe(before + 1)
  return selectedId()
}

/** Opens a combobox and picks the first option whose text matches `option`. */
async function pick(combobox: Locator, option: RegExp): Promise<void> {
  await combobox.click()
  await page.locator('[role="option"]').filter({ hasText: option }).first().click()
  await page.waitForTimeout(400)
}

/** Types zh and en text into the bilingual text field of prop `name` and commits it on blur. */
async function setText(name: string, zh: string, en: string): Promise<void> {
  /** The zh input of the prop row. */
  const zhInput = page.locator(`#prop-input-${name}`).first()
  await zhInput.fill(zh)
  await zhInput.press('Tab')
  /** The en input in the same row. */
  const enInput = zhInput
    .locator('xpath=ancestor::*[.//*[@data-testid="text-i18n-en"]][1]')
    .locator('[data-testid="text-i18n-en"]')
    .first()
  await enInput.fill(en)
  await enInput.press('Tab')
  await page.waitForTimeout(600)
}

/** Picks option `value` (its value, or a pattern of its localized label) of the enum prop `name`. */
async function setOption(name: string, value: string | RegExp): Promise<void> {
  await pick(
    page.locator(`#prop-input-${name}`).first(),
    typeof value === 'string' ? new RegExp(`^${value}$`) : value
  )
}

/** Binds prop `name` of the selected node to the picker row `binding` (`derive:x.y`). */
async function bindProp(name: string, binding: string): Promise<void> {
  await byTestId(`prop-bind-${name}`).click()
  const picker = byTestId('binding-picker')
  await picker.waitFor({ state: 'visible', timeout: 10_000 })
  await picker.locator(`[data-binding="${binding}"]`).first().click()
  await picker.waitFor({ state: 'hidden', timeout: 10_000 })
  await page.waitForTimeout(600)
}

/**
 * Adds a `set` step to the selected node's `event` chain: store `storeTitle`, field `field`, and
 * the loose JSON `value` typed into the value field.
 */
async function addSetStep(
  event: string,
  storeTitle: RegExp,
  field: RegExp,
  value: string
): Promise<void> {
  const chain = page.locator(
    `[data-testid="inspector-section-interactions"] [data-testid="chain-${event}"]`
  )
  await chain.locator('[data-testid="step-add"]').first().click()
  await byTestId('step-palette').waitFor({ state: 'visible', timeout: 10_000 })
  await page.locator('[data-testid="step-palette"] [data-step-type="set"]').first().click()
  const step = chain.locator('[data-testid="event-step"][data-step-type="set"]').last()
  await pick(step.locator('[data-testid="step-arg-set-store"]').first(), storeTitle)
  await pick(step.locator('[data-testid="step-arg-set-select"]').first(), field)
  const input = step.locator('[data-testid="step-arg-value"]').first()
  await input.fill(value)
  await input.press('Tab')
  await page.waitForTimeout(600)
}

/** Creates a page through the add-page form and gives it a zh/en title and an on-mount effect. */
async function createPage(
  id: string,
  title: { readonly zh: string; readonly en: string },
  onMount?: RegExp
): Promise<string> {
  await byTestId('editor-add-page-btn').click()
  await byTestId('add-page-id-input').fill(id)
  await byTestId('add-page-route-input').fill(`/${id}`)
  await byTestId('add-page-submit-btn').click()
  const root = `${id}-root`
  await page
    .locator(`[data-outline-node="${root}"]`)
    .first()
    .waitFor({ state: 'visible', timeout: 15_000 })
  await byTestId('editor-page-settings-btn').click()
  const panel = byTestId('page-settings')
  await panel.waitFor({ state: 'visible', timeout: 10_000 })
  await panel.locator('[data-testid="page-title-zh"]').fill(title.zh)
  await panel.locator('[data-testid="page-title-en"]').fill(title.en)
  await panel.locator('[data-testid="page-title-en"]').press('Tab')
  if (onMount !== undefined) await pick(panel.locator('[data-testid="page-onmount"]'), onMount)
  await page.waitForTimeout(600)
  // Page settings is a rail tab of its own; the inspector tab shows node props again.
  await railTab(/^(属性|Inspect)$/)
  await selectNode(page, root)
  return root
}

/** Trimmed text of the first preview element rendered for node `id`. */
async function previewText(frame: Frame, id: string): Promise<string> {
  return ((await frame.locator(`[data-node="${id}"]`).first().textContent()) ?? '').trim()
}

/** Trimmed cell texts of the first column of the preview table `id`. */
async function firstColumn(frame: Frame, id: string): Promise<string[]> {
  return (await frame.locator(`[data-node="${id}"] tbody tr td:first-child`).allInnerTexts()).map(
    (t) => t.trim()
  )
}

/** Rounded top offsets of the preview nodes `ids` that are laid out. */
async function nodeTops(frame: Frame, ids: readonly string[]): Promise<number[]> {
  return frame.evaluate((nodeIds) => {
    const tops: number[] = []
    for (const id of nodeIds) {
      const marker = document.querySelector(`[data-node="${id}"]`)
      // A dev marker wrapper has `display: contents` and no box; its part's element has one.
      const laid =
        marker !== null && getComputedStyle(marker).display === 'contents'
          ? marker.firstElementChild
          : marker
      const box = laid?.getBoundingClientRect()
      if (box !== undefined && box.width > 0) tops.push(Math.round(box.top / 8))
    }
    return tops
  }, ids)
}

/** Number of nodes on each visual row, top to bottom, from their rounded top offsets. */
function rowCounts(tops: readonly number[]): number[] {
  const counts = new Map<number, number>()
  for (const top of [...tops].sort((a, b) => a - b)) counts.set(top, (counts.get(top) ?? 0) + 1)
  return [...counts.values()]
}

/** Switches the canvas to device width `width` (`1280`, `768` or `390`). */
async function deviceWidth(width: string): Promise<void> {
  await byTestId('bar-device-width-select').click()
  await page.getByRole('option', { name: new RegExp(width) }).click()
  await page.waitForTimeout(1_000)
}

/** Reads the opened project's scanned state, as the editor itself requests it. */
async function projectState(): Promise<IProjectState> {
  expect(stateUrl).not.toBe('')
  // Fetched from the editor document so the request carries the editor session like the
  // editor's own requests do.
  const answer = await page.evaluate(async (url) => {
    const res = await fetch(url)
    return { status: res.status, body: (await res.json()) as unknown }
  }, stateUrl)
  expect(answer.status).toBe(200)
  return answer.body as IProjectState
}

/**
 * Source of unit `kind`:`id` as the editor's unit source route serves it; the project state lists
 * units without their source.
 */
async function unitSource(kind: string, id: string): Promise<string | undefined> {
  /** Unit source route of the project the state route serves. */
  const url = new URL(stateUrl.replace('/__part/state?', '/__part/unit-source?'))
  url.searchParams.set('kind', kind)
  url.searchParams.set('id', id)
  const answer = await page.evaluate(async (href) => {
    const res = await fetch(href)
    return (await res.json()) as { readonly source?: string }
  }, url.href)
  return answer.source
}

/** Text of every message key: the project's catalogs, then the reference catalogs. */
function messageTexts(units: readonly IStateUnit[]): Map<string, { zh?: string; en?: string }> {
  const texts = new Map<string, { zh?: string; en?: string }>()
  for (const unit of units) {
    if (unit.kind !== 'messages') continue
    for (const locale of ['zh', 'en'] as const) {
      for (const [key, text] of Object.entries(unit.config?.locales?.[locale] ?? {})) {
        for (const name of unit.id === 'common'
          ? [key, `${unit.id}:${key}`]
          : [`${unit.id}:${key}`])
          texts.set(name, { ...texts.get(name), [locale]: text })
      }
    }
  }
  for (const locale of ['zh', 'en'] as const) {
    for (const [key, text] of Object.entries(MESSAGES[locale]))
      texts.set(key, { ...texts.get(key), [locale]: text })
  }
  return texts
}

/**
 * Normalizes page metadata for the diff: drops node ids, replaces a message reference by its zh and
 * en text, and orders object keys, recursively.
 */
function normalize(value: unknown, texts: Map<string, { zh?: string; en?: string }>): unknown {
  if (Array.isArray(value)) return value.map((item) => normalize(item, texts))
  if (value === null || typeof value !== 'object') return value
  const record = value as Record<string, unknown>
  const keys = Object.keys(record)
  if (keys.length === 1 && keys[0] === '$t' && typeof record.$t === 'string')
    return { $t: texts.get(record.$t) ?? { missing: record.$t } }
  const out: Record<string, unknown> = {}
  for (const key of keys.sort()) {
    if (key === 'id' && typeof record.part === 'string') continue
    out[key] = normalize(record[key], texts)
  }
  return out
}

/** The compared fields of a page: route, title, on-mount effect and tree. */
function pageShape(raw: Record<string, unknown>, texts: Map<string, { zh?: string; en?: string }>) {
  return normalize(
    { route: raw.route, title: raw.title, onMount: raw.onMount, root: raw.root },
    texts
  )
}

describe('A10 three reference pages built in the editor', () => {
  it('creates the units the pages need with the unit creator', async () => {
    await railTab(/^(数据|Data)$/)
    const form = byTestId('editor-create-unit-form')
    await form.waitFor({ state: 'visible', timeout: 10_000 })
    for (const unit of UNITS) {
      await pick(byTestId('create-unit-kind'), KIND_LABELS[unit.kind] as RegExp)
      await byTestId('create-unit-id').fill(unit.id)
      await byTestId('create-unit-source').fill(unit.source)
      await byTestId('create-unit-submit').click()
      await expect
        .poll(
          async () =>
            (await projectState()).units.some((u) => u.kind === unit.kind && u.id === unit.id),
          { timeout: 20_000 }
        )
        .toBe(true)
    }
    await railTab(/^(属性|Inspect)$/)
  }, 240_000)

  it('builds the order list with a filter, pagination and a detail dialog', async () => {
    const root = await createPage(
      'a10-orders',
      { zh: '订单列表', en: 'Order list' },
      /加载订单列表/
    )
    await dropPart('shadcn:heading', root)
    await setText('text', '订单列表', 'Order list')

    const filter = await dropPart('status-filter', root)
    await setText('label', '订单状态', 'Order status')
    await bindProp('value', 'store:filters.status')
    await addSetStep('change', /筛选条件/, /^status/, '{"$event":true}')
    await addSetStep('change', /订单分页/, /^page/, '0')

    const table = await dropPart('data-table', root)
    await bindProp('rows', 'derive:paged-orders.rows')
    await byTestId('columns-from-source').click()
    // The column editor's rows carry no test ids; their inputs are found by accessible name.
    const columns = byTestId('column-editor')
    const headers = columns.getByRole('textbox', { name: /^(表头|Header)$/ })
    await expect.poll(() => headers.count(), { timeout: 10_000 }).toBe(4)
    for (const [index, header] of ['订单号', '客户', '金额', '状态'].entries()) {
      await headers.nth(index).fill(header)
      await headers.nth(index).press('Tab')
      await page.waitForTimeout(600)
    }
    await columns.getByRole('button', { name: /^(\+ 列|\+ Column)$/ }).click()
    await expect.poll(() => headers.count(), { timeout: 10_000 }).toBe(5)
    const action = headers.nth(4).locator('xpath=ancestor::*[.//*[@role="combobox"]][1]')
    const field = action.getByRole('textbox', { name: /^(字段|Field)$/ })
    await field.fill('detail')
    await field.press('Tab')
    await headers.nth(4).fill('')
    await headers.nth(4).press('Tab')
    await pick(action.getByRole('combobox').first(), /^custom$/)
    await pick(action.getByRole('combobox').last(), /^(action-cell|行操作单元格)$/)
    const label = action.getByRole('textbox', { name: /^(按钮文字|Label)$/ })
    await label.fill('详情')
    await label.press('Tab')
    /** English text of the row action label. */
    const labelEn = action.getByRole('textbox', {
      name: /^(按钮文字（英文）|Button label \(English\))$/
    })
    await labelEn.fill('Detail')
    await labelEn.press('Tab')
    const actionName = action.getByRole('textbox', { name: /^(动作|Action)$/ })
    await actionName.fill('detail')
    await actionName.press('Tab')
    await page.waitForTimeout(600)
    await addSetStep('rowAction', /订单分页/, /^selectedId/, '{"$event":"id"}')

    const pager = await dropPart('shadcn:stack', root)
    await setOption('direction', 'row')
    await setOption('gap', '2')
    await setOption('align', 'center')
    const prev = await dropPart('shadcn:button', pager)
    await setText('label', '上一页', 'Previous')
    await bindProp('disabled', 'derive:paged-orders.isFirst')
    await addSetStep('press', /订单分页/, /^page/, '{"derive":"paged-orders","select":"prevPage"}')
    const pageLabel = await dropPart('shadcn:text', pager)
    await bindProp('text', 'derive:paged-orders.label')
    const next = await dropPart('shadcn:button', pager)
    await setText('label', '下一页', 'Next')
    await bindProp('disabled', 'derive:paged-orders.isLast')
    await addSetStep('press', /订单分页/, /^page/, '{"derive":"paged-orders","select":"nextPage"}')

    const dialog = await dropPart('shadcn:dialog', root)
    await bindProp('open', 'derive:selected-order.open')
    await addSetStep('openChange', /订单分页/, /^selectedId/, '""')
    const content = await dropPart('shadcn:dialog-content', dialog)
    await dropPart('shadcn:dialog-title', content)
    await setText('text', '订单详情', 'Order detail')
    for (const select of ['customer', 'amount', 'status']) {
      await dropPart('shadcn:text', content)
      await bindProp('text', `derive:selected-order.${select}`)
    }

    // The page works in the preview: two orders per page, filtering, and the detail dialog.
    const frame = previewFrame(page)
    await expect
      .poll(() => firstColumn(frame, table), { timeout: 20_000 })
      .toEqual(['A-1001', 'A-1002'])
    expect(await previewText(frame, pageLabel)).toBe('1 / 2')
    expect(await frame.locator(`[data-node="${prev}"]`).first().isDisabled()).toBe(true)
    await frame.locator(`[data-node="${next}"]`).first().click()
    await expect
      .poll(() => firstColumn(frame, table), { timeout: 10_000 })
      .toEqual(['A-1003', 'A-1004'])
    expect(await previewText(frame, pageLabel)).toBe('2 / 2')
    expect(await frame.locator(`[data-node="${next}"]`).first().isDisabled()).toBe(true)
    await frame.locator(`[data-node="${filter}"] select`).first().selectOption('new')
    await expect
      .poll(() => firstColumn(frame, table), { timeout: 10_000 })
      .toEqual(['A-1001', 'A-1004'])
    expect(await previewText(frame, pageLabel)).toBe('1 / 1')
    expect(
      (await frame.locator(`[data-node="${table}"] thead th`).allInnerTexts()).map((t) => t.trim())
    ).toEqual(['订单号', '客户', '金额', '状态', ''])
    await shot(page, 'a10-list')

    await frame.locator(`[data-node="${table}"] tbody tr`).first().getByRole('button').click()
    const shown = frame.locator('[role="dialog"]')
    await shown.waitFor({ state: 'visible', timeout: 10_000 })
    const text = await shown.innerText()
    expect(text).toContain('订单详情')
    for (const part of ['Lin', '120', 'new']) expect(text).toContain(part)
    await shot(page, 'a10-dialog')
    await frame.locator('body').press('Escape')
    await shown.waitFor({ state: 'hidden', timeout: 10_000 })
  }, 600_000)

  it('builds the order form whose submit validates and saves the draft', async () => {
    const root = await createPage('a10-order-form', { zh: '新建订单草稿', en: 'New order draft' })
    await dropPart('shadcn:heading', root)
    await setText('text', '新建订单草稿', 'New order draft')
    await selectNode(page, root)
    await pick(byTestId('form-model'), /order-draft|订单草稿/)
    await pick(byTestId('form-submit-effect'), /save-draft|保存订单草稿/)
    await byTestId('form-generate').click()
    await expect.poll(() => page.locator('[data-testid="form-skipped"]').count()).toBe(0)
    // Generation selects the new form once the server wrote it.
    await expect.poll(() => selectedId(), { timeout: 10_000 }).not.toBe(root)
    const formId = await selectedId()
    await expect
      .poll(() => page.locator(`[data-outline-node="${formId}"]`).count(), { timeout: 10_000 })
      .toBeGreaterThan(0)
    const saved = await dropPart('shadcn:text', root)
    await bindProp('text', 'store:draft-log.saved')

    // An empty submit shows the model's required errors in the page language.
    const frame = previewFrame(page)
    const form = frame.locator(`[data-node="${formId}"]`).first()
    await expect.poll(() => form.locator('input').count(), { timeout: 10_000 }).toBe(4)
    await form.locator('button').last().click()
    await expect
      .poll(() => form.locator('input[aria-invalid="true"]').count(), { timeout: 10_000 })
      .toBeGreaterThanOrEqual(2)
    const errors = (await form.locator('[id$="-error"], [role="alert"]').allInnerTexts())
      .map((t) => t.trim())
      .filter(Boolean)
    expect(errors.length).toBeGreaterThan(0)
    for (const error of errors) expect(error, error).toMatch(HAN)
    await shot(page, 'a10-form-errors')

    // A valid submit runs the effect, whose result shows on the page.
    const inputs = form.locator('input')
    await inputs.nth(0).fill('Lin Wei')
    await inputs.nth(1).fill('ORD-123')
    await inputs.nth(2).fill('120')
    await form.locator('button').last().click()
    await expect.poll(() => previewText(frame, saved), { timeout: 10_000 }).toBe('ORD-123')
    expect(await form.locator('input[aria-invalid="true"]').count()).toBe(0)
    await shot(page, 'a10-form-saved')
  }, 300_000)

  it('builds a dashboard of stat cards and a chart on a responsive grid', async () => {
    const root = await createPage(
      'a10-dashboard',
      { zh: '订单看板', en: 'Orders dashboard' },
      /加载订单列表/
    )
    await dropPart('shadcn:heading', root)
    await setText('text', '订单看板', 'Orders dashboard')
    const board = await dropPart('shadcn:stack', root)
    await setOption('gap', '4')
    const stats = await dropPart('stats-card', board)
    await setText('countLabel', '笔订单', 'orders')
    await bindProp('stats', 'derive:order-stats')
    const total = await dropPart('value-badge', board)
    await bindProp('value', 'derive:order-stats.total')
    const chart = await dropPart('chart-recharts:chart', board)
    await setOption('kind', /^(柱状图|Bar)$/)
    await bindProp('data', 'derive:orders-by-status')

    await selectNode(page, board)
    const layout = byTestId('inspector-section-layout')
    for (const [width, columns] of [
      ['1280', '3'],
      ['768', '2'],
      ['390', '1']
    ] as const) {
      await deviceWidth(width)
      await pick(
        layout.locator('[data-testid="layout-grid-columns"]').first(),
        new RegExp(`^${columns}`)
      )
    }

    const frame = previewFrame(page)
    for (const [width, counts] of [
      ['1280', [3]],
      ['768', [2, 1]],
      ['390', [1, 1, 1]]
    ] as const) {
      await deviceWidth(width)
      await expect
        .poll(async () => rowCounts(await nodeTops(previewFrame(page), [stats, total, chart])), {
          timeout: 10_000
        })
        .toEqual(counts)
      await shot(page, `a10-dashboard-${width}`)
    }
    await deviceWidth('1280')
    expect(await previewText(frame, stats)).toContain('4')
    expect(await frame.locator(`[data-node="${chart}"] svg`).count()).toBeGreaterThan(0)
  }, 300_000)

  it('wrote metadata equal to the hand-written pages and units', async () => {
    const state = await projectState()
    const texts = messageTexts(state.units)
    const outDir = join(SHOT_DIR, 'a10-diff')
    mkdirSync(outDir, { recursive: true })
    for (const id of ['a10-orders', 'a10-order-form', 'a10-dashboard']) {
      const expected = JSON.parse(readFileSync(join(FIXTURES, `${id}.json`), 'utf8')) as Record<
        string,
        unknown
      >
      const written = state.pages.find((p) => p.id === id)
      expect(written, id).toBeDefined()
      const actual = pageShape(written as Record<string, unknown>, texts)
      writeFileSync(join(outDir, `${id}.json`), `${JSON.stringify(actual, null, 2)}\n`)
      expect(actual, id).toEqual(pageShape(expected, texts))
    }
    for (const unit of UNITS) {
      /** Source the unit creator wrote. */
      const written = await unitSource(unit.kind, unit.id)
      expect(written?.trim(), `${unit.kind}:${unit.id}`).toBe(unit.source.trim())
    }
  }, 60_000)
})
