import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CoreErrorCode,
  onRuntimeError,
  Store,
  type ICodedError,
  type IPersist
} from '../src/index.ts'

/** In-memory Web Storage stub for deterministic persistence tests in Node. */
class MemoryStorage implements Storage {
  /** Stored key-value pairs. */
  readonly #data = new Map<string, string>()
  /** Optional error thrown when `setItem` is called (for write-failure tests). */
  setItemError: Error | undefined
  /** Optional error thrown when `getItem` is called (for read-failure tests). */
  getItemError: Error | undefined

  /** Number of stored entries. */
  get length(): number {
    return this.#data.size
  }

  /** Clears all entries. */
  clear(): void {
    this.#data.clear()
  }

  /** Reads one stored value by key. */
  getItem(key: string): string | null {
    if (this.getItemError !== undefined) throw this.getItemError
    return this.#data.get(key) ?? null
  }

  /** Returns the key at numeric index `index`. */
  key(index: number): string | null {
    return Array.from(this.#data.keys())[index] ?? null
  }

  /** Deletes one stored entry by key. */
  removeItem(key: string): void {
    this.#data.delete(key)
  }

  /** Writes a serialized string value for `key`. */
  setItem(key: string, value: string): void {
    if (this.setItemError !== undefined) throw this.setItemError
    this.#data.set(key, value)
  }
}

/** Previous `globalThis.window` descriptor saved for test teardown. */
let prevWindowDescriptor: PropertyDescriptor | undefined
/** Backing localStorage stub installed per test. */
let localBacking: MemoryStorage
/** Backing sessionStorage stub installed per test. */
let sessionBacking: MemoryStorage

beforeEach(() => {
  prevWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window')
  localBacking = new MemoryStorage()
  sessionBacking = new MemoryStorage()
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: { localStorage: localBacking, sessionStorage: sessionBacking }
  })
})

afterEach(() => {
  if (prevWindowDescriptor === undefined) {
    Reflect.deleteProperty(globalThis, 'window')
  } else {
    Object.defineProperty(globalThis, 'window', prevWindowDescriptor)
  }
})

