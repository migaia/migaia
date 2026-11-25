import { formatAssetRef, hashBytes, parseAssetRef, rewriteAssetRefs } from '@migaia/part-contract'
import type { ICommandInput } from '@migaia/part-contract/commands'
import {
  addHolder,
  assetOutput,
  AssetType,
  collectBlob,
  imageSize,
  limitOf,
  sniffAsset
} from '../assets.ts'
import type { IByteContext, IByteHandlers } from '../command-http.ts'
import { blueprintHash } from '../drafts.ts'
import { CatalogFailure, Code } from '../failure.ts'
import { authorOf } from '../history-index.ts'
import { factOf, prefixOf, type ICatalogCore, type IProjectRef } from '../project-core.ts'
import { ProjectWork, type IDraftHooks } from '../project-work.ts'
import type { IAssetRecord, IProjectRecord } from '../records.ts'
import type { CatalogStore, ICatalogKv } from '../store.ts'
import { ByteHeader, OrgText, StoreKey, WRITE_LIMIT_PER_MINUTE } from '../text.ts'
import type { IUsageEntry } from '../usage-index.ts'
import type { IAfterCommit, ICommandContext, ICommandHandlers, ICommandOutcome } from './context.ts'
import type { CommandEngine } from './engine.ts'

/**
 * Validates an uploaded asset name: non-whitespace, 1..200 Unicode code points, no ASCII/C1 control
 * characters, and no forward/backward path separators.
 */
function isValidAssetName(name: string): boolean {
  if (name.trim().length === 0) return false
  /** Count of Unicode code points in `name`. */
  let count = 0
  for (const ch of name) {
    count += 1
    /** Unicode code point of the character. */
    const cp = ch.codePointAt(0) as number
    if (cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f)) return false
    if (ch === '/' || ch === '\\') return false
  }
  return count >= 1 && count <= 200
}

/** Project of a byte route. */
function refOf(context: IByteContext): IProjectRef {
  return {
    tenant: context.params.tenant as string,
    workspace: context.params.workspace as string,
    project: context.params.project as string
  }
}

/**
 * Asset commands and byte routes: content-addressed uploads stored once per tenant, project-scope
 * records, list/get/describe/usages/delete/replace, the credentialed project read and the public
 * read of published assets. Byte cleanup runs after commits and only when nothing refers to the
 * bytes.
 */
export class AssetCommands {
  /** Shared collaborators. */
  readonly #core: ICatalogCore
  /** Draft hooks (usage index) for `asset.replace`. */
  readonly #hooks: IDraftHooks

  /** Binds the table. */
  constructor(core: ICatalogCore, hooks: IDraftHooks) {
    this.#core = core
    this.#hooks = hooks
  }

  /** Handler table. */
  table(): ICommandHandlers {
    return {
      'asset.list': { run: (c, i: ICommandInput<'asset.list'>) => this.list(c, i) },
      'asset.get': { run: (c, i: ICommandInput<'asset.get'>) => this.get(c, i) },
      'asset.describe': { run: (c, i: ICommandInput<'asset.describe'>) => this.describe(c, i) },
      'asset.usages': { run: (c, i: ICommandInput<'asset.usages'>) => this.usages(c, i) },
      'asset.delete': { run: (c, i: ICommandInput<'asset.delete'>) => this.remove(c, i) },
      'asset.replace': { run: (c, i: ICommandInput<'asset.replace'>) => this.replace(c, i) }
    }
  }

