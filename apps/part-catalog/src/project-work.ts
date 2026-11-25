import { formatVersionRef } from '@migaia/part-contract/commands'
import type {
  EnvironmentName,
  IReleaseEntry,
  IVersionNote,
  IVersionNoteInput
} from '@migaia/part-contract/commands'
import type {
  IAuditTarget,
  IChangesetArtifact,
  IChangesetResult,
  IDescriptor
} from '@migaia/part-contract'
import { assembleSnapshot, type IOnlineParts } from './assemble.ts'
import { Checkpoints, contentHashOf, contentOf } from './checkpoints.ts'
import type { IAfterCommit, ICommandContext } from './commands/context.ts'
import { loadDraft, processChangeset, rebaseDraft, snapshotOf, writeModuleBytes } from './drafts.ts'
import { CatalogFailure, Code } from './failure.ts'
import { authorOf, versionNote, type IAuthor } from './history-index.ts'
import {
  latestManifest,
  prefixOf,
  projectDirOf,
  readState,
  ruleDescriptors,
  severitiesOf,
  type ICatalogCore,
  type IProjectRef
} from './project-core.ts'
import type {
  IDraftRecord,
  IEnvPointer,
  IProjectCatalogState,
  IProjectRecord,
  IReleaseRecord,
  ISnapshotMeta,
  IStoredContent
} from './records.ts'
import { putScopedBytes } from './store.ts'
import { OrgText, StoreKey } from './text.ts'

/** Outcome of applying artifacts to the draft. */
export type IApplied = {
  readonly result: IChangesetResult
  readonly draft: IDraftRecord
  readonly checkpoint?: string
  readonly targets: readonly IAuditTarget[]
}

/** Extension point of the lock table and usage index, implemented by the material batch. */
export type IDraftHooks = {
  /** Descriptors of the online materials the project sees (rules check references against them). */
  descriptors(work: ProjectWork): Promise<readonly IDescriptor[]>
  /** Lock table after a save: pins new references, releases dropped ones. */
  pins(
    work: ProjectWork,
    before: IStoredContent,
    after: IStoredContent
  ): Promise<IStoredContent['pins']>
  /** Online parts of a lock table for assembly. */
  online(work: ProjectWork, content: IStoredContent): Promise<IOnlineParts>
  /** Post-commit usage maintenance of changed blueprints for a layer. */
  usage(
    work: ProjectWork,
    layer: string,
    before: IStoredContent,
    after: IStoredContent
  ): IAfterCommit
}

/** No-op post-commit task used by `NO_HOOKS`. */
async function noAfterCommit(): Promise<void> {
  return undefined
}

/** Hooks with no online materials. */
export const NO_HOOKS: IDraftHooks = {
  descriptors: async () => [],
  pins: async (_work, _before, after) => after.pins,
  online: async () => ({ descriptors: [], data: [], modules: [] }),
  usage: () => noAfterCommit
}

/**
 * The work of one project-level command inside its transaction: the project prefix, the checkpoints
 * and timeline, the draft, environment moves and assembly. Created per call and dropped with it;
 * every write goes to the command's transaction.
 */
export class ProjectWork {
  /** Shared collaborators. */
  readonly core: ICatalogCore
  /** Command context. */
  readonly context: ICommandContext
  /** Project reference. */
  readonly ref: IProjectRef
  /** Project prefix. */
  readonly prefix: string
  /** Checkpoints and timeline. */
  readonly versions: Checkpoints
  /** Author of this call. */
  readonly author: IAuthor
  /** Lock and usage hooks. */
  readonly hooks: IDraftHooks
  /** Post-commit tasks collected by the call. */
  readonly after: IAfterCommit[] = []

  /** Binds the work to one call. */
  constructor(core: ICatalogCore, context: ICommandContext, project: string, hooks: IDraftHooks) {
    this.core = core
    this.context = context
    this.ref = {
      tenant: context.scope.tenant as string,
      workspace: context.scope.workspace as string,
      project
    }
    this.prefix = prefixOf(this.ref)
    this.versions = new Checkpoints(context.tx, this.prefix)
    this.author = authorOf(context.principal)
    this.hooks = hooks
  }

