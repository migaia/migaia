import { hashBytes, type IAuditTarget } from '@migaia/part-contract'
import {
  formatVersionRef,
  type EnvironmentName,
  type IReleaseEntry,
  type ITreeChangeInput,
  type ITreeChangeResult,
  type IVersionNote,
  type IVersionNoteInput
} from '@migaia/part-contract/commands'
import { Checkpoints, contentHashOf } from './checkpoints.ts'
import type { IAfterCommit, ICommandContext } from './commands/context.ts'
import { applyDraftChanges, loadDraft } from './drafts.ts'
import { CatalogFailure, Code } from './failure.ts'
import { authorOf, versionNote, type IAuthor } from './history-index.ts'
import { prefixOf, readState, type ICatalogCore, type IProjectRef } from './project-core.ts'
import type {
  IDraftRecord,
  IEnvPointer,
  IProjectCatalogState,
  IProjectRecord,
  IReleaseRecord,
  IStoredContent
} from './records.ts'
import { OrgText, StoreKey } from './text.ts'

/** Outcome of applying file changes to the server-mode working tree. */
export type IApplied = {
  readonly result: ITreeChangeResult
  readonly draft: IDraftRecord
  readonly checkpoint?: string
  readonly targets: readonly IAuditTarget[]
}

/** Transaction-scoped helper for project draft, checkpoint, and release operations. */
export class ProjectWork {
  /** Shared catalog collaborators. */
  readonly #core: ICatalogCore
  /** Active command execution context. */
  readonly #context: ICommandContext
  /** Target project coordinates. */
  readonly ref: IProjectRef
  /** Key prefix for the target project. */
  readonly prefix: string
  /** Checkpoint manager bound to this transaction. */
  readonly versions: Checkpoints
  /** Accumulated audit targets. */
  readonly audit: IAuditTarget[] = []
  /** Post-commit callbacks. */
  readonly after: IAfterCommit[] = []

  /** Binds to one project transaction. */
  constructor(core: ICatalogCore, context: ICommandContext, project: string) {
    this.#core = core
    this.#context = context
    this.ref = {
      tenant: context.scope.tenant as string,
      workspace: context.scope.workspace as string,
      project
    }
    this.prefix = prefixOf(this.ref)
    this.versions = new Checkpoints(context.tx, this.prefix)
  }

