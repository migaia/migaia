/**
 * The structured tab of the Material Center editor shows the draft's own content, read from its
 * source by the service (`governance.inspectSource`), never fixed sample rows:
 *
 * - Theme: one row per token with its dark and light value, and a live preview of each theme;
 * - Messages: one row per key with its Chinese and English text;
 * - Errors: one row per code with its message;
 * - Other kinds (store, effect, resource …): their contract fields;
 * - The draft is read when the editor opens and when the structured tab is chosen again.
 */
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runGovInspectDraft } from '../metadata/effects/gov-inspect-draft.ts'
import { buildGovStructuredModel } from '../metadata/helpers/gov-structured.ts'
import { readComposed } from './composed-metadata.ts'

/** One page node, as far as these checks read it. */
type INode = {
  readonly id?: string
  readonly part?: string
  readonly when?: unknown
  readonly bind?: Readonly<Record<string, unknown>>
  readonly template?: { readonly rows?: unknown }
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
      readComposed(join(import.meta.dirname, '..', 'metadata', 'fragments', 'governance-body.json'))
    ) as { readonly root: INode }
  ).root
}

/** Effect names a node runs on `event`, in order. */
function effectsOn(node: INode | undefined, event: string): readonly unknown[] {
  return (node?.on?.[event]?.steps ?? []).filter((step) => 'effect' in step).map((s) => s.effect)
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

describe('structured model from extracted metadata', () => {
  it('lists theme tokens per theme and previews each theme with its own colours', () => {
    /** Model of a theme. */
    const model = buildGovStructuredModel(
      {
        kind: 'theme',
        default: 'dark',
        tokens: {
          dark: { '--bg': '#000', '--text': '#fff', '--accent': 'gold' },
          light: { '--bg': '#fff', '--text': '#111' }
        }
      },
      'theme'
    )
    expect(model.isThemeKind).toBe(true)
    expect(model.themeRows).toEqual([
      { id: '--bg', token: '--bg', dark: '#000', light: '#fff' },
      { id: '--text', token: '--text', dark: '#fff', light: '#111' },
      { id: '--accent', token: '--accent', dark: 'gold', light: '' }
    ])
    expect(model.themePreview).toEqual([
      { name: 'dark', tokens: { '--bg': '#000', '--text': '#fff', '--accent': 'gold' } },
      { name: 'light', tokens: { '--bg': '#fff', '--text': '#111' } }
    ])
  })

  it('lists messages per key, errors per code and other kinds as contract fields', () => {
    expect(
      buildGovStructuredModel(
        {
          kind: 'messages',
          locales: { zh: { title: '标题' }, en: { title: 'Title', extra: 'X' } }
        },
        'messages'
      ).messageRows
    ).toEqual([
      { id: 'title', key: 'title', zh: '标题', en: 'Title' },
      { id: 'extra', key: 'extra', zh: '', en: 'X' }
    ])
    expect(
      buildGovStructuredModel(
        { kind: 'errors', source: 'orders', codes: { NOT_FOUND: 'Order not found' } },
        'errors'
      ).errorRows
    ).toEqual([{ id: 'NOT_FOUND', code: 'NOT_FOUND', message: 'Order not found' }])
    /** Effect contract. */
    const effect = buildGovStructuredModel(
      { kind: 'effect', run: 'runSave', reads: ['ui'], writes: ['ui', 'catalog'], resources: [] },
      'effect'
    )
    expect(effect.isContractKind).toBe(true)
    expect(effect.contractRows).toEqual([
      {
        id: 'run',
        field: 'run',
        label: '执行函数',
        value: 'runSave',
        isText: true,
        isList: false,
        isFlag: false,
        flag: false,
        isSummary: false
      },
      {
        id: 'reads',
        field: 'reads',
        label: '读取的数据',
        value: 'ui',
        isText: false,
        isList: false,
        isFlag: false,
        flag: false,
        isSummary: true
      },
      {
        id: 'writes',
        field: 'writes',
        label: '写入的数据',
        value: 'ui, catalog',
        isText: false,
        isList: false,
        isFlag: false,
        flag: false,
        isSummary: true
      },
      {
        id: 'resources',
        field: 'resources',
        label: '用到的数据源',
        value: '—',
        isText: false,
        isList: false,
        isFlag: false,
        flag: false,
        isSummary: true
      }
    ])
  })

  it('shows nothing invented before the draft is read', () => {
    /** Model with no metadata yet. */
    const model = buildGovStructuredModel({}, 'theme')
    expect(model.isThemeKind).toBe(true)
    expect(model.themeRows).toEqual([])
    expect(model.themePreview).toEqual([])
  })
})

describe('draft inspection', () => {
  it('reads the draft source through the service and keeps its metadata', async () => {
    /** Session. */
    const session = new FakeStore({ locale: 'en', activeTenant: 'acme' })
    /** Editor state. */
    const ui = new FakeStore({ govDraftSpec: 'export default defineTheme({})' })
    /** Posted commands. */
    const calls: { path: string; payload: Readonly<Record<string, unknown>> }[] = []
    await runGovInspectDraft({
      stores: { session, ui },
      resources: {
        catalog: {
          mutate: async (call) => {
            calls.push(call)
            return { valid: true, kind: 'theme', metadata: { kind: 'theme', tokens: {} } }
          }
        }
      }
    })
    expect(calls).toEqual([
      {
        path: '/api/t/acme/cmd/governance.inspectSource',
        payload: { source: 'export default defineTheme({})' }
      }
    ])
    expect(ui.get().govDraftMeta).toEqual({ kind: 'theme', tokens: {} })
    expect(ui.get().govDraftMetaError).toBe('')
  })

  it('keeps no metadata and shows the parse error for unreadable source', async () => {
    /** Session. */
    const session = new FakeStore({ locale: 'en', activeTenant: 'acme' })
    /** Editor state with stale metadata. */
    const ui = new FakeStore({ govDraftSpec: 'nonsense', govDraftMeta: { kind: 'theme' } })
    await runGovInspectDraft({
      stores: { session, ui },
      resources: {
        catalog: { mutate: async () => ({ valid: false, error: 'no defineXXX call found' }) }
      }
    })
    expect(ui.get().govDraftMeta).toEqual({})
    expect(ui.get().govDraftMetaError).toBe('no defineXXX call found')
  })
})

describe('structured tab layout', () => {
  it('reads the draft on open and when the structured tab is chosen', () => {
    /** Governance page. */
    const page = governancePage()
    for (const id of ['governance-create-btn', 'governance-edit-btn']) {
      expect(effectsOn(findNode(page, id), 'press')).toContain('gov-inspect-draft')
    }
    expect(effectsOn(findNode(page, 'gov-detail-tab-picker'), 'change')).toContain(
      'gov-inspect-draft'
    )
  })

  it('has a table for messages, errors and contracts and a live theme preview bound to the model', () => {
    /** Governance page. */
    const page = governancePage()
    for (const [table, rows] of [
      ['gov-structured-messages-table-body', 'messageRows'],
      ['gov-structured-errors-table-body', 'errorRows'],
      ['gov-structured-contract-table-body', 'contractRows']
    ] as const) {
      expect(findNode(page, table)?.template?.rows).toEqual({
        derive: 'governance-editor-view',
        select: rows
      })
    }
    /** Live preview node. */
    const preview = findNode(page, 'gov-structured-live-preview')
    expect(preview?.part).toBe('console-theme-preview')
    expect(preview?.bind?.themes).toEqual({
      derive: 'governance-editor-view',
      select: 'themePreview'
    })
  })
})
