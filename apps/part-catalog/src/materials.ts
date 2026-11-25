import {
  collectDefinitions,
  DataDefinitionKind,
  descriptorView,
  hashBytes,
  isScopedMaterialId,
  materialCategoryOf,
  type IDescriptor,
  type IRemoteModuleRef
} from '@migaia/part-contract'
import { formatVersionRef } from '@migaia/part-contract/commands'
import type {
  IMaterialRevision,
  IMaterialSummary,
  IVersionNote
} from '@migaia/part-contract/commands'
import { CatalogFailure, Code } from './failure.ts'
import { HistoryIndex, type IAuthor } from './history-index.ts'
import type { IProjectRef } from './project-core.ts'
import type { IMaterialRecord, IRevisionRecord, IWorkingCopy } from './records.ts'
import { putScopedBytes, type ICatalogKv } from './store.ts'
import { StoreKey } from './text.ts'

/** Kinds that hold data only (no module): the contract's data definition kinds. */
export const DATA_KINDS: ReadonlySet<string> = new Set(Object.keys(DataDefinitionKind))

/** Kinds that need a remote module. */
export const REMOTE_KINDS: ReadonlySet<string> = new Set([
  'derive',
  'effect',
  'enhancer',
  'resource'
])

/** Scope of an online material: level, id and the key prefix that owns it. */
export type IMaterialScope = {
  readonly level: 'tenant' | 'workspace' | 'project'
  readonly id: string
  readonly prefix: string
}

/** Scope prefix letters of the id grammar; a fixed table of three. */
const PREFIX_LEVEL = { t: 'tenant', w: 'workspace', p: 'project' } as const

/**
 * Scope of an online material id inside the route tenant and workspace: `t-<T>` (the route tenant
 * only), `w-<W>` (any workspace of the tenant), `p-<P>` (a project of the route workspace).
 * Undefined for ids outside the grammar or another tenant.
 */
export function scopeOfId(
  id: string,
  tenant: string,
  workspace: string
): IMaterialScope | undefined {
  if (!isScopedMaterialId(id)) return undefined
  /** Level letter and scope id. */
  const level = PREFIX_LEVEL[id[0] as keyof typeof PREFIX_LEVEL]
  const scopeId = id.slice(2, id.indexOf('.'))
  if (level === 'tenant')
    return scopeId === tenant
      ? { level, id: scopeId, prefix: StoreKey.tenant.scope(tenant) }
      : undefined
  if (level === 'workspace')
    return { level, id: scopeId, prefix: StoreKey.workspaceScope(tenant, scopeId) }
  return { level, id: scopeId, prefix: StoreKey.projectScope(tenant, workspace, scopeId) }
}

/** True when a project lies inside a material's defining scope (draft revisions are visible). */
export function insideScope(scope: IMaterialScope, project: IProjectRef): boolean {
  if (scope.level === 'tenant') return true
  if (scope.level === 'workspace') return scope.id === project.workspace
  return scope.id === project.project
}

/** True when a material is part of a project's visible union (tenant, its workspace, itself). */
export function visibleFrom(scope: IMaterialScope, project: IProjectRef): boolean {
  return insideScope(scope, project)
}

/** Content hashed into a revision. */
export function revisionHash(content: IWorkingCopy): Promise<string> {
  return hashBytes(new TextEncoder().encode(JSON.stringify(content)))
}

/**
 * Materials a descriptor depends on: tags and bindings of a fragment body (through
 * `collectDefinitions` on a one-node blueprint) and model relation targets; first occurrence each.
 */
export function dependsOnOf(descriptor: IDescriptor): string[] {
  /** Ids found. */
  const found = new Set<string>()
  if (descriptor.fragment !== undefined)
    for (const id of collectDefinitions(
      [{ id: descriptor.id, version: 1, root: descriptor.fragment.node }],
      descriptorView([])
    ))
      found.add(id)
  for (const relation of Object.values(descriptor.model?.relations ?? {}))
    found.add(relation.target)
  found.delete(descriptor.id)
  return [...found]
}

/** Status of a descriptor (deprecation lives only on the descriptor). */
export function statusOf(descriptor: IDescriptor | undefined): 'active' | 'deprecated' {
  return (descriptor as { status?: string } | undefined)?.status === 'deprecated'
    ? 'deprecated'
    : 'active'
}

/** Revision output with its lifecycle relative to the material's active pointer. */
export function revisionOutput(
  record: IMaterialRecord,
  revision: IRevisionRecord
): IMaterialRevision {
  return {
    materialId: revision.materialId,
    revision: revision.revision,
    lifecycle: record.active === revision.revision ? 'active' : 'draft',
    origin: revision.origin,
    descriptor: revision.descriptor,
    ...(revision.module === undefined ? {} : { module: revision.module }),
    note: revision.note,
    createdAt: revision.createdAt
  }
}

/**
 * One online material inside a transaction: its record, revisions, working copy and history, all
 * below the scope prefix that owns it.
 */
export class Material {
  /** Transaction view. */
  readonly #kv: ICatalogKv
  /** Material id. */
  readonly id: string
  /** Owning scope. */
  readonly scope: IMaterialScope
  /** History owner prefix (revisions, working copy, events). */
  readonly owner: string

  /** Binds to one material. */
  constructor(kv: ICatalogKv, id: string, scope: IMaterialScope) {
    this.#kv = kv
    this.id = id
    this.scope = scope
    this.owner = StoreKey.mat.owner(scope.prefix, id)
  }

