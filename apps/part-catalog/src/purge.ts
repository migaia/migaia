import type { AuditTrail } from './audit.ts'
import { collectBlob, addHolder } from './assets.ts'
import { removeProjectGrants } from './identity/grants.ts'
import type { IProjectRef } from './project-core.ts'
import { prefixOf } from './project-core.ts'
import type { IAssetRecord, IProjectRecord } from './records.ts'
import type { ScopeQueue } from './scope-queue.ts'
import type { CatalogStore, ICatalogKv } from './store.ts'
import { OrgText, StoreKey } from './text.ts'
import { UsageIndex } from './usage-index.ts'

/**
 * Deletes every key of a project (drafts, history, snapshots, modules, asset records and the
 * project record), its usage reverse keys (with material counts), its conflict and project index
 * entries, and its asset snapshot counts and record holders. Returns the asset hashes whose bytes
 * may now be collectable. Byte values are found through the byte index records written with every
 * project byte value. Idempotent; linear in the deleted keys. It checks neither state nor
 * permission: the scheduled purge rereads the project before calling it.
 */
export async function purgeProject(
  tx: ICatalogKv,
  tenant: string,
  workspace: string,
  project: string
): Promise<string[]> {
  /** Project. */
  const ref: IProjectRef = { tenant, workspace, project }
  /** Prefix. */
  const prefix = prefixOf(ref)
  await new UsageIndex(tx, ref, prefix).clear()
  /** Hashes to check. */
  const hashes = new Set<string>()
  for (const entry of await tx.scan<{ assets?: string[] }>(StoreKey.p.snapshotMetaPrefix(prefix))) {
    for (const asset of entry.value.assets ?? []) {
      /** Counter key. */
      const key = StoreKey.org.assetSnapRef(tenant, asset)
      await tx.put(key, Math.max(0, ((await tx.json<number>(key)) ?? 0) - 1))
      hashes.add(asset)
    }
  }
  // Every byte value of the project (snapshots, uploaded and draft modules, project material
  // builds) has an index record; uploaded modules no snapshot names are found the same way.
  for (const entry of await tx.scan<string>(StoreKey.p.byteIndexPrefix(prefix)))
    await tx.removeBytes(entry.value)
  for (const entry of await tx.scan<IAssetRecord>(StoreKey.p.assetPrefix(prefix))) {
    if (entry.value.deleted !== true) await addHolder(tx, tenant, entry.value.hash, -1)
    hashes.add(entry.value.hash)
  }
  await tx.removePrefix(`${prefix}/`)
  await tx.remove(StoreKey.org.conflict(tenant, workspace, project))
  await tx.remove(StoreKey.projectIndex(tenant, workspace, project))
  return [...hashes]
}

/** Collaborators of the scheduled purge. */
export type IPurgeRunnerOptions = {
  readonly store: CatalogStore
  readonly queue: ScopeQueue
  readonly audit: AuditTrail
  readonly clock: () => number
  readonly log: (message: string, fields: Readonly<Record<string, unknown>>) => void
  /** Called after the scan, before each due project's transaction (tests interleave commands here). */
  readonly onDue?: (queueKey: string) => Promise<void>
}

/**
 * The scheduled project purge: at start and every hour it scans the `purge/` queue from the
 * earliest time up to now and purges each due project in its own transaction, inside that project's
 * scope queue, after rereading the record (a restored or re-deleted project is skipped). Failures
 * are reported and the queue key stays for the next run.
 */
export class PurgeRunner {
  /** Collaborators. */
  readonly #options: IPurgeRunnerOptions
  /** Interval timer. */
  #timer: ReturnType<typeof setInterval> | undefined
  /** Run in progress. */
  #running: Promise<number> | undefined

  /** Binds the collaborators. */
  constructor(options: IPurgeRunnerOptions) {
    this.#options = options
  }

  /** Starts the hourly schedule (with one run now). */
  start(intervalMs: number): void {
    this.#runSafely()
    this.#timer = setInterval(() => this.#runSafely(), intervalMs)
  }

  /** Triggers one purge pass and reports unexpected rejections to the service log. */
  #runSafely(): void {
    void this.run().catch((error) => {
      this.#options.log(OrgText.purgeFailed, { error: String(error) })
    })
  }

  /** Stops the schedule and waits for a running pass. */
  async stop(): Promise<void> {
    if (this.#timer !== undefined) clearInterval(this.#timer)
    this.#timer = undefined
    await this.#running?.catch(() => undefined)
  }

  /** One pass; returns the number of purged projects. */
  run(): Promise<number> {
    this.#running ??= this.#pass().finally(() => {
      this.#running = undefined
    })
    return this.#running
  }

  /** Scans due entries and purges each. */
  async #pass(): Promise<number> {
    /** Now. */
    const now = new Date(this.#options.clock()).toISOString()
    /** Due entries, guarded against transient scan errors on the background timer. */
    let due: readonly { readonly key: string }[]
    try {
      due = await this.#options.store.kv.scan('purge/', { until: `purge/${now}\uffff` })
    } catch (error) {
      this.#options.log(OrgText.purgeFailed, { error: String(error) })
      return 0
    }
    /** Purged count. */
    let purged = 0
    for (const entry of due) {
      /** `<at>/<t>/<w>/<p>`. */
      const [at, tenant, workspace, project] = entry.key
        .slice('purge/'.length)
        .split('/')
        .map(decodeURIComponent) as [string, string, string, string]
      if (at > now) continue
      try {
        await this.#options.onDue?.(entry.key)
        if (await this.#one(entry.key, { tenant, workspace, project }, now)) purged += 1
      } catch (error) {
        this.#options.log(OrgText.purgeFailed, { project, error: String(error) })
      }
    }
    return purged
  }

  /** Purges one project when it is still deleted and due. */
  async #one(queueKey: string, ref: IProjectRef, now: string): Promise<boolean> {
    /** Prefix. */
    const prefix = prefixOf(ref)
    /** Hashes to check after the commit, when purged. */
    const hashes = await this.#options.queue.run([prefix], () =>
      this.#purgeQueued(queueKey, ref, prefix, now)
    )
    if (hashes === undefined) return false
    for (const hash of hashes)
      try {
        await this.#options.store.transaction((tx) => collectBlob(tx, ref.tenant, hash))
      } catch (error) {
        this.#options.log(OrgText.blobCheckFailed, { error: String(error) })
      }
    return true
  }

  /** Runs the project purge transaction when the project record is still deleted and due. */
  #purgeQueued(
    queueKey: string,
    ref: IProjectRef,
    prefix: string,
    now: string
  ): Promise<string[] | undefined> {
    return this.#options.store.transaction(async (tx) => {
      /** Reread record. */
      const record = await tx.json<IProjectRecord>(StoreKey.p.record(prefix))
      if (
        (await tx.json(queueKey)) === undefined ||
        record?.deletedAt === undefined ||
        (record.purgeAt ?? '') > now
      )
        return undefined
      /** Collectable hashes. */
      const found = await purgeProject(tx, ref.tenant, ref.workspace, ref.project)
      await removeProjectGrants(tx, ref.tenant, ref.workspace, ref.project)
      await tx.remove(queueKey)
      await this.#options.audit.append(
        tx,
        { tenant: ref.tenant },
        {
          at: now,
          principal: 'catalog',
          actor: 'catalog',
          authorKind: 'generator',
          action: 'purge',
          targets: [],
          outcome: 'ok'
        }
      )
      return found
    })
  }
}
