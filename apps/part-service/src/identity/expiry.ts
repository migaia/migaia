import type { CatalogStore, ICatalogKv } from '../store.ts'
import { IdentityText, StoreKey } from '../text.ts'

/** Registers a key in the expiry index at `at` (ISO), in the caller's transaction. */
export function registerExpiry(tx: ICatalogKv, key: string, at: string): Promise<void> {
  return tx.put(StoreKey.identity.expire(at, key), true)
}

/** Removes a key's expiry index entry at `at`. */
export function unregisterExpiry(tx: ICatalogKv, key: string, at: string): Promise<void> {
  return tx.remove(StoreKey.identity.expire(at, key))
}

/** Something the sweep timer also trims (the sign-up limit tables). */
export type ISweepable = { sweep(now: number): void }

/**
 * Deletes identity records that may never be read again (login failure counters, invite token
 * lookups, unredeemed tickets) once their expiry index entry is due. Each due entry is deleted in
 * its own small transaction with its index entry; a failure is reported and the entry stays for the
 * next sweep. Only due entries are read, so work is linear in deletions.
 */
export class ExpirySweeper {
  /** Store. */
  readonly #store: CatalogStore
  /** Service clock. */
  readonly #clock: () => number
  /** Service log. */
  readonly #log: (message: string, fields: Readonly<Record<string, unknown>>) => void
  /** In-memory tables trimmed on the same timer. */
  readonly #tables: readonly ISweepable[]
  /** Timer handle while running. */
  #timer: ReturnType<typeof setInterval> | undefined
  /** Sweep in progress, awaited on stop. */
  #running: Promise<number> | undefined

  /** Binds the sweeper. */
  constructor(options: {
    readonly store: CatalogStore
    readonly clock: () => number
    readonly log: (message: string, fields: Readonly<Record<string, unknown>>) => void
    readonly tables: readonly ISweepable[]
  }) {
    this.#store = options.store
    this.#clock = options.clock
    this.#log = options.log
    this.#tables = options.tables
  }

  /** Sweeps now and then every `intervalMs`. */
  start(intervalMs: number): void {
    void this.run()
    this.#timer = setInterval(() => void this.run(), intervalMs)
  }

  /** Stops the timer and waits for a sweep in progress. */
  async stop(): Promise<void> {
    if (this.#timer !== undefined) clearInterval(this.#timer)
    this.#timer = undefined
    await this.#running
  }

  /** Runs one sweep unless one is running; returns the number of deleted records. */
  run(): Promise<number> {
    this.#running ??= this.#sweep().finally(() => (this.#running = undefined))
    return this.#running
  }

  /** One pass over due entries and the in-memory tables. */
  async #sweep(): Promise<number> {
    /** Now. */
    const now = this.#clock()
    /** Index prefix. */
    const prefix = StoreKey.identity.expirePrefix()
    /** Due entries (the time segment sorts before any later key). */
    const due = await this.#store.kv.scan(prefix, {
      until: `${prefix}${new Date(now).toISOString()}￿`
    })
    /** Deleted count. */
    let removed = 0
    for (const entry of due) {
      /** `<at>/<original key>`. */
      const rest = entry.key.slice(prefix.length)
      /** Original key. */
      const original = rest.slice(rest.indexOf('/') + 1)
      if (rest.slice(0, rest.indexOf('/')) > new Date(now).toISOString()) continue
      try {
        if (
          await this.#store.transaction((tx) => ExpirySweeper.#deleteOne(tx, entry.key, original))
        )
          removed += 1
      } catch (error) {
        this.#log(IdentityText.sweepFailed, { error: String(error) })
      }
    }
    for (const table of this.#tables) table.sweep(now)
    return removed
  }

  /** Deletes one original record and its index entry if the index entry still exists in `tx`. */
  static async #deleteOne(tx: ICatalogKv, indexKey: string, original: string): Promise<boolean> {
    if ((await tx.json(indexKey)) === undefined) return false
    await tx.remove(original)
    await tx.remove(indexKey)
    return true
  }
}