  /** History of the material. */
  get history(): HistoryIndex {
    return new HistoryIndex(this.#kv, this.owner)
  }

  /** Record, or undefined. */
  record(): Promise<IMaterialRecord | undefined> {
    return this.#kv.json<IMaterialRecord>(StoreKey.mat.record(this.scope.prefix, this.id))
  }

  /** Record, or `MATERIAL_NOT_FOUND`. */
  async required(): Promise<IMaterialRecord> {
    /** Record. */
    const record = await this.record()
    if (record === undefined) throw new CatalogFailure(Code.materialNotFound)
    return record
  }

  /** Record after an optimistic version check. */
  async at(expectedVersion: number): Promise<IMaterialRecord> {
    /** Record. */
    const record = await this.required()
    if (record.version !== expectedVersion) throw new CatalogFailure(Code.versionConflict)
    return record
  }

  /** Writes the record. */
  put(record: IMaterialRecord): Promise<void> {
    return this.#kv.put(StoreKey.mat.record(this.scope.prefix, this.id), record)
  }

  /** One revision, or undefined. */
  revision(hash: string): Promise<IRevisionRecord | undefined> {
    return this.#kv.json<IRevisionRecord>(StoreKey.mat.revision(this.owner, hash))
  }

  /** Working copy. */
  async working(): Promise<IWorkingCopy> {
    return (await this.#kv.json<IWorkingCopy>(StoreKey.mat.working(this.owner))) as IWorkingCopy
  }

  /** Writes the working copy. */
  putWorking(copy: IWorkingCopy): Promise<void> {
    return this.#kv.put(StoreKey.mat.working(this.owner), copy)
  }

  /** Module bytes of a revision build. */
  bytes(file: string): Promise<Uint8Array | null> {
    return this.#kv.bytes(`${this.owner}/bytes/${encodeURIComponent(file)}`)
  }

  /** Stores module bytes of a revision build. */
  putBytes(file: string, bytes: Uint8Array): Promise<void> {
    return putScopedBytes(
      this.#kv,
      this.scope.prefix,
      `${this.owner}/bytes/${encodeURIComponent(file)}`,
      bytes
    )
  }

  /**
   * Writes a revision (or returns the existing one with the same content), with its sequence key
   * and timeline event; `record` gets `latest` and `seq` updated by the caller.
   */
  async addRevision(
    record: Pick<IMaterialRecord, 'seq'>,
    content: IWorkingCopy,
    meta: {
      readonly origin: IRevisionRecord['origin']
      readonly from?: string
      readonly note: IVersionNote
      readonly author: IAuthor
      readonly built?: IRemoteModuleRef
      readonly now: string
      readonly reuse: boolean
    }
  ): Promise<{ readonly revision: IRevisionRecord; readonly created: boolean }> {
    /** Content hash. */
    const hash = await revisionHash(content)
    /** Existing revision. */
    const existing = await this.revision(hash)
    if (existing !== undefined && meta.reuse) return { revision: existing, created: false }
    /** Timeline counter. */
    const counter = await this.history.next(meta.now)
    /** Revision. */
    const revision: IRevisionRecord = {
      materialId: this.id,
      revision: hash,
      seq: record.seq + 1,
      lifecycle: 'draft',
      origin: meta.origin,
      ...(meta.from === undefined ? {} : { from: meta.from }),
      descriptor: content.descriptor,
      ...(content.module === undefined ? {} : { module: content.module }),
      ...(meta.built === undefined ? {} : { built: meta.built }),
      author: meta.author.id,
      authorKind: meta.author.kind,
      note: { ...meta.note, createdAt: counter.at },
      createdAt: counter.at
    }
    if (existing === undefined)
      await this.#kv.put(StoreKey.mat.revision(this.owner, hash), revision)
    await this.#kv.put(StoreKey.mat.revisionSeq(this.owner, revision.seq), hash)
    await this.history.append({
      seq: counter.seq,
      ref: `${formatVersionRef({ type: 'revision', materialId: this.id, hash })}`,
      kind: 'checkpoint',
      origin: meta.origin,
      contentHash: hash,
      ...(meta.from === undefined ? {} : { from: meta.from }),
      note: revision.note,
      at: counter.at
    })
    return { revision: existing ?? revision, created: true }
  }

  /** Appends an activate or deprecate event. */
  async event(
    kind: 'activate' | 'deprecate',
    hash: string,
    note: IVersionNote,
    now: string
  ): Promise<void> {
    /** Counter. */
    const counter = await this.history.next(now)
    await this.history.append({
      seq: counter.seq,
      ref: `${kind}:${this.id}#${hash}@${counter.seq}`,
      kind,
      contentHash: hash,
      note: { ...note, createdAt: counter.at },
      at: counter.at
    })
  }

  /** Summary output. */
  async summary(record: IMaterialRecord): Promise<IMaterialSummary> {
    /** Descriptor of the active (else latest) revision. */
    const descriptor = (await this.revision(record.active ?? record.latest))?.descriptor
    /** Category. */
    const category = descriptor === undefined ? undefined : materialCategoryOf(descriptor)
    /** Replacement. */
    const replacedBy = (descriptor as { replacedBy?: string } | undefined)?.replacedBy
    return {
      id: record.id,
      kind: record.kind,
      ...(category === undefined ? {} : { category }),
      scope: { level: record.scope.level, id: record.scope.id },
      status: statusOf(descriptor),
      ...(replacedBy === undefined ? {} : { replacedBy }),
      ...(typeof descriptor?.title === 'string' ? { title: descriptor.title } : {}),
      ...(record.active === undefined ? {} : { active: record.active }),
      version: record.version,
      usageCount: record.usageCount
    }
  }
}