  /** Project audit scope. */
  get audit() {
    return { tenant: this.ref.tenant, workspace: this.ref.workspace, project: this.ref.project }
  }

  /** Current draft. */
  draft(): Promise<IDraftRecord> {
    return loadDraft(this.context.tx, this.prefix)
  }

  /** Current draft after an optimistic version check. */
  async draftAt(expectedVersion: number): Promise<IDraftRecord> {
    /** Draft. */
    const draft = await this.draft()
    if (draft.version !== expectedVersion) throw new CatalogFailure(Code.versionConflict)
    return draft
  }

  /** Run state. */
  state(): Promise<IProjectCatalogState> {
    return readState(this.context.tx, this.prefix)
  }

  /** Stored note of this call. */
  note(input: IVersionNoteInput | undefined, defaults: IVersionNoteInput = {}): IVersionNote {
    return versionNote(input, this.author, this.context.now(), defaults)
  }

  /** Writes a draft record and keeps the workspace conflict index in step. */
  async writeDraft(draft: IDraftRecord): Promise<void> {
    await this.context.tx.put(StoreKey.p.draft(this.prefix), draft)
    /** Conflict index key. */
    const key = StoreKey.org.conflict(this.ref.tenant, this.ref.workspace, this.ref.project)
    if (draft.conflicts.length === 0) await this.context.tx.remove(key)
    else
      await this.context.tx.put(key, {
        project: this.ref.project,
        conflicts: draft.conflicts.length,
        since: draft.conflictsSince ?? this.context.now()
      })
  }

  /**
   * Records the draft content as a checkpoint: `named` with a label, else `save` unless the content
   * equals the last recorded checkpoint. Returns the draft with `latestCheckpoint` set and the new
   * reference, when one was written.
   */
  async record(
    draft: IDraftRecord,
    note: IVersionNoteInput | undefined,
    label?: string,
    origin: 'save' | 'named' = label === undefined ? 'save' : 'named'
  ): Promise<{ readonly draft: IDraftRecord; readonly ref?: string }> {
    if (
      origin === 'save' &&
      (await contentHashOf(draft)) === (await this.versions.latestHash(draft))
    )
      return { draft }
    /** Record. */
    const record = await this.versions.write(
      {
        origin,
        content: contentOf(draft),
        draftVersion: draft.version,
        note: this.note(note),
        ...(label === undefined ? {} : { label })
      },
      this.context.now()
    )
    /** Reference. */
    const ref = formatVersionRef({ type: 'checkpoint', id: record.id })
    return { draft: { ...draft, latestCheckpoint: ref }, ref }
  }

