/**
 * Editor flows driven through the real Tianshu editor UI, for behaviour that so far only unit tests
 * covered: the save-as-fragment dialog, the add-page popover, the unit creator, the behaviour code
 * panel, the messages table, publish toasts, node deletion and the Data tab unit forms. Server
 * failures are injected by answering the editor's own requests from the test; every check reads
 * what the user sees or what the project state now holds.
 */
import type { BrowserContext, Locator, Page, Route } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createWorkspace,
  demoOrgId,
  openContext,
  shot,
  signUp,
  startStack,
  type IStack
} from './acceptance/harness.ts'
import { copyDemoProject, openEditor, selectNode } from './acceptance/flows.ts'

/** A unit as `/__part/state` lists it. */
type IStateUnit = {
  readonly kind: string
  readonly id: string
  readonly config?: Readonly<Record<string, unknown>>
}

/** The part of `/__part/state` these flows read. */
type IProjectState = {
  readonly pages: readonly { readonly id: string; readonly route?: string }[]
  readonly units: readonly IStateUnit[]
  /** Fragments the project owns. */
  readonly fragments: readonly { readonly id: string }[]
}

/** One opened editor tab and the state route it requested. */
type IEditor = {
  readonly page: Page
  readonly context: BrowserContext
  /** URL of the editor's own `/__part/state` request for the opened project. */
  readonly stateUrl: () => string
}

/** Row form kinds this file drives: the unit kind, the id to create and its entries key. */
type IFormKind = {
  readonly kind: string
  readonly label: RegExp
  readonly id: string
  readonly entries: string
  readonly rename: string
}

/** Wait budget of one observable change. */
const WAIT = { timeout: 10_000 } as const

/** Stack shared by the whole file. */
let stack: IStack
/** Path of the user's writable copy of the Demo Orders App. */
let copyPath = ''
/** Session storage of the fresh user. */
let storage: Awaited<ReturnType<BrowserContext['storageState']>>

beforeAll(async () => {
  stack = await startStack()
  const context = await openContext(stack, { locale: 'en', theme: 'dark' })
  const page = await context.newPage()
  await signUp(page, stack.consoleUrl, 'efl')
  await createWorkspace(page, 'shop')
  const demo = await demoOrgId(page)
  copyPath = await copyDemoProject(page, stack.consoleUrl, demo)
  storage = await context.storageState()
  await context.close()
}, 180_000)

afterAll(async () => {
  await stack?.stop()
})

/** Holder of the last state URL an editor tab requested, written by its response listener. */
class StateUrlTracker {
  /** Last `/__part/state?project=` URL seen; empty until the editor loads its state. */
  #url = ''

  /** Records `url` when it is the project state request. */
  see(url: string): void {
    if (url.includes('/__part/state?project=')) this.#url = url
  }

  /** The recorded URL. */
  get url(): string {
    return this.#url
  }
}

/** Opens the editor on the Demo copy in English. */
async function openCopy(): Promise<IEditor> {
  const context = await stack.browser.newContext({
    viewport: { width: 1600, height: 1000 },
    colorScheme: 'dark',
    storageState: storage
  })
  await context.addInitScript(() => localStorage.setItem('tianshu:locale', 'en'))
  const page = await context.newPage()
  /** State URL seen by this tab. */
  const tracker = new StateUrlTracker()
  page.on('response', (res) => tracker.see(res.url()))
  await openEditor(page, stack.consoleUrl, copyPath)
  return { page, context, stateUrl: () => tracker.url }
}

/** Element with test id `id` in the editor document. */
function byTestId(page: Page, id: string): Locator {
  return page.locator(`[data-testid="${id}"]`).first()
}

/** Shows the right-rail tab labelled `label`. */
async function railTab(page: Page, label: RegExp): Promise<void> {
  await page.locator('[role="tab"]').filter({ hasText: label }).first().click()
  await byTestId(page, 'editor-panel-transition').waitFor({ state: 'visible', ...WAIT })
}

