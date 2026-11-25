import {
  collectDefinitions,
  descriptorView,
  isScopedMaterialId,
  type IDataDefinitionRef,
  type IDescriptor,
  type IRemoteModuleRef
} from '@migaia/part-contract'
import type { ICommandInput } from '@migaia/part-contract/commands'
import { AssetCommands } from './commands/asset.ts'
import type { IByteHandlers } from './command-http.ts'
import type {
  IAfterCommit,
  ICommandContext,
  ICommandHandlers,
  ICommandOutcome
} from './commands/context.ts'
import type { CommandEngine } from './commands/engine.ts'
import { MaterialCommands } from './commands/material.ts'
import { CatalogFailure, Code } from './failure.ts'
import type { HistoryIndex } from './history-index.ts'
import { DATA_KINDS, insideScope, Material, scopeOfId } from './materials.ts'
import { readState, type ICatalogCore, type IProjectRef } from './project-core.ts'
import { ProjectWork, type IDraftHooks } from './project-work.ts'
import type { ILockEntry, IMaterialRecord, IRevisionRecord, IStoredContent } from './records.ts'
import { putScopedBytes, type CatalogStore, type ICatalogKv } from './store.ts'
import { OrgText, StoreKey } from './text.ts'
import { UsageIndex } from './usage-index.ts'

/** One pinned online material with its record and locked revision. */
type IPinned = {
  readonly id: string
  readonly material: Material
  readonly record: IMaterialRecord
  readonly revision: IRevisionRecord
}

/** Online material ids the blueprints reference (scoped ids only), first occurrence each. */
function onlineRefs(content: IStoredContent): Set<string> {
  /** Ids. */
  const ids = new Set<string>()
  for (const id of collectDefinitions(
    content.blueprints.map((entry) => entry.document),
    descriptorView([])
  ))
    if (isScopedMaterialId(id)) ids.add(id)
  return ids
}

/**
 * Materials, the lock table, the usage index and assets behind the draft and release tables
 * (`IDraftHooks`), plus the material, pin, runtime and asset command tables and the asset byte
 * routes.
 */
export class CatalogPlugins implements IDraftHooks {
  /** Shared collaborators. */
  readonly #core: ICatalogCore

  /** Binds the collaborators. */
  constructor(core: ICatalogCore) {
    this.#core = core
  }

