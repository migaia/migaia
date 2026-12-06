import {
  formatVersionRef,
  type EnvironmentName,
  type ICommandInput,
  type IDraftState
} from '@migaia/part-contract/commands'
import { contentHashOf } from '../checkpoints.ts'
import { diffStoredContents, toTreeFileList } from '../drafts.ts'
import { CatalogFailure, Code } from '../failure.ts'
import { readState, type ICatalogCore } from '../project-core.ts'
import { ProjectWork } from '../project-work.ts'
import type { IDraftRecord, IStoredContent } from '../records.ts'
import { ENVIRONMENTS, OrgText, StoreKey } from '../text.ts'
import type { ICommandContext, ICommandHandlers, ICommandOutcome } from './context.ts'

/** Builds an `IDraftState` payload from the stored working tree draft and run state. */
async function draftStateOf(
  draft: IDraftRecord,
  envs: Readonly<Partial<Record<EnvironmentName, { readonly buildId: string }>>>
): Promise<IDraftState> {
  const environments: Partial<Record<EnvironmentName, string>> = {}
  for (const env of ENVIRONMENTS) {
    const ptr = envs[env]
    if (ptr !== undefined) environments[env] = ptr.buildId
  }
  return {
    version: draft.version,
    baseRev: draft.baseRev,
    treeHash: draft.treeHash,
    ...(draft.latestCheckpoint === undefined ? {} : { latestCheckpoint: draft.latestCheckpoint }),
    files: await toTreeFileList(draft.files),
    environments,
    conflicts: draft.conflicts.length
  }
}

/** Project server-mode working tree, checkpoint, history, diff, and restore commands. */
export class DraftCommands {
  /** Shared catalog collaborators. */
  readonly #core: ICatalogCore

  /** Binds the command table. */
  constructor(core: ICatalogCore) {
    this.#core = core
  }

  /** Handler table registered with `CommandEngine`. */
  table(): ICommandHandlers {
    return {
      'draft.get': { run: (c, i: ICommandInput<'draft.get'>) => this.get(c, i) },
      'draft.save': { run: (c, i: ICommandInput<'draft.save'>) => this.save(c, i) },
      'draft.resolve': { run: (c, i: ICommandInput<'draft.resolve'>) => this.resolve(c, i) },
      'draft.pin': { run: (c, i: ICommandInput<'draft.pin'>) => this.pin(c, i) },
      'draft.checkpoint': {
        run: (c, i: ICommandInput<'draft.checkpoint'>) => this.checkpoint(c, i)
      },
      'draft.history': { run: (c, i: ICommandInput<'draft.history'>) => this.history(c, i) },
      'draft.diff': { run: (c, i: ICommandInput<'draft.diff'>) => this.diff(c, i) },
      'draft.restore': { run: (c, i: ICommandInput<'draft.restore'>) => this.restore(c, i) },
      'draft.conflicts': { run: (c, i: ICommandInput<'draft.conflicts'>) => this.conflicts(c, i) }
    }
  }

  /** Creates a transaction-scoped `ProjectWork` helper. */
  #work(context: ICommandContext, project: string): ProjectWork {
    return new ProjectWork(this.#core, context, project)
  }

