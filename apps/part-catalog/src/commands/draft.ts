import {
  applyPatch,
  createAddressIndex,
  descriptorView,
  diffDraftContent,
  parseBlueprint,
  type IBlueprint,
  type IDescriptor,
  type IPartSnapshot
} from '@migaia/part-contract'
import type { ICommandInput, IDraftState } from '@migaia/part-contract/commands'
import { contentHashOf, contentOf, diffContentOf } from '../checkpoints.ts'
import { blueprintHash, moduleHash, snapshotOf } from '../drafts.ts'
import { CatalogFailure, Code } from '../failure.ts'
import { ruleDescriptors, severitiesOf, type ICatalogCore } from '../project-core.ts'
import { ProjectWork, type IDraftHooks } from '../project-work.ts'
import type { IDraftConflict, IDraftRecord, IStoredContent } from '../records.ts'
import { applySeverity } from '../rule-policy.ts'
import { ENVIRONMENTS, StoreKey } from '../text.ts'
import { blueprintIssues } from '../validate.ts'
import type { ICommandContext, ICommandHandlers, ICommandOutcome } from './context.ts'

/** Resolution of one conflict. */
type IResolution = ICommandInput<'draft.resolve'>['resolutions'][number]

/** Conflict entry paired with its index in `draft.conflicts`. */
type IIndexedConflict = { readonly index: number; readonly conflict: IDraftConflict }

/** Pre-indexed conflicts of a draft for O(1) resolution lookup. */
type IConflictIndex = {
  readonly byBlueprintPointer: ReadonlyMap<string, readonly IIndexedConflict[]>
  readonly byBlueprintWhole: ReadonlyMap<string, readonly IIndexedConflict[]>
  readonly byBlueprintAny: ReadonlyMap<string, readonly IIndexedConflict[]>
  readonly byModule: ReadonlyMap<string, readonly IIndexedConflict[]>
}

/** Builds a lookup key pairing a blueprint id and a JSON Pointer. */
function blueprintPointerKey(blueprint: string, pointer: string): string {
  return `${blueprint}\u0000${pointer}`
}

/** Appends a conflict entry to an indexed bucket map. */
function pushBucket(
  map: Map<string, IIndexedConflict[]>,
  key: string,
  entry: IIndexedConflict
): void {
  /** Existing bucket for the key, if any. */
  const bucket = map.get(key)
  if (bucket === undefined) map.set(key, [entry])
  else bucket.push(entry)
}

/** Indexes a draft's conflicts by blueprint/pointer, whole-blueprint, and module name in one pass. */
function indexConflicts(conflicts: readonly IDraftConflict[]): IConflictIndex {
  /** Blueprint conflicts keyed by `<id>\0<pointer>`. */
  const byBlueprintPointer = new Map<string, IIndexedConflict[]>()
  /** Whole-blueprint conflicts without a pointer keyed by `<id>`. */
  const byBlueprintWhole = new Map<string, IIndexedConflict[]>()
  /** All blueprint conflicts keyed by `<id>`. */
  const byBlueprintAny = new Map<string, IIndexedConflict[]>()
  /** Module conflicts keyed by module name. */
  const byModule = new Map<string, IIndexedConflict[]>()
  for (let index = 0; index < conflicts.length; index += 1) {
    /** Conflict record at `index`. */
    const conflict = conflicts[index] as IDraftConflict
    /** Indexed wrapper. */
    const entry: IIndexedConflict = { index, conflict }
    if (conflict.blueprint !== undefined) {
      pushBucket(byBlueprintAny, conflict.blueprint, entry)
      if (conflict.pointer !== undefined)
        pushBucket(
          byBlueprintPointer,
          blueprintPointerKey(conflict.blueprint, conflict.pointer),
          entry
        )
      else pushBucket(byBlueprintWhole, conflict.blueprint, entry)
    }
    if (conflict.module !== undefined) pushBucket(byModule, conflict.module, entry)
  }
  return { byBlueprintPointer, byBlueprintWhole, byBlueprintAny, byModule }
}

/**
 * Clamps an array-element JSON Pointer to the current parent array's length so `op: 'add'` inserts
 * without producing sparse holes when earlier siblings were deleted.
 */
