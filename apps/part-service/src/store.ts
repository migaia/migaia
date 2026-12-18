import { createStorageHost } from '@migaia/storage-host'
import { sqliteBackendPlugin } from '@migaia/storage-plugin-sqlite'
import { bunSqliteDriver } from '@migaia/storage-plugin-sqlite/bun'
import { StoreKey } from './text.ts'

/** One stored entry returned by a scan, in key order. */
export type IScanEntry<T> = { readonly key: string; readonly value: T }

/**
 * Bounds of one ordered scan below a prefix. `after` excludes keys up to and including that key
 * (page cursors); `until` excludes keys above it; `limit` stops after that many entries.
 */
export type IScanRange = {
  readonly after?: string
  readonly until?: string
  readonly limit?: number
}

/**
 * Storage surface shared by the backend and its transactions. JSON values live in the record
 * channel (ordered, so prefixes can be scanned); bytes live in the byte channel. Every method maps
 * onto one existing backend call; `removePrefix` is a scan plus one delete per entry, so its work
 * is linear in the removed entries.
 */
export type ICatalogKv = {
  /** Reads one JSON value, or undefined when absent. */
  json<T>(key: string): Promise<T | undefined>
  /** Writes one JSON value, replacing any previous value. */
  put(key: string, value: unknown): Promise<void>
  /** Deletes one JSON value; absent keys are a no-op. */
  remove(key: string): Promise<void>
  /** Entries whose key starts with `prefix`, in key order, within `range`. */
  scan<T>(prefix: string, range?: IScanRange): Promise<IScanEntry<T>[]>
  /** Deletes every JSON value below `prefix` and returns how many were deleted. */
  removePrefix(prefix: string): Promise<number>
  /** Reads bytes, or null when absent. */
  bytes(key: string): Promise<Uint8Array | null>
  /** Writes bytes. */
  putBytes(key: string, value: Uint8Array): Promise<void>
  /** Deletes bytes; absent keys are a no-op. */
  removeBytes(key: string): Promise<void>
}

/** Record and byte calls the backend and its transaction scopes both provide. */
type IBackendChannels = {
  getRecord(key: string): Promise<unknown>
  putRecord(value: unknown, key: string, options: { conflictPolicy: 'replace' }): Promise<unknown>
  deleteRecord(key: string): Promise<void>
  iterateRecords(range: {
    lower: string
    lowerOpen: boolean
    upper: string
    upperOpen: boolean
  }): AsyncIterable<[unknown, unknown]>
  getBytes(key: string): Promise<Uint8Array | null>
  setBytes(key: string, value: Uint8Array): Promise<void>
  removeBytes(key: string): Promise<void>
}

/** Backend surface: channels plus transactions. */
type IBackend = IBackendChannels & {
  transaction<T>(run: (tx: IBackendChannels) => Promise<T>): Promise<T>
}

/** Upper sentinel appended to a prefix: above every character the key layout uses. */
const PREFIX_END = '￿'

/** Write policy of every record write: the catalog overwrites values by key. */
const REPLACE = { conflictPolicy: 'replace' } as const

/**
 * The `ICatalogKv` view of one backend or transaction scope. Short-lived per transaction; it holds
 * no state besides the channel object it maps onto.
 */
class CatalogKv implements ICatalogKv {
  /** Backend or transaction scope every call maps onto. */
  readonly #channels: IBackendChannels

  /** Wraps the channel object of the backend or of one transaction. */
  constructor(channels: IBackendChannels) {
    this.#channels = channels
  }

  /** Reads one record. */
  async json<T>(key: string): Promise<T | undefined> {
    return ((await this.#channels.getRecord(key)) ?? undefined) as T | undefined
  }

  /** Writes one record with the replace policy. */
  async put(key: string, value: unknown): Promise<void> {
    // JSON round trip keeps the old text-channel semantics: `undefined` fields are dropped, which
    // the record codec would otherwise reject. Linear in the value size.
    await this.#channels.putRecord(JSON.parse(JSON.stringify(value)) as unknown, key, REPLACE)
  }

  /** Deletes one record. */
  async remove(key: string): Promise<void> {
    await this.#channels.deleteRecord(key)
  }

  /** Ordered scan below `prefix`; stops at `limit` so work is linear in the returned entries. */
  async scan<T>(prefix: string, range: IScanRange = {}): Promise<IScanEntry<T>[]> {
    /** Collected entries. */
    const entries: IScanEntry<T>[] = []
    if (range.limit !== undefined && range.limit <= 0) return entries
    /** Lower bound: the cursor key (exclusive) or the prefix itself. */
    const lower = range.after !== undefined && range.after > prefix ? range.after : prefix
    for await (const [key, value] of this.#channels.iterateRecords({
      lower,
      lowerOpen: lower !== prefix,
      upper:
        range.until !== undefined && range.until < prefix + PREFIX_END
          ? range.until
          : prefix + PREFIX_END,
      upperOpen: range.until === undefined
    })) {
      entries.push({ key: key as string, value: value as T })
      if (range.limit !== undefined && entries.length >= range.limit) break
    }
    return entries
  }