describe('Store persistence', () => {
  it('restores persisted local state synchronously on first read after reload', () => {
    /** Shared persistence descriptor for the orders filter store. */
    const persist: IPersist = { storage: 'local', key: 'acme/shop/orders', version: 1 }
    /** First-session store instance writing state to localStorage. */
    const firstSession = new Store({ status: 'all', page: 1 }, persist)
    firstSession.set({ status: 'paid', page: 3 })

    /** Reloaded store instance simulating a browser refresh. */
    const reloaded = new Store({ status: 'all', page: 1 }, persist)
    // First synchronous read must already reflect restored state with zero initial flash.
    expect(reloaded.get()).toEqual({ status: 'paid', page: 3 })
  })

  it('supports sessionStorage persistence independently from localStorage', () => {
    /** Session-scoped persistence descriptor. */
    const persist: IPersist = { storage: 'session', key: 'acme/shop/draft', version: 1 }
    /** Store instance persisting to sessionStorage. */
    const sessionStore = new Store({ note: '' }, persist)
    sessionStore.setField('note', 'fragile')

    expect(localBacking.getItem('acme/shop/draft')).toBeNull()
    /** Reloaded session store reading from sessionStorage. */
    const restored = new Store({ note: '' }, persist)
    expect(restored.get()).toEqual({ note: 'fragile' })
  })

  it('calls migrate on version upgrade and persists the migrated state', () => {
    localBacking.setItem(
      'acme/shop/orders',
      JSON.stringify({ v: 1, s: { filterText: 'urgent', count: 5 } })
    )
    /** Migration spy upgrading v1 payload to v2 shape. */
    const migrate = vi.fn((oldState: unknown, fromVersion: number) => {
      const legacy = oldState as { readonly filterText: string; readonly count: number }
      return { query: legacy.filterText, limit: legacy.count * 2, migratedFrom: fromVersion }
    })
    /** Reported runtime errors collected during construction. */
    const reported: unknown[] = []
    /** Listener disposer. */
    const off = onRuntimeError((err) => reported.push(err))

    try {
      /** V2 store configured with a migration function from v1. */
      const store = new Store({ query: '', limit: 10, migratedFrom: 0 }, {
        storage: 'local',
        key: 'acme/shop/orders',
        version: 2,
        migrate
      } as IPersist)
      expect(migrate).toHaveBeenCalledTimes(1)
      expect(migrate).toHaveBeenCalledWith({ filterText: 'urgent', count: 5 }, 1)
      expect(store.get()).toEqual({ query: 'urgent', limit: 10, migratedFrom: 1 })
      expect(reported).toHaveLength(0)

      /** Persisted envelope updated to v2 so subsequent reloads do not re-migrate. */
      const saved = JSON.parse(localBacking.getItem('acme/shop/orders') ?? '{}') as {
        readonly v?: number
        readonly s?: unknown
      }
      expect(saved.v).toBe(2)
      expect(saved.s).toEqual({ query: 'urgent', limit: 10, migratedFrom: 1 })
    } finally {
      off()
    }
  })

  it('falls back to initial and reports STATE_PERSIST_INVALID when stored data is corrupt or version mismatches without migrate', () => {
    /** Reported runtime errors collected across corrupt/mismatch checks. */
    const reported: ICodedError[] = []
    /** Listener disposer. */
    const off = onRuntimeError((err) => reported.push(err as ICodedError))

    try {
      // 1. Corrupt JSON string
      localBacking.setItem('acme/shop/corrupt', '{not-valid-json')
      /** Store restored from malformed JSON. */
      const fromCorrupt = new Store(
        { count: 7 },
        { storage: 'local', key: 'acme/shop/corrupt', version: 1 }
      )
      expect(fromCorrupt.get()).toEqual({ count: 7 })
      expect(reported).toHaveLength(1)
      expect(reported[0].source).toBe('part.runtime')
      expect(reported[0].code).toBe(CoreErrorCode.STATE_PERSIST_INVALID)
      expect(reported[0].cause).toBeInstanceOf(Error)

      // 2. Version mismatch without a migrate function
      localBacking.setItem('acme/shop/stale', JSON.stringify({ v: 1, s: { count: 99 } }))
      /** Store restored from outdated version with no migration handler. */
      const fromStale = new Store(
        { count: 1 },
        { storage: 'local', key: 'acme/shop/stale', version: 2 }
      )
      expect(fromStale.get()).toEqual({ count: 1 })
      expect(reported).toHaveLength(2)
      expect(reported[1].source).toBe('part.runtime')
      expect(reported[1].code).toBe(CoreErrorCode.STATE_PERSIST_INVALID)

      // 3. Migrate function throwing an error
      localBacking.setItem('acme/shop/bad-mig', JSON.stringify({ v: 1, s: { old: true } }))
      /** Store whose migrate callback throws. */
      const fromBadMigrate = new Store({ fresh: true }, {
        storage: 'local',
        key: 'acme/shop/bad-mig',
        version: 2,
        migrate: () => {
          throw new Error('migration failed')
        }
      } as IPersist)
      expect(fromBadMigrate.get()).toEqual({ fresh: true })
      expect(reported).toHaveLength(3)
      expect(reported[2].code).toBe(CoreErrorCode.STATE_PERSIST_INVALID)
      expect((reported[2].cause as Error).message).toBe('migration failed')
    } finally {
      off()
    }
  })

  it('reports STATE_PERSIST_WRITE_FAILED on storage write error while keeping in-memory state intact', () => {
    /** Reported runtime errors collected on storage quota failure. */
    const reported: ICodedError[] = []
    /** Listener disposer. */
    const off = onRuntimeError((err) => reported.push(err as ICodedError))

    try {
      /** Store whose storage rejects writes. */
      const store = new Store(
        { count: 0 },
        { storage: 'local', key: 'acme/shop/quota', version: 1 }
      )
      localBacking.setItemError = new Error('QuotaExceededError')
      store.setField('count', 42)

      expect(store.get()).toEqual({ count: 42 })
      expect(reported).toHaveLength(1)
      expect(reported[0].source).toBe('part.runtime')
      expect(reported[0].code).toBe(CoreErrorCode.STATE_PERSIST_WRITE_FAILED)
    } finally {
      off()
    }
  })
})