function clampedInsertPointer(document: unknown, pointer: string): string {
  /** Position of the final path separator. */
  const slash = pointer.lastIndexOf('/')
  if (slash < 0) return pointer
  /** Parent container pointer. */
  const parentPtr = pointer.slice(0, slash)
  /** Final path segment. */
  const token = pointer.slice(slash + 1)
  if (!/^(0|[1-9]\d*)$/.test(token)) return pointer
  /** Resolved parent container. */
  const parent = parentPtr === '' ? document : readPointer(document, parentPtr)
  if (!Array.isArray(parent)) return pointer
  /** Requested insertion index clamped to `parent.length`. */
  const index = Math.min(Number(token), parent.length)
  return `${parentPtr}/${index}`
}

/** Reads a JSON Pointer from an object tree without mutating or throwing. */
function readPointer(root: unknown, pointer: string): unknown {
  if (pointer === '') return root
  if (!pointer.startsWith('/')) return undefined
  /** Traversal cursor. */
  let cursor: unknown = root
  for (const raw of pointer.split('/').slice(1)) {
    if (cursor === null || typeof cursor !== 'object') return undefined
    /** Unescaped JSON Pointer token. */
    const token = raw.replace(/~1/g, '/').replace(/~0/g, '~')
    cursor = (cursor as Record<string, unknown>)[token]
  }
  return cursor
}

/** JSON Pointer of a merge conflict's facet inside `theirBp` using its stable node address. */
function theirConflictPointer(
  conflict: IDraftConflict,
  theirIndex: ReturnType<typeof createAddressIndex>
): string | undefined {
  if (conflict.address === undefined) return conflict.pointer
  /** Node entry in `theirBp` at the conflict's node address. */
  const entry = theirIndex.get(conflict.address)
  if (entry === undefined) return undefined
  if (conflict.facet === undefined || conflict.facet === 'node') return entry.pointer
  if (conflict.facet === 'tag' || conflict.facet === 'template' || conflict.facet === 'children')
    return `${entry.pointer}/${conflict.facet}`
  if (conflict.facet === 'template.node') return `${entry.pointer}/template/node`
  if (conflict.facet.startsWith('slots.'))
    return `${entry.pointer}/facets/slots/${conflict.facet.slice('slots.'.length)}`
  return `${entry.pointer}/facets/${conflict.facet}`
}

/** Blueprint conflicts matched by `resolution` (exact pointer, whole-blueprint, or `''`). */
function matchingBlueprintConflicts(
  index: IConflictIndex,
  resolution: IResolution
): readonly IIndexedConflict[] {
  if (resolution.pointer === '') return index.byBlueprintAny.get(resolution.key) ?? []
  /** Exact pointer matches. */
  const exact = index.byBlueprintPointer.get(
    blueprintPointerKey(resolution.key, resolution.pointer)
  )
  /** Whole-blueprint conflicts without a pointer. */
  const whole = index.byBlueprintWhole.get(resolution.key)
  if (exact === undefined) return whole ?? []
  return whole === undefined ? exact : [...exact, ...whole]
}

/** Resolves whether a resolution entry targets a blueprint or a module. */
function resolveTargetKind(
  resolution: IResolution,
  bpMatches: readonly IIndexedConflict[],
  modMatches: readonly IIndexedConflict[],
  blueprints: ReadonlyMap<string, IBlueprint>,
  theirBlueprints: ReadonlyMap<string, IBlueprint>,
  modules: ReadonlyMap<string, IDraftRecord['modules'][number]>,
  theirModules: ReadonlyMap<string, IDraftRecord['modules'][number]>
): 'blueprint' | 'module' {
  if (resolution.choice === 'value') return 'blueprint'
  if (bpMatches.length > 0 && modMatches.length === 0) return 'blueprint'
  if (modMatches.length > 0 && bpMatches.length === 0) return 'module'
  if (bpMatches.length > 0 && modMatches.length > 0)
    return resolution.pointer.startsWith('/root') ||
      resolution.pointer === '/id' ||
      resolution.pointer === '/version'
      ? 'blueprint'
      : 'module'
  if (blueprints.has(resolution.key) || theirBlueprints.has(resolution.key)) return 'blueprint'
  if (modules.has(resolution.key) || theirModules.has(resolution.key)) return 'module'
  return 'blueprint'
}

