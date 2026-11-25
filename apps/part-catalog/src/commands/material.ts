import { isModuleName, type IDescriptor } from '@migaia/part-contract'
import { formatVersionRef } from '@migaia/part-contract/commands'
import type { ICommandInput, IMaterialSummary, IVersionNote } from '@migaia/part-contract/commands'
import { CatalogFailure, Code } from '../failure.ts'
import { authorOf, versionNote, type IAuthor } from '../history-index.ts'
import {
  DATA_KINDS,
  dependsOnOf,
  insideScope,
  Material,
  REMOTE_KINDS,
  revisionHash,
  revisionOutput,
  scopeOfId,
  statusOf,
  type IMaterialScope
} from '../materials.ts'
import { latestManifest, prefixOf, projectDirOf, type ICatalogCore } from '../project-core.ts'
import type { IMaterialRecord, IWorkingCopy } from '../records.ts'
import { buildDraftModule } from '../remote-build.ts'
import { importResources } from '../resource-import.ts'
import { CatalogRule, OrgText, StoreKey } from '../text.ts'
import type { ICommandContext, ICommandHandlers, ICommandOutcome } from './context.ts'

/** Graph limits when the input names none. */
const GRAPH_DEFAULT = { depth: 2, maxNodes: 200 } as const

/** Platform scope of manifest descriptors. */
const PLATFORM = { level: 'platform' } as const

/**
 * Material commands: listing the visible union, reads, history, usages, the dependency graph and
 * every revision-producing write. Material writes queue on the material's scope key.
 */
export class MaterialCommands {
  /** Shared collaborators. */
  readonly #core: ICatalogCore

  /** Binds the table. */
  constructor(core: ICatalogCore) {
    this.#core = core
  }

  /** Handler table; writes queue on the material scope (not the project). */
  table(): ICommandHandlers {
    /** Queue key of a material write. */
    const queue = {
      queue: async (
        _kv: unknown,
        _principal: unknown,
        scope: { tenant?: string; workspace?: string },
        input: Readonly<Record<string, unknown>>
      ) => [MaterialCommands.queueKey(scope, input)]
    }
    return {
      'material.list': { run: (c, i: ICommandInput<'material.list'>) => this.list(c, i) },
      'material.get': { run: (c, i: ICommandInput<'material.get'>) => this.get(c, i) },
      'material.history': { run: (c, i: ICommandInput<'material.history'>) => this.history(c, i) },
      'material.usages': { run: (c, i: ICommandInput<'material.usages'>) => this.usages(c, i) },
      'material.graph': { run: (c, i: ICommandInput<'material.graph'>) => this.graph(c, i) },
      'material.create': {
        run: (c, i: ICommandInput<'material.create'>) => this.create(c, i),
        ...queue
      },
      'material.saveDraft': {
        run: (c, i: ICommandInput<'material.saveDraft'>) => this.saveDraft(c, i),
        ...queue
      },
      'material.revise': {
        run: (c, i: ICommandInput<'material.revise'>) => this.revise(c, i),
        ...queue
      },
      'material.activate': {
        run: (c, i: ICommandInput<'material.activate'>) => this.activate(c, i),
        ...queue
      },
      'material.deprecate': {
        run: (c, i: ICommandInput<'material.deprecate'>) => this.deprecate(c, i),
        ...queue
      },
      'material.restore': {
        run: (c, i: ICommandInput<'material.restore'>) => this.restore(c, i),
        ...queue
      },
      'material.proposeNative': {
        run: (c, i: ICommandInput<'material.proposeNative'>) => this.proposeNative(c, i)
      }
    }
  }

  /** Scope queue key of a material write: the material's scope prefix. */
  static queueKey(
    scope: { readonly tenant?: string; readonly workspace?: string },
    input: Readonly<Record<string, unknown>>
  ): string {
    /** Material id of the input (explicit id, descriptor id, or OpenAPI table id). */
    const id =
      typeof input.id === 'string'
        ? input.id
        : typeof (input.descriptor as { id?: unknown } | undefined)?.id === 'string'
          ? (input.descriptor as { id: string }).id
          : typeof (input.openapi as { id?: unknown } | undefined)?.id === 'string'
            ? (input.openapi as { id: string }).id
            : ''
    return (
      scopeOfId(id, scope.tenant ?? '', scope.workspace ?? '')?.prefix ??
      StoreKey.workspaceScope(scope.tenant ?? '', scope.workspace ?? '')
    )
  }

