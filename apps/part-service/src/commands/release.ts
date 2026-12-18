import {
  formatVersionRef,
  parseVersionRef,
  type EnvironmentName,
  type ICommandInput,
  type IReleaseEntry
} from '@migaia/part-contract/commands'
import { DeliveryKey, type IEnvDeliveryState } from '../build/records.ts'
import { contentHashOf } from '../checkpoints.ts'
import { CatalogFailure, Code } from '../failure.ts'
import { assertReleaseAllowed } from '../policy/release-gate.ts'
import { authorOf, HistoryIndex } from '../history-index.ts'
import { prefixOf, projectRefOf, readProject, type ICatalogCore } from '../project-core.ts'
import { ProjectWork } from '../project-work.ts'
import type { IReleaseRecord, IStoredContent } from '../records.ts'
import { OrgText, StoreKey } from '../text.ts'
import type { ICommandContext, ICommandHandlers, ICommandOutcome } from './context.ts'
import { MaterialCommands } from './material.ts'

/**
 * Release commands (publish, promote, rollback, history, public read), preview URL, and
 * annotations.
 */
export class ReleaseCommands {
  /** Shared catalog collaborators. */
  readonly #core: ICatalogCore
  /** Material history owner for material revision annotations. */
  readonly #materialHistory: (context: ICommandContext, materialId: string) => Promise<HistoryIndex>

  /** Binds the release command table. */
  constructor(
    core: ICatalogCore,
    materialHistory: (context: ICommandContext, materialId: string) => Promise<HistoryIndex>
  ) {
    this.#core = core
    this.#materialHistory = materialHistory
  }

