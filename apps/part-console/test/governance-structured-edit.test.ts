/**
 * The Material Center's structured tables are editable: theme token values, message texts and error
 * messages are inputs. Typing updates the table at once; the service then rewrites that one text in
 * the draft source (`governance.inspectSource` with an `edit`), so the source tab follows. An
 * answer that arrives after a newer edit of the same cell is dropped, and an answer computed on a
 * source that another answer has since replaced is asked again on the current source.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runGovEditStructuredText } from '../metadata/effects/gov-edit-structured-text.ts'
import { localizeCatalogError } from '../metadata/helpers/error-messages.ts'
import { govTextPath } from '../metadata/helpers/gov-text-edit.ts'

/** One page node, as far as these checks read it. */
type INode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly on?: Readonly<
    Record<string, { readonly steps: readonly Readonly<Record<string, unknown>>[] }>
  >
  readonly children?: readonly INode[]
}

/** Depth-first search for the node with `id` below `node`. */
function findNode(node: INode, id: string): INode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    /** Match inside this child. */
    const hit = findNode(child, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

/** Root node of the governance page. */
function governancePage(): INode {
  return (
    JSON.parse(
      readFileSync(
        join(import.meta.dirname, '..', 'metadata', 'fragments', 'governance-body.json'),
        'utf8'
      )
    ) as { readonly root: INode }
  ).root
}

/** In-memory store with the `get`/`setField` surface effects use. */
class FakeStore {
  /** Current fields. */
  #state: Record<string, unknown>

  /** Starts with `state`. */
  constructor(state: Record<string, unknown>) {
    this.#state = { ...state }
  }

  /** Current fields. */
  get(): Record<string, unknown> {
    return this.#state
  }

  /** Replaces one field. */
  setField(key: string, value: unknown): void {
    this.#state = { ...this.#state, [key]: value }
  }
}

/** A posted command and the hook that answers it. */
type IPending = {
  readonly payload: Readonly<Record<string, unknown>>
  readonly answer: (value: unknown) => void
}

/** Catalog whose answers the test releases one by one. */
class ManualCatalog {
  /** Commands waiting for their answer, in post order. */
  readonly pending: IPending[] = []

  /** Records one command; it resolves when the test answers it. */
  mutate(call: {
    readonly path: string
    readonly payload: Readonly<Record<string, unknown>>
  }): Promise<unknown> {
    return new Promise((resolve) => {
      this.pending.push({ payload: call.payload, answer: resolve })
    })
  }
}

/** Messages metadata with one key. */
const META = {
  kind: 'messages',
  locales: { zh: { title: '标题' }, en: { title: 'Title' } }
}

/** Service answer for an English title. */
function answerFor(title: string): Readonly<Record<string, unknown>> {
  return {
    valid: true,
    source: `en:${title}`,
    metadata: { ...META, locales: { ...META.locales, en: { title } } }
  }
}

/** Session and dialog stores for one edit. */
function stores(): { readonly session: FakeStore; readonly ui: FakeStore } {
  return {
    session: new FakeStore({ activeTenant: 'acme', locale: 'zh' }),
    ui: new FakeStore({ govDraftSpec: 'en:Title', govDraftMeta: META })
  }
}

/** Waits until pending promise callbacks have run. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('structured table cells', () => {
  it('are inputs that run the structured edit with their table', () => {
    /** Governance page. */
    const page = governancePage()
    for (const [cell, table] of [
      ['gov-structured-theme-table-c-dark', 'theme'],
      ['gov-structured-theme-table-c-light', 'theme'],
      ['gov-structured-messages-table-c-zh', 'messages'],
      ['gov-structured-messages-table-c-en', 'messages'],
      ['gov-structured-errors-table-c-message', 'errors']
    ] as const) {
      /** The input inside the cell. */
      const input = findNode(page, cell)?.children?.find((c) => c.part === 'shadcn:cell-input')
      expect(input, cell).toBeDefined()
      expect(input?.props).toMatchObject({ rowKey: { $item: 'id' } })
      expect(input?.on?.change?.steps[0]).toEqual({
        effect: 'gov-edit-structured-text',
        args: { table, change: { $event: true } }
      })
    }
  })
})

describe('contract fields', () => {
  it('edit a text field in place and show lists and objects as a summary', () => {
    /** Contract value cell. */
    const cell = findNode(governancePage(), 'gov-structured-contract-table-c-value')
    /** Input shown for a text field. */
    const input = cell?.children?.find((c) => c.part === 'shadcn:cell-input')
    expect(input?.when).toEqual({ $item: 'isText' })
    expect(input?.on?.change?.steps[0]).toEqual({
      effect: 'gov-edit-structured-text',
      args: { table: 'contract', change: { $event: true } }
    })
    /** Summary text shown for other fields. */
    const summary = cell?.children?.find((c) => c.part === 'shadcn:text')
    expect(summary?.when).toEqual({ $item: 'isSummary' })
    expect(govTextPath('contract', 'run', 'value')).toEqual(['run'])
  })
})