  /** Material of an id in the route tenant, or `MATERIAL_NOT_FOUND`. */
  #material(context: ICommandContext, id: string): Material {
    /** Scope. */
    const scope = scopeOfId(id, context.scope.tenant as string, context.scope.workspace as string)
    if (scope === undefined) throw new CatalogFailure(Code.materialNotFound)
    return new Material(context.tx, id, scope)
  }

  /** Material of an id that must exist. */
  async #existing(context: ICommandContext, id: string) {
    /** Material. */
    const material = this.#material(context, id)
    return { material, record: await material.required() }
  }

  /** Builds a remote module when the kind needs one; returns the reference and bytes. */
  async #build(context: ICommandContext, kind: string, content: IWorkingCopy) {
    if (!REMOTE_KINDS.has(kind)) return undefined
    if (content.module === undefined)
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'module', message: kind }] }
      })
    if (!isModuleName(content.module.name))
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'module.name', message: CatalogRule.moduleName }] }
      })
    /** Directory. */
    const dir = projectDirOf(this.#core.dirs, {
      tenant: context.scope.tenant as string,
      workspace: context.scope.workspace as string,
      project: ''
    })
    if (dir === undefined)
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'module', message: OrgText.projectDirMissing }] }
      })
    /** Built module. */
    const built = await buildDraftModule(
      dir,
      content.module.name,
      content.module.source,
      context.signal
    )
    if (built.module === undefined)
      throw new CatalogFailure(Code.commandInputInvalid, { extra: { issues: built.issues } })
    return { ref: built.module, bytes: built.bytes as Uint8Array }
  }

  /** Writes a revision of `content` and updates the record pointers. */
  async #revise(
    context: ICommandContext,
    material: Material,
    record: IMaterialRecord,
    content: IWorkingCopy,
    meta: {
      origin: 'revise' | 'backup' | 'restore'
      note: ICommandInput<'material.revise'>['note']
      from?: string
      reuse: boolean
    }
  ) {
    /** Build of the module. */
    const built = await this.#build(context, record.kind, content)
    if (built !== undefined) await material.putBytes(built.ref.url.slice('m/'.length), built.bytes)
    /** Revision. */
    const added = await material.addRevision(record, content, {
      origin: meta.origin,
      ...(meta.from === undefined ? {} : { from: meta.from }),
      note: versionNote(meta.note, authorOf(context.principal), context.now()),
      author: authorOf(context.principal),
      ...(built === undefined ? {} : { built: built.ref }),
      now: context.now(),
      reuse: meta.reuse
    })
    /** Updated record. */
    const next: IMaterialRecord = added.created
      ? {
          ...record,
          latest: added.revision.revision,
          seq: record.seq + 1,
          dependsOn: dependsOnOf(content.descriptor)
        }
      : record
    return { revision: added.revision, record: next }
  }

  /** `material.create`: the material, its working copy and revision 1 (or an OpenAPI import). */
  async create(
    context: ICommandContext,
    input: ICommandInput<'material.create'>
  ): Promise<ICommandOutcome> {
    if ('openapi' in input) return this.#import(context, input)
    /** Descriptor. */
    const descriptor = input.descriptor as IDescriptor
    /** Scope of the id. */
    const scope = scopeOfId(
      descriptor.id,
      context.scope.tenant as string,
      context.scope.workspace as string
    )
    if (scope === undefined || scope.level !== input.scope.level || scope.id !== input.scope.id)
      throw new CatalogFailure(Code.materialIdInvalid)
    if (!DATA_KINDS.has(descriptor.kind) && !REMOTE_KINDS.has(descriptor.kind))
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'descriptor.kind', message: descriptor.kind }] }
      })
    /** Material. */
    const material = new Material(context.tx, descriptor.id, scope)
    /** Existing record. */
    const existing = await material.record()
    if (existing !== undefined)
      throw new CatalogFailure(Code.materialExists, {
        extra: { material: await material.summary(existing) }
      })
    /** Content. */
    const content: IWorkingCopy = {
      descriptor,
      ...(input.module === undefined ? {} : { module: input.module })
    }
    /** Initial record. */
    const initial: IMaterialRecord = {
      id: descriptor.id,
      scope: { level: scope.level, id: scope.id },
      kind: descriptor.kind,
      latest: '',
      seq: 0,
      version: 1,
      workingHash: await revisionHash(content),
      usageCount: 0,
      dependsOn: [],
      createdAt: context.now()
    }
    /** First revision. */
    const revised = await this.#revise(context, material, initial, content, {
      origin: 'revise',
      note: input.note,
      reuse: true
    })
    await material.putWorking(content)
    await material.put(revised.record)
    return {
      output: {
        material: await material.summary(revised.record),
        revision: revisionOutput(revised.record, revised.revision)
      },
      targets: [{ definition: descriptor.id } as never]
    }
  }

  /**
   * `material.create` with an OpenAPI document: the table id must carry the scope prefix and be
   * free (checked before any child runs), then `partom import` and the contract checks produce the
   * `http-api` table and the model descriptions. A model id that already exists is
   * `MATERIAL_EXISTS`. Every material's first revision records `generator` as its author kind and
   * the caller as author; all are written in the command's transaction, so any failure writes
   * nothing. The output names the table.
   */
  async #import(
    context: ICommandContext,
    input: Extract<ICommandInput<'material.create'>, { openapi: unknown }>
  ): Promise<ICommandOutcome> {
    /** Table id. */
    const id = input.openapi.id
    /** Scope of the id. */
    const scope = scopeOfId(id, context.scope.tenant as string, context.scope.workspace as string)
    if (scope === undefined || scope.level !== input.scope.level || scope.id !== input.scope.id)
      throw new CatalogFailure(Code.materialIdInvalid)
    await this.#free(new Material(context.tx, id, scope))
    /** Directory the import child runs in. */
    const dir = projectDirOf(this.#core.dirs, {
      tenant: context.scope.tenant as string,
      workspace: context.scope.workspace as string,
      project: ''
    })
    if (dir === undefined)
      throw new CatalogFailure(Code.resourceImportRejected, {
        extra: { issues: [{ path: 'openapi', message: OrgText.projectDirMissing }] }
      })
    /** Checked table and models. */
    const imported = await importResources(dir, input.openapi, context.signal)
    /** Materials of the models (same scope as the table: ids share its prefix). */
    const models = imported.models.map((model) => new Material(context.tx, model.id, scope))
    for (const material of models) await this.#free(material)
    /** Generator author with the caller's id. */
    const author = { id: authorOf(context.principal).id, kind: 'generator' as const }
    /** Note of every first revision. */
    const note = versionNote(input.note, author, context.now())
    /** The table's record and revision. */
    const table = await this.#writeGenerated(
      context,
      new Material(context.tx, id, scope),
      imported.table,
      { author, note }
    )
    for (const [index, material] of models.entries())
      await this.#writeGenerated(context, material, imported.models[index] as IDescriptor, {
        author,
        note
      })
    return {
      output: {
        material: await table.material.summary(table.record),
        revision: revisionOutput(table.record, table.revision)
      }
    }
  }

  /** Throws `MATERIAL_EXISTS` (with the summary) when the material already has a record. */
  async #free(material: Material): Promise<void> {
    /** Existing record. */
    const existing = await material.record()
    if (existing !== undefined)
      throw new CatalogFailure(Code.materialExists, {
        extra: { material: await material.summary(existing) }
      })
  }

  /** Writes a generated data material: its first revision, record and working copy. */
  async #writeGenerated(
    context: ICommandContext,
    material: Material,
    descriptor: IDescriptor,
    meta: { readonly author: IAuthor; readonly note: IVersionNote }
  ) {
    /** Content. */
    const content: IWorkingCopy = { descriptor }
    /** Revision. */
    const added = await material.addRevision({ seq: 0 }, content, {
      origin: 'revise',
      note: meta.note,
      author: meta.author,
      now: context.now(),
      reuse: true
    })
    /** Record. */
    const record: IMaterialRecord = {
      id: descriptor.id,
      scope: { level: material.scope.level, id: material.scope.id },
      kind: descriptor.kind,
      latest: added.revision.revision,
      seq: 1,
      version: 1,
      workingHash: await revisionHash(content),
      usageCount: 0,
      dependsOn: dependsOnOf(descriptor),
      createdAt: context.now()
    }
    await material.putWorking(content)
    await material.put(record)
    return { material, record, revision: added.revision }
  }

  /** `material.saveDraft`: the working copy only; shape checks, no build. */
  async saveDraft(
    context: ICommandContext,
    input: ICommandInput<'material.saveDraft'>
  ): Promise<ICommandOutcome> {
    /** Material. */
    const material = this.#material(context, input.id)
    /** Record. */
    const record = await material.at(input.expectedVersion)
    if ((input.descriptor as IDescriptor).id !== input.id)
      throw new CatalogFailure(Code.materialIdInvalid)
    if (input.module !== undefined && !isModuleName(input.module.name))
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'module.name', message: CatalogRule.moduleName }] }
      })
    /** Content. */
    const content: IWorkingCopy = {
      descriptor: input.descriptor as IDescriptor,
      ...(input.module === undefined ? {} : { module: input.module })
    }
    await material.putWorking(content)
    await material.put({
      ...record,
      workingHash: await revisionHash(content),
      version: record.version + 1
    })
    return { output: { version: record.version + 1 } }
  }

  /** `material.revise`: a draft revision of the given content or the working copy. */
  async revise(
    context: ICommandContext,
    input: ICommandInput<'material.revise'>
  ): Promise<ICommandOutcome> {
    /** Material. */
    const material = this.#material(context, input.id)
    /** Record. */
    const record = await material.at(input.expectedVersion)
    /** Content. */
    const content: IWorkingCopy =
      input.descriptor === undefined
        ? await material.working()
        : {
            descriptor: input.descriptor as IDescriptor,
            ...(input.module === undefined ? {} : { module: input.module })
          }
    if (content.descriptor.id !== input.id) throw new CatalogFailure(Code.materialIdInvalid)
    /** Revision. */
    const revised = await this.#revise(context, material, record, content, {
      origin: 'revise',
      note: input.note,
      reuse: true
    })
    await material.putWorking(content)
    /** Next record. */
    const next = {
      ...revised.record,
      workingHash: await revisionHash(content),
      version: record.version + 1
    }
    await material.put(next)
    return { output: { revision: revisionOutput(next, revised.revision) } }
  }

  /** `material.activate`: moves the active pointer (a rollback when the revision is older). */
  async activate(
    context: ICommandContext,
    input: ICommandInput<'material.activate'>
  ): Promise<ICommandOutcome> {
    /** Material. */
    const material = this.#material(context, input.id)
    /** Record. */
    const record = await material.at(input.expectedVersion)
    if ((await material.revision(input.revision)) === undefined)
      throw new CatalogFailure(Code.materialNotFound)
    /** Next record. */
    const next = { ...record, active: input.revision, version: record.version + 1 }
    await material.put(next)
    await material.event(
      'activate',
      input.revision,
      versionNote(input.note, authorOf(context.principal), context.now()),
      context.now()
    )
    return { output: { material: await material.summary(next) } }
  }

  /** `material.deprecate`: a new revision whose descriptor carries the status, activated at once. */
  async deprecate(
    context: ICommandContext,
    input: ICommandInput<'material.deprecate'>
  ): Promise<ICommandOutcome> {
    /** Material. */
    const material = this.#material(context, input.id)
    /** Record. */
    const record = await material.at(input.expectedVersion)
    /** Base revision. */
    const base =
      (await material.revision(record.active ?? record.latest)) ??
      (await material.revision(record.latest))
    if (base === undefined) throw new CatalogFailure(Code.materialNotFound)
    /** Deprecated content. */
    const content: IWorkingCopy = {
      descriptor: {
        ...base.descriptor,
        status: 'deprecated',
        ...(input.replacedBy === undefined ? {} : { replacedBy: input.replacedBy })
      } as IDescriptor,
      ...(base.module === undefined ? {} : { module: base.module })
    }
    /** Revision. */
    const revised = await this.#revise(context, material, record, content, {
      origin: 'revise',
      note: input.note,
      reuse: true
    })
    /** Next record. */
    const next = {
      ...revised.record,
      active: revised.revision.revision,
      version: record.version + 1
    }
    await material.put(next)
    await material.event(
      'deprecate',
      revised.revision.revision,
      versionNote(input.note, authorOf(context.principal), context.now()),
      context.now()
    )
    return { output: { revision: revisionOutput(next, revised.revision) } }
  }

  /** `material.restore`: backup of a changed working copy, the target over it, a restore revision. */
  async restore(
    context: ICommandContext,
    input: ICommandInput<'material.restore'>
  ): Promise<ICommandOutcome> {
    /** Material. */
    const material = this.#material(context, input.id)
    /** Record. */
    let record = await material.at(input.expectedVersion)
    /** Target. */
    const target = await material.revision(input.revision)
    if (target === undefined) throw new CatalogFailure(Code.materialNotFound)
    /** Working copy. */
    const working = await material.working()
    /** Backup reference. */
    let backup: string | undefined
    if ((await revisionHash(working)) !== record.latest) {
      /** Backup revision. */
      const saved = await this.#revise(context, material, record, working, {
        origin: 'backup',
        note: {},
        reuse: false
      })
      record = saved.record
      backup = formatVersionRef({
        type: 'revision',
        materialId: input.id,
        hash: saved.revision.revision
      })
    }
    /** Target content. */
    const content: IWorkingCopy = {
      descriptor: target.descriptor,
      ...(target.module === undefined ? {} : { module: target.module })
    }
    /** Restore revision. */
    const restored = await this.#revise(context, material, record, content, {
      origin: 'restore',
      note: input.note,
      from: formatVersionRef({ type: 'revision', materialId: input.id, hash: target.revision }),
      reuse: false
    })
    await material.putWorking(content)
    /** Next record. */
    const next = {
      ...restored.record,
      workingHash: await revisionHash(content),
      version: record.version + 1
    }
    await material.put(next)
    return {
      output: {
        ...(backup === undefined ? {} : { backup }),
        restore: formatVersionRef({
          type: 'revision',
          materialId: input.id,
          hash: restored.revision.revision
        }),
        version: next.version
      }
    }
  }

  /** `material.proposeNative`: plugin source skeleton and descriptor; nothing is stored. */
  async proposeNative(
    _context: ICommandContext,
    input: ICommandInput<'material.proposeNative'>
  ): Promise<ICommandOutcome> {
    /** File stem. */
    const stem = input.id.replace(/@\d+$/, '').replace(/[^a-z0-9-]/gi, '-')
    return {
      output: {
        files: [
          {
            path: `src/${input.kind}s/${stem}.descriptor.json`,
            text: `${JSON.stringify(input.descriptor, null, 2)}\n`
          },
          {
            path: `src/${input.kind}s/${stem}.ts`,
            text: `// ${input.kind} ${input.id}\nexport const descriptor = ${JSON.stringify(input.descriptor)} as const\n`
          }
        ]
      }
    }
  }

  /** Material records of one scope prefix, in key order. */
  async #records(context: ICommandContext, prefix: string): Promise<IMaterialRecord[]> {
    return (await context.tx.scan<IMaterialRecord>(StoreKey.mat.recordPrefix(prefix))).map(
      (entry) => entry.value
    )
  }

  /** Visible union: platform (latest manifest of the project), tenant, workspace, project. */
  async #union(context: ICommandContext, project: string | undefined): Promise<IMaterialSummary[]> {
    /** Route ids. */
    const tenant = context.scope.tenant as string
    const workspace = context.scope.workspace as string
    /** Summaries. */
    const items: IMaterialSummary[] = []
    if (project !== undefined) {
      /** Manifest. */
      const manifest = await latestManifest(context.tx, prefixOf({ tenant, workspace, project }))
      for (const descriptor of manifest?.file.descriptors ?? [])
        items.push({
          id: descriptor.id,
          kind: descriptor.kind,
          scope: PLATFORM,
          status: statusOf(descriptor),
          version: 0,
          usageCount: 0
        })
    }
    /** Scope prefixes. */
    const prefixes = [
      StoreKey.tenant.scope(tenant),
      StoreKey.workspaceScope(tenant, workspace),
      ...(project === undefined ? [] : [prefixOf({ tenant, workspace, project })])
    ]
    for (const prefix of prefixes)
      for (const record of await this.#records(context, prefix))
        items.push(
          await new Material(context.tx, record.id, {
            level: record.scope.level,
            id: record.scope.id,
            prefix
          }).summary(record)
        )
    return items
  }

  /** `material.list`: the visible union filtered and paged by position. */
  async list(
    context: ICommandContext,
    input: ICommandInput<'material.list'>
  ): Promise<ICommandOutcome> {
    /** Filtered union. */
    const all = (await this.#union(context, input.project)).filter(
      (item) =>
        (input.kind === undefined || item.kind === input.kind) &&
        (input.category === undefined || item.category === input.category) &&
        (input.status === undefined || item.status === input.status) &&
        (input.query === undefined ||
          item.id.includes(input.query) ||
          (item.title ?? '').includes(input.query))
    )
    /** Start and limit. */
    const start = input.cursor === undefined ? 0 : Number(input.cursor)
    const limit = input.limit ?? 50
    /** Page. */
    const items = all.slice(start, start + limit)
    return {
      output: start + limit < all.length ? { items, next: String(start + limit) } : { items }
    }
  }

  /** `material.get`: summary, one revision (given, active, else latest) and the working copy. */
  async get(
    context: ICommandContext,
    input: ICommandInput<'material.get'>
  ): Promise<ICommandOutcome> {
    /** Material and record. */
    const { material, record } = await this.#existing(context, input.id)
    /** Revision. */
    const revision = await material.revision(input.revision ?? record.active ?? record.latest)
    if (revision === undefined) throw new CatalogFailure(Code.materialNotFound)
    return {
      output: {
        material: await material.summary(record),
        revision: revisionOutput(record, revision),
        workingCopy: { ...(await material.working()), version: record.version }
      }
    }
  }

  /** `material.history`. */
  async history(
    context: ICommandContext,
    input: ICommandInput<'material.history'>
  ): Promise<ICommandOutcome> {
    /** Material. */
    const { material } = await this.#existing(context, input.id)
    return {
      output: await material.history.page(input.filter ?? {}, {
        limit: input.limit ?? 50,
        ...(input.cursor === undefined ? {} : { cursor: input.cursor })
      })
    }
  }

  /** `material.usages`: reverse keys of the id, only projects the caller reads. */
  async usages(
    context: ICommandContext,
    input: ICommandInput<'material.usages'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = context.scope.tenant as string
    /** Prefix. */
    const prefix = StoreKey.org.usagePrefix(tenant, input.id)
    /** Entries. */
    const entries = await context.tx.scan<{
      workspace: string
      project: string
      layer: string
      blueprint: string
      address: string
      path: string
      kind: string
      id: string
    }>(prefix, {
      ...(input.cursor === undefined ? {} : { after: prefix + input.cursor }),
      limit: input.limit ?? 50
    })
    /** Items. */
    const items = []
    for (const entry of entries) {
      /** Usage. */
      const usage = entry.value
      if (input.project !== undefined && usage.project !== input.project) continue
      /**
       * Visibility check via the single permission gate (honors token scope, deleted state, editor
       * scope).
       */
      const visible = await this.#core.identity.checker.check(
        context.tx,
        context.principal,
        { kind: 'project', access: 'read' },
        { level: 'workspace', tenant, workspace: usage.workspace },
        { project: usage.project }
      )
      if (!visible.ok) continue
      items.push({
        project: usage.project,
        layer: usage.layer,
        reference: {
          id: input.id,
          kind: usage.kind,
          blueprint: usage.blueprint,
          address: usage.address,
          path: usage.path
        }
      })
    }
    /** Last key. */
    const last = entries.at(-1)?.key
    return {
      output:
        entries.length >= (input.limit ?? 50) && last !== undefined
          ? { items, next: last.slice(prefix.length) }
          : { items }
    }
  }

  /**
   * `material.graph`: breadth-first over `dependsOn` from `root` (or one layer over the visible
   * union), stopping at `maxNodes`; every node's record is read once (a Set deduplicates).
   */
  async graph(
    context: ICommandContext,
    input: ICommandInput<'material.graph'>
  ): Promise<ICommandOutcome> {
    /** Limits. */
    const depth = input.depth ?? GRAPH_DEFAULT.depth
    const maxNodes = input.maxNodes ?? GRAPH_DEFAULT.maxNodes
    /** Platform descriptors by id. */
    const platform = new Map<string, IDescriptor>()
    if (input.project !== undefined)
      for (const descriptor of (
        await latestManifest(
          context.tx,
          prefixOf({
            tenant: context.scope.tenant as string,
            workspace: context.scope.workspace as string,
            project: input.project
          })
        )
      )?.file.descriptors ?? [])
        platform.set(descriptor.id, descriptor)
    /** Queue of ids with their depth (cursor walk). */
    const queue: [string, number][] =
      input.root === undefined
        ? (await this.#union(context, input.project))
            .filter((item) => item.scope.level !== 'platform')
            .map((item): [string, number] => [item.id, depth])
        : [[input.root, 0]]
    /** Seen ids. */
    const seen = new Set(queue.map(([id]) => id))
    /** Output. */
    const nodes = []
    const edges = []
    /** Truncation flag. */
    let truncated = false
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      if (nodes.length >= maxNodes) {
        truncated = true
        break
      }
      /** Entry. */
      const [id, level] = queue[cursor] as [string, number]
      /** Node and its edges. */
      const node = await this.#node(context, id, platform, input.project)
      if (node === undefined) continue
      nodes.push(node.summary)
      if (level >= depth) continue
      for (const target of node.dependsOn) {
        edges.push({ from: id, to: target, kind: 'tag' as const })
        if (!seen.has(target)) {
          seen.add(target)
          queue.push([target, level + 1])
        }
      }
    }
    /** Node ids. */
    const ids = new Set(nodes.map((node) => node.id))
    return {
      output: {
        graph: { nodes, edges: edges.filter((edge) => ids.has(edge.to)), truncated }
      }
    }
  }

  /** One graph node: an online material visible to the call, or a platform descriptor. */
  async #node(
    context: ICommandContext,
    id: string,
    platform: ReadonlyMap<string, IDescriptor>,
    project: string | undefined
  ) {
    /** Platform descriptor. */
    const descriptor = platform.get(id)
    if (descriptor !== undefined)
      return {
        summary: {
          id,
          kind: descriptor.kind,
          scope: PLATFORM,
          status: statusOf(descriptor),
          usageCount: 0
        },
        dependsOn: [] as string[]
      }
    /** Scope. */
    const scope: IMaterialScope | undefined = scopeOfId(
      id,
      context.scope.tenant as string,
      context.scope.workspace as string
    )
    if (scope === undefined) return undefined
    if (
      project !== undefined &&
      !insideScope(scope, {
        tenant: context.scope.tenant as string,
        workspace: context.scope.workspace as string,
        project
      }) &&
      scope.level !== 'tenant'
    )
      return undefined
    if (
      project === undefined &&
      scope.level === 'workspace' &&
      scope.id !== context.scope.workspace
    )
      return undefined
    if (scope.level === 'project') {
      /** Project visibility check for project-scoped materials. */
      const allowed = await this.#core.identity.checker.check(
        context.tx,
        context.principal,
        { kind: 'project', access: 'read' },
        {
          level: 'workspace',
          tenant: context.scope.tenant as string,
          workspace: context.scope.workspace as string
        },
        { project: scope.id }
      )
      if (!allowed.ok) return undefined
    }
    /** Material. */
    const material = new Material(context.tx, id, scope)
    /** Record. */
    const record = await material.record()
    if (record === undefined) return undefined
    /** Summary. */
    const summary = await material.summary(record)
    return {
      summary: {
        id,
        kind: summary.kind,
        ...(summary.category === undefined ? {} : { category: summary.category }),
        scope: summary.scope,
        status: summary.status,
        usageCount: summary.usageCount
      },
      dependsOn: record.dependsOn
    }
  }
}