  /** Handler table registered with `CommandEngine`. */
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
          const parsed = typeof input.ref === 'string' ? parseVersionRef(input.ref) : undefined
          if (parsed?.type === 'revision') {
            return [MaterialCommands.queueKey(scope, { id: parsed.materialId })]
          }
          if (
            scope.tenant !== undefined &&
            scope.workspace !== undefined &&
            typeof input.project === 'string'
          ) {
            return [StoreKey.projectScope(scope.tenant, scope.workspace, input.project)]
          }
          return [StoreKey.workspaceScope(scope.tenant ?? '', scope.workspace ?? '')]
        }
      }
    }
  }

  /** Creates a transaction-scoped `ProjectWork` helper. */
  #work(context: ICommandContext, project: string): ProjectWork {
    return new ProjectWork(this.#core, context, project)
  }

  /** Formats a release pointer move outcome. */
  #moved(work: ProjectWork, release: IReleaseEntry, env: EnvironmentName): ICommandOutcome {
    return {
      output: { release },
      audit: work.ref,
      targets: [{ env }],
      afterCommit: work.after
    }
  }

  /** `release.publish`: publishes a project version (default current working tree) to `env`. */
  async publish(
    context: ICommandContext,
    input: ICommandInput<'release.publish'>
  ): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    // A version released here has no build record, so a policy that limits the environment refuses it.
    await assertReleaseAllowed(context.tx, projectRefOf(context, input), input.env, undefined)
    const state = await work.state()
    let targetRef: string
    let content: IStoredContent
    let existingBuild:
      | { readonly buildId: string; readonly artifactHash: string; readonly rev: number }
      | undefined

    if (input.from !== undefined) {
      const resolved = await work.versions.resolve(input.from, state)
      targetRef = resolved.ref
      content = resolved.content
      if (resolved.buildId !== undefined && resolved.artifactHash !== undefined) {
        existingBuild = {
          buildId: resolved.buildId,
          artifactHash: resolved.artifactHash,
          rev: resolved.rev
        }
      }
    } else {
      const draft = await work.draft()
      content = {
        rev: draft.baseRev,
        treeHash:
          draft.treeHash ||
          (await contentHashOf({ rev: draft.baseRev, treeHash: '', files: draft.files })),
        files: draft.files
      }
      const cp = await work.versions.write(
        {
          origin: 'save',
          content,
          draftVersion: draft.version,
          note: work.note(input.note, 'publish')
        },
        context.now()
      )
      targetRef = formatVersionRef({ type: 'checkpoint', id: cp.id })
      await work.saveDraftRecord({ ...draft, latestCheckpoint: targetRef })
    }

    const build = existingBuild ?? (await work.buildFromContent(content))
    const release = await work.moveEnv(
      input.env,
      'publish',
      { ...build, ref: targetRef },
      input.note
    )
    return this.#moved(work, release, input.env)
  }

  /**
   * `release.promote`: moves `to` environment to the exact build artifact of `from` without
   * rebuilding.
   */
  async promote(
    context: ICommandContext,
    input: ICommandInput<'release.promote'>
  ): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    await assertReleaseAllowed(context.tx, projectRefOf(context, input), input.to, undefined)
    const state = await work.state()
    const sourcePtr = state.envs[input.from]
    if (sourcePtr === undefined) throw new CatalogFailure(Code.envUnpublished)
    const release = await work.moveEnv(
      input.to,
      'promote',
      {
        buildId: sourcePtr.buildId,
        artifactHash: sourcePtr.artifactHash,
        rev: sourcePtr.rev,
        ref: formatVersionRef({ type: 'env', env: input.from })
      },
      input.note
    )
    return this.#moved(work, release, input.to)
  }

  /** `release.rollback`: points `env` back to an earlier release or checkpoint build. */
  async rollback(
    context: ICommandContext,
    input: ICommandInput<'release.rollback'>
  ): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    const state = await work.state()
    const resolved = await work.versions.resolve(input.to, state)
    const build =
      resolved.buildId !== undefined && resolved.artifactHash !== undefined
        ? { buildId: resolved.buildId, artifactHash: resolved.artifactHash, rev: resolved.rev }
        : await work.buildFromContent(resolved.content)
    const release = await work.moveEnv(
      input.env,
      'rollback',
      { ...build, ref: resolved.ref },
      input.note
    )
    return this.#moved(work, release, input.env)
  }

  /** `release.history`: lists release moves for a project (optionally filtered by `env`). */
  async history(
    context: ICommandContext,
    input: ICommandInput<'release.history'>
  ): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    const limit = input.limit ?? 50
    const page = await work.versions.history.page(
      { kinds: ['publish', 'promote', 'rollback'] },
      {
        limit: limit + 1,
        ...(input.cursor === undefined ? {} : { cursor: input.cursor })
      }
    )
    const filtered = (page.items as readonly IReleaseEntry[]).filter(
      (entry) => input.env === undefined || entry.env === input.env
    )
    const hasMore = filtered.length > limit
    const items = hasMore ? filtered.slice(0, limit) : filtered
    return {
      output: hasMore && page.next !== undefined ? { items, next: page.next } : { items }
    }
  }

  /** `release.setPublicRead`: toggles anonymous artifact reads on an environment. */
  async setPublicRead(
    context: ICommandContext,
    input: ICommandInput<'release.setPublicRead'>
  ): Promise<ICommandOutcome> {
    const work = this.#work(context, input.project)
    const state = await work.state()
    await context.tx.put(StoreKey.p.state(work.prefix), {
      ...state,
      publicRead: { ...state.publicRead, [input.env]: input.public }
    })
    /** Delivery env state synced so `GET .../env/:env/artifact` honors `release.setPublicRead`. */
    const deliveryState = (await context.tx.json<IEnvDeliveryState>(
      DeliveryKey.envs(work.prefix)
    )) ?? { pointers: {}, publicRead: {} }
    await context.tx.put(DeliveryKey.envs(work.prefix), {
      pointers: deliveryState.pointers,
      publicRead: { ...deliveryState.publicRead, [input.env]: input.public }
    } satisfies IEnvDeliveryState)
    return { output: { env: input.env, public: input.public }, targets: [{ env: input.env }] }
  }

  /** `preview.url`: returns the configured preview URL for an environment, or `null`. */
  async preview(
    context: ICommandContext,
    input: ICommandInput<'preview.url'>
  ): Promise<ICommandOutcome> {
    const ref = projectRefOf(context, input)
    const project = await readProject(context.tx, prefixOf(ref))
    const env = input.env ?? 'dev'
    const url = project.environments[env]?.previewUrl ?? null
    return { output: { url } }
  }

  /** `history.annotate`: attaches an annotation to a project version or material revision. */
  async annotate(
    context: ICommandContext,
    input: ICommandInput<'history.annotate'>
  ): Promise<ICommandOutcome> {
    if (
      (input.annotation.text === undefined || input.annotation.text.trim() === '') &&
      (input.annotation.tags === undefined || input.annotation.tags.length === 0)
    ) {
      throw new CatalogFailure(Code.versionNoteInvalid, {
        extra: { issues: [{ path: 'annotation', message: OrgText.annotationEmpty }] }
      })
    }
    const parsed = parseVersionRef(input.ref)
    if (parsed === undefined) throw new CatalogFailure(Code.versionNotFound)
    let history: HistoryIndex
    let targetRef = input.ref
    if (parsed.type === 'revision') {
      history = await this.#materialHistory(context, parsed.materialId)
    } else {
      const work = this.#work(context, (input as { readonly project: string }).project)
      history = work.versions.history
      if (parsed.type === 'label' || parsed.type === 'env') {
        const resolved = await work.versions.resolve(input.ref, await work.state())
        targetRef = resolved.ref
      }
    }
    const event = await history.eventOf(targetRef)
    if (event === undefined) throw new CatalogFailure(Code.versionNotFound)
    const annotation = await history.annotate(
      event,
      input.annotation,
      authorOf(context.principal),
      context.now()
    )
    return { output: { annotation } }
  }
}

/** Re-export release record type for callers. */
export type { IReleaseRecord }
