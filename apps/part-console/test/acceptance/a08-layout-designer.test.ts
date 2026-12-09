/**
 * Acceptance A08 — custom layout designer (Addendum 39): the user adds a custom layout, sets how
 * many regions it has, places and resizes them on a snapping grid where the other regions make
 * room, sets the gap, picks a kind per region (card, native, scale; draggable kinds may be marked
 * as not yet supported) and edits each region like any node. The saved layout is metadata only; the
 * generated app lays it out with CSS grid, and only a scale region adds the small splitter script
 * (drag, keyboard, remembered size). Scale settings are typed props of the region part, so an agent
 * reads them with `partom graph node` and changes them with `partom edit`. The UI contract (test
 * ids) is defined in Addendum 39. Reviewer-owned; do not edit.
 */
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import type { Locator, Page } from 'playwright'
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
import { copyDemoProject, openEditor, previewFrame, publish } from './flows.ts'

/** Stack shared by the whole file. */
let stack: IStack
/** Path of the user's writable copy of the Demo Orders App. */
let copyPath = ''
/** Session storage of the fresh user. */
let storage: Awaited<ReturnType<import('playwright').BrowserContext['storageState']>>
/** Staged app URL of the published copy, set by the generation test and reused after it. */
let stagedOrdersUrl = ''
/** Saved layout source and its project-relative path, set by the generation test. */
let savedLayout = { path: '', source: '' }
/** Node id given to the scale region, so agents can address it. */
const SIDE_ID = 'ops-side'

beforeAll(async () => {
  stack = await startStack()
  const context = await openContext(stack, { locale: 'zh', theme: 'dark' })
  const page = await context.newPage()
  await signUp(page, stack.consoleUrl, 'a08')
  await createWorkspace(page, 'shop')
  const demo = await demoOrgId(page)
  copyPath = await copyDemoProject(page, stack.consoleUrl, demo)
  storage = await context.storageState()
  await context.close()
}, 180_000)

afterAll(async () => {
  await stack?.stop()
})

/** A region's cell geometry as shown in the region inspector. */
type ICell = { x: number; y: number; w: number; h: number }

/** Labels of the three regions of the reference board, in creation order. */
const REGION_LABELS = [
  { zh: '主内容', en: 'Main' },
  { zh: '侧栏', en: 'Side' },
  { zh: '日志', en: 'Log' }
] as const

/** Opens the editor on the user's Demo copy in zh at the given viewport. */
async function openCopy(width = 1440, height = 900): Promise<Page> {
  const context = await stack.browser.newContext({
    viewport: { width, height },
    colorScheme: 'dark',
    storageState: storage
  })
  await context.addInitScript(() => localStorage.setItem('tianshu:locale', 'zh'))
  const page = await context.newPage()
  await openEditor(page, stack.consoleUrl, copyPath)
  return page
}

/** Opens the layout designer for a new custom layout named `zh` / `en`. */
async function newLayout(page: Page, zh: string, en: string): Promise<Locator> {
  await page.locator('[data-testid="editor-add-layout-btn"]').click()
  const designer = page.locator('[data-testid="layout-designer"]')
  await designer.waitFor({ state: 'visible', timeout: 10_000 })
  await designer.locator('[data-testid="layout-name-zh"]').fill(zh)
  await designer.locator('[data-testid="layout-name-en"]').fill(en)
  return designer
}

/** Sets the number of regions and waits until the board shows exactly that many. */
async function setRegionCount(designer: Locator, count: number): Promise<void> {
  const input = designer.locator('[data-testid="layout-region-count"]')
  await input.fill(String(count))
  await input.press('Tab')
  await expect
    .poll(() => designer.locator('[data-testid="layout-region"]').count(), { timeout: 10_000 })
    .toBe(count)
}

/** The board region at creation index `i`. */
function region(designer: Locator, i: number): Locator {
  return designer.locator('[data-testid="layout-region"]').nth(i)
}

