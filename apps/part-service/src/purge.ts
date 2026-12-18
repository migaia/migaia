import { addHolder } from './assets.ts'
import { CatalogFailure, Code } from './failure.ts'
import { removeProjectGrants } from './identity/grants.ts'
import { LibraryKey } from './libraries.ts'
import type { IProjectRef } from './project-core.ts'
import { prefixOf } from './project-core.ts'
import type { IAssetRecord, IProjectRecord } from './records.ts'
import { type IStepTable, PROJECT_REMOVAL, REMOVAL, runSteps, Time } from './service-rules.ts'
import type { ICatalogKv } from './store.ts'
import { OrgText, StoreKey } from './text.ts'

/**
 * Deleted projects. What happens, in which order, is listed in the `project-removal` rules; this
 * module holds one small function per step name.
 */

/** Purge time of something deleted at `now` (both ISO). */
export function purgeTimeFrom(now: string): string {
  return new Date(Date.parse(now) + REMOVAL.keepDays * Time.day).toISOString()
}

/** Step names of one list in the `project-removal` rules. */
type IProjectStep<A extends keyof typeof PROJECT_REMOVAL> =
  (typeof PROJECT_REMOVAL)[A]['steps'][number]

/** A project being deleted or restored; the steps change `record`. */
export type IProjectChange = {
  readonly tx: ICatalogKv
  readonly ref: IProjectRef
  record: IProjectRecord
  readonly deletedBy: string
  readonly now: string
  readonly purgeAt: string
  /** Ends the editor sessions open on the project. */
  readonly endSessions: () => Promise<unknown>
}

/** What each refusal of a project delete checks. */
const DELETE_REFUSALS: IStepTable<
  (typeof PROJECT_REMOVAL)['delete']['refuse'][number],
  { readonly project: string; readonly confirm: string }
> = {
  'name-not-typed': ({ project, confirm }) => {
    if (confirm !== project) throw confirmFailure(OrgText.confirmMismatch)
  }
}

/** What each step of a project delete does. */
const DELETE_STEPS: IStepTable<IProjectStep<'delete'>, IProjectChange> = {
  'mark-deleted': (change) => {
    change.record = {
      ...change.record,
      deletedAt: change.now,
      deletedBy: change.deletedBy,
      purgeAt: change.purgeAt
    }
  },
  'schedule-purge': ({ tx, ref, purgeAt }) => tx.put(queueKeyOf(ref, purgeAt), {}),
  'end-editor-sessions': ({ endSessions }) => endSessions()
}

/** What each step of a project restore does. */
const RESTORE_STEPS: IStepTable<IProjectStep<'restore'>, IProjectChange> = {
  'clear-mark': (change) => {
    /** Record without delete marks. */
    const { deletedAt: _at, deletedBy: _by, purgeAt: _purgeAt, ...rest } = change.record
    change.record = rest
  },
  'cancel-purge': ({ tx, ref, purgeAt }) => tx.remove(queueKeyOf(ref, purgeAt))
}

/** A project being purged. */
type IProjectPurge = {
  readonly tx: ICatalogKv
  readonly ref: IProjectRef
  readonly prefix: string
  readonly record: IProjectRecord | undefined
  /** Asset hashes whose bytes may be collectable afterwards. */
  readonly hashes: Set<string>
}

/** What each step of a project purge removes. */
const PURGE_STEPS: IStepTable<IProjectStep<'purge'>, IProjectPurge> = {
  access: ({ tx, ref }) => removeProjectGrants(tx, ref.tenant, ref.workspace, ref.project),
  files: async ({ tx, prefix }) => {
    for (const entry of await tx.scan<string>(StoreKey.p.byteIndexPrefix(prefix)))
      await tx.removeBytes(entry.value)
  },
  assets: async ({ tx, ref, prefix, hashes }) => {
    for (const entry of await tx.scan<IAssetRecord>(StoreKey.p.assetPrefix(prefix))) {
      if (entry.value.deleted !== true) await addHolder(tx, ref.tenant, entry.value.hash, -1)
      hashes.add(entry.value.hash)
    }
  },
  // An organization library is also found through a tenant-wide pointer.
  'library-entry': async ({ tx, ref, record }) => {
    if (record?.kind === 'library' && record.libraryScope === 'tenant')
      await tx.remove(LibraryKey.tenantIndex(ref.tenant, ref.project))
  },
  'remaining-keys': ({ tx, prefix }) => tx.removePrefix(`${prefix}/`),
  'conflict-entry': ({ tx, ref }) =>
    tx.remove(StoreKey.org.conflict(ref.tenant, ref.workspace, ref.project)),
  'list-entry': ({ tx, ref }) =>
    tx.remove(StoreKey.projectIndex(ref.tenant, ref.workspace, ref.project)),
  'purge-entry': async ({ tx, ref, record }) => {
    if (record?.purgeAt !== undefined) await tx.remove(queueKeyOf(ref, record.purgeAt))
  }
}

/** Purge queue key of a project. */
function queueKeyOf(ref: IProjectRef, purgeAt: string): string {
  return StoreKey.purgeQueue(purgeAt, ref.tenant, ref.workspace, ref.project)
}

/** Refusal of a delete whose typed name does not match. */
export function confirmFailure(message: string): CatalogFailure {
  return new CatalogFailure(Code.commandInputInvalid, {
    extra: { issues: [{ path: 'confirm', message }] }
  })
}

/** Throws when deleting `project` is refused. */
export function refuseProjectDelete(project: string, confirm: string): Promise<void> {
  return runSteps(PROJECT_REMOVAL.delete.refuse, DELETE_REFUSALS, { project, confirm })
}

/** Deletes a project; returns its record, which the caller writes. */
export async function trashProject(change: IProjectChange): Promise<IProjectRecord> {
  await runSteps(PROJECT_REMOVAL.delete.steps, DELETE_STEPS, change)
  return { ...change.record, version: change.record.version + 1 }
}

/** Brings a deleted project back; returns its record, which the caller writes. */
export async function restoreTrashedProject(change: IProjectChange): Promise<IProjectRecord> {
  await runSteps(PROJECT_REMOVAL.restore.steps, RESTORE_STEPS, change)
  return { ...change.record, version: change.record.version + 1 }
}

/** Removes a project for good. Returns the asset hashes whose bytes may now be collectable. */
export async function purgeProject(tx: ICatalogKv, ref: IProjectRef): Promise<string[]> {
  /** Prefix. */
  const prefix = prefixOf(ref)
  /** Hashes to check. */
  const hashes = new Set<string>()
  /** Record, read before the steps remove it. */
  const record = await tx.json<IProjectRecord>(StoreKey.p.record(prefix))
  await runSteps(PROJECT_REMOVAL.purge.steps, PURGE_STEPS, { tx, ref, prefix, record, hashes })
  return [...hashes]
}