/** Opens a combobox and picks the first option whose text matches `option`. */
async function pick(combobox: Locator, option: RegExp): Promise<void> {
  await combobox.click()
  await combobox.page().locator('[role="option"]').filter({ hasText: option }).first().click()
}

/** Reads the opened project's scanned state through the editor's own state route. */
async function projectState(editor: IEditor): Promise<IProjectState> {
  expect(editor.stateUrl()).not.toBe('')
  /** Answer fetched from the editor document, so it carries the editor session. */
  const answer = await editor.page.evaluate(async (url) => {
    const res = await fetch(url)
    return { status: res.status, body: (await res.json()) as unknown }
  }, editor.stateUrl())
  expect(answer.status).toBe(200)
  return answer.body as IProjectState
}

/** Config of unit `kind`:`id` in the project state, or undefined when the unit is absent. */
async function unitConfig(
  editor: IEditor,
  kind: string,
  id: string
): Promise<Readonly<Record<string, unknown>> | undefined> {
  /** Current project state. */
  const state = await projectState(editor)
  return state.units.find((u) => u.kind === kind && u.id === id)?.config
}

/** Source of unit `kind`:`id` as the editor's unit source route serves it. */
async function unitSource(editor: IEditor, kind: string, id: string): Promise<string> {
  /** Unit source route of the project the state route serves. */
  const url = new URL(editor.stateUrl().replace('/__part/state?', '/__part/unit-source?'))
  url.searchParams.set('kind', kind)
  url.searchParams.set('id', id)
  /** Route answer. */
  const answer = await editor.page.evaluate(async (href) => {
    const res = await fetch(href)
    return (await res.json()) as { readonly source?: string }
  }, url.href)
  return answer.source ?? ''
}

/**
 * Answers every `/__part/edit` request whose command is `command` with `status` and `body`; other
 * edit commands reach the server.
 */
async function failEdit(page: Page, command: string, status: number, body: unknown): Promise<void> {
  await page.route('**/__part/edit?**', (route) => answerEdit(route, command, status, body))
}

/** Fulfils `route` with the injected failure when it carries `command`, else lets it through. */
async function answerEdit(route: Route, command: string, status: number, body: unknown) {
  /** Edit command the editor sent. */
  const sent = (route.request().postDataJSON() as { readonly command?: string } | null)?.command
  if (sent !== command) return route.continue()
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body)
  })
}

/** Text of the current toast, or empty when none is shown. */
async function toastText(page: Page): Promise<string> {
  /** Toast element. */
  const toast = page.locator('[data-testid="editor-toast"]')
  return (await toast.count()) === 0 ? '' : toast.first().innerText()
}

/** Tone of the current toast, or empty when none is shown. */
async function toastTone(page: Page): Promise<string> {
  /** Toast element. */
  const toast = page.locator('[data-testid="editor-toast"]')
  return (await toast.count()) === 0 ? '' : ((await toast.first().getAttribute('data-tone')) ?? '')
}

/** Outline node ids of the open page. */
async function outlineIds(page: Page): Promise<string[]> {
  return page
    .locator('[data-outline-node]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-outline-node') ?? ''))
}

/** Node ids of page `pageId` in the project state, depth first. */
async function pageNodeIds(editor: IEditor, pageId: string): Promise<string[]> {
  /** Current project state. */
  const state = await projectState(editor)
  /** The page as scanned. */
  const pageMeta = state.pages.find((p) => p.id === pageId) as
    | (Record<string, unknown> & { readonly root?: unknown })
    | undefined
  /** Ids found. */
  const out: string[] = []
  collectNodeIds(pageMeta?.root, out)
  return out
}

/** Pushes the id of `node` and of every child node below it into `out`. */
function collectNodeIds(node: unknown, out: string[]): void {
  if (node === null || typeof node !== 'object') return
  /** Node as metadata. */
  const meta = node as { readonly id?: unknown; readonly children?: unknown }
  if (typeof meta.id === 'string') out.push(meta.id)
  if (Array.isArray(meta.children)) for (const child of meta.children) collectNodeIds(child, out)
}