  /**
   * Applies artifacts as one draft edit: rules against the project's descriptors and workspace
   * severities, module builds, all-or-nothing. An accepted edit bumps the draft version, writes
   * module bytes, a change log entry and a checkpoint, and schedules usage and retention work.
   */
  async apply(
    draft: IDraftRecord,
    artifacts: readonly IChangesetArtifact[],
    note?: IVersionNoteInput,
    label?: string
  ): Promise<IApplied> {
    /** Processed changeset. */
    const outcome = await processChangeset(draft, artifacts, {
      descriptors: [
        ...(await ruleDescriptors(this.context.tx, this.prefix, draft)),
        ...(await this.hooks.descriptors(this))
      ],
      projectDir: projectDirOf(this.core.dirs, this.ref),
      severity: await severitiesOf(this.core, this.context.tx, this.ref),
      signal: this.context.signal
    })
    if (outcome.draft === undefined)
      return { result: outcome.result, draft, targets: outcome.targets }
    /** Content with the lock table maintained. */
    const content = { ...outcome.draft, pins: await this.hooks.pins(this, draft, outcome.draft) }
    await writeModuleBytes(this.context.tx, this.prefix, outcome.bytes)
    /** Next draft. */
    let next: IDraftRecord = { ...draft, ...content, version: draft.version + 1 }
    await this.context.tx.put(StoreKey.p.draftLog(this.prefix, next.version), {
      draftVersion: next.version,
      principal: this.author.id,
      authorKind: this.author.kind,
      targets: outcome.targets,
      at: this.context.now()
    })
    /** Recorded checkpoint. */
    const recorded = await this.record(next, note, label)
    next = recorded.draft
    if (next.conflicts.length > 0) {
      /** Dev pointer, for retrying the rebase. */
      const dev = (await this.state()).envs.dev?.snapshot
      if (dev !== undefined) next = await this.rebase(next, dev)
    }
    await this.writeDraft(next)
    this.after.push(this.hooks.usage(this, 'draft', draft, next))
    this.after.push(this.#pruneTask())
    return {
      result: outcome.result,
      draft: next,
      targets: outcome.targets,
      ...(recorded.ref === undefined ? {} : { checkpoint: recorded.ref })
    }
  }

  /** Post-commit retention cleanup in its own transaction; failures are audited and reported. */
  #pruneTask(): IAfterCommit {
    /** Fixed inputs of the task. */
    const { core, prefix, ref } = this
    /** Store. */
    const store = this.context.store
    return () => runPrune(core, store, prefix, ref)
  }

  /**
   * Rebases a draft onto a dev snapshot: a clean rebase takes the new base and content; conflicts
   * keep the content, list the conflicts and record when they began.
   */
  async rebase(draft: IDraftRecord, snapshot: string): Promise<IDraftRecord> {
    /** Rebase result. */
    const result = await rebaseDraft(this.context.tx, this.prefix, draft, snapshot)
    /** Next draft. */
    const next: IDraftRecord = {
      ...draft,
      ...contentOf(result.content),
      conflicts: result.conflicts,
      ...(result.base === undefined ? {} : { base: result.base })
    }
    if (result.conflicts.length === 0) {
      const { conflictsSince: _since, ...rest } = next
      /** Rebased content with pins refreshed for new/updated references. */
      const content = contentOf(rest)
      return { ...rest, pins: await this.hooks.pins(this, draft, content) }
    }
    return { ...next, conflictsSince: draft.conflictsSince ?? this.context.now() }
  }

  /**
   * Moves an environment pointer: run state, one release record, a timeline event; a dev move
   * rebases the draft in the same transaction. Returns the release entry.
   */
  async move(
    env: EnvironmentName,
    snapshot: string,
    kind: 'publish' | 'promote' | 'rollback',
    noteInput: IVersionNoteInput
  ): Promise<IReleaseEntry> {
    /** Run state. */
    const state = await this.state()
    /** Snapshot. */
    const parsed = await snapshotOf(this.context.tx, this.prefix, snapshot)
    if (parsed === undefined) throw new CatalogFailure(Code.versionNotFound)
    /** Previous pointer. */
    const previous = state.envs[env]
    /** New pointer. */
    const pointer: IEnvPointer = { snapshot, tag: parsed.lock.tag, seq: (previous?.seq ?? 0) + 1 }
    await this.context.tx.put(StoreKey.p.state(this.prefix), {
      ...state,
      envs: { ...state.envs, [env]: pointer }
    })
    /** Release reference. */
    const ref = formatVersionRef({ type: 'release', env, sequence: pointer.seq })
    /** Counter. */
    const counter = await this.versions.history.next(this.context.now())
    /** Note. */
    const note = { ...this.note(noteInput), createdAt: counter.at }
    await this.context.tx.put(StoreKey.p.env(this.prefix, env, pointer.seq), {
      sequence: pointer.seq,
      kind,
      snapshot,
      ref,
      at: counter.at
    } satisfies IReleaseRecord)
    await this.versions.history.append({
      seq: counter.seq,
      ref,
      kind,
      env,
      snapshot,
      sequence: pointer.seq,
      note,
      at: counter.at
    })
    this.after.push(
      this.hooks.usage(
        this,
        `env:${env}`,
        previous === undefined
          ? { blueprints: [], modules: [], pins: {} }
          : (await this.versions.resolve(`snapshot:${previous.snapshot}`, state)).content,
        (await this.versions.resolve(`snapshot:${snapshot}`, state)).content
      )
    )
    if (env === 'dev' && previous?.snapshot !== snapshot) {
      /** Draft before the rebase. */
      const draft = await this.draft()
      /** Rebased draft written onto dev. */
      const rebased = await this.rebase(draft, snapshot)
      await this.writeDraft(rebased)
      this.after.push(this.hooks.usage(this, 'draft', draft, rebased))
    }
    return (await this.versions.history.entryOf(
      (await this.versions.history.eventOf(ref)) as never
    )) as IReleaseEntry
  }