/** Draft state output of a draft record. */
async function stateOf(
  draft: IDraftRecord,
  envs: IDraftState['environments']
): Promise<IDraftState> {
  /** Blueprints with hashes. */
  const blueprints = []
  for (const entry of draft.blueprints)
    blueprints.push({
      id: entry.id,
      version: entry.document.version,
      hash: await blueprintHash(entry.document)
    })
  /** Modules with hashes. */
  const modules = []
  for (const module of draft.modules)
    modules.push({ name: module.name, hash: await moduleHash(module) })
  return {
    version: draft.version,
    ...(draft.base === undefined ? {} : { base: draft.base.snapshot }),
    ...(draft.latestCheckpoint === undefined ? {} : { latestCheckpoint: draft.latestCheckpoint }),
    blueprints,
    modules,
    pins: Object.entries(draft.pins).map(([materialId, entry]) => ({
      materialId,
      revision: entry.revision
    })),
    environments: envs,
    conflicts: draft.conflicts.length
  }
}

/**
 * Draft commands: state, saves, checkpoints, history, differences, restores, conflict resolution
 * and the workspace conflict list. Each call builds one `ProjectWork` over its transaction.
 */
export class DraftCommands {
  /** Shared collaborators. */
  readonly #core: ICatalogCore
  /** Lock and usage hooks. */
  readonly #hooks: IDraftHooks

  /** Binds the table. */
  constructor(core: ICatalogCore, hooks: IDraftHooks) {
    this.#core = core
    this.#hooks = hooks
  }

  /** Handler table. */
  table(): ICommandHandlers {
    return {
      'draft.get': { run: (c, i: { project: string }) => this.get(c, i) },
      'draft.save': { run: (c, i: ICommandInput<'draft.save'>) => this.save(c, i) },
      'draft.checkpoint': {
        run: (c, i: ICommandInput<'draft.checkpoint'>) => this.checkpoint(c, i)
      },
      'draft.history': { run: (c, i: ICommandInput<'draft.history'>) => this.history(c, i) },
      'draft.diff': { run: (c, i: ICommandInput<'draft.diff'>) => this.diff(c, i) },
      'draft.restore': { run: (c, i: ICommandInput<'draft.restore'>) => this.restore(c, i) },
      'draft.resolve': { run: (c, i: ICommandInput<'draft.resolve'>) => this.resolve(c, i) },
      'draft.conflicts': { run: (c, i: ICommandInput<'draft.conflicts'>) => this.conflicts(c, i) }
    }
  }

  /** Work of one call. */
  #work(context: ICommandContext, project: string): ProjectWork {
    return new ProjectWork(this.#core, context, project, this.#hooks)
  }

  /** `draft.get`. */
  async get(
    context: ICommandContext,
    input: { readonly project: string }
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Environments. */
    const envs: Record<string, string> = {}
    /** Run state. */
    const state = await work.state()
    for (const env of ENVIRONMENTS) {
      /** Pointer. */
      const pointer = state.envs[env]
      if (pointer !== undefined) envs[env] = pointer.snapshot
    }
    return { output: { draft: await stateOf(await work.draft(), envs) } }
  }

  /** `draft.save`: one changeset; a label adds a named checkpoint in the same transaction. */
  async save(
    context: ICommandContext,
    input: ICommandInput<'draft.save'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Applied changeset. */
    const applied = await work.apply(
      await work.draftAt(input.expectedVersion),
      input.artifacts,
      input.note,
      input.label
    )
    return {
      output: {
        draftVersion: applied.draft.version,
        ...(input.label === undefined || applied.checkpoint === undefined
          ? {}
          : { checkpoint: applied.checkpoint }),
        result: applied.result
      },
      targets: applied.targets,
      audit: work.audit,
      afterCommit: work.after
    }
  }

  /** `draft.checkpoint`: a named checkpoint of the saved draft. */
  async checkpoint(
    context: ICommandContext,
    input: ICommandInput<'draft.checkpoint'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Recorded. */
    const recorded = await work.record(
      await work.draftAt(input.expectedVersion),
      input.note,
      input.label,
      'named'
    )
    await work.writeDraft(recorded.draft)
    return { output: { checkpoint: recorded.ref }, audit: work.audit }
  }

