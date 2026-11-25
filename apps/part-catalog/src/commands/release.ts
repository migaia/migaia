import { formatVersionRef, parseVersionRef } from '@migaia/part-contract/commands'
import type { EnvironmentName, ICommandInput } from '@migaia/part-contract/commands'
import { contentHashOf, contentOf } from '../checkpoints.ts'
import { CatalogFailure, Code } from '../failure.ts'
import { authorOf, HistoryIndex } from '../history-index.ts'
import { prefixOf, projectRefOf, readProject, type ICatalogCore } from '../project-core.ts'
import { ProjectWork, type IDraftHooks } from '../project-work.ts'
import type { IReleaseRecord, IVersionEvent } from '../records.ts'
import { OrgText, StoreKey } from '../text.ts'
import type { ICommandContext, ICommandHandlers, ICommandOutcome } from './context.ts'
import { MaterialCommands } from './material.ts'

/**
 * Release commands (publish by assembly or by uploaded snapshot, promote, rollback, history and
 * public read), preview addresses and version annotations.
 */
export class ReleaseCommands {
  /** Shared collaborators. */
  readonly #core: ICatalogCore
  /** Lock and usage hooks. */
  readonly #hooks: IDraftHooks
  /** Material history owner of a revision reference, from the material batch. */
  readonly #materialHistory: (context: ICommandContext, materialId: string) => Promise<HistoryIndex>

  /** Binds the table. */
  constructor(
    core: ICatalogCore,
    hooks: IDraftHooks,
    materialHistory: (context: ICommandContext, materialId: string) => Promise<HistoryIndex>
  ) {
    this.#core = core
    this.#hooks = hooks
    this.#materialHistory = materialHistory
  }

  /** Handler table. */
  table(): ICommandHandlers {
    return {
      'release.publish': { run: (c, i: ICommandInput<'release.publish'>) => this.publish(c, i) },
      'release.promote': { run: (c, i: ICommandInput<'release.promote'>) => this.promote(c, i) },
      'release.rollback': {
        run: (c, i: ICommandInput<'release.rollback'>) => this.rollback(c, i)
      },
      'release.history': { run: (c, i: ICommandInput<'release.history'>) => this.history(c, i) },
      'release.setPublicRead': {
        run: (c, i: ICommandInput<'release.setPublicRead'>) => this.setPublicRead(c, i)
      },
      'preview.url': { run: (c, i: ICommandInput<'preview.url'>) => this.preview(c, i) },
      'history.annotate': {
        run: (c, i: ICommandInput<'history.annotate'>) => this.annotate(c, i),
        queue: async (_kv, _principal, scope, input) => {
          /**
           * Parsed version reference to determine whether the annotation targets a material or a
           * project.
           */
          const parsed = typeof input.ref === 'string' ? parseVersionRef(input.ref) : undefined
          if (parsed?.type === 'revision')
            return [MaterialCommands.queueKey(scope, { id: parsed.materialId })]
          if (
            scope.tenant !== undefined &&
            scope.workspace !== undefined &&
            typeof input.project === 'string'
          )
            return [StoreKey.projectScope(scope.tenant, scope.workspace, input.project)]
          return [StoreKey.workspaceScope(scope.tenant ?? '', scope.workspace ?? '')]
        }
      }
    }
  }

  /** Work of one call. */
  #work(context: ICommandContext, project: string): ProjectWork {
    return new ProjectWork(this.#core, context, project, this.#hooks)
  }

