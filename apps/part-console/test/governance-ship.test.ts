/**
 * The Material Center ship dialog as the shipper sees it: before confirming, it shows the service's
 * own preview of the release (`governance.ship` with `dryRun`): the version change, the line diff
 * against the previous release and the downstream projects offered the upgrade. The preview is
 * asked again when the bump or channel changes; channel names are the delivery environment names in
 * the UI language; the changelog sits in the form above the confirm button.
 */
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { computeGovernanceEditorView } from '../metadata/derives/governance-editor-view.ts'
import { runGovConfirmShip } from '../metadata/effects/gov-confirm-ship.ts'
import { runGovPreviewShip } from '../metadata/effects/gov-preview-ship.ts'
import { readComposed } from './composed-metadata.ts'

/** Directory of the console's page metadata. */
const PAGES = join(import.meta.dirname, '..', 'metadata', 'pages')

/** One page node, as far as these checks read it. */
type INode = {
  readonly id?: string
  readonly on?: Readonly<
    Record<string, { readonly steps: readonly Readonly<Record<string, unknown>>[] }>
  >
  readonly bind?: Readonly<Record<string, unknown>>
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

/** Root node of the governance page body. */
function governancePage(): INode {
  return (
    JSON.parse(readComposed(join(PAGES, '..', 'fragments', 'governance-body.json'))) as {
      readonly root: INode
    }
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

/** Catalog resource stand-in that records the posted command and answers `reply`. */
class FakeCatalog {
  /** Posted commands. */
  readonly calls: { readonly path: string; readonly payload: Readonly<Record<string, unknown>> }[] =
    []
  /** Answer of every call. */
  readonly #reply: unknown

  /** Answers `reply` to every call. */
  constructor(reply: unknown) {
    this.#reply = reply
  }

  /** Records one command and answers the reply. */
  async mutate(call: {
    readonly path: string
    readonly payload: Readonly<Record<string, unknown>>
  }): Promise<unknown> {
    this.calls.push(call)
    return this.#reply
  }
}

describe('ship dialog preview', () => {
  it('asks the service for a dry run and shows its version change, diff and consumers', async () => {
    /** Session in Chinese on tenant acme. */
    const session = new FakeStore({ locale: 'zh', activeTenant: 'acme', activeWorkspace: 'shop' })
    /** Dialog state for the org model. */
    const ui = new FakeStore({
      govActiveAssetKey: 'model:order-summary',
      govActiveAssetName: 'Order Summary',
      govActiveAssetScope: 'org',
      govShipBump: 'minor',
      govShipChannel: 'dev',
      govShipChangelog: 'add total'
    })
    /** Service answer of the dry run. */
    const catalog = new FakeCatalog({
      dryRun: true,
      fromVersion: '0.2.0',
      asset: { version: '0.3.0' },
      diff: [
        { op: 'same', text: 'export default defineModel({' },
        { op: 'removed', text: '  a: 1' },
        { op: 'added', text: '  a: 2' }
      ],
      consumers: [
        { workspace: 'ws', project: 'shop' },
        { workspace: 'ws', project: 'admin' }
      ]
    })
    await runGovPreviewShip({ stores: { session, ui }, resources: { catalog } })
    expect(catalog.calls).toHaveLength(1)
    expect(catalog.calls[0]?.path).toBe('/api/t/acme/cmd/governance.ship')
    expect(catalog.calls[0]?.payload).toMatchObject({
      id: 'order-summary',
      kind: 'model',
      scope: 'org',
      bump: 'minor',
      channel: 'dev',
      changelog: 'add total',
      dryRun: true
    })
    // The row is an org asset: the open workspace is not sent.
    expect(catalog.calls[0]?.payload).not.toHaveProperty('workspace')
    /** Dialog fields after the preview. */
    const state = ui.get()
    expect(state.govShipDiff).toBe('  export default defineModel({\n-   a: 1\n+   a: 2')
    expect(state.govShipSummary).toBe(
      '0.2.0 → 0.3.0（开发）\n将向 2 个项目提供升级：ws/shop、ws/admin'
    )
  })

  it('names a first release, an unchanged source and no consumers in words', async () => {
    /** Session in English. */
    const session = new FakeStore({ locale: 'en', activeTenant: 'acme' })
    /** Dialog state. */
    const ui = new FakeStore({
      govActiveAssetKey: 'theme:brand',
      govActiveAssetScope: 'org',
      govShipBump: 'patch',
      govShipChannel: 'prod'
    })
    /** First release with an empty diff and no consumers. */
    const catalog = new FakeCatalog({ dryRun: true, asset: { version: '0.1.1' }, diff: [] })
    await runGovPreviewShip({ stores: { session, ui }, resources: { catalog } })
    expect(ui.get().govShipDiff).toBe('Same as the previous release')
    expect(ui.get().govShipSummary).toBe(
      'First release → 0.1.1 (Prod)\nNo downstream project holds an older copy'
    )
  })

  it('shows a refused preview as the dialog error', async () => {
    /** Session. */
    const session = new FakeStore({ locale: 'en', activeTenant: 'acme' })
    /** Dialog state. */
    const ui = new FakeStore({ govActiveAssetKey: 'theme:brand', govShipChannel: 'prod' })
    /** Refusal. */
    const catalog = new FakeCatalog({
      ok: false,
      error: { code: 'AUTH_FORBIDDEN', message: 'forbidden' }
    })
    await runGovPreviewShip({ stores: { session, ui }, resources: { catalog } })
    expect(String(ui.get().dialogError)).not.toBe('')
    expect(ui.get().govShipDiff).toBe('')
  })

  it('keeps the preview of the latest choice when an older answer arrives last', async () => {
    /** Session. */
    const session = new FakeStore({ locale: 'en', activeTenant: 'acme' })
    /** Dialog state with the first bump. */
    const ui = new FakeStore({
      govActiveAssetKey: 'theme:brand',
      govShipChannel: 'staging',
      govShipBump: 'patch'
    })
    /** Answer release of the slow first preview. */
    let releaseSlow: (value: unknown) => void = () => undefined
    /** Catalog: the first preview waits, the second answers at once. */
    const catalog = {
      calls: 0,
      async mutate(): Promise<unknown> {
        this.calls += 1
        if (this.calls === 1) {
          return new Promise((resolve) => {
            releaseSlow = resolve
          })
        }
        return { asset: { version: '0.2.0' }, fromVersion: '0.1.0', diff: [], consumers: [] }
      }
    }
    /** First preview, still waiting. */
    const slow = runGovPreviewShip({ stores: { session, ui }, resources: { catalog } })
    ui.setField('govShipBump', 'minor')
    await runGovPreviewShip({ stores: { session, ui }, resources: { catalog } })
    releaseSlow({ asset: { version: '0.1.1' }, fromVersion: '0.1.0', diff: [], consumers: [] })
    await slow
    expect(String(ui.get().govShipSummary)).toMatch(/^0\.1\.0 → 0\.2\.0/)
  })
})

describe('ship dialog layout', () => {
  it('previews on open and again on bump or channel change', () => {
    /** Governance page. */
    const page = governancePage()
    // Ship and delete name the row's own scope.
    for (const id of ['governance-ship-btn', 'governance-delete-btn']) {
      expect(findNode(page, id)?.on?.press?.steps[0]?.args).toMatchObject({
        scope: { $item: 'definedAt' }
      })
    }
    expect(effectsOn(findNode(page, 'governance-ship-btn'), 'press')).toEqual([
      'gov-open-ship',
      'gov-preview-ship'
    ])
    expect(effectsOn(findNode(page, 'gov-ship-bump-picker'), 'change')).toEqual([
      'gov-preview-ship'
    ])
    expect(effectsOn(findNode(page, 'gov-ship-channel-picker'), 'change')).toEqual([
      'gov-preview-ship'
    ])
  })

  it('binds the diff and summary to the preview and keeps the confirm button last in the form', () => {
    /** Governance page. */
    const page = governancePage()
    expect(findNode(page, 'gov-ship-diff-preview')?.bind?.text).toEqual({
      store: 'ui',
      select: 'govShipDiff'
    })
    expect(findNode(page, 'gov-ship-error-message')?.bind?.text).toEqual({
      store: 'ui',
      select: 'dialogError'
    })
    expect(findNode(page, 'gov-ship-upgrade-summary')?.bind?.text).toEqual({
      store: 'ui',
      select: 'govShipSummary'
    })
    /** Ids of the form's children in order. */
    const ids = (findNode(page, 'gov-ship-form')?.children ?? []).map((child) => child.id)
    expect(ids.indexOf('gov-ship-changelog-field')).toBeGreaterThan(-1)
    expect(ids.at(-1)).toBe('gov-ship-submit')
  })

  it('labels channels with the delivery environment names of the UI language', () => {
    /** Editor view in Chinese. */
    const view = computeGovernanceEditorView({ session: { locale: 'zh' }, ui: {} })
    expect(view.channelOptions.map((option) => option.label)).toEqual(['开发', '预发', '生产'])
  })
})

describe('ship confirm', () => {
  it('names the shipped version and channel in the UI language', async () => {
    /** Session in Chinese. */
    const session = new FakeStore({ locale: 'zh', activeTenant: 'acme' })
    /** Dialog state. */
    const ui = new FakeStore({
      govActiveAssetKey: 'theme:brand',
      govActiveAssetScope: 'org',
      govShipBump: 'patch',
      govShipChannel: 'prod',
      govShipOpen: true
    })
    /** Catalog store. */
    const catalogStore = new FakeStore({})
    /** Service answer of the real ship. */
    const catalog = new FakeCatalog({ asset: { version: '1.0.1' } })
    await runGovConfirmShip({
      stores: { session, ui, catalog: catalogStore },
      resources: {
        catalog: { mutate: (c) => catalog.mutate(c) },
        governance: { governance: async () => [] }
      }
    })
    expect(catalog.calls[0]?.payload).not.toHaveProperty('fallbackVersion')
    expect(ui.get().govShipOpen).toBe(false)
    expect(session.get().statusMessage).toBe('物料已发布新版本: 1.0.1（生产）')
  })
})