  /** Scans the prefix once and deletes each entry. */
  async removePrefix(prefix: string): Promise<number> {
    /** Entries to delete. */
    const entries = await this.scan<unknown>(prefix)
    for (const entry of entries) await this.#channels.deleteRecord(entry.key)
    return entries.length
  }

  /** Reads bytes. */
  bytes(key: string): Promise<Uint8Array | null> {
    return this.#channels.getBytes(key)
  }

  /** Writes bytes. */
  putBytes(key: string, value: Uint8Array): Promise<void> {
    return this.#channels.setBytes(key, value)
  }

  /** Deletes bytes. */
  removeBytes(key: string): Promise<void> {
    return this.#channels.removeBytes(key)
  }
}

/**
 * Turns on the single SQLite connection. While a transaction owns it the backend refuses every call
 * made outside that transaction, so such calls wait here. Reads outside a transaction run side by
 * side; a write outside one owns the connection like a transaction. Exclusive work runs in arrival
 * order and goes before reads that arrive after it.
 */
class ConnectionTurns {
  /** End of the last queued transaction; undefined when none is running or waiting. */
  #exclusive: Promise<void> | undefined
  /** Reads running outside a transaction. */
  #shared = 0
  /** Wakes the exclusive work waiting for the running reads to finish. */
  #drained: (() => void) | undefined

