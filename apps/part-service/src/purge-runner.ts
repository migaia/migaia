import type { AuditTrail } from './audit.ts'
import { collectBlob } from './assets.ts'
import { removeProjectGrants } from './identity/grants.ts'
import type { IProjectRef } from './project-core.ts'
import { prefixOf } from './project-core.ts'
import { purgeProject } from './purge.ts'
import type { IProjectRecord } from './records.ts'
import type { ScopeQueue } from './scope-queue.ts'
import type { CatalogStore, ICatalogKv } from './store.ts'
import { OrgText, StoreKey } from './text.ts'
import { purgeWorkspace, workspaceQueueKeys } from './workspace-trash.ts'

/** Collaborators of the scheduled purge. */
export type IPurgeRunnerOptions = {
  readonly store: CatalogStore
  readonly queue: ScopeQueue
  readonly audit: AuditTrail
  readonly clock: () => number
  readonly log: (message: string, fields: Readonly<Record<string, unknown>>) => void
  /** Called after the scan, before each due entry's transaction (tests interleave commands here). */
  readonly onDue?: (queueKey: string) => Promise<void>
}

/**
 * The scheduled purge: at start and every hour it scans the project and the workspace purge queue
 * from the earliest time up to now and purges each due entry in its own transaction, inside its
 * scope queue, after rereading the record (what was restored or deleted again is skipped). Failures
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

  /** One pass; returns the number of purged projects and workspaces. */
  run(): Promise<number> {
    this.#running ??= this.#pass().finally(() => {
      this.#running = undefined
    })
    return this.#running
  }

  /** Purges the due projects, then the due workspaces. */
  async #pass(): Promise<number> {
    /** Now. */
    const now = new Date(this.#options.clock()).toISOString()
    return (await this.#drain('purge/', now)) + (await this.#drain('purge-ws/', now))
  }

  /** Purges each due entry of one queue; returns how many were purged. */
  async #drain(queue: 'purge/' | 'purge-ws/', now: string): Promise<number> {
    /** Due entries, guarded against transient scan errors on the background timer. */
    let due: readonly { readonly key: string }[]
    try {
      due = await this.#options.store.kv.scan(queue, { until: `${queue}${now}\uffff` })
    } catch (error) {
      this.#options.log(OrgText.purgeFailed, { error: String(error) })
      return 0
    }
    /** Purged count. */
    let purged = 0
    for (const entry of due) {
      /** `<at>/<t>/<w>`, and `/<p>` in the project queue. */
      const [at, tenant, workspace, project] = entry.key
        .slice(queue.length)
        .split('/')
        .map(decodeURIComponent) as [string, string, string, string | undefined]
      if (at > now) continue
      try {
        await this.#options.onDue?.(entry.key)
        /** Asset hashes to check, when purged. */
        const hashes =
          project === undefined
            ? await this.#workspace(entry.key, tenant, workspace, now)
            : await this.#project(entry.key, { tenant, workspace, project }, now)
        if (hashes === undefined) continue
        purged += 1
        await this.#collect(tenant, hashes)
      } catch (error) {
        this.#options.log(OrgText.purgeFailed, { workspace, project, error: String(error) })
      }
    }
    return purged
  }

  /** Deletes the bytes of assets nothing holds any more. */
  async #collect(tenant: string, hashes: Iterable<string>): Promise<void> {
    for (const hash of hashes)
      try {
        await this.#options.store.transaction((tx) => collectBlob(tx, tenant, hash))
      } catch (error) {
        this.#options.log(OrgText.blobCheckFailed, { error: String(error) })
      }
  }

  /** Records one purge in the organization's log. */
  #audit(
    tx: ICatalogKv,
    tenant: string,
    now: string,
    targets: readonly { readonly module: string }[]
  ): Promise<unknown> {
    return this.#options.audit.append(
      tx,
      { tenant },
      {
        at: now,
        principal: 'catalog',
        actor: 'catalog',
        authorKind: 'generator',
        action: 'purge',
        targets: [...targets],
        outcome: 'ok'
      }
    )
  }

  /** Purges one project when it is still deleted and due. */
  #project(queueKey: string, ref: IProjectRef, now: string): Promise<string[] | undefined> {
    /** Prefix. */
    const prefix = prefixOf(ref)
    return this.#options.queue.run([prefix], () => this.#purgeQueued(queueKey, ref, prefix, now))
  }

  /** Purges one workspace when it is still deleted and due. */
  async #workspace(
    queueKey: string,
    tenant: string,
    workspace: string,
    now: string
  ): Promise<ReadonlySet<string> | undefined> {
    /** Queue keys of the workspace and its projects. */
    const keys = await workspaceQueueKeys(this.#options.store.kv, tenant, workspace)
    return this.#options.queue.run(keys, () =>
      this.#purgeWorkspace(queueKey, tenant, workspace, now)
    )
  }

  /** Runs the workspace purge transaction when its record is still the one queued. */
  #purgeWorkspace(
    queueKey: string,
    tenant: string,
    workspace: string,
    now: string
  ): Promise<ReadonlySet<string> | undefined> {
    return this.#options.store.transaction(async (tx) => {
      // Restoring removes the queue key in the transaction that brings the record back.
      if ((await tx.json(queueKey)) === undefined) return undefined
      /** Collectable hashes. */
      const found = await purgeWorkspace(tx, tenant, workspace)
      await tx.remove(queueKey)
      await this.#audit(tx, tenant, now, [{ module: workspace }])
      return found
    })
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
      await this.#audit(tx, ref.tenant, now, [])
      return found
    })
  }
}