  /**
   * Assembles and stores a snapshot from checkpoint content: snapshot bytes, its catalog record
   * (source checkpoint, manifest, assembler, assets) and asset snapshot reference counts. The
   * source checkpoint gains a reference so retention keeps it.
   */
  async assemble(content: IStoredContent, fromCheckpoint: string, seq: number): Promise<string> {
    /** Latest manifest. */
    const manifest = await latestManifest(this.context.tx, this.prefix)
    if (manifest === undefined) throw new CatalogFailure(Code.manifestMissing)
    /** Assembled snapshot. */
    const assembled = await assembleSnapshot({
      kv: this.context.tx,
      prefix: this.prefix,
      tenant: this.ref.tenant,
      project: this.ref.project,
      content,
      manifest: manifest.file,
      online: await this.hooks.online(this, content),
      tag: OrgText.assembledTag(seq),
      publicBase: this.core.publicBase,
      severities: await severitiesOf(this.core, this.context.tx, this.ref)
    })
    /** Meta key. */
    const metaKey = StoreKey.p.snapshotMeta(this.prefix, assembled.hash)
    if ((await this.context.tx.json(metaKey)) === undefined) {
      await putScopedBytes(
        this.context.tx,
        this.prefix,
        StoreKey.p.snapshot(this.prefix, assembled.hash),
        assembled.bytes
      )
      await this.context.tx.put(metaKey, {
        fromCheckpoint,
        manifest: manifest.hash,
        assembledBy: this.author.id,
        assets: assembled.assets
      } satisfies ISnapshotMeta)
      await this.versions.reference(fromCheckpoint, 1)
      for (const hash of assembled.assets) {
        /** Counter key. */
        const key = StoreKey.org.assetSnapRef(this.ref.tenant, hash)
        await this.context.tx.put(key, ((await this.context.tx.json<number>(key)) ?? 0) + 1)
      }
    }
    return assembled.hash
  }
}

/**
 * Retention cleanup of one project in its own transaction: keeps the project's `saveRetention`
 * newest save checkpoints. A failure writes a rejected `prune` audit and is rethrown for the
 * engine's report.
 */
export async function runPrune(
  core: ICatalogCore,
  store: ICommandContext['store'],
  prefix: string,
  ref: IProjectRef
): Promise<void> {
  try {
    await store.transaction(async (tx) => {
      /** Record; purged projects have no record left and are skipped cleanly. */
      const record = await tx.json<IProjectRecord>(StoreKey.p.record(prefix))
      if (record === undefined) return
      await new Checkpoints(tx, prefix).prune(record.settings.saveRetention)
    })
  } catch (error) {
    await store.transaction((tx) =>
      core.audit.append(tx, ref, {
        at: new Date(core.identity.now()).toISOString(),
        principal: 'catalog',
        actor: 'catalog',
        authorKind: 'generator',
        action: 'prune',
        targets: [],
        outcome: 'rejected'
      })
    )
    throw error
  }
}
