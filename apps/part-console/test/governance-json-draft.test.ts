/**
 * Presets, policies and the other JSON materials are stored by the service as JSON objects. The
 * Material Center must draft them as JSON, read them without the define parser, and edit their
 * fields in the structured tab: text fields as text, string lists as comma-separated text and
 * yes/no fields as switches. A new asset without a name is refused with an asset-specific message
 * that clears once a name is typed.
 */
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runGovEditStructuredText } from '../metadata/effects/gov-edit-structured-text.ts'
import { runGovInspectDraft } from '../metadata/effects/gov-inspect-draft.ts'
import { runGovOpenCreate } from '../metadata/effects/gov-open-create.ts'
import { runGovSaveAsset } from '../metadata/effects/gov-save-asset.ts'
import { buildGovStructuredModel } from '../metadata/helpers/gov-structured.ts'
import { readComposed } from './composed-metadata.ts'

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

/** Catalog that records commands and answers every one with `answer`. */
class RecordingCatalog {
  /** Paths posted, in order. */
  readonly paths: string[] = []
  /** Payloads posted, in order. */
  readonly payloads: Readonly<Record<string, unknown>>[] = []

  /** Starts with the answer every command gets. */
  constructor(readonly answer: unknown = { ok: true }) {}

  /** Records one command. */
  async mutate(call: {
    readonly path: string
    readonly payload?: Readonly<Record<string, unknown>>
  }): Promise<unknown> {
    this.paths.push(call.path)
    this.payloads.push(call.payload ?? {})
    return this.answer
  }

  /** Governance list after a save. */
  async governance(): Promise<unknown> {
    return []
  }
}

/** Effect context over `ui` fields, signed in to tenant `t1`. */
function contextOf(
  ui: Record<string, unknown>,
  catalog = new RecordingCatalog(),
  detail?: unknown
) {
  return {
    detail,
    stores: {
      session: new FakeStore({ activeTenant: 't1', locale: 'en' }),
      ui: new FakeStore(ui),
      catalog: new FakeStore({})
    },
    resources: { catalog, governance: catalog }
  }
}