/** Selects region `i` and reads its cell geometry from the region inspector. */
async function readCell(designer: Locator, i: number): Promise<ICell> {
  await region(designer, i).click({ position: { x: 12, y: 12 } })
  const inspector = designer.locator('[data-testid="layout-region-inspector"]')
  const cell: ICell = { x: 0, y: 0, w: 0, h: 0 }
  for (const k of ['x', 'y', 'w', 'h'] as const)
    cell[k] = Number(await inspector.locator(`[data-testid="region-${k}"]`).inputValue())
  return cell
}

/** Selects region `i` and types its cell geometry into the region inspector. */
async function writeCell(designer: Locator, i: number, cell: ICell): Promise<void> {
  await region(designer, i).click({ position: { x: 12, y: 12 } })
  const inspector = designer.locator('[data-testid="layout-region-inspector"]')
  for (const k of ['x', 'y', 'w', 'h'] as const) {
    const input = inspector.locator(`[data-testid="region-${k}"]`)
    await input.fill(String(cell[k]))
    await input.press('Tab')
  }
}

/** True when two cell rectangles share any cell. */
function overlaps(a: ICell, b: ICell): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/** Pairs of regions whose cells overlap, as `i/j` strings (empty when the board is valid). */
async function overlappingPairs(designer: Locator): Promise<string[]> {
  const count = await designer.locator('[data-testid="layout-region"]').count()
  const cells: ICell[] = []
  for (let i = 0; i < count; i += 1) cells.push(await readCell(designer, i))
  const pairs: string[] = []
  for (let i = 0; i < count; i += 1)
    for (let j = i + 1; j < count; j += 1)
      if (overlaps(cells[i] as ICell, cells[j] as ICell)) pairs.push(`${i}/${j}`)
  return pairs
}

/** Drags the handle `testId` inside region `i` to the page point (x, y) with real pointer moves. */
async function dragHandle(
  page: Page,
  designer: Locator,
  i: number,
  testId: string,
  x: number,
  y: number
): Promise<void> {
  await region(designer, i).hover()
  const box = await region(designer, i).locator(`[data-testid="${testId}"]`).boundingBox()
  if (box === null) throw new Error(`handle ${testId} of region ${i} is not visible`)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 12 })
  await page.mouse.up()
  await page.waitForTimeout(300)
}

/** Picks the option matching `name` from the combobox `testId` inside `scope`. */
async function choose(page: Page, scope: Locator, testId: string, name: RegExp): Promise<void> {
  await scope.locator(`[data-testid="${testId}"]`).click()
  await page.locator('[role="option"]').filter({ hasText: name }).first().click()
}

/** Builds the reference board: main card 8×4, side scale (x, min 200px) 4×4, log native 12×2. */
async function buildReferenceBoard(page: Page, designer: Locator): Promise<void> {
  await setRegionCount(designer, 3)
  await writeCell(designer, 0, { x: 0, y: 0, w: 8, h: 4 })
  await writeCell(designer, 1, { x: 8, y: 0, w: 4, h: 4 })
  await writeCell(designer, 2, { x: 0, y: 4, w: 12, h: 2 })
  const inspector = designer.locator('[data-testid="layout-region-inspector"]')
  const kinds = [/^卡片/, /^可伸缩/, /^原生/]
  for (let i = 0; i < 3; i += 1) {
    await region(designer, i).click({ position: { x: 12, y: 12 } })
    await choose(page, inspector, 'region-kind', kinds[i] as RegExp)
    const a11y = designer.locator('[data-testid="inspector-section-accessibility"]')
    await a11y.locator('[data-testid="aria-label-zh"]').fill(REGION_LABELS[i]?.zh ?? '')
    await a11y.locator('[data-testid="aria-label-en"]').fill(REGION_LABELS[i]?.en ?? '')
    await a11y.locator('[data-testid="aria-label-en"]').press('Tab')
  }
  // Main: primary region (receives the page content), rounded with a shadow, tagged by dataset.
  await region(designer, 0).click({ position: { x: 12, y: 12 } })
  await inspector.locator('[data-testid="region-primary"]').click()
  const appearance = designer.locator('[data-testid="inspector-section-appearance"]')
  await choose(page, appearance, 'style-radius', /\S/)
  await choose(page, appearance, 'style-shadow', /\S/)
  const advanced = designer.locator('[data-testid="inspector-section-advanced"]')
  await advanced.locator('[data-testid="dataset-key"]').fill('panel')
  await advanced.locator('[data-testid="dataset-value"]').fill('orders')
  await advanced.locator('[data-testid="dataset-add"]').click()
  // Side: a stable node id, scale along x with a minimum width.
  await region(designer, 1).click({ position: { x: 12, y: 12 } })
  await inspector.locator('[data-testid="region-id"]').fill(SIDE_ID)
  await inspector.locator('[data-testid="region-id"]').press('Tab')
  await inspector.locator('[data-testid="scale-axis-x"]').click()
  await inspector.locator('[data-testid="scale-min-width"]').fill('200')
  await inspector.locator('[data-testid="scale-min-width"]').press('Tab')
}