/** Creates unit `kind` (picked by `label`) with id `id` through the Data tab unit creator. */
async function createUnit(editor: IEditor, label: RegExp, id: string): Promise<void> {
  const { page } = editor
  await pick(byTestId(page, 'create-unit-kind'), label)
  await byTestId(page, 'create-unit-id').fill(id)
  await byTestId(page, 'create-unit-submit').click()
}

/** Names of the row form rows, in order. */
async function rowNames(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid="unit-form"] [data-testid="unit-form-row-name"]')
    .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))
}

/** The row form kinds and the ids created for them. */
const FORM_KINDS: readonly IFormKind[] = [
  { kind: 'model', label: /^Model$/, id: 'ef-model', entries: 'fields', rename: 'efName' },
  { kind: 'context', label: /^Context$/, id: 'ef-context', entries: 'fields', rename: 'efName' },
  { kind: 'errors', label: /^Errors$/, id: 'ef-errors', entries: 'codes', rename: 'EF_CODE' },
  { kind: 'hook', label: /^Hook$/, id: 'ef-hook', entries: 'args', rename: 'efArg' },
  { kind: 'flow', label: /^Flow$/, id: 'ef-flow', entries: 'steps', rename: 'efStep' }
]

/**
 * Picks the second option of the row's choice select when the row has one (the first when only one
 * is offered); returns the picked option text, or empty when the row has no choice column.
 */
async function pickRowChoice(row: Locator): Promise<string> {
  /** Choice select of the row. */
  const choice = row.locator('[data-testid="unit-form-row-choice"]')
  if ((await choice.count()) === 0) return ''
  await choice.first().click()
  /** Options offered. */
  const options = row.page().locator('[role="option"]')
  await options.first().waitFor({ state: 'visible', ...WAIT })
  /** Option to pick. */
  const target = options.nth((await options.count()) > 1 ? 1 : 0)
  /** Its text. */
  const text = (await target.innerText()).trim()
  await target.click()
  return text
}

/** Types `text` into the row's text column when it has one; returns true when it did. */
async function fillRowText(row: Locator, text: string): Promise<boolean> {
  /** Text input of the row. */
  const input = row.locator('[data-testid="unit-form-row-text"]')
  if ((await input.count()) === 0) return false
  await input.first().fill(text)
  await input.first().press('Tab')
  return true
}

