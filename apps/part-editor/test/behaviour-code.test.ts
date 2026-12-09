/**
 * Inline behaviour code: "edit code" on a step loads the unit's source into the behaviour panel;
 * saving writes it through `set-unit-source`; a refused source keeps the coded error for the panel
 * and writes nothing else.
 */
import { describe, expect, it } from 'vitest'
import { openBehaviourCode } from '../metadata/effects/open-behaviour-code.ts'
import { saveBehaviourCode } from '../metadata/effects/save-behaviour-code.ts'
import type { IUnitSourceResult } from '../metadata/resources/dev-server.ts'
import type { IBehaviourState } from '../metadata/stores/behaviour.ts'

/** In-memory store with the `get`/`update` shape effects use. */
class FakeStore<T> {
  /** Current value. */
  #value: T
  /** Creates the store with `value`. */
  constructor(value: T) {
    this.#value = value
  }
  /** Current value. */
  get(): T {
    return this.#value
  }
  /** Replaces the value with `fn(value)`. */
  update(fn: (value: T) => T): void {
    this.#value = fn(this.#value)
  }
}

/** Requests the fake dev server received. */
type ICall = { readonly op: string; readonly args: Record<string, unknown> }

/** Unit source the fake server returns. */
const READ = {
  path: 'effects/load-orders.ts',
  source: 'export async function loadOrders() {}\n',
  types: '{ readonly stores: { readonly "orders": unknown } }',
  sourceUrl: 'vscode://file/p/effects/load-orders.ts:16'
}

/** Effect context whose dev server answers edits with `editResult`. */
function fakeContext(detail: unknown, editResult: Record<string, unknown>, calls: ICall[]) {
  return {
    detail,
    stores: {
      behaviour: new FakeStore<IBehaviourState>({ open: false }),
      project: new FakeStore({ projectId: 'p', state: undefined }),
      ui: new FakeStore({ tab: 'props', writeStatus: { phase: 'idle' } })
    },
    resources: {
      'dev-server': {
        getUnitSource: async (args: Record<string, unknown>): Promise<IUnitSourceResult> => {
          calls.push({ op: 'getUnitSource', args })
          return { ok: true, ...READ }
        },
        runEditCommand: async (args: Record<string, unknown>) => {
          calls.push({ op: 'runEditCommand', args })
          return editResult
        },
        getState: async () => {
          calls.push({ op: 'getState', args: {} })
          return { units: [], pages: [], storeShapes: {} }
        }
      }
    }
  }
}

describe('behaviour code effects', () => {
  it('opens the unit source in the behaviour panel as the text being edited', async () => {
    const calls: ICall[] = []
    const ctx = fakeContext({ kind: 'effect', id: 'load-orders' }, { ok: true }, calls)
    await openBehaviourCode(ctx as never)
    expect(calls).toEqual([
      { op: 'getUnitSource', args: { project: 'p', kind: 'effect', id: 'load-orders' } }
    ])
    expect(ctx.stores.behaviour.get()).toEqual({
      open: true,
      kind: 'effect',
      id: 'load-orders',
      ...READ,
      draft: READ.source
    })
    expect(ctx.stores.ui.get().tab).toBe('behaviour')
  })

  it('saves through set-unit-source and keeps the saved text as the new source', async () => {
    const calls: ICall[] = []
    const ctx = fakeContext({ source: 'next\n' }, { ok: true }, calls)
    ctx.stores.behaviour.update(() => ({ open: true, kind: 'effect', id: 'load-orders', ...READ }))
    await saveBehaviourCode(ctx as never)
    expect(calls[0]).toEqual({
      op: 'runEditCommand',
      args: {
        project: 'p',
        command: 'set-unit-source',
        payload: { kind: 'effect', id: 'load-orders', source: 'next\n' }
      }
    })
    expect(ctx.stores.behaviour.get().source).toBe('next\n')
    expect(ctx.stores.behaviour.get().error).toBeUndefined()
    expect((ctx.stores.ui.get() as { toast?: { tone: string } }).toast?.tone).toBe('ok')
  })

  it('keeps a refused save as a coded error and writes nothing else', async () => {
    const calls: ICall[] = []
    /** Refusal as the server sends it. */
    const refused = {
      ok: false,
      code: 'PARSE_FAILED',
      error: 'effects/load-orders.ts: Unexpected token (line 3, column 31)'
    }
    const ctx = fakeContext({ source: 'broken((' }, refused, calls)
    ctx.stores.behaviour.update(() => ({ open: true, kind: 'effect', id: 'load-orders', ...READ }))
    await saveBehaviourCode(ctx as never)
    expect(calls.map((c) => c.op)).toEqual(['runEditCommand'])
    expect(ctx.stores.behaviour.get().error).toEqual({
      code: 'PARSE_FAILED',
      message: refused.error
    })
    expect(ctx.stores.behaviour.get().source).toBe(READ.source)
  })

  it('drops a save result once another unit is open', async () => {
    const calls: ICall[] = []
    const ctx = fakeContext({ source: 'next\n' }, { ok: true }, calls)
    ctx.stores.behaviour.update(() => ({ open: true, kind: 'effect', id: 'load-orders', ...READ }))
    /** Unit opened while the save is in flight. */
    const other: IBehaviourState = { open: true, kind: 'effect', id: 'other', source: 'other\n' }
    ctx.resources['dev-server'].runEditCommand = async (args: Record<string, unknown>) => {
      calls.push({ op: 'runEditCommand', args })
      ctx.stores.behaviour.update(() => other)
      return { ok: true }
    }
    await saveBehaviourCode(ctx as never)
    expect(ctx.stores.behaviour.get()).toEqual(other)
  })

  it('opens the panel with the coded error when the unit cannot be read', async () => {
    const calls: ICall[] = []
    const ctx = fakeContext({ kind: 'effect', id: 'gone' }, { ok: true }, calls)
    ctx.resources['dev-server'].getUnitSource = async () => ({
      ok: false,
      code: 'EDIT_TARGET_NOT_FOUND',
      error: 'effect "gone" not found'
    })
    await openBehaviourCode(ctx as never)
    expect(ctx.stores.behaviour.get()).toEqual({
      open: true,
      kind: 'effect',
      id: 'gone',
      error: { code: 'EDIT_TARGET_NOT_FOUND', message: 'effect "gone" not found' }
    })
    expect(ctx.stores.ui.get().tab).toBe('behaviour')
  })
})