  /** Author identity derived from the authenticated principal. */
  author(): IAuthor {
    return authorOf(this.#context.principal)
  }

  /** Builds a server-stamped version note. */
  note(input: IVersionNoteInput | undefined, fallbackTitle: string): IVersionNote {
    return versionNote(input, this.author(), this.#context.now(), { title: fallbackTitle })
  }

  /** Reads the project record. */
  async project(): Promise<IProjectRecord> {
    return (await this.#context.tx.json<IProjectRecord>(
      StoreKey.p.record(this.prefix)
    )) as IProjectRecord
  }

  /** Reads the project catalog run state. */
  state(): Promise<IProjectCatalogState> {
    return readState(this.#context.tx, this.prefix)
  }

  /** Reads the current working tree draft. */
  draft(): Promise<IDraftRecord> {
    return loadDraft(this.#context.tx, this.prefix)
  }

  /** Persists an updated draft record. */
  saveDraftRecord(draft: IDraftRecord): Promise<void> {
    return this.#context.tx.put(StoreKey.p.draft(this.prefix), draft)
  }

  /**
   * Checks the optimistic draft version (`expectedVersion`), throwing `VERSION_CONFLICT` on
   * mismatch.
   */
  async expectDraftVersion(expectedVersion: number): Promise<IDraftRecord> {
    const draft = await this.draft()
    if (draft.version !== expectedVersion) {
      throw new CatalogFailure(Code.versionConflict, { extra: { version: draft.version } })
    }
    return draft
  }

  /** Applies file changes to the server-mode working tree and optionally records a checkpoint. */
  async applyChanges(
    expectedVersion: number,
    changes: readonly ITreeChangeInput[],
    noteInput?: IVersionNoteInput,
    label?: string
  ): Promise<IApplied> {
    if (label !== undefined && (noteInput?.title === undefined || noteInput.title.trim() === '')) {
      throw new CatalogFailure(Code.versionNoteInvalid, {
        extra: { issues: [{ path: 'note.title', message: OrgText.titleRequired }] }
      })
    }
    const before = await this.expectDraftVersion(expectedVersion)
    const { draft, result } = await applyDraftChanges(before, changes)
    const targets: IAuditTarget[] = [
      ...result.changed.map((file: string) => ({ file })),
      ...result.removed.map((file: string) => ({ file }))
    ]
    this.audit.push(...targets)

    let namedCheckpointRef: string | undefined
    let nextDraft = draft
    if (label !== undefined || result.changed.length > 0 || result.removed.length > 0) {
      const content: IStoredContent = {
        rev: draft.baseRev,
        treeHash: draft.treeHash,
        files: draft.files
      }
      const cp = await this.versions.write(
        {
          origin: label !== undefined ? 'named' : 'save',
          content,
          draftVersion: draft.version,
          note: this.note(noteInput, label ?? 'save'),
          ...(label === undefined ? {} : { label })
        },
        this.#context.now()
      )
      const checkpointRef = formatVersionRef({ type: 'checkpoint', id: cp.id })
      if (label !== undefined) namedCheckpointRef = checkpointRef
      nextDraft = { ...draft, latestCheckpoint: checkpointRef }
      const proj = await this.project()
      await this.versions.prune(proj.settings.saveRetention)
    }

    await this.saveDraftRecord(nextDraft)
    return {
      result,
      draft: nextDraft,
      ...(namedCheckpointRef === undefined ? {} : { checkpoint: namedCheckpointRef }),
      targets
    }
  }

  /** Produces a deterministic build artifact id & hash for `content` and advances `env`. */
  async moveEnv(
    env: EnvironmentName,
    kind: 'publish' | 'promote' | 'rollback',
    target: {
      readonly buildId: string
      readonly artifactHash: string
      readonly rev: number
      readonly ref: string
    },
    noteInput: IVersionNoteInput
  ): Promise<IReleaseEntry> {
    const state = await this.state()
    const nextSeq = (state.envs[env]?.seq ?? 0) + 1
    const counter = await this.versions.history.next(this.#context.now())
    const note = { ...this.note(noteInput, `${kind} ${env}`), createdAt: counter.at }
    const releaseRef = formatVersionRef({ type: 'release', env, sequence: nextSeq })
    const releaseRecord: IReleaseRecord = {
      sequence: nextSeq,
      kind,
      buildId: target.buildId,
      artifactHash: target.artifactHash,
      rev: target.rev,
      ref: target.ref,
      at: counter.at
    }
    const nextPointer: IEnvPointer = {
      buildId: target.buildId,
      artifactHash: target.artifactHash,
      rev: target.rev,
      seq: nextSeq
    }
    await this.#context.tx.put(StoreKey.p.env(this.prefix, env, nextSeq), releaseRecord)
    await this.#context.tx.put(StoreKey.p.state(this.prefix), {
      ...state,
      envs: { ...state.envs, [env]: nextPointer }
    } satisfies IProjectCatalogState)
    await this.versions.history.append({
      seq: counter.seq,
      ref: releaseRef,
      kind,
      env,
      from: target.ref,
      buildId: target.buildId,
      artifactHash: target.artifactHash,
      rev: target.rev,
      sequence: nextSeq,
      note,
      at: counter.at
    })
    return {
      ref: releaseRef,
      kind,
      env,
      from: target.ref,
      buildId: target.buildId,
      artifactHash: target.artifactHash,
      rev: target.rev,
      sequence: nextSeq,
      note,
      tags: note.tags ?? [],
      annotations: [],
      createdAt: counter.at
    }
  }

  /** Derives a deterministic build id and artifact hash from a stored project version. */
  async buildFromContent(
    content: IStoredContent
  ): Promise<{ readonly buildId: string; readonly artifactHash: string; readonly rev: number }> {
    const treeHash = await contentHashOf(content)
    const artifactHash = await hashBytes(
      new TextEncoder().encode(JSON.stringify({ rev: content.rev, treeHash }))
    )
    return {
      buildId: `build-r${content.rev}-${artifactHash.slice(7, 15)}`,
      artifactHash,
      rev: content.rev
    }
  }

  /** Configured public base URL from catalog core. */
  publicBase(): string {
    return this.#core.publicBase
  }
}