describe('structured edit', () => {
  it('shows the typed text at once, then takes the rewritten source and metadata', async () => {
    /** Stores. */
    const s = stores()
    /** Catalog. */
    const catalog = new ManualCatalog()
    /** Running edit. */
    const run = runGovEditStructuredText({
      detail: { table: 'messages', change: { rowKey: 'title', column: 'en', value: 'Shop' } },
      stores: s,
      resources: { catalog }
    })
    expect(s.ui.get().govDraftMeta).toMatchObject({ locales: { en: { title: 'Shop' } } })
    expect(catalog.pending[0]?.payload).toEqual({
      source: 'en:Title',
      edit: { path: ['locales', 'en', 'title'], value: 'Shop' }
    })
    catalog.pending[0]!.answer(answerFor('Shop'))
    await run
    expect(s.ui.get().govDraftSpec).toBe('en:Shop')
    expect(s.ui.get().govDraftMetaError).toBe('')
  })

  it('maps theme and error cells to their config paths', async () => {
    /** Stores. */
    const s = stores()
    /** Catalog. */
    const catalog = new ManualCatalog()
    void runGovEditStructuredText({
      detail: { table: 'theme', change: { rowKey: '--bg', column: 'light', value: '#fff' } },
      stores: s,
      resources: { catalog }
    })
    void runGovEditStructuredText({
      detail: {
        table: 'errors',
        change: { rowKey: 'NOT_FOUND', column: 'message', value: 'gone' }
      },
      stores: s,
      resources: { catalog }
    })
    expect(catalog.pending.map((p) => p.payload.edit)).toEqual([
      { path: ['tokens', 'light', '--bg'], value: '#fff' },
      { path: ['codes', 'NOT_FOUND'], value: 'gone' }
    ])
  })

  it('asks again on the current source when another cell changed it meanwhile', async () => {
    /** Stores. */
    const s = stores()
    /** Catalog. */
    const catalog = new ManualCatalog()
    /** English edit, then a Chinese edit before any answer. */
    const en = runGovEditStructuredText({
      detail: { table: 'messages', change: { rowKey: 'title', column: 'en', value: 'Shop' } },
      stores: s,
      resources: { catalog }
    })
    const zh = runGovEditStructuredText({
      detail: { table: 'messages', change: { rowKey: 'title', column: 'zh', value: '店铺' } },
      stores: s,
      resources: { catalog }
    })
    catalog.pending[0]!.answer(answerFor('Shop'))
    await en
    // The Chinese answer was computed on the old source: it is asked again on the new one.
    catalog.pending[1]!.answer({ valid: true, source: 'zh-only', metadata: META })
    await settle()
    expect(catalog.pending[2]?.payload).toEqual({
      source: 'en:Shop',
      edit: { path: ['locales', 'zh', 'title'], value: '店铺' }
    })
    catalog.pending[2]!.answer({ valid: true, source: 'both', metadata: META })
    await zh
    expect(s.ui.get().govDraftSpec).toBe('both')
  })

  it('drops an answer for an older keystroke of the same cell', async () => {
    /** Stores. */
    const s = stores()
    /** Catalog. */
    const catalog = new ManualCatalog()
    /** Edit whose answer comes last. */
    const late = runGovEditStructuredText({
      detail: { table: 'messages', change: { rowKey: 'title', column: 'en', value: 'Sho' } },
      stores: s,
      resources: { catalog }
    })
    /** Newer edit of the same cell. */
    const latest = runGovEditStructuredText({
      detail: { table: 'messages', change: { rowKey: 'title', column: 'en', value: 'Shop' } },
      stores: s,
      resources: { catalog }
    })
    // Even the older answer arriving first must not show the shorter text.
    catalog.pending[0]!.answer(answerFor('Sho'))
    await late
    expect(s.ui.get().govDraftSpec).toBe('en:Title')
    expect(s.ui.get().govDraftMeta).toMatchObject({ locales: { en: { title: 'Shop' } } })
    catalog.pending[1]!.answer(answerFor('Shop'))
    await latest
    expect(s.ui.get().govDraftSpec).toBe('en:Shop')
    expect(catalog.pending).toHaveLength(2)
  })

  it('shows a refused edit as the structured error and keeps the source', async () => {
    /** Stores. */
    const s = stores()
    /** Catalog. */
    const catalog = new ManualCatalog()
    /** Running edit. */
    const run = runGovEditStructuredText({
      detail: { table: 'messages', change: { rowKey: 'gone', column: 'en', value: 'x' } },
      stores: s,
      resources: { catalog }
    })
    catalog.pending[0]!.answer({
      ok: false,
      error: { code: 'COMMAND_INPUT_INVALID', message: 'config path "locales.en.gone" not found' }
    })
    await run
    expect(s.ui.get().govDraftSpec).toBe('en:Title')
    // The console's own text for the code, never the service's fallback wording.
    expect(s.ui.get().govDraftMetaError).toBe(
      localizeCatalogError({ ok: false, error: { code: 'COMMAND_INPUT_INVALID' } }, 'zh')
    )
    expect(String(s.ui.get().govDraftMetaError)).not.toContain('locales.en.gone')
  })
})

describe('refused save', () => {
  it('shows its reason on the structured tab, where the save button also is', () => {
    /** Structured tab body. */
    const structured = findNode(governancePage(), 'gov-structured-theme-wrap')
    /** Node of the structured tab that shows the save refusal. */
    const shown = structured?.children?.find(
      (c) =>
        JSON.stringify((c as { readonly bind?: unknown }).bind ?? {}).includes(
          '"select":"dialogSlugError"'
        ) || JSON.stringify(c.when ?? {}).includes('"select":"dialogSlugError"')
    )
    expect(shown?.id).toBeDefined()
  })
})