  /** Project of a project-level call. */
  static #ref(context: ICommandContext, project: string): IProjectRef {
    return {
      tenant: context.scope.tenant as string,
      workspace: context.scope.workspace as string,
      project
    }
  }

  /** Undeleted record of the project, or `ASSET_NOT_FOUND`. */
  static async #record(kv: ICatalogKv, ref: IProjectRef, hash: string): Promise<IAssetRecord> {
    /** Record. */
    const record = await kv.json<IAssetRecord>(StoreKey.p.asset(prefixOf(ref), hash))
    if (record === undefined || record.deleted === true)
      throw new CatalogFailure(Code.assetNotFound)
    return record
  }

  /** Usage entries of an asset in one project (draft and environment layers). */
  static async #usages(kv: ICatalogKv, ref: IProjectRef, hash: string): Promise<IUsageEntry[]> {
    return (
      await kv.scan<IUsageEntry>(
        `${StoreKey.org.usagePrefix(ref.tenant, `asset:${hash}`)}${encodeURIComponent(ref.workspace)}/${encodeURIComponent(ref.project)}/`
      )
    ).map((entry) => entry.value)
  }

  /** `asset.list`: undeleted records of the project, filtered by type and name. */
  async list(
    context: ICommandContext,
    input: ICommandInput<'asset.list'>
  ): Promise<ICommandOutcome> {
    /** Prefix. */
    const prefix = StoreKey.p.assetPrefix(prefixOf(AssetCommands.#ref(context, input.project)))
    /** Limit. */
    const limit = input.limit ?? 50
    /** Matched records collected across scans until `limit + 1` or key exhaustion. */
    const matched: { readonly key: string; readonly value: ReturnType<typeof assetOutput> }[] = []
    /** Exclusive cursor key advancing through storage batches. */
    let after = input.cursor === undefined ? undefined : prefix + input.cursor
    while (matched.length <= limit) {
      /** Batch of `limit + 1` records starting after `after`. */
      const batch = await context.tx.scan<IAssetRecord>(prefix, {
        ...(after === undefined ? {} : { after }),
        limit: limit + 1
      })
      if (batch.length === 0) break
      for (const entry of batch) {
        after = entry.key
        /** Record in this entry. */
        const record = entry.value
        if (
          record.deleted !== true &&
          (input.type === undefined || record.type.startsWith(input.type)) &&
          (input.query === undefined || record.name.includes(input.query))
        ) {
          matched.push({ key: entry.key, value: assetOutput(record) })
          if (matched.length > limit) break
        }
      }
      if (batch.length < limit + 1) break
    }
    /** True when another matched page exists past `limit`. */
    const hasMore = matched.length > limit
    /** Entries belonging to this page. */
    const page = hasMore ? matched.slice(0, limit) : matched
    /** Asset views for output. */
    const items = page.map((item) => item.value)
    /** Last key included on this page. */
    const last = page.at(-1)?.key
    return {
      output: hasMore && last !== undefined ? { items, next: last.slice(prefix.length) } : { items }
    }
  }

  /** `asset.get`. */
  async get(context: ICommandContext, input: ICommandInput<'asset.get'>): Promise<ICommandOutcome> {
    /** Record. */
    const record = await AssetCommands.#record(
      context.tx,
      AssetCommands.#ref(context, input.project),
      input.id
    )
    return { output: { asset: assetOutput(record), ref: formatAssetRef(record.hash) } }
  }

  /** `asset.describe`: name and note with an optimistic version. */
  async describe(
    context: ICommandContext,
    input: ICommandInput<'asset.describe'>
  ): Promise<ICommandOutcome> {
    if (input.name !== undefined && !isValidAssetName(input.name))
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'name', message: OrgText.assetNameInvalid }] }
      })
    /** Project. */
    const ref = AssetCommands.#ref(context, input.project)
    /** Record. */
    const record = await AssetCommands.#record(context.tx, ref, input.id)
    if (record.version !== input.expectedVersion) throw new CatalogFailure(Code.versionConflict)
    /** Next record. */
    const next: IAssetRecord = {
      ...record,
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.note === undefined ? {} : { note: input.note }),
      version: record.version + 1
    }
    await context.tx.put(StoreKey.p.asset(prefixOf(ref), input.id), next)
    return { output: { asset: assetOutput(next) } }
  }

  /** `asset.usages`: draft and environment positions in the project. */
  async usages(
    context: ICommandContext,
    input: ICommandInput<'asset.usages'>
  ): Promise<ICommandOutcome> {
    /** Project. */
    const ref = AssetCommands.#ref(context, input.project)
    await AssetCommands.#record(context.tx, ref, input.id)
    return {
      output: {
        items: (await AssetCommands.#usages(context.tx, ref, input.id)).map((usage) => ({
          project: usage.project,
          layer: usage.layer === 'draft' ? 'draft' : usage.layer.slice('env:'.length),
          reference: {
            id: input.id,
            kind: 'asset',
            blueprint: usage.blueprint,
            address: usage.address,
            path: usage.path
          }
        }))
      }
    }
  }

  /**
   * `asset.delete`: referenced assets stay unless `force`; a deleted record disappears from lists
   * and resolution, and the bytes are checked for cleanup after the commit.
   */
  async remove(
    context: ICommandContext,
    input: ICommandInput<'asset.delete'>
  ): Promise<ICommandOutcome> {
    /** Project. */
    const ref = AssetCommands.#ref(context, input.project)
    /** Record. */
    const record = await AssetCommands.#record(context.tx, ref, input.id)
    /** Usage count. */
    const usages = (await AssetCommands.#usages(context.tx, ref, input.id)).length
    if (usages > 0 && input.force !== true)
      return { output: { deleted: false, usages, retained: false } }
    await context.tx.put(StoreKey.p.asset(prefixOf(ref), input.id), { ...record, deleted: true })
    await addHolder(context.tx, ref.tenant, input.id, -1)
    /** Whether something else keeps the bytes. */
    const retained =
      ((await context.tx.json<number>(StoreKey.org.assetHolders(ref.tenant, input.id))) ?? 0) > 0 ||
      ((await context.tx.json<number>(StoreKey.org.assetSnapRef(ref.tenant, input.id))) ?? 0) > 0 ||
      usages > 0
    /** Store. */
    const store = context.store
    return {
      output: { deleted: true, usages, retained },
      audit: { tenant: ref.tenant, workspace: ref.workspace, project: ref.project },
      afterCommit: [blobTask(store, ref.tenant, input.id)]
    }
  }

  /**
   * `asset.replace`: every draft position of `from` (from the usage index) rewritten to `to` as one
   * draft edit with a save checkpoint; no position means no change.
   */
  async replace(
    context: ICommandContext,
    input: ICommandInput<'asset.replace'>
  ): Promise<ICommandOutcome> {
    if (input.from === input.to)
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'to', message: OrgText.sameAsset }] }
      })
    /** Work. */
    const work = new ProjectWork(this.#core, context, input.project, this.#hooks)
    await AssetCommands.#record(context.tx, work.ref, input.to)
    /** Draft. */
    const draft = await work.draftAt(input.expectedVersion)
    /** Draft positions. */
    const positions = (await AssetCommands.#usages(context.tx, work.ref, input.from)).filter(
      (usage) => usage.layer === 'draft'
    )
    if (positions.length === 0) return { output: { draftVersion: draft.version, changed: [] } }
    /** Blueprints to rewrite. */
    const ids = new Set(positions.map((usage) => usage.blueprint))
    /** Artifacts. */
    const artifacts = []
    for (const entry of draft.blueprints) {
      if (!ids.has(entry.id)) continue
      artifacts.push({
        kind: 'blueprint' as const,
        id: entry.id,
        base: await blueprintHash(entry.document),
        patch: [
          {
            op: 'replace' as const,
            path: '',
            value: rewriteAssetRefs(entry.document, (hash) =>
              formatAssetRef(hash === input.from ? input.to : hash)
            )
          }
        ]
      })
    }
    /** Applied edit. */
    const applied = await work.apply(draft, artifacts, input.note)
    if (!applied.result.ok) throw new CatalogFailure(Code.versionConflict)
    return {
      output: {
        draftVersion: applied.draft.version,
        ...(applied.checkpoint === undefined ? {} : { checkpoint: applied.checkpoint }),
        changed: positions.map((usage) => ({
          blueprint: usage.blueprint,
          address: usage.address,
          pointer: usage.path
        }))
      },
      audit: work.audit,
      afterCommit: work.after
    }
  }

  /** Byte route handlers. */
  bytes(engine: CommandEngine, store: CatalogStore): IByteHandlers {
    return {
      assetUpload: (c) => this.#upload(engine, store, c),
      assetRead: (c) => this.#read(store, c),
      publicAsset: (c) => this.#publicRead(store, c)
    }
  }

  /** `PUT …/assets/:hash`: checked bytes once per tenant and the project record. */
  async #upload(
    engine: CommandEngine,
    store: CatalogStore,
    context: IByteContext
  ): Promise<Response> {
    /** Declared name. */
    let name: string
    try {
      name = decodeURIComponent(context.request.headers.get(ByteHeader.assetName) ?? '')
    } catch (error) {
      throw new CatalogFailure(Code.requestInvalid, { status: 400, cause: error })
    }
    if (!isValidAssetName(name)) throw new CatalogFailure(Code.requestInvalid, { status: 400 })
    if (
      context.principal.credentialHash !== undefined &&
      !engine.limiter.admit(
        context.principal.credentialHash,
        WRITE_LIMIT_PER_MINUTE,
        Date.parse(context.now())
      )
    )
      throw new CatalogFailure(Code.rateLimited)
    /** Bytes. */
    const bytes = new Uint8Array(await context.request.arrayBuffer())
    /** Hash. */
    const hash = context.params.hash as string
    if ((await hashBytes(bytes)) !== hash) throw new CatalogFailure(Code.snapshotMismatch)
    /** Type. */
    const type = sniffAsset(bytes)
    if (type === undefined || context.request.headers.get('content-type') !== AssetType[type])
      throw new CatalogFailure(Code.assetTypeUnsupported)
    if (bytes.length > limitOf(type))
      throw new CatalogFailure(Code.assetTooLarge, { extra: { limit: limitOf(type) } })
    /** Project. */
    const ref = refOf(context)
    /** Stored record. */
    const record = await engine.queue.run([prefixOf(ref)], () =>
      this.#storeQueued(store, context, ref, { hash, name, type, bytes })
    )
    return new Response(JSON.stringify({ ok: true, asset: assetOutput(record) }), {
      headers: { 'content-type': ByteHeader.json }
    })
  }

  /** Runs `#store` inside one storage transaction for the queued asset upload. */
  #storeQueued(
    store: CatalogStore,
    context: IByteContext,
    ref: IProjectRef,
    upload: {
      readonly hash: string
      readonly name: string
      readonly type: AssetType
      readonly bytes: Uint8Array
    }
  ): Promise<IAssetRecord> {
    return store.transaction((tx) => this.#store(tx, context, ref, upload))
  }

  /** Writes the bytes (once), the record (or revives a deleted one) and the upload audit. */
  async #store(
    tx: ICatalogKv,
    context: IByteContext,
    ref: IProjectRef,
    upload: {
      readonly hash: string
      readonly name: string
      readonly type: AssetType
      readonly bytes: Uint8Array
    }
  ): Promise<IAssetRecord> {
    /**
     * Project record, checked inside the queued transaction so archived/deleted projects reject
     * uploads.
     */
    const project = await tx.json<IProjectRecord>(StoreKey.p.record(prefixOf(ref)))
    if (project === undefined) throw new CatalogFailure(Code.scopeNotFound)
    if (factOf(project).state !== 'active') throw new CatalogFailure(Code.projectArchived)
    if ((await tx.bytes(StoreKey.org.assetBlob(ref.tenant, upload.hash))) === null)
      await tx.putBytes(StoreKey.org.assetBlob(ref.tenant, upload.hash), upload.bytes)
    /** Key. */
    const key = StoreKey.p.asset(prefixOf(ref), upload.hash)
    /** Existing record. */
    const existing = await tx.json<IAssetRecord>(key)
    /** Record. */
    let record: IAssetRecord
    if (existing !== undefined && existing.deleted !== true) return existing
    if (existing !== undefined) {
      const { deleted: _deleted, ...rest } = existing
      record = rest
    } else {
      /** Dimensions. */
      const size = imageSize(upload.type, upload.bytes)
      record = {
        hash: upload.hash,
        name: upload.name,
        type: AssetType[upload.type],
        size: upload.bytes.length,
        ...(size === undefined ? {} : size),
        createdBy: authorOf(context.principal).id,
        createdAt: context.now(),
        version: 1
      }
    }
    await tx.put(key, record)
    await addHolder(tx, ref.tenant, upload.hash, 1)
    await this.#core.audit.append(tx, ref, {
      at: context.now(),
      principal: authorOf(context.principal).id,
      actor: context.principal.actor,
      authorKind: authorOf(context.principal).kind,
      action: 'upload',
      targets: [],
      outcome: 'ok'
    })
    return record
  }

  /** `GET …/assets/:hash`: project read of an undeleted record's bytes, never cached publicly. */
  async #read(store: CatalogStore, context: IByteContext): Promise<Response> {
    /** Project. */
    const ref = refOf(context)
    /** Record. */
    const record = await AssetCommands.#record(store.kv, ref, context.params.hash as string)
    /** Bytes. */
    const bytes = await store.kv.bytes(StoreKey.org.assetBlob(ref.tenant, record.hash))
    if (bytes === null) throw new CatalogFailure(Code.assetNotFound)
    return new Response(bytes, {
      headers: {
        'content-type': record.type,
        'cache-control': ByteHeader.privateNoStore,
        'x-content-type-options': ByteHeader.nosniff
      }
    })
  }

  /** `GET /public/t/:tenant/a/:hash`: bytes of a hash some snapshot references; no credential read. */
  async #publicRead(store: CatalogStore, context: IByteContext): Promise<Response> {
    /** Tenant and hash. */
    const tenant = context.params.tenant as string
    const hash = context.params.hash as string
    if (parseAssetRef(formatAssetRef(hash)) === undefined)
      throw new CatalogFailure(Code.assetNotFound)
    if (((await store.kv.json<number>(StoreKey.org.assetSnapRef(tenant, hash))) ?? 0) <= 0)
      throw new CatalogFailure(Code.assetNotFound)
    /** Bytes. */
    const bytes = await store.kv.bytes(StoreKey.org.assetBlob(tenant, hash))
    if (bytes === null) throw new CatalogFailure(Code.assetNotFound)
    return new Response(bytes, {
      headers: {
        'content-type': AssetType[sniffAsset(bytes) ?? 'png'],
        'cache-control': ByteHeader.immutable,
        'x-content-type-options': ByteHeader.nosniff
      }
    })
  }
}

/** Runs post-commit blob collection inside one transaction without returning its boolean result. */
async function collectBlobInTx(store: CatalogStore, tenant: string, hash: string): Promise<void> {
  await store.transaction((tx) => collectBlob(tx, tenant, hash))
}

/** Post-commit byte cleanup of one tenant asset in its own transaction. */
export function blobTask(store: CatalogStore, tenant: string, hash: string): IAfterCommit {
  return () => collectBlobInTx(store, tenant, hash)
}