  /** `draft.get`: returns the current server-mode working tree state. */
  async get(context: ICommandContext, input: ICommandInput<'draft.get'>): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    const draft = await work.draft()
    const state = await work.state()
    return { output: { draft: await draftStateOf(draft, state.envs) } }
  }

  /** `draft.save`: applies file changes to the server-mode working tree. */
  async save(
    context: ICommandContext,
    input: ICommandInput<'draft.save'>
  ): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    const applied = await work.applyChanges(
      input.expectedVersion,
      input.changes,
      input.note,
      input.label
    )
    return {
      output: {
        draftVersion: applied.draft.version,
        ...(applied.checkpoint === undefined ? {} : { checkpoint: applied.checkpoint }),
        result: applied.result
      },
      audit: work.ref,
      targets: work.audit,
      afterCommit: work.after
    }
  }

  /** `draft.resolve`: clears resolved conflicts on the working tree draft. */
  async resolve(
    context: ICommandContext,
    input: ICommandInput<'draft.resolve'>
  ): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    const draft = await work.expectDraftVersion(input.expectedVersion)
    const resolvedKeys = new Set(input.resolutions.map((r) => r.key))
    const remaining = draft.conflicts.filter((c) => !resolvedKeys.has(c.path))
    const next: IDraftRecord = {
      ...draft,
      version: draft.version + 1,
      conflicts: remaining,
      ...(remaining.length === 0 ? { conflictsSince: undefined } : {})
    }
    await work.saveDraftRecord(next)
    return {
      output: { draftVersion: next.version, remaining: remaining.length },
      audit: work.ref,
      targets: work.audit
    }
  }

  /** `draft.pin`: records material pins without breaking working tree version semantics. */
  async pin(context: ICommandContext, input: ICommandInput<'draft.pin'>): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    const draft = await work.expectDraftVersion(input.expectedVersion)
    const next: IDraftRecord = { ...draft, version: draft.version + 1 }
    await work.saveDraftRecord(next)
    return {
      output: { draftVersion: next.version, issues: [] },
      audit: work.ref,
      targets: work.audit
    }
  }

  /** `draft.checkpoint`: creates a named project version checkpoint from the current working tree. */
  async checkpoint(
    context: ICommandContext,
    input: ICommandInput<'draft.checkpoint'>
  ): Promise<ICommandOutcome> {
    if (input.note?.title === undefined || input.note.title.trim() === '') {
      throw new CatalogFailure(Code.versionNoteInvalid, {
        extra: { issues: [{ path: 'note.title', message: OrgText.titleRequired }] }
      })
    }
    const work = this.#work(context, input.project)
    const draft = await work.expectDraftVersion(input.expectedVersion)
    const content: IStoredContent = {
      rev: draft.baseRev,
      treeHash:
        draft.treeHash ||
        (await contentHashOf({ rev: draft.baseRev, treeHash: '', files: draft.files })),
      files: draft.files
    }
    const cp = await work.versions.write(
      {
        origin: 'named',
        content,
        draftVersion: draft.version,
        note: work.note(input.note, input.label),
        label: input.label
      },
      context.now()
    )
    const ref = formatVersionRef({ type: 'checkpoint', id: cp.id })
    await work.saveDraftRecord({ ...draft, latestCheckpoint: ref })
    return { output: { checkpoint: ref }, audit: work.ref, targets: work.audit }
  }

  /** `draft.history`: lists checkpoints, releases, and restores in reverse chronological order. */
  async history(
    context: ICommandContext,
    input: ICommandInput<'draft.history'>
  ): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    const page = await work.versions.history.page(input.filter ?? {}, {
      limit: input.limit ?? 50,
      ...(input.cursor === undefined ? {} : { cursor: input.cursor })
    })
    return { output: page }
  }

  /** `draft.diff`: computes deterministic O(n) `ITreeDiff` between two version references. */
  async diff(
    context: ICommandContext,
    input: ICommandInput<'draft.diff'>
  ): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    const state = await work.state()
    const from = await work.versions.resolve(input.from, state)
    const to = await work.versions.resolve(input.to, state)
    const diff = await diffStoredContents(from.content, to.content)
    return { output: { diff } }
  }

  /**
   * `draft.restore`: restores the working tree to an earlier checkpoint or release, keeping a
   * backup when dirty.
   */
  async restore(
    context: ICommandContext,
    input: ICommandInput<'draft.restore'>
  ): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    const draft = await work.expectDraftVersion(input.expectedVersion)
    const state = await work.state()
    const target = await work.versions.resolve(input.ref, state)
    const currentContent: IStoredContent = {
      rev: draft.baseRev,
      treeHash:
        draft.treeHash ||
        (await contentHashOf({ rev: draft.baseRev, treeHash: '', files: draft.files })),
      files: draft.files
    }
    /** Only write a backup checkpoint when the draft differs from its latest checkpoint. */
    let backupRef: string | undefined
    if ((await work.versions.latestHash(draft)) !== currentContent.treeHash) {
      const backupCp = await work.versions.write(
        {
          origin: 'backup',
          content: currentContent,
          draftVersion: draft.version,
          note: work.note(undefined, 'backup before restore')
        },
        context.now()
      )
      backupRef = formatVersionRef({ type: 'checkpoint', id: backupCp.id })
    }
    const restoredVersion = draft.version + 1
    const restoreCp = await work.versions.write(
      {
        origin: 'restore',
        content: target.content,
        draftVersion: restoredVersion,
        from: target.ref,
        note: work.note({ changeType: 'revert', ...input.note }, 'restore')
      },
      context.now()
    )
    const restoreRef = formatVersionRef({ type: 'checkpoint', id: restoreCp.id })
    await work.saveDraftRecord({
      version: restoredVersion,
      baseRev: target.content.rev,
      treeHash: target.content.treeHash,
      files: target.content.files,
      conflicts: [],
      latestCheckpoint: restoreRef
    })
    return {
      output: {
        ...(backupRef === undefined ? {} : { backup: backupRef }),
        restore: restoreRef,
        draftVersion: restoredVersion
      },
      audit: work.ref,
      targets: work.audit
    }
  }

  /** `draft.conflicts`: lists visible projects in the workspace with unresolved conflicts. */
  async conflicts(
    context: ICommandContext,
    input: ICommandInput<'draft.conflicts'>
  ): Promise<ICommandOutcome> {
    const tenant = context.scope.tenant as string
    const workspace = context.scope.workspace as string
    const prefix = StoreKey.org.conflictPrefix(tenant, workspace)
    const limit = input.limit ?? 50
    const matched: {
      readonly key: string
      readonly value: {
        readonly project: string
        readonly conflicts: number
        readonly since: string
      }
    }[] = []
    let after = input.cursor === undefined ? undefined : prefix + input.cursor
    while (matched.length <= limit) {
      const batch = await context.tx.scan<{
        readonly project: string
        readonly conflicts: number
        readonly since: string
      }>(prefix, {
        ...(after === undefined ? {} : { after }),
        limit: limit + 1
      })
      if (batch.length === 0) break
      for (const entry of batch) {
        after = entry.key
        const visible = await this.#core.identity.checker.check(
          context.tx,
          context.principal,
          { kind: 'project', access: 'read' },
          { level: 'workspace', tenant, workspace },
          { project: entry.value.project }
        )
        if (!visible.ok) continue
        matched.push({ key: entry.key, value: entry.value })
        if (matched.length > limit) break
      }
      if (batch.length < limit + 1) break
    }
    const hasMore = matched.length > limit
    const page = hasMore ? matched.slice(0, limit) : matched
    const items = page.map((item) => item.value)
    const last = page.at(-1)?.key
    return {
      output: hasMore && last !== undefined ? { items, next: last.slice(prefix.length) } : { items }
    }
  }
}

/** Reads project catalog state for callers needing only run state. */
export { readState, CatalogFailure, Code }