describe('editor flows through the real UI', () => {
  it('save as fragment: keeps the dialog on a refusal, says why, then saves and lists it', async () => {
    const editor = await openCopy()
    const { page } = editor
    await selectNode(page, 'show-paid')
    await byTestId(page, 'btn-node-wrap-fragment').click()
    const dialog = byTestId(page, 'fragment-save-dialog')
    await dialog.waitFor({ state: 'visible', ...WAIT })
    await byTestId(page, 'fragment-name-zh').fill('已付筛选')
    await byTestId(page, 'fragment-name-en').fill('Paid filter')
    // An id other than the English name's slug, so typing it is a real change that pins the id.
    await byTestId(page, 'fragment-id').fill('paid-only')

    // (a) A refusal with a reason keeps the dialog and the typed names, and shows the reason.
    await failEdit(page, 'wrap-fragment', 409, { code: 'EDIT_CONFLICT', error: 'id already used' })
    await byTestId(page, 'fragment-save-confirm').click()
    const alert = dialog.locator('[role="alert"]')
    await expect.poll(() => alert.count(), WAIT).toBe(1)
    expect(await alert.innerText()).toContain('id already used')
    expect(await dialog.isVisible()).toBe(true)
    expect(await byTestId(page, 'fragment-name-zh').inputValue()).toBe('已付筛选')
    expect(await byTestId(page, 'fragment-name-en').inputValue()).toBe('Paid filter')
    expect(await byTestId(page, 'fragment-id').inputValue()).toBe('paid-only')
    await shot(page, 'editor-flows-fragment-refused')
    // Editing a name clears the stale reason.
    await byTestId(page, 'fragment-name-en').fill('Paid filters')
    await expect.poll(() => alert.count(), WAIT).toBe(0)
    await page.unroute('**/__part/edit?**')

    // (b) A refusal without a reason still says the fragment was not saved.
    await failEdit(page, 'wrap-fragment', 200, { ok: false })
    await byTestId(page, 'fragment-save-confirm').click()
    await expect.poll(() => alert.count(), WAIT).toBe(1)
    expect(await alert.innerText()).toContain('The fragment was not saved.')
    expect(await dialog.isVisible()).toBe(true)
    expect(await byTestId(page, 'fragment-id').inputValue()).toBe('paid-only')
    await page.unroute('**/__part/edit?**')

    // (c) A real save closes the dialog and lists the fragment.
    await byTestId(page, 'fragment-save-confirm').click()
    await dialog.waitFor({ state: 'hidden', ...WAIT })
    await expect
      .poll(() => byTestId(page, 'editor-fragments-list').innerText(), WAIT)
      .toContain('Paid filters')
    await expect
      .poll(
        async () => (await projectState(editor)).fragments.some((f) => f.id === 'paid-only'),
        WAIT
      )
      .toBe(true)
    await editor.context.close()
  }, 180_000)

  it('add page: a taken id keeps the typed values with an error, a free id creates a page', async () => {
    const editor = await openCopy()
    const { page } = editor
    await byTestId(page, 'editor-add-page-btn').click()
    const idInput = byTestId(page, 'add-page-id-input')
    const routeInput = byTestId(page, 'add-page-route-input')
    await idInput.fill('orders')
    await routeInput.fill('/ef-dup')
    await byTestId(page, 'add-page-submit-btn').click()
    const error = byTestId(page, 'add-page-error')
    await error.waitFor({ state: 'visible', ...WAIT })
    expect(await error.innerText()).toContain('Page not created')
    expect(await idInput.inputValue()).toBe('orders')
    expect(await routeInput.inputValue()).toBe('/ef-dup')
    // Editing the id clears the error about the previous values.
    await idInput.fill('ef-page')
    await expect.poll(() => page.locator('[data-testid="add-page-error"]').count(), WAIT).toBe(0)
    await routeInput.fill('/ef-page')
    await byTestId(page, 'add-page-submit-btn').click()
    await page
      .locator('[data-outline-node="ef-page-root"]')
      .first()
      .waitFor({ state: 'visible', timeout: 15_000 })
    expect((await projectState(editor)).pages.map((p) => p.id)).toContain('ef-page')
    // The new page is switchable: away to the orders page and back.
    await pick(byTestId(page, 'page-switch'), /orders$|^Orders/i)
    await expect.poll(() => outlineIds(page), WAIT).toContain('reload')
    await pick(byTestId(page, 'page-switch'), /ef-page/)
    await expect.poll(() => outlineIds(page), WAIT).toContain('ef-page-root')
    await editor.context.close()
  }, 180_000)

  it('create unit: a bad id shows an error cleared on edit, a good id opens the unit', async () => {
    const editor = await openCopy()
    const { page } = editor
    await railTab(page, /^Data$/)
    await pick(byTestId(page, 'create-unit-kind'), /^Store$/)
    await byTestId(page, 'create-unit-id').fill('Bad Id')
    await byTestId(page, 'create-unit-submit').click()
    const error = page.locator('[data-testid="create-unit-error"]')
    await expect.poll(() => error.count(), WAIT).toBe(1)
    expect(await error.innerText()).toContain('Use lowercase letters, numbers, and hyphens')
    await byTestId(page, 'create-unit-id').fill('ef-store')
    await expect.poll(() => error.count(), WAIT).toBe(0)
    await byTestId(page, 'create-unit-submit').click()
    await expect
      .poll(() => byTestId(page, 'unit-id-select').innerText(), WAIT)
      .toContain('ef-store')
    expect(await unitConfig(editor, 'store', 'ef-store')).toBeDefined()
    await editor.context.close()
  }, 180_000)

  it('behaviour code: save shows a toast and persists, revert restores the saved code', async () => {
    const editor = await openCopy()
    const { page } = editor
    await selectNode(page, 'reload')
    await page
      .locator(
        '[data-testid="inspector-section-interactions"] [data-testid="event-step"][data-step-type="effect"] [data-testid="step-edit-code"]'
      )
      .first()
      .click()
    const panel = byTestId(page, 'behaviour-code')
    await panel.waitFor({ state: 'visible', ...WAIT })
    const code = byTestId(page, 'behaviour-code-editor')
    const original = await code.inputValue()
    expect(original).toContain('loadOrders')
    const saved = `${original}\n// editor-flows saved\n`
    await code.fill(saved)
    await byTestId(page, 'behaviour-code-save').click()
    await expect.poll(() => toastText(page), WAIT).toContain('Code saved:')
    expect(await toastTone(page)).toBe('ok')
    await expect
      .poll(() => unitSource(editor, 'effect', 'load-orders'), WAIT)
      .toContain('// editor-flows saved')
    // An unsaved edit is dropped by revert, which shows the saved code again.
    await code.fill(`${saved}// not kept\n`)
    await byTestId(page, 'behaviour-code-revert').click()
    await expect.poll(() => code.inputValue(), WAIT).toBe(saved)
    expect(await unitSource(editor, 'effect', 'load-orders')).not.toContain('// not kept')
    await editor.context.close()
  }, 180_000)

  it('messages table: a failed save keeps the typed text and says so, a real save persists', async () => {
    const editor = await openCopy()
    const { page } = editor
    await railTab(page, /^Data$/)
    await pick(byTestId(page, 'unit-kind-select'), /^Messages$/)
    await pick(byTestId(page, 'unit-id-select'), /common/i)
    const row = page.locator('[data-testid="messages-row"]').first()
    await row.waitFor({ state: 'visible', ...WAIT })
    const key = await row.evaluate((e) => (e.firstElementChild?.textContent ?? '').trim())
    const en = row.locator('[data-testid="messages-row-en"]')

    await failEdit(page, 'set-i18n-text', 500, { error: 'disk full' })
    await en.fill('EF typed text')
    await en.press('Tab')
    await expect.poll(() => toastText(page), WAIT).toContain('Text not saved:')
    expect(await toastText(page)).toContain('disk full')
    expect(await toastTone(page)).toBe('danger')
    expect(await en.inputValue()).toBe('EF typed text')
    await page.unroute('**/__part/edit?**')

    await en.fill('EF saved text')
    await en.press('Tab')
    await expect.poll(() => toastText(page), WAIT).toContain('Text saved:')
    await expect
      .poll(async () => {
        /** Messages unit config as scanned. */
        const config = (await unitConfig(editor, 'messages', 'common')) as
          | { readonly locales?: { readonly en?: Readonly<Record<string, string>> } }
          | undefined
        return config?.locales?.en?.[key]
      }, WAIT)
      .toBe('EF saved text')
    await editor.context.close()
  }, 180_000)

  it('publish: success and failure each show their own toast', async () => {
    const editor = await openCopy()
    const { page } = editor
    await byTestId(page, 'editor-publish-btn').click()
    await expect.poll(() => toastText(page), { timeout: 60_000 }).toContain('Staging build queued')
    expect(await toastTone(page)).toBe('ok')

    await page.route('**/api/publish', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'builder down' })
      })
    )
    await byTestId(page, 'editor-publish-btn').click()
    await expect.poll(() => toastText(page), WAIT).toContain('Publish failed (500): builder down')
    expect(await toastTone(page)).toBe('danger')
    // The toast is its own element, outside the top bar that shows the save state.
    expect(
      await byTestId(page, 'editor-topbar').locator('[data-testid="editor-toast"]').count()
    ).toBe(0)
    await shot(page, 'editor-flows-publish-failed')
    await page.unroute('**/api/publish')
    await editor.context.close()
  }, 180_000)

  it('delete node: removes it at once without a confirmation, and undo brings it back', async () => {
    const editor = await openCopy()
    const { page } = editor
    await selectNode(page, 'currency-toggle')
    await byTestId(page, 'btn-node-delete').click()
    await expect.poll(() => outlineIds(page), WAIT).not.toContain('currency-toggle')
    expect(await page.locator('[role="alertdialog"]').count()).toBe(0)
    await expect.poll(() => pageNodeIds(editor, 'orders'), WAIT).not.toContain('currency-toggle')
    await page
      .getByRole('button', { name: /^Undo$/ })
      .first()
      .click()
    await expect.poll(() => outlineIds(page), WAIT).toContain('currency-toggle')
    await expect.poll(() => pageNodeIds(editor, 'orders'), WAIT).toContain('currency-toggle')
    await editor.context.close()
  }, 180_000)

  it('unit row forms: change a field, add and remove a row, save, for every form kind', async () => {
    const editor = await openCopy()
    const { page } = editor
    await railTab(page, /^Data$/)
    for (const form of FORM_KINDS) {
      await createUnit(editor, form.label, form.id)
      await expect.poll(() => byTestId(page, 'unit-id-select').innerText(), WAIT).toContain(form.id)
      const rows = page.locator('[data-testid="unit-form"] [data-testid="unit-form-row"]')
      await byTestId(page, 'unit-form').waitFor({ state: 'visible', ...WAIT })
      const before = await rows.count()
      await byTestId(page, 'unit-form-add').click()
      await byTestId(page, 'unit-form-add').click()
      await expect.poll(() => rows.count(), WAIT).toBe(before + 2)
      const names = await rowNames(page)
      const removed = names[before + 1] ?? ''
      // Change fields of the first added row: its name, its choice and its text column.
      const added = rows.nth(before)
      const nameInput = added.locator('[data-testid="unit-form-row-name"]')
      await nameInput.fill(form.rename)
      await nameInput.press('Tab')
      await expect.poll(() => rowNames(page), WAIT).toContain(form.rename)
      const renamedRow = rows.nth((await rowNames(page)).indexOf(form.rename))
      await pickRowChoice(renamedRow)
      const typedText = form.kind === 'flow' ? '' : 'ef text'
      const wroteText = typedText !== '' && (await fillRowText(renamedRow, typedText))
      // Remove the second added row.
      await rows
        .nth((await rowNames(page)).indexOf(removed))
        .locator('[data-testid="unit-form-row-remove"]')
        .click()
      await expect.poll(() => rows.count(), WAIT).toBe(before + 1)
      await byTestId(page, 'unit-config-save').click()
      await expect
        .poll(async () => {
          /** Entries of the unit as scanned. */
          const entries = ((await unitConfig(editor, form.kind, form.id)) ?? {})[form.entries] as
            | Readonly<Record<string, unknown>>
            | undefined
          return Object.keys(entries ?? {})
        }, WAIT)
        .toContain(form.rename)
      /** Saved entries. */
      const saved = ((await unitConfig(editor, form.kind, form.id)) ?? {})[
        form.entries
      ] as Readonly<Record<string, unknown>>
      expect(Object.keys(saved)).not.toContain(removed)
      if (wroteText) expect(JSON.stringify(saved[form.rename])).toContain(typedText)
    }
    await editor.context.close()
  }, 300_000)

  it('store card and request form: typed actions and a typed request are saved', async () => {
    const editor = await openCopy()
    const { page } = editor
    await railTab(page, /^Data$/)
    const actions = page.locator('[data-testid="store-cart"] [data-testid="store-actions"]')
    await actions.fill('add: id, qty; clear:')
    await actions.press('Tab')
    await expect
      .poll(async () => ((await unitConfig(editor, 'store', 'cart')) ?? {}).actions, WAIT)
      .toEqual({ add: ['id', 'qty'], clear: [] })

    await byTestId(page, 'request-op').fill('findOne')
    await byTestId(page, 'request-path').fill('/orders/:id')
    await byTestId(page, 'request-params').fill('id')
    await byTestId(page, 'request-save').click()
    await expect
      .poll(async () => {
        /** Every resource unit's requests. */
        const units = (await projectState(editor)).units.filter((u) => u.kind === 'resource')
        return units.some((u) => Object.hasOwn((u.config?.requests ?? {}) as object, 'findOne'))
      }, WAIT)
      .toBe(true)
    await editor.context.close()
  }, 180_000)
})