  /** `draft.history`: newest first, filtered, paged. */
  async history(
    context: ICommandContext,
    input: ICommandInput<'draft.history'>
  ): Promise<ICommandOutcome> {
    return {
      output: await this.#work(context, input.project).versions.history.page(input.filter ?? {}, {
        limit: input.limit ?? 50,
        ...(input.cursor === undefined ? {} : { cursor: input.cursor })
      })
    }
  }

  /** `draft.diff`: two resolved contents through the contract's difference function. */
  async diff(
    context: ICommandContext,
    input: ICommandInput<'draft.diff'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Run state. */
    const state = await work.state()
    /** Contents. */
    const before = await work.versions.resolve(input.from, state)
    const after = await work.versions.resolve(input.to, state)
    return {
      output: {
        diff: diffDraftContent(diffContentOf(before.content), diffContentOf(after.content))
      }
    }
  }

  /**
   * `draft.restore`: a backup checkpoint when the draft differs from its last checkpoint, the
   * referenced content over the draft, then a restore checkpoint pointing at the reference.
   */
  async restore(
    context: ICommandContext,
    input: ICommandInput<'draft.restore'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Draft. */
    const draft = await work.draftAt(input.expectedVersion)
    /** Resolved reference. */
    const target = await work.versions.resolve(input.ref, await work.state())
    /** Backup reference, when the draft differs from its last checkpoint. */
    let backupRef: string | undefined
    if ((await contentHashOf(draft)) !== (await work.versions.latestHash(draft))) {
      /** Backup record. */
      const record = await work.versions.write(
        {
          origin: 'backup',
          content: contentOf(draft),
          draftVersion: draft.version,
          note: work.note({})
        },
        context.now()
      )
      backupRef = `checkpoint:${record.id}`
    }
    /** Target content and refreshed material pins. */
    const targetContent = contentOf(target.content)
    /** Refreshed content preserving valid material pins. */
    const pinnedContent: IStoredContent = {
      ...targetContent,
      pins: await work.hooks.pins(work, draft, targetContent)
    }
    /** Draft fields without stale conflict timestamps. */
    const { conflictsSince: _since, ...draftBase } = draft
    /** Restored draft with cleared conflicts and refreshed pins. */
    const restored: IDraftRecord = {
      ...draftBase,
      ...pinnedContent,
      conflicts: [],
      version: draft.version + 1
    }
    /** Restore record. */
    const record = await work.versions.write(
      {
        origin: 'restore',
        content: contentOf(restored),
        draftVersion: restored.version,
        note: work.note(input.note, { changeType: 'revert' }),
        from: target.ref
      },
      context.now()
    )
    /** Restore reference. */
    const restoreRef = `checkpoint:${record.id}`
    await work.writeDraft({ ...restored, latestCheckpoint: restoreRef })
    return {
      output: {
        ...(backupRef === undefined ? {} : { backup: backupRef }),
        restore: restoreRef,
        draftVersion: restored.version
      },
      audit: work.audit,
      afterCommit: [work.hooks.usage(work, 'draft', draft, restored)]
    }
  }

  /**
   * `draft.resolve`: a backup checkpoint, the resolutions applied (`ours` keeps the draft side,
   * `theirs` takes the dev snapshot side at the targeted artifact kind/pointer, `value` writes the
   * validated value at the pointer), matched conflicts removed, pins refreshed, a merge checkpoint;
   * with no conflict left `conflictsSince` is cleared and the draft takes the dev base.
   */
  async resolve(
    context: ICommandContext,
    input: ICommandInput<'draft.resolve'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Draft. */
    const draft = await work.draftAt(input.expectedVersion)
    /** Run state. */
    const state = await work.state()
    /** Dev pointer. */
    const dev = state.envs.dev
    /** Parsed dev snapshot (for `theirs` content and its descriptors). */
    const devSnapshot: IPartSnapshot | undefined =
      dev === undefined ? undefined : await snapshotOf(context.tx, work.prefix, dev.snapshot)
    /** Dev content. */
    const theirs: IStoredContent | undefined =
      dev === undefined
        ? undefined
        : (await work.versions.resolve(`snapshot:${dev.snapshot}`, state)).content
    /** Pre-indexed dev blueprints, address indexes, and modules for O(1) resolution lookups. */
    const theirBlueprints = new Map(
      (theirs?.blueprints ?? []).map((entry) => [entry.id, entry.document])
    )
    const theirIndexes = new Map<string, ReturnType<typeof createAddressIndex>>()
    const theirModules = new Map((theirs?.modules ?? []).map((module) => [module.name, module]))
    /** Working blueprints and modules. */
    const blueprints = new Map(draft.blueprints.map((entry) => [entry.id, entry.document]))
    const modules = new Map(draft.modules.map((module) => [module.name, module]))
    /** Indexed draft conflicts by kind and pointer. */
    const conflictIndex = indexConflicts(draft.conflicts)
    /** Conflict array positions resolved by this request. */
    const resolvedIndices = new Set<number>()
    /** Blueprint ids modified by `choice: 'value'`, validated against blueprint rules before commit. */
    const valueValidated = new Set<string>()
    for (const resolution of input.resolutions) {
      /** Matching blueprint and module conflicts. */
      const bpMatches = matchingBlueprintConflicts(conflictIndex, resolution)
      const modMatches = conflictIndex.byModule.get(resolution.key) ?? []
      /** Target namespace resolved unambiguously without touching the other namespace. */
      const kind = resolveTargetKind(
        resolution,
        bpMatches,
        modMatches,
        blueprints,
        theirBlueprints,
        modules,
        theirModules
      )
      if (kind === 'module') {
        for (const entry of modMatches) resolvedIndices.add(entry.index)
        this.#applyModuleResolution(resolution, modules, theirModules)
      } else {
        for (const entry of bpMatches) resolvedIndices.add(entry.index)
        this.#applyBlueprintResolution(
          resolution,
          bpMatches,
          conflictIndex.byBlueprintPointer.get(
            blueprintPointerKey(resolution.key, resolution.pointer)
          )?.[0],
          blueprints,
          theirBlueprints,
          theirIndexes
        )
        if (resolution.choice === 'value') valueValidated.add(resolution.key)
      }
    }
    if (valueValidated.size > 0)
      await this.#validateResolvedBlueprints(
        context,
        work,
        draft,
        devSnapshot,
        modules,
        blueprints,
        valueValidated
      )
    await work.versions.write(
      {
        origin: 'backup',
        content: contentOf(draft),
        draftVersion: draft.version,
        note: work.note({})
      },
      context.now()
    )
    /** Remaining unresolved conflicts. */
    const remaining = draft.conflicts.filter((_conflict, index) => !resolvedIndices.has(index))
    /** Next stored content before re-pinning. */
    const nextContent: IStoredContent = {
      blueprints: [...blueprints].map(([id, document]) => ({ id, document })),
      modules: [...modules.values()],
      pins: draft.pins
    }
    /** Refreshed pins for the resolved blueprint set. */
    const nextPins = await work.hooks.pins(work, draft, nextContent)
    /** Draft fields stripped of `conflictsSince` when no conflict remains. */
    const { conflictsSince: _since, ...draftBase } = draft
    /** Next draft. */
    let next: IDraftRecord = {
      ...draftBase,
      ...nextContent,
      pins: nextPins,
      conflicts: remaining,
      version: draft.version + 1,
      ...(remaining.length > 0 && draft.conflictsSince !== undefined
        ? { conflictsSince: draft.conflictsSince }
        : {}),
      ...(remaining.length === 0 && dev !== undefined
        ? { base: { snapshot: dev.snapshot, tag: dev.tag } }
        : {})
    }
    /** Merge record. */
    const merge = await work.versions.write(
      {
        origin: 'merge',
        content: contentOf(next),
        draftVersion: next.version,
        note: work.note({})
      },
      context.now()
    )
    next = { ...next, latestCheckpoint: `checkpoint:${merge.id}` }
    await work.writeDraft(next)
    return {
      output: { draftVersion: next.version, remaining: remaining.length },
      audit: work.audit,
      afterCommit: [work.hooks.usage(work, 'draft', draft, next)]
    }
  }

  /** Applies one module conflict resolution without affecting same-named blueprints. */
  #applyModuleResolution(
    resolution: IResolution,
    modules: Map<string, IDraftRecord['modules'][number]>,
    theirModules: ReadonlyMap<string, IDraftRecord['modules'][number]>
  ): void {
    if (resolution.choice === 'ours') return
    if (resolution.choice === 'theirs') {
      /** Dev module entry, if present. */
      const theirModule = theirModules.get(resolution.key)
      if (theirModule !== undefined) modules.set(resolution.key, theirModule)
      else modules.delete(resolution.key)
    }
  }

  /** Applies one blueprint conflict resolution at whole-blueprint or node/facet pointer granularity. */
  #applyBlueprintResolution(
    resolution: IResolution,
    bpMatches: readonly IIndexedConflict[],
    ptrConflict: IIndexedConflict | undefined,
    blueprints: Map<string, IBlueprint>,
    theirBlueprints: ReadonlyMap<string, IBlueprint>,
    theirIndexes: Map<string, ReturnType<typeof createAddressIndex>>
  ): void {
    if (resolution.choice === 'ours') return
    if (resolution.choice === 'theirs') {
      /** Dev blueprint document, if present. */
      const theirBp = theirBlueprints.get(resolution.key)
      /** Current draft blueprint document, if present. */
      const current = blueprints.get(resolution.key)
      if (theirBp === undefined) {
        if (resolution.pointer === '' || bpMatches.length > 0) blueprints.delete(resolution.key)
        return
      }
      if (resolution.pointer === '' || current === undefined) {
        blueprints.set(resolution.key, theirBp)
        return
      }
      /** Lazily built address index for `theirBp`. */
      let theirIndex = theirIndexes.get(resolution.key)
      if (theirIndex === undefined) {
        theirIndex = createAddressIndex(theirBp)
        theirIndexes.set(resolution.key, theirIndex)
      }
      /** JSON Pointer in `theirBp` matching `resolution.pointer`. */
      const theirPtr =
        ptrConflict === undefined
          ? resolution.pointer
          : theirConflictPointer(ptrConflict.conflict, theirIndex)
      /** Replacement value from `theirBp`, or undefined if deleted on theirs. */
      const theirVal = theirPtr === undefined ? undefined : readPointer(theirBp, theirPtr)
      try {
        /** Updated document before parsing. */
        let updated: unknown
        if (theirVal === undefined) {
          if (readPointer(current, resolution.pointer) === undefined) return
          updated = applyPatch(current, [{ op: 'remove', path: resolution.pointer }])
        } else if (
          ptrConflict?.conflict.facet === 'node' &&
          ptrConflict.conflict.address !== undefined &&
          createAddressIndex(current).get(ptrConflict.conflict.address) === undefined
        ) {
          updated = applyPatch(current, [
            {
              op: 'add',
              path: clampedInsertPointer(current, resolution.pointer),
              value: theirVal
            }
          ])
        } else {
          updated = applyPatch(current, [
            { op: 'replace', path: resolution.pointer, value: theirVal }
          ])
        }
        /** Validated blueprint. */
        const parsed = parseBlueprint(updated) as IBlueprint
        if (parsed.id !== resolution.key) throw new CatalogFailure(Code.commandInputInvalid)
        blueprints.set(resolution.key, parsed)
      } catch (error) {
        throw error instanceof CatalogFailure
          ? error
          : new CatalogFailure(Code.commandInputInvalid, { cause: error })
      }
      return
    }
    /** Current blueprint for `choice: 'value'`. */
    const current = blueprints.get(resolution.key)
    if (current === undefined) throw new CatalogFailure(Code.commandInputInvalid)
    try {
      /** Patched blueprint document. */
      const raw =
        resolution.pointer === ''
          ? resolution.value
          : applyPatch(current, [
              { op: 'replace', path: resolution.pointer, value: resolution.value }
            ])
      /** Validated blueprint. */
      const after = parseBlueprint(raw) as IBlueprint
      if (after.id !== resolution.key) throw new CatalogFailure(Code.commandInputInvalid)
      blueprints.set(resolution.key, after)
    } catch (error) {
      throw error instanceof CatalogFailure
        ? error
        : new CatalogFailure(Code.commandInputInvalid, { cause: error })
    }
  }

  /** Validates every blueprint modified via `choice: 'value'` against project rules and descriptors. */
  async #validateResolvedBlueprints(
    context: ICommandContext,
    work: ProjectWork,
    draft: IDraftRecord,
    devSnapshot: IPartSnapshot | undefined,
    modules: ReadonlyMap<string, IDraftRecord['modules'][number]>,
    blueprints: ReadonlyMap<string, IBlueprint>,
    targetIds: ReadonlySet<string>
  ): Promise<void> {
    /** Deduplicated descriptors visible to the project during conflict resolution. */
    const byId = new Map<string, IDescriptor>()
    for (const descriptor of await ruleDescriptors(context.tx, work.prefix, draft))
      byId.set(descriptor.id, descriptor)
    for (const descriptor of await work.hooks.descriptors(work)) byId.set(descriptor.id, descriptor)
    for (const descriptor of devSnapshot?.descriptors ?? [])
      if (!byId.has(descriptor.id)) byId.set(descriptor.id, descriptor)
    for (const module of modules.values())
      for (const exp of module.built.exports)
        if (!byId.has(exp.id)) byId.set(exp.id, { kind: exp.kind, id: exp.id })
    /** View and workspace severities. */
    const view = descriptorView([...byId.values()])
    const severities = await severitiesOf(this.#core, context.tx, work.ref)
    for (const id of targetIds) {
      /** Document to check. */
      const document = blueprints.get(id)
      if (document === undefined) continue
      /** Rule errors against project descriptors and workspace severities. */
      const errors = applySeverity(blueprintIssues(document, view), severities).filter(
        (issue) => issue.severity === 'error'
      )
      if (errors.length > 0)
        throw new CatalogFailure(Code.commandInputInvalid, { extra: { issues: errors } })
    }
  }

  /** `draft.conflicts`: projects of the workspace with unresolved conflicts the caller can read. */
  async conflicts(
    context: ICommandContext,
    input: ICommandInput<'draft.conflicts'>
  ): Promise<ICommandOutcome> {
    /** Tenant and workspace. */
    const tenant = context.scope.tenant as string
    const workspace = context.scope.workspace as string
    /** Prefix. */
    const prefix = StoreKey.org.conflictPrefix(tenant, workspace)
    /** Limit. */
    const limit = input.limit ?? 50
    /** Matched visible conflicts collected up to `limit + 1` for lookahead pagination. */
    const matched: {
      readonly key: string
      readonly value: { project: string; conflicts: number; since: string }
    }[] = []
    /** Exclusive cursor key advancing through conflict batches. */
    let after = input.cursor === undefined ? undefined : prefix + input.cursor
    while (matched.length <= limit) {
      /** Batch of `limit + 1` conflict entries starting after `after`. */
      const batch = await context.tx.scan<{ project: string; conflicts: number; since: string }>(
        prefix,
        { ...(after === undefined ? {} : { after }), limit: limit + 1 }
      )
      if (batch.length === 0) break
      for (const entry of batch) {
        after = entry.key
        /** Visibility check via the single permission gate (honors token scope and deleted state). */
        const visible = await this.#core.identity.checker.check(
          context.tx,
          context.principal,
          { kind: 'project', access: 'read' },
          { level: 'workspace', tenant, workspace },
          { project: entry.value.project }
        )
        if (visible.ok) {
          matched.push({ key: entry.key, value: entry.value })
          if (matched.length > limit) break
        }
      }
      if (batch.length < limit + 1) break
    }
    /** True when another visible conflict follows this page. */
    const hasMore = matched.length > limit
    /** Entries belonging to this page. */
    const page = hasMore ? matched.slice(0, limit) : matched
    /** Visible items. */
    const items = page.map((entry) => entry.value)
    /** Last key on this page. */
    const last = page.at(-1)?.key
    return {
      output: hasMore && last !== undefined ? { items, next: last.slice(prefix.length) } : { items }
    }
  }
}

/** Fails when a draft blueprint is missing. */
export function requireBlueprint(draft: IStoredContent, id: string): IBlueprint {
  /** Entry. */
  const entry = draft.blueprints.find((item) => item.id === id)
  if (entry === undefined) throw new CatalogFailure(Code.versionNotFound)
  return entry.document
}