  /** Material of an id inside a project's tenant, or undefined. */
  static #materialOf(kv: ICatalogKv, ref: IProjectRef, id: string): Material | undefined {
    /** Scope. */
    const scope = scopeOfId(id, ref.tenant, ref.workspace)
    return scope === undefined ? undefined : new Material(kv, id, scope)
  }

  /** True when the caller has read access on `material`'s defining scope. */
  async #canReadMaterial(
    context: ICommandContext,
    ref: IProjectRef,
    material: Material
  ): Promise<boolean> {
    /** Workspace against which the material's defining scope is checked. */
    const workspace = material.scope.level === 'workspace' ? material.scope.id : ref.workspace
    /** Permission check result on the material's defining scope. */
    const allowed = await this.#core.identity.checker.check(
      context.tx,
      context.principal,
      { kind: 'material', access: 'read' },
      { level: 'workspace', tenant: ref.tenant, workspace },
      { id: material.id }
    )
    return allowed.ok
  }

  /** Revision a new reference locks: latest inside the scope, active outside; undefined if none. */
  static async #lockable(
    material: Material,
    record: IMaterialRecord,
    ref: IProjectRef
  ): Promise<string | undefined> {
    return insideScope(material.scope, ref) ? record.latest : record.active
  }

  /** Descriptors of every online material the project sees (active, else latest inside scope). */
  async descriptors(work: ProjectWork): Promise<IDescriptor[]> {
    /** Descriptors. */
    const out: IDescriptor[] = []
    for (const prefix of [
      StoreKey.tenant.scope(work.ref.tenant),
      StoreKey.workspaceScope(work.ref.tenant, work.ref.workspace),
      work.prefix
    ])
      for (const entry of await work.context.tx.scan<IMaterialRecord>(
        StoreKey.mat.recordPrefix(prefix)
      )) {
        /** Material. */
        const material = new Material(work.context.tx, entry.value.id, {
          level: entry.value.scope.level,
          id: entry.value.scope.id,
          prefix
        })
        /** Revision the project would lock. */
        const revision = await material.revision(entry.value.active ?? entry.value.latest)
        if (revision !== undefined) out.push(revision.descriptor)
      }
    return out
  }

  /** Lock table after a save: new references locked, dropped ones released (held pins stay). */
  async pins(
    work: ProjectWork,
    _before: IStoredContent,
    after: IStoredContent
  ): Promise<IStoredContent['pins']> {
    /** Referenced ids. */
    const refs = onlineRefs(after)
    /** Next table. */
    const pins: Record<string, ILockEntry> = {}
    for (const [id, entry] of Object.entries(after.pins))
      if (refs.has(id)) pins[id] = { revision: entry.revision }
      else if (entry.held === true) pins[id] = entry
    for (const id of refs) {
      if (pins[id] !== undefined) continue
      /** Material. */
      const material = CatalogPlugins.#materialOf(work.context.tx, work.ref, id)
      if (
        material === undefined ||
        !(await this.#canReadMaterial(work.context, work.ref, material))
      )
        continue
      /** Record. */
      const record = await material.record()
      /** Revision to lock. */
      const revision =
        record === undefined
          ? undefined
          : await CatalogPlugins.#lockable(material, record, work.ref)
      if (revision !== undefined) {
        pins[id] = { revision }
        await this.#copyModule(work, material, revision)
      }
    }
    return pins
  }

  /** Copies a remote material revision's module bytes onto the project's draft module route. */
  async #copyModule(
    work: ProjectWork,
    material: Material,
    hash: string
  ): Promise<IRemoteModuleRef | undefined> {
    /** Revision. */
    const revision = await material.revision(hash)
    if (revision?.built === undefined) return undefined
    /** File. */
    const file = revision.built.url.slice('m/'.length)
    /** Bytes. */
    const bytes = await material.bytes(file)
    if (bytes !== null)
      await putScopedBytes(
        work.context.tx,
        work.prefix,
        StoreKey.p.draftModule(work.prefix, file),
        bytes
      )
    return { ...revision.built, url: `drafts/m/${file}` }
  }

  /** Pinned materials of a lock table with their locked revisions. */
  async #pinned(work: ProjectWork, pins: IStoredContent['pins']): Promise<IPinned[]> {
    /** Result. */
    const out: IPinned[] = []
    for (const [id, entry] of Object.entries(pins)) {
      /** Material. */
      const material = CatalogPlugins.#materialOf(work.context.tx, work.ref, id)
      /** Record and revision. */
      const record = material === undefined ? undefined : await material.record()
      const revision = material === undefined ? undefined : await material.revision(entry.revision)
      if (material !== undefined && record !== undefined && revision !== undefined)
        out.push({ id, material, record, revision })
    }
    return out
  }

  /** Online parts of the referenced pins for assembly. */
  async online(work: ProjectWork, content: IStoredContent) {
    /** Referenced ids. */
    const refs = onlineRefs(content)
    /** Parts. */
    const descriptors: IDescriptor[] = []
    const data: IDataDefinitionRef[] = []
    const modules: IRemoteModuleRef[] = []
    for (const pinned of await this.#pinned(work, content.pins)) {
      if (!refs.has(pinned.id)) continue
      descriptors.push(pinned.revision.descriptor)
      if (DATA_KINDS.has(pinned.record.kind))
        data.push({
          id: pinned.id,
          kind: pinned.record.kind as IDataDefinitionRef['kind'],
          revision: pinned.revision.revision
        })
      else if (pinned.revision.built !== undefined) {
        /** File. */
        const file = pinned.revision.built.url.slice('m/'.length)
        /** Bytes. */
        const bytes = await pinned.material.bytes(file)
        if (bytes !== null)
          await putScopedBytes(
            work.context.tx,
            work.prefix,
            StoreKey.p.module(work.prefix, file),
            bytes
          )
        modules.push(pinned.revision.built)
      }
    }
    return { descriptors, data, modules }
  }

  /** Post-commit usage maintenance of a layer; a failure marks the project for a full rebuild. */
  usage(
    work: ProjectWork,
    layer: string,
    before: IStoredContent,
    after: IStoredContent
  ): IAfterCommit {
    /** Fixed inputs. */
    const { ref, prefix } = work
    /** Store. */
    const store = work.context.store
    return () => runUsage(this.#core, store, ref, prefix, { layer, before, after })
  }

  /** History of a material by id (for annotations of revisions). */
  async materialHistory(context: ICommandContext, materialId: string): Promise<HistoryIndex> {
    /** Scope. */
    const scope = scopeOfId(
      materialId,
      context.scope.tenant as string,
      context.scope.workspace as string
    )
    if (scope === undefined) throw new CatalogFailure(Code.versionNotFound)
    return new Material(context.tx, materialId, scope).history
  }

  /** Handler tables: materials, pins, runtime and assets. */
  tables(): ICommandHandlers[] {
    return [
      new MaterialCommands(this.#core).table(),
      {
        'draft.pin': { run: (c, i: ICommandInput<'draft.pin'>) => this.pin(c, i) },
        'draft.runtime': { run: (c, i: { project: string }) => this.runtime(c, i) }
      },
      new AssetCommands(this.#core, this).table()
    ]
  }

  /**
   * `draft.pin`: upgrades, downgrades or adds lock entries. Draft revisions of a material outside
   * the project's defining scope are `MATERIAL_REVISION_HIDDEN`; the new content is recorded as a
   * checkpoint so the change appears on the timeline.
   */
  async pin(context: ICommandContext, input: ICommandInput<'draft.pin'>): Promise<ICommandOutcome> {
    /** Work. */
    const work = new ProjectWork(this.#core, context, input.project, this)
    /** Draft. */
    const draft = await work.draftAt(input.expectedVersion)
    /** Referenced ids. */
    const refs = onlineRefs(draft)
    /** Next table. */
    const pins: Record<string, ILockEntry> = { ...draft.pins }
    /** Hints. */
    const issues = []
    for (const pin of input.pins) {
      /** Material. */
      const material = CatalogPlugins.#materialOf(context.tx, work.ref, pin.materialId)
      if (material === undefined || !(await this.#canReadMaterial(context, work.ref, material)))
        throw new CatalogFailure(Code.materialNotFound)
      /** Record. */
      const record = await material.record()
      /** Revision. */
      const revision = await material.revision(pin.revision)
      if (record === undefined || revision === undefined)
        throw new CatalogFailure(Code.materialNotFound)
      if (record.active !== pin.revision && !insideScope(material.scope, work.ref))
        throw new CatalogFailure(Code.materialRevisionHidden)
      if ((revision.descriptor as { status?: string }).status === 'deprecated')
        issues.push({
          address: '',
          facet: 'lock',
          path: pin.materialId,
          code: 'material.deprecated',
          rule: 'material.deprecated',
          messageKey: OrgText.deprecatedHint,
          severity: 'warning' as const
        })
      pins[pin.materialId] = refs.has(pin.materialId)
        ? { revision: pin.revision }
        : { revision: pin.revision, held: true }
      await this.#copyModule(work, material, pin.revision)
    }
    /** Recorded draft. */
    const recorded = await work.record({ ...draft, pins, version: draft.version + 1 }, {})
    await work.writeDraft(recorded.draft)
    return { output: { draftVersion: recorded.draft.version, issues }, audit: work.audit }
  }

  /** `draft.runtime`: draft modules, locked remote modules and locked data definitions. */
  async runtime(
    context: ICommandContext,
    input: { readonly project: string }
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = new ProjectWork(this.#core, context, input.project, this)
    /** Draft. */
    const draft = await work.draft()
    /** Catalog-root path of the project's byte routes (`t/<t>/w/<w>/p/<p>/`). */
    const root = OrgText.projectPath(work.ref.tenant, work.ref.workspace, work.ref.project)
    /** Modules, addressed relative to the catalog root. */
    const modules: IRemoteModuleRef[] = draft.modules.map((module) => ({
      ...module.built,
      url: `${root}${module.built.url}`
    }))
    /** Data. */
    const data = []
    for (const pinned of await this.#pinned(work, draft.pins)) {
      if (DATA_KINDS.has(pinned.record.kind))
        data.push({
          kind: pinned.record.kind,
          id: pinned.id,
          revision: pinned.revision.revision,
          descriptor: pinned.revision.descriptor
        })
      else if (pinned.revision.built !== undefined)
        modules.push({
          ...pinned.revision.built,
          url: `${root}drafts/m/${pinned.revision.built.url.slice('m/'.length)}`
        })
    }
    return { output: { modules, data } }
  }

  /** Asset byte routes. */
  bytes(engine: CommandEngine, store: CatalogStore): IByteHandlers {
    return new AssetCommands(this.#core, this).bytes(engine, store)
  }
}

/**
 * Usage maintenance of one layer in its own transaction; a stale project gets a full rebuild and
 * the flag cleared. A failure sets `usageStale` (separate transaction), writes a rejected audit and
 * is rethrown for the engine's report.
 */
export async function runUsage(
  core: ICatalogCore,
  store: CatalogStore,
  ref: IProjectRef,
  prefix: string,
  change: {
    readonly layer: string
    readonly before: IStoredContent
    readonly after: IStoredContent
  }
): Promise<void> {
  try {
    await store.transaction(async (tx) => {
      /** State. */
      const state = await readState(tx, prefix)
      await new UsageIndex(tx, ref, prefix).update(
        change.layer,
        change.before,
        change.after,
        state.usageStale === true
      )
      if (state.usageStale === true) {
        const { usageStale: _stale, ...rest } = state
        await tx.put(StoreKey.p.state(prefix), rest)
      }
    })
  } catch (error) {
    await store.transaction(async (tx) => {
      await tx.put(StoreKey.p.state(prefix), { ...(await readState(tx, prefix)), usageStale: true })
      await core.audit.append(tx, ref, {
        at: new Date(core.identity.now()).toISOString(),
        principal: 'catalog',
        actor: 'catalog',
        authorKind: 'generator',
        action: 'command',
        command: 'usage',
        targets: [],
        outcome: 'rejected'
      })
    })
    throw error
  }
}