/** Graph node query result fields this file reads. */
type IGraphNode = {
  readonly props?: Readonly<Record<string, unknown>>
  readonly part?: unknown
}

/** Runs `partom graph node <SIDE_ID>` on a local project and returns the parsed result. */
function readGraphNode(cli: string, root: string): IGraphNode {
  const run = spawnSync('bun', [cli, 'graph', 'node', SIDE_ID, '--project', root], {
    encoding: 'utf8'
  })
  expect(run.status, `partom graph node ${SIDE_ID}:\n${run.stdout}${run.stderr}`).toBe(0)
  return JSON.parse(run.stdout) as IGraphNode
}

/** Bounding boxes of the three reference regions in a rendered app, by accessible name. */
async function regionBoxes(
  page: Page
): Promise<
  Record<'main' | 'side' | 'log', { x: number; y: number; width: number; height: number }>
> {
  const out: Record<string, { x: number; y: number; width: number; height: number }> = {}
  for (const [key, label] of [
    ['main', REGION_LABELS[0].zh],
    ['side', REGION_LABELS[1].zh],
    ['log', REGION_LABELS[2].zh]
  ] as const) {
    const box = await page.getByRole('region', { name: label, exact: true }).boundingBox()
    if (box === null) throw new Error(`region ${label} is not rendered`)
    out[key] = box
  }
  return out as Record<
    'main' | 'side' | 'log',
    { x: number; y: number; width: number; height: number }
  >
}

/** Opens the staged Orders page in a fresh zh context at the given width. */
async function openStaged(width: number): Promise<Page> {
  const context = await stack.browser.newContext({
    viewport: { width, height: 900 },
    colorScheme: 'dark',
    storageState: storage
  })
  await context.addInitScript(() => localStorage.setItem('tianshu:locale', 'zh'))
  const app = await context.newPage()
  await app.goto(stagedOrdersUrl, { waitUntil: 'networkidle' })
  await app
    .getByRole('region', { name: REGION_LABELS[0].zh, exact: true })
    .waitFor({ state: 'visible', timeout: 20_000 })
  return app
}

