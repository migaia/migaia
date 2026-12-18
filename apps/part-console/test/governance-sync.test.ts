/**
 * "Sync upstream assets" on a project page: the console first asks for a dry run. Local edits that
 * conflict with upstream open a review dialog where every conflicting file starts as "skip", and
 * nothing is written until the user confirms; the confirm sends the per-file decisions. Without
 * conflicts the sync applies at once.
 */
import { describe, expect, it } from 'vitest'
import { runConfirmSyncGovernance } from '../metadata/effects/confirm-sync-governance.ts'
import { runSyncProjectGovernance } from '../metadata/effects/sync-project-governance.ts'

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

/** Catalog stand-in answering each `mutate` call with the next of `replies`. */
class FakeCatalog {
  /** Posted payloads in order. */
  readonly payloads: Readonly<Record<string, unknown>>[] = []
  /** Answers still to give. */
  readonly #replies: unknown[]

  /** Answers `replies` in order. */
  constructor(replies: unknown[]) {
    this.#replies = [...replies]
  }

  /** Records one command and answers the next reply. */
  async mutate(call: {
    readonly path: string
    readonly payload: Readonly<Record<string, unknown>>
  }): Promise<unknown> {
    this.payloads.push(call.payload)
    return this.#replies.shift()
  }

  /** Project map after the sync. */
  async projectMap(): Promise<unknown> {
    return { nodes: [] }
  }
}

/** Session on project shop/admin of tenant acme. */
function session(): FakeStore {
  return new FakeStore({
    locale: 'en',
    activeTenant: 'acme',
    activeWorkspace: 'shop',
    activeProject: 'admin'
  })
}

describe('project governance sync', () => {
  it('opens the review with every conflict skipped and writes nothing', async () => {
    /** Dialog state. */
    const ui = new FakeStore({})
    /** Dry run reporting one conflict. */
    const catalog = new FakeCatalog([
      { dryRun: true, conflicts: [{ path: 'themes/brand.ts', kind: 'theme' }], locked: [] }
    ])
    await runSyncProjectGovernance({
      stores: { session: session(), ui, catalog: new FakeStore({}) },
      resources: { catalog, projects: catalog }
    })
    expect(catalog.payloads).toEqual([{ dryRun: true }])
    expect(ui.get().syncConflictOpen).toBe(true)
    expect(ui.get().syncDecisions).toEqual({ 'themes/brand.ts': 'skip' })
  })

  it('applies at once when the dry run finds no conflict', async () => {
    /** Session. */
    const s = session()
    /** Dry run without conflicts, then the applied answer. */
    const catalog = new FakeCatalog([
      { dryRun: true, added: ['themes/brand.ts'], conflicts: [] },
      { applied: true, added: ['themes/brand.ts'], updated: [] }
    ])
    await runSyncProjectGovernance({
      stores: { session: s, ui: new FakeStore({}), catalog: new FakeStore({}) },
      resources: { catalog, projects: catalog }
    })
    expect(catalog.payloads).toEqual([{ dryRun: true }, { apply: true }])
    expect(String(s.get().statusMessage)).toMatch(/\(1\)$/)
  })

  it('confirms with the per-file decisions the user chose', async () => {
    /** Review state after the user accepted one file. */
    const ui = new FakeStore({
      syncConflictOpen: true,
      syncDecisions: { 'themes/brand.ts': 'accept', 'models/order.ts': 'skip' }
    })
    /** Applied answer. */
    const catalog = new FakeCatalog([{ applied: true, updated: ['themes/brand.ts'] }])
    await runConfirmSyncGovernance({
      stores: { session: session(), ui, catalog: new FakeStore({}) },
      resources: { catalog, projects: catalog }
    })
    expect(catalog.payloads).toEqual([
      { apply: true, decisions: { 'themes/brand.ts': 'accept', 'models/order.ts': 'skip' } }
    ])
    expect(ui.get().syncConflictOpen).toBe(false)
  })
})