  /** Runs one read outside a transaction. */
  async shared<T>(run: () => Promise<T>): Promise<T> {
    while (this.#exclusive !== undefined) await this.#exclusive
    this.#shared += 1
    try {
      return await run()
    } finally {
      this.#shared -= 1
      if (this.#shared === 0) this.#drained?.()
    }
  }

  /** Runs one transaction, or one write outside a transaction, alone on the connection. */
  async exclusive<T>(run: () => Promise<T>): Promise<T> {
    /** Transaction ahead of this one. */
    const previous = this.#exclusive
    /** This transaction's end. */
    const gate = Promise.withResolvers<void>()
    this.#exclusive = gate.promise
    await previous
    if (this.#shared > 0) {
      /** Wait for the reads that started before this transaction. */
      const drained = Promise.withResolvers<void>()
      this.#drained = drained.resolve
      await drained.promise
      this.#drained = undefined
    }
    try {
      return await run()
    } finally {
      if (this.#exclusive === gate.promise) this.#exclusive = undefined
      gate.resolve()
    }
  }
}

/**
 * The view used outside transactions: reads share the connection, writes own it. A transaction must
 * use its own view; this one would wait for that transaction to end.
 */
class RootKv implements ICatalogKv {
  /** View over the backend. */
  readonly #kv: CatalogKv
  /** Turns on the connection. */
  readonly #turns: ConnectionTurns

  /** Binds the backend view to the connection's turns. */
  constructor(kv: CatalogKv, turns: ConnectionTurns) {
    this.#kv = kv
    this.#turns = turns
  }

  /** Reads one record. */
  json<T>(key: string): Promise<T | undefined> {
    return this.#turns.shared(() => this.#kv.json<T>(key))
  }

  /** Writes one record. */
  put(key: string, value: unknown): Promise<void> {
    return this.#turns.exclusive(() => this.#kv.put(key, value))
  }

  /** Deletes one record. */
  remove(key: string): Promise<void> {
    return this.#turns.exclusive(() => this.#kv.remove(key))
  }

  /** Ordered scan, in one turn. */
  scan<T>(prefix: string, range?: IScanRange): Promise<IScanEntry<T>[]> {
    return this.#turns.shared(() => this.#kv.scan<T>(prefix, range))
  }

  /** Deletes below a prefix, in one turn. */
  removePrefix(prefix: string): Promise<number> {
    return this.#turns.exclusive(() => this.#kv.removePrefix(prefix))
  }

  /** Reads bytes. */
  bytes(key: string): Promise<Uint8Array | null> {
    return this.#turns.shared(() => this.#kv.bytes(key))
  }

  /** Writes bytes. */
  putBytes(key: string, value: Uint8Array): Promise<void> {
    return this.#turns.exclusive(() => this.#kv.putBytes(key, value))
  }

  /** Deletes bytes. */
  removeBytes(key: string): Promise<void> {
    return this.#turns.exclusive(() => this.#kv.removeBytes(key))
  }
}

/** Storage of the catalog: the sqlite backend plus transactions; owned by the server process. */
export class CatalogStore {
  /** Storage host owning the backend. */
  readonly #host: { dispose(): Promise<unknown> }
  /** Backend store. */
  readonly #store: IBackend
  /** Turns on the single connection, shared by the root view and transactions. */
  readonly #turns = new ConnectionTurns()
  /** Root view used outside transactions. */
  readonly #root: ICatalogKv

  /** Wraps an opened host and backend. */
  private constructor(host: { dispose(): Promise<unknown> }, store: unknown) {
    this.#host = host
    this.#store = store as IBackend
    this.#root = new RootKv(new CatalogKv(this.#store), this.#turns)
  }

  /** Opens `<dir>/catalog.sqlite`. */
  static async open(file: string): Promise<CatalogStore> {
    /** Storage host with the Bun sqlite backend. */
    const host = await createStorageHost({
      plugins: [sqliteBackendPlugin({ driver: bunSqliteDriver(file) })] as const
    })
    return new CatalogStore(host, host.backend('sqlite'))
  }

  /** Root view: every read and write outside a transaction. */
  get kv(): ICatalogKv {
    return this.#root
  }

  /** Reads a JSON value, or `fallback` when absent (older modules use this form). */
  async json<T>(key: string, fallback: T, kv: ICatalogKv = this.#root): Promise<T> {
    return (await kv.json<T>(key)) ?? fallback
  }

  /** Writes a JSON value (older modules use this form). */
  putJson(key: string, value: unknown, kv: ICatalogKv = this.#root): Promise<void> {
    return kv.put(key, value)
  }

  /** Reads bytes. */
  bytes(key: string): Promise<Uint8Array | null> {
    return this.#root.bytes(key)
  }

  /** Writes bytes. */
  putBytes(key: string, value: Uint8Array, kv: ICatalogKv = this.#root): Promise<void> {
    return kv.putBytes(key, value)
  }

  /**
   * Runs work in one storage transaction; every write inside commits or none does. The backend
   * wraps an error thrown by `run` in its own transaction failure; the error `run` threw is the
   * primary error, so it is rethrown unchanged (the backend's wrapper keeps it on `cause`).
   */
  async transaction<T>(run: (tx: ICatalogKv) => Promise<T>): Promise<T> {
    /** Error thrown by `run`, when it threw. */
    const thrown: { error?: unknown; set: boolean } = { set: false }
    try {
      return await this.#turns.exclusive(() => this.#begin(run, thrown))
    } catch (error) {
      throw thrown.set ? thrown.error : error
    }
  }

  /** Opens the backend transaction; `thrown` receives what `run` threw. */
  #begin<T>(
    run: (tx: ICatalogKv) => Promise<T>,
    thrown: { error?: unknown; set: boolean }
  ): Promise<T> {
    return this.#store.transaction((scope) => CatalogStore.#runIn(scope, run, thrown))
  }

  /** Runs the work on one scope view and remembers what it threw. */
  static async #runIn<T>(
    scope: IBackendChannels,
    run: (tx: ICatalogKv) => Promise<T>,
    thrown: { error?: unknown; set: boolean }
  ): Promise<T> {
    try {
      return await run(new CatalogKv(scope))
    } catch (error) {
      thrown.error = error
      thrown.set = true
      throw error
    }
  }

  /** Closes the database. */
  async close(): Promise<void> {
    await this.#host.dispose()
  }
}

/**
 * Writes a byte value that belongs to a scope (project or material owner scope) together with its
 * index record, so purging the scope can delete every byte value below it.
 */
export async function putScopedBytes(
  kv: ICatalogKv,
  scopePrefix: string,
  key: string,
  bytes: Uint8Array
): Promise<void> {
  await kv.putBytes(key, bytes)
  await kv.put(StoreKey.p.byteIndex(scopePrefix, key), key)
}