  /** Outcome of a pointer move. */
  #moved(work: ProjectWork, release: unknown, env: EnvironmentName): ICommandOutcome {
    return {
      output: { release },
      audit: work.audit,
      targets: [{ env } as never],
      afterCommit: work.after
    }
  }

  /**
   * `release.publish`: `snapshot:` only moves the pointer; `checkpoint:`, `label:` or nothing (the
   * current draft, recorded as a checkpoint when it changed) assembles a snapshot first.
   */
  async publish(
    context: ICommandContext,
    input: ICommandInput<'release.publish'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Reference. */
    const from = input.from === undefined ? undefined : parseVersionRef(input.from)
    /** Snapshot to point at. */
    let snapshot: string
    if (from?.type === 'snapshot' || from?.type === 'env' || from?.type === 'release')
      snapshot = (await work.versions.resolve(input.from as string, await work.state()))
        .snapshot as string
    else {
      /** Source checkpoint and content. */
      const source =
        input.from === undefined
          ? await this.#draftCheckpoint(work)
          : await work.versions.resolve(input.from, await work.state())
      snapshot = await work.assemble(source.content, source.ref, source.checkpoint?.seq ?? 0)
    }
    return this.#moved(work, await work.move(input.env, snapshot, 'publish', input.note), input.env)
  }

  /** The draft as a checkpoint: its last checkpoint when unchanged, else a new `save` one. */
  async #draftCheckpoint(work: ProjectWork) {
    /** Draft. */
    const draft = await work.draft()
    if (
      draft.latestCheckpoint !== undefined &&
      (await contentHashOf(draft)) === (await work.versions.latestHash(draft))
    )
      return work.versions.resolve(draft.latestCheckpoint, await work.state())
    /** Record. */
    const record = await work.versions.write(
      {
        origin: 'save',
        content: contentOf(draft),
        draftVersion: draft.version,
        note: work.note({})
      },
      work.context.now()
    )
    /** Reference. */
    const ref = formatVersionRef({ type: 'checkpoint', id: record.id })
    await work.writeDraft({ ...draft, latestCheckpoint: ref })
    return { ref, content: contentOf(draft), checkpoint: record }
  }

  /** `release.promote`: the source environment's snapshot onto the target. */
  async promote(
    context: ICommandContext,
    input: ICommandInput<'release.promote'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Source pointer. */
    const pointer = (await work.state()).envs[input.from]
    if (pointer === undefined) throw new CatalogFailure(Code.envUnpublished)
    return this.#moved(
      work,
      await work.move(input.to, pointer.snapshot, 'promote', input.note),
      input.to
    )
  }

  /** `release.rollback`: a snapshot or release reference onto the environment. */
  async rollback(
    context: ICommandContext,
    input: ICommandInput<'release.rollback'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Resolved snapshot. */
    const resolved = await work.versions.resolve(input.to, await work.state())
    if (resolved.snapshot === undefined) throw new CatalogFailure(Code.versionNotFound)
    return this.#moved(
      work,
      await work.move(input.env, resolved.snapshot, 'rollback', input.note),
      input.env
    )
  }

  /** `release.history`: one environment's moves newest first, or every move on the timeline. */
  async history(
    context: ICommandContext,
    input: ICommandInput<'release.history'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Page bounds. */
    const page = {
      limit: input.limit ?? 50,
      ...(input.cursor === undefined ? {} : { cursor: input.cursor })
    }
    if (input.env === undefined)
      return {
        output: await work.versions.history.page(
          { kinds: ['publish', 'promote', 'rollback'] },
          page
        )
      }
    /** Environment prefix (inverted sequence: newest first). */
    const prefix = StoreKey.p.envPrefix(work.prefix, input.env)
    /** Moves, scanned with lookahead so an exact multiple emits no phantom cursor. */
    const moves = await context.tx.scan<IReleaseRecord>(prefix, {
      ...(page.cursor === undefined ? {} : { after: prefix + page.cursor }),
      limit: page.limit + 1
    })
    /** Whether at least one more entry follows this page. */
    const hasMore = moves.length > page.limit
    /** Moves belonging to the current page. */
    const pageMoves = hasMore ? moves.slice(0, page.limit) : moves
    /** Entries. */
    const items = []
    for (const move of pageMoves) {
      /** Event. */
      const event = await work.versions.history.eventOf(move.value.ref)
      if (event !== undefined) items.push(await work.versions.history.entryOf(event))
    }
    /** Last key. */
    const last = pageMoves.at(-1)?.key
    return {
      output: hasMore && last !== undefined ? { items, next: last.slice(prefix.length) } : { items }
    }
  }

  /** `release.setPublicRead`: the flag on the run state; unchanged values write nothing. */
  async setPublicRead(
    context: ICommandContext,
    input: ICommandInput<'release.setPublicRead'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** State. */
    const state = await work.state()
    if ((state.publicRead[input.env] === true) !== input.public)
      await context.tx.put(StoreKey.p.state(work.prefix), {
        ...state,
        publicRead: { ...state.publicRead, [input.env]: input.public }
      })
    return { output: { env: input.env, public: input.public }, audit: work.audit }
  }

  /** `preview.url`: the registered preview address plus the draft parameter, or null. */
  async preview(
    context: ICommandContext,
    input: ICommandInput<'preview.url'>
  ): Promise<ICommandOutcome> {
    /** Reference. */
    const ref = projectRefOf(context, input)
    /** Record. */
    const record = await readProject(context.tx, prefixOf(ref))
    /** Registered address. */
    const base = record.environments[input.env ?? 'dev']?.previewUrl
    return {
      output: {
        url:
          base === undefined
            ? null
            : OrgText.previewUrl(base, ref.tenant, ref.workspace, ref.project)
      }
    }
  }

  /**
   * `history.annotate`: an annotation on a project version (labels resolve to their checkpoint,
   * `env:` to its current release) or on a material revision. Unknown versions are
   * `VERSION_NOT_FOUND`.
   */
  async annotate(
    context: ICommandContext,
    input: ICommandInput<'history.annotate'>
  ): Promise<ICommandOutcome> {
    /** Parsed reference. */
    const ref = parseVersionRef(input.ref)
    /** History and canonical reference. */
    let history: HistoryIndex
    /** Canonical reference. */
    let canonical = input.ref
    /** Project, when the version is a project version. */
    const project = 'project' in input ? input.project : undefined
    if (ref?.type === 'revision') history = await this.#materialHistory(context, ref.materialId)
    else {
      if (typeof project !== 'string' || project.length === 0)
        throw new CatalogFailure(Code.commandInputInvalid)
      /** Work. */
      const work = this.#work(context, project)
      history = work.versions.history
      if (ref?.type === 'label') {
        /** Checkpoint id. */
        const id = await context.tx.json<string>(StoreKey.p.label(work.prefix, ref.label))
        if (id === undefined) throw new CatalogFailure(Code.versionNotFound)
        canonical = formatVersionRef({ type: 'checkpoint', id })
      } else if (ref?.type === 'env') {
        /** Pointer. */
        const pointer = (await work.state()).envs[ref.env]
        if (pointer === undefined) throw new CatalogFailure(Code.versionNotFound)
        canonical = formatVersionRef({ type: 'release', env: ref.env, sequence: pointer.seq })
      }
    }
    /** Event. */
    const event: IVersionEvent | undefined = await history.eventOf(canonical)
    if (event === undefined) throw new CatalogFailure(Code.versionNotFound)
    /** Annotation. */
    const annotation = await history.annotate(
      event,
      input.annotation,
      authorOf(context.principal),
      context.now()
    )
    return {
      output: { annotation },
      ...(project === undefined
        ? {}
        : {
            audit: {
              tenant: context.scope.tenant as string,
              workspace: context.scope.workspace as string,
              project
            }
          })
    }
  }
}