describe('A08 custom layout designer', () => {
  it('creates a layout with a chosen number of regions and keeps it after a reload', async () => {
    const page = await openCopy()
    const designer = await newLayout(page, '运营看板', 'Ops board')
    expect(await designer.locator('[data-testid="layout-columns"]').inputValue()).toBe('12')
    await setRegionCount(designer, 3)
    expect(await overlappingPairs(designer)).toEqual([])
    await setRegionCount(designer, 4)
    expect(await overlappingPairs(designer)).toEqual([])
    await setRegionCount(designer, 3)
    for (let i = 0; i < 3; i += 1) {
      const text = await region(designer, i).innerText()
      expect(HAN.test(text), `region ${i} placeholder "${text}"`).toBe(true)
    }
    const before = [
      await readCell(designer, 0),
      await readCell(designer, 1),
      await readCell(designer, 2)
    ]
    await designer.locator('[data-testid="layout-save"]').click()
    await shot(page, 'a08-new-layout')
    await page.reload({ waitUntil: 'networkidle' })
    await page
      .locator('[data-testid="editor-layouts-list"]')
      .getByText('运营看板', { exact: true })
      .click()
    const reopened = page.locator('[data-testid="layout-designer"]')
    await reopened.waitFor({ state: 'visible', timeout: 10_000 })
    await expect
      .poll(() => reopened.locator('[data-testid="layout-region"]').count(), { timeout: 10_000 })
      .toBe(3)
    const after = [
      await readCell(reopened, 0),
      await readCell(reopened, 1),
      await readCell(reopened, 2)
    ]
    expect(after).toEqual(before)
  }, 180_000)

  it('resizes and moves regions on a snapping grid while the other regions make room', async () => {
    const page = await openCopy()
    const designer = await newLayout(page, '拖放测试', 'Drag test')
    await setRegionCount(designer, 2)
    await writeCell(designer, 0, { x: 0, y: 0, w: 6, h: 2 })
    await writeCell(designer, 1, { x: 6, y: 0, w: 6, h: 2 })
    const board = await designer.locator('[data-testid="layout-board"]').boundingBox()
    if (board === null) throw new Error('layout board is not visible')

    // Stretch region 0 to the right edge: region 1 must move out of the way, never overlap.
    await dragHandle(page, designer, 0, 'region-resize-e', board.x + board.width - 2, board.y + 20)
    const wide = await readCell(designer, 0)
    expect(wide.w).toBe(12)
    const pushed = await readCell(designer, 1)
    expect(pushed.y).toBeGreaterThanOrEqual(wide.y + wide.h)
    expect(await overlappingPairs(designer)).toEqual([])

    // Release mid-column: the width snaps to whole columns and the pixels follow the cells.
    await dragHandle(
      page,
      designer,
      0,
      'region-resize-e',
      board.x + board.width * 0.37,
      board.y + 20
    )
    const snapped = await readCell(designer, 0)
    expect(Number.isInteger(snapped.w)).toBe(true)
    expect(snapped.w).toBeGreaterThanOrEqual(4)
    expect(snapped.w).toBeLessThanOrEqual(5)
    const gap = Number(await designer.locator('[data-testid="layout-gap"]').inputValue())
    const col = (board.width - 11 * gap) / 12
    const px = (await region(designer, 0).boundingBox())?.width ?? 0
    expect(Math.abs(px - (snapped.w * col + (snapped.w - 1) * gap))).toBeLessThanOrEqual(6)

    // Move region 1 into the top-left corner: region 0 makes room.
    await dragHandle(page, designer, 1, 'region-move', board.x + 24, board.y + 12)
    const moved = await readCell(designer, 1)
    expect(moved.x).toBe(0)
    expect(moved.y).toBe(0)
    expect(await overlappingPairs(designer)).toEqual([])
    await shot(page, 'a08-drag-resize')

    // The gap is typed as a number and snaps to the theme spacing scale.
    const gapInput = designer.locator('[data-testid="layout-gap"]')
    await gapInput.fill('13')
    await gapInput.press('Tab')
    const snappedGap = Number(await gapInput.inputValue())
    expect([12, 16]).toContain(snappedGap)
    await writeCell(designer, 0, { x: 0, y: 0, w: 6, h: 2 })
    await writeCell(designer, 1, { x: 6, y: 0, w: 6, h: 2 })
    const left = await region(designer, 0).boundingBox()
    const right = await region(designer, 1).boundingBox()
    if (left === null || right === null) throw new Error('regions are not visible')
    expect(Math.abs(right.x - (left.x + left.width) - snappedGap)).toBeLessThanOrEqual(1)
  }, 180_000)

  it('offers the region kinds and edits each region like any node', async () => {
    const page = await openCopy()
    const designer = await newLayout(page, '类型测试', 'Kinds test')
    await setRegionCount(designer, 1)
    await region(designer, 0).click({ position: { x: 12, y: 12 } })
    const inspector = designer.locator('[data-testid="layout-region-inspector"]')
    await inspector.locator('[data-testid="region-kind"]').click()
    const options = page.locator('[role="option"]')
    const texts = (await options.allInnerTexts()).map((t) => t.trim())
    expect(texts.length).toBe(5)
    for (const re of [/^卡片/, /^原生/, /^可伸缩/, /^可拖动/, /^拖动伸缩/])
      expect(
        texts.some((t) => re.test(t)),
        `kind ${re.source} in ${texts.join(' | ')}`
      ).toBe(true)
    for (let i = 0; i < 5; i += 1) {
      const disabled = (await options.nth(i).getAttribute('aria-disabled')) === 'true'
      if (i < 3) expect(disabled, `kind ${texts[i]} must be enabled`).toBe(false)
      else if (disabled) expect(texts[i]).toMatch(/待支持/)
    }
    await page.keyboard.press('Escape')
    // A region is edited through the same inspector sections as any node.
    for (const s of ['layout', 'interactions', 'appearance', 'accessibility', 'advanced'])
      expect(await designer.locator(`[data-testid="inspector-section-${s}"]`).count(), s).toBe(1)
    await designer
      .locator('[data-testid="inspector-section-interactions"] [data-testid="event-add"]')
      .click()
    expect((await options.allInnerTexts()).join(' ')).toMatch(/右键菜单/)
    await page.keyboard.press('Escape')
    await shot(page, 'a08-kinds')
  }, 120_000)

  it('saves metadata only, applies it to a page and generates a CSS grid layout', async () => {
    const page = await openCopy()
    const designer = await newLayout(page, '运营看板', 'Ops board')
    await buildReferenceBoard(page, designer)
    await designer.locator('[data-testid="layout-save"]').click()

    // The saved layout is metadata: cells and a spacing token, labels as messages, no literals.
    // The source shows once the saved layout file is loaded.
    await expect
      .poll(() => designer.locator('[data-testid="layout-code"]').innerText(), { timeout: 15_000 })
      .toMatch(/defineLayout/)
    const code = await designer.locator('[data-testid="layout-code"]').innerText()
    expect(code).toMatch(/\b(?:w|colSpan)["']?\s*:\s*8\b/)
    expect(code).toMatch(/\$t/)
    // The layout's own title is a unit title in zh/en; UI text inside it is messages.
    expect(code).toMatch(/title[\s\S]{0,60}zh[\s\S]{0,12}运营看板/)
    for (const literal of ['主内容', '侧栏', '日志']) expect(code).not.toContain(literal)
    expect(code).not.toMatch(/gap["']?\s*:\s*["']?\d+(px)?["']?\s*[,}\n]/)
    // Scale settings are plain props of the region's part; the layout holds no code.
    expect(code).toMatch(/axis["']?\s*:\s*["']x["']/)
    expect(code).toMatch(/minWidth["']?\s*:\s*["']?200(px)?["']?/)
    expect(code).not.toMatch(/=>|\bfunction\b/)
    const path = (await designer.locator('[data-testid="layout-code-path"]').innerText()).trim()
    expect(path).toMatch(/^layouts\/[a-z0-9-]+\.ts$/)
    savedLayout = { path, source: code }

    // Apply it to the Orders page: the page content moves into the primary region.
    await choose(page, designer, 'layout-apply-page', /^订单管理$/)
    const frame = previewFrame(page)
    await expect
      .poll(
        () =>
          frame
            .getByRole('region', { name: REGION_LABELS[0].zh, exact: true })
            .locator('[data-node="layout"]')
            .count(),
        { timeout: 10_000 }
      )
      .toBeGreaterThan(0)
    await shot(page, 'a08-applied')

    // Removing a region that holds page content asks first and keeps it on cancel.
    await region(designer, 0).click({ position: { x: 12, y: 12 } })
    await designer.locator('[data-testid="region-delete"]').click()
    const confirm = page.locator('[role="alertdialog"]')
    await confirm.waitFor({ state: 'visible', timeout: 10_000 })
    expect(HAN.test(await confirm.innerText())).toBe(true)
    await confirm.getByRole('button', { name: /取消/ }).click()
    expect(await designer.locator('[data-testid="layout-region"]').count()).toBe(3)

    expect(await publish(page)).toBe(200)
    await page.goto(`${stack.consoleUrl}${copyPath}/builds`, { waitUntil: 'networkidle' })
    const staged = await page
      .locator('[data-testid="builds-open-staged-link"]')
      .getAttribute('href')
    expect(staged).toContain('/envs/staging/')
    stagedOrdersUrl = `${stack.consoleUrl}${String(staged).replace(/\/?$/, '/')}orders`

    // Generated app: CSS grid places the regions; nothing positions them from script.
    const app = await openStaged(1280)
    const boxes = await regionBoxes(app)
    expect(Math.abs(boxes.main.y - boxes.side.y)).toBeLessThanOrEqual(1)
    expect(boxes.main.x + boxes.main.width).toBeLessThanOrEqual(boxes.side.x)
    expect(boxes.log.y).toBeGreaterThanOrEqual(boxes.main.y + boxes.main.height)
    expect(boxes.main.width).toBeGreaterThan(boxes.side.width)
    const facts = await app.evaluate(
      ([mainLabel, logLabel]) => {
        const main = document.querySelector<HTMLElement>(`[aria-label="${mainLabel}"]`)
        const log = document.querySelector<HTMLElement>(`[aria-label="${logLabel}"]`)
        const grid = main?.parentElement ?? null
        if (main === null || log === null || grid === null) return null
        const mainCss = getComputedStyle(main)
        return {
          gridDisplay: getComputedStyle(grid).display,
          // Only the scale splitter may set custom properties on the container; nothing else.
          gridStyle: Array.from(grid.style).filter((p) => !p.startsWith('--')),
          mainStyled: main.hasAttribute('style'),
          logStyled: log.hasAttribute('style'),
          positions: [mainCss.position, getComputedStyle(log).position],
          mainRadius: mainCss.borderTopLeftRadius,
          mainShadow: mainCss.boxShadow,
          mainPanel: main.dataset.panel ?? '',
          logTag: log.tagName
        }
      },
      [REGION_LABELS[0].zh, REGION_LABELS[2].zh] as const
    )
    if (facts === null) throw new Error('main or log region missing in the staged app')
    expect(facts.gridDisplay).toBe('grid')
    expect(facts.gridStyle, 'grid container inline style').toEqual([])
    expect(facts.mainStyled, 'card region inline style').toBe(false)
    expect(facts.logStyled, 'native region inline style').toBe(false)
    expect(facts.positions.filter((p) => p === 'absolute' || p === 'fixed')).toEqual([])
    expect(facts.mainRadius).not.toBe('0px')
    expect(facts.mainShadow).not.toBe('none')
    expect(facts.mainPanel).toBe('orders')
    expect(facts.logTag).toBe('SECTION')
    await shot(app, 'a08-staged-1280')

    // Narrow screens stack the regions in one column.
    const phone = await openStaged(390)
    const narrow = await regionBoxes(phone)
    expect(Math.abs(narrow.main.x - narrow.side.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(narrow.main.x - narrow.log.x)).toBeLessThanOrEqual(1)
    expect(narrow.side.y).toBeGreaterThanOrEqual(narrow.main.y + narrow.main.height)
    await shot(phone, 'a08-staged-390')
  }, 360_000)

  it('lets an agent read and change the scale settings through the graph and edit commands', () => {
    expect(savedLayout.path, 'generation test must save the layout first').not.toBe('')
    // The saved file, placed in a local copy of the Demo, as an agent gets it after a pull.
    const root = join(mkdtempSync(join(tmpdir(), 'a08-agent-')), 'demo')
    try {
      cpSync(join(REPO_ROOT, 'examples/orders-app'), root, { recursive: true })
      mkdirSync(join(root, dirname(savedLayout.path)), { recursive: true })
      writeFileSync(join(root, savedLayout.path), savedLayout.source)
      const cli = join(REPO_ROOT, 'packages/partom-cli/src/cli.ts')
      const node = readGraphNode(cli, root)
      expect(node.props, 'node query reports the region props').toMatchObject({ axis: 'x' })
      expect(String(node.props?.minWidth)).toMatch(/^200(px)?$/)
      const partSpec = JSON.stringify(node.part ?? {})
      expect(partSpec, 'node query reports the part').toMatch(/scale/i)
      expect(partSpec, 'part reports its typed axis prop').toMatch(/"axis"[\s\S]*"y"/)
      // Change the axis with the shared edit command, then read it back.
      const layout = basename(savedLayout.path, '.ts')
      const edit = spawnSync(
        'bun',
        [
          cli,
          'edit',
          'set-prop',
          JSON.stringify({ page: `layout:${layout}`, nodeId: SIDE_ID, name: 'axis', value: 'y' }),
          '--project',
          root
        ],
        { encoding: 'utf8' }
      )
      expect(edit.status, `${edit.stdout}${edit.stderr}`).toBe(0)
      expect(readGraphNode(cli, root).props).toMatchObject({ axis: 'y' })
    } finally {
      rmSync(dirname(root), { recursive: true, force: true })
    }
  }, 60_000)

  it('lets the user resize a scale region by pointer and keyboard, with a minimum and memory', async () => {
    expect(stagedOrdersUrl, 'generation test must publish first').not.toBe('')
    const app = await openStaged(1280)
    const separator = app.getByRole('separator', { name: /侧栏/ })
    await separator.waitFor({ state: 'visible', timeout: 10_000 })
    expect(await separator.getAttribute('aria-orientation')).toBe('vertical')
    const start = await regionBoxes(app)

    // Drag the edge 150px towards the main region: the side grows, the main region makes room.
    const handle = await separator.boundingBox()
    if (handle === null) throw new Error('separator has no box')
    const hx = handle.x + handle.width / 2
    const hy = handle.y + handle.height / 2
    await app.mouse.move(hx, hy)
    await app.mouse.down()
    await app.mouse.move(hx - 150, hy, { steps: 10 })
    await app.mouse.up()
    const grown = await regionBoxes(app)
    expect(grown.side.width).toBeGreaterThan(start.side.width + 100)
    expect(grown.main.width).toBeLessThan(start.main.width - 100)
    expect(grown.main.x + grown.main.width).toBeLessThanOrEqual(grown.side.x + 1)

    // Drag far the other way: the side stops at its minimum width.
    const again = await separator.boundingBox()
    if (again === null) throw new Error('separator has no box')
    await app.mouse.move(again.x + again.width / 2, hy)
    await app.mouse.down()
    await app.mouse.move(again.x + 2000, hy, { steps: 10 })
    await app.mouse.up()
    const min = await regionBoxes(app)
    expect(min.side.width).toBeGreaterThanOrEqual(199)
    expect(min.side.width).toBeLessThan(start.side.width)

    // Keyboard: the separator is focusable and arrow keys change the size.
    await separator.focus()
    const now = await separator.getAttribute('aria-valuenow')
    await app.keyboard.press('ArrowLeft')
    await app.keyboard.press('ArrowLeft')
    expect(await separator.getAttribute('aria-valuenow')).not.toBe(now)
    const keyed = await regionBoxes(app)
    expect(keyed.side.width).not.toBe(min.side.width)

    // The size is remembered across a reload.
    await app.reload({ waitUntil: 'networkidle' })
    await app
      .getByRole('region', { name: REGION_LABELS[1].zh, exact: true })
      .waitFor({ state: 'visible', timeout: 20_000 })
    const kept = await regionBoxes(app)
    expect(Math.abs(kept.side.width - keyed.side.width)).toBeLessThanOrEqual(2)
    await shot(app, 'a08-scale')
  }, 180_000)
})