describe('JSON material drafts', () => {
  it('drafts a new preset as a JSON object', () => {
    const ctx = contextOf({ assetDomain: 'theme-preset', assetKindFilter: 'preset' })
    runGovOpenCreate(ctx as never)
    /** Drafted source. */
    const source = String(ctx.stores.ui.get().govDraftSpec)
    expect(JSON.parse(source)).toEqual({ id: 'my-preset', plugins: [] })
  })

  it('forgets the list text typed into the last material when another opens', () => {
    const ctx = contextOf({
      assetDomain: 'contract-i18n',
      assetKindFilter: 'policy',
      govListDraft: { field: 'requiredChecks', text: 'lint, ' }
    })
    runGovOpenCreate(ctx as never)
    expect(ctx.stores.ui.get().govListDraft).toEqual({ field: '', text: '' })
  })

  it('drafts a new policy with its list and yes/no fields', () => {
    const ctx = contextOf({ assetDomain: 'contract-i18n', assetKindFilter: 'policy' })
    runGovOpenCreate(ctx as never)
    expect(JSON.parse(String(ctx.stores.ui.get().govDraftSpec))).toEqual({
      allowedIntegrations: [],
      requiredChecks: [],
      requireShipApproval: false
    })
  })

  it('reads a JSON draft locally, without asking the define parser', async () => {
    const catalog = new RecordingCatalog()
    const ctx = contextOf(
      { govDraftKind: 'preset', govDraftSpec: '{ "id": "p", "plugins": ["shadcn"] }' },
      catalog
    )
    await runGovInspectDraft(ctx as never)
    expect(ctx.stores.ui.get().govDraftMeta).toEqual({ id: 'p', plugins: ['shadcn'] })
    expect(catalog.paths).toEqual([])
  })

  it('says why a JSON draft cannot be read', async () => {
    const ctx = contextOf({ govDraftKind: 'policy', govDraftSpec: '{ nope' })
    await runGovInspectDraft(ctx as never)
    expect(ctx.stores.ui.get().govDraftMeta).toEqual({})
    expect(String(ctx.stores.ui.get().govDraftMetaError)).not.toBe('')
  })

  it('offers text, list and yes/no rows for a JSON draft', () => {
    /** Structured model of a policy draft. */
    const model = buildGovStructuredModel(
      { owner: 'ops', requiredChecks: ['lint', 'test'], requireShipApproval: true },
      'policy'
    )
    expect(
      model.contractRows.map((r) => [r.field, r.value, r.isText, r.isList, r.isFlag, r.flag])
    ).toEqual([
      ['owner', 'ops', true, false, false, false],
      ['requiredChecks', 'lint, test', false, true, false, false],
      ['requireShipApproval', 'true', false, false, true, true]
    ])
  })

  it('keeps lists of a define draft read-only, since the service edits only text there', () => {
    /** Structured model of a store draft. */
    const model = buildGovStructuredModel({ kind: 'store', tags: ['a'] }, 'store')
    expect(model.contractRows.map((r) => [r.isList, r.isSummary])).toEqual([[false, true]])
  })

  it('edits text, list and yes/no fields in the JSON source without the service', async () => {
    const catalog = new RecordingCatalog()
    /** Draft before the edits. */
    const ui = {
      govDraftKind: 'policy',
      govDraftSpec: JSON.stringify({
        owner: 'ops',
        requiredChecks: [],
        requireShipApproval: false
      }),
      govDraftMeta: { owner: 'ops', requiredChecks: [], requireShipApproval: false }
    }
    const ctx = contextOf(ui, catalog)
    for (const change of [
      { rowKey: 'owner', column: 'value', value: 'release' },
      { rowKey: 'requiredChecks', column: 'list', value: ' lint, test ,, ' },
      { rowKey: 'requireShipApproval', column: 'flag', value: true }
    ]) {
      await runGovEditStructuredText({ ...ctx, detail: { table: 'contract', change } } as never)
    }
    /** Expected config. */
    const expected = {
      owner: 'release',
      requiredChecks: ['lint', 'test'],
      requireShipApproval: true
    }
    expect(JSON.parse(String(ctx.stores.ui.get().govDraftSpec))).toEqual(expected)
    expect(ctx.stores.ui.get().govDraftMeta).toEqual(expected)
    expect(catalog.paths).toEqual([])
  })

  it('keeps a half-typed list cell as typed while the source takes the list', async () => {
    const ctx = contextOf({
      govDraftKind: 'policy',
      govDraftSpec: JSON.stringify({ requiredChecks: [] }),
      govDraftMeta: { requiredChecks: [] }
    })
    await runGovEditStructuredText({
      ...ctx,
      detail: {
        table: 'contract',
        change: { rowKey: 'requiredChecks', column: 'list', value: 'lint, ' }
      }
    } as never)
    /** UI after the edit. */
    const ui = ctx.stores.ui.get()
    expect(JSON.parse(String(ui.govDraftSpec))).toEqual({ requiredChecks: ['lint'] })
    /** Structured model the table shows. */
    const model = buildGovStructuredModel(
      ui.govDraftMeta as Record<string, unknown>,
      'policy',
      ui.govListDraft as never
    )
    expect(model.contractRows[0]?.value).toBe('lint, ')
  })

  it('shows the list itself once the source holds a different one', () => {
    /** Structured model with a typed text that no longer matches the source. */
    const model = buildGovStructuredModel({ requiredChecks: ['build'] }, 'policy', {
      field: 'requiredChecks',
      text: 'lint, '
    })
    expect(model.contractRows[0]?.value).toBe('build')
  })

  it('clears the reason a save was refused once a structured cell changes the source', async () => {
    const ctx = contextOf({
      govDraftKind: 'policy',
      govDraftSpec: JSON.stringify({ owner: 'ops' }),
      govDraftMeta: { owner: 'ops' },
      dialogSlugError: 'refused'
    })
    await runGovEditStructuredText({
      ...ctx,
      detail: { table: 'contract', change: { rowKey: 'owner', column: 'value', value: 'release' } }
    } as never)
    expect(ctx.stores.ui.get().dialogSlugError).toBe('')
  })

  it('saves a JSON draft without asking the define parser first', async () => {
    const catalog = new RecordingCatalog()
    const ctx = contextOf(
      { govDraftKind: 'preset', govDraftName: 'Web', govDraftSpec: '{ "id": "web" }' },
      catalog
    )
    await runGovSaveAsset(ctx as never)
    expect(catalog.paths.map((p) => p.split('/cmd/')[1])).toEqual(['governance.upsert'])
  })

  it('saves the JSON id as the asset id, so the template id cannot drift from it', async () => {
    const catalog = new RecordingCatalog()
    const ctx = contextOf(
      {
        govDraftKind: 'preset',
        govDraftName: 'Shop base',
        govDraftSpec: '{ "id": "my-preset", "plugins": [] }'
      },
      catalog
    )
    await runGovSaveAsset(ctx as never)
    /** Upsert payload. */
    const sent = catalog.payloads[0] ?? {}
    expect([sent.id, JSON.parse(String(sent.source)).id]).toEqual(['shop-base', 'shop-base'])
  })

  it('refuses a JSON draft that is not an object before sending it', async () => {
    const catalog = new RecordingCatalog()
    const ctx = contextOf(
      { govDraftKind: 'preset', govDraftName: 'Web', govDraftSpec: '[1]' },
      catalog
    )
    await runGovSaveAsset(ctx as never)
    expect(catalog.paths).toEqual([])
    expect(String(ctx.stores.ui.get().dialogSlugError)).not.toBe('')
  })

  it('asks for an asset name, not a workspace name', async () => {
    const ctx = contextOf({ govDraftKind: 'theme', govDraftName: '', govDraftSpec: '' })
    await runGovSaveAsset(ctx as never)
    expect(ctx.stores.ui.get().dialogNameError).toBe('Enter an asset name')
  })

  it('clears the name error when a name is typed', () => {
    /** Name field steps. */
    const page = JSON.parse(
      readComposed(join(import.meta.dirname, '..', 'metadata', 'fragments', 'governance-body.json'))
    )
    /** Change steps of the name field. */
    const steps = JSON.stringify(findById(page.root, 'gov-draft-name')?.on?.change?.steps)
    expect(steps).toContain('"select":"dialogNameError"')
  })
})

/** Node with `id` below `node`. */
function findById(node: any, id: string): any {
  if (node?.id === id) return node
  for (const child of node?.children ?? []) {
    /** Match inside this child. */
    const hit = findById(child, id)
    if (hit !== undefined) return hit
  }
  return undefined
}
