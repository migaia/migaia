import { descriptorView, type IChangesetArtifact } from '@migaia/part-contract'
import type { ICommandInput } from '@migaia/part-contract/commands'
import { blueprintHash } from '../drafts.ts'
import { CatalogFailure, Code } from '../failure.ts'
import { ruleDescriptors, severitiesOf, type ICatalogCore } from '../project-core.ts'
import { ProjectWork, type IDraftHooks } from '../project-work.ts'
import { applySeverity } from '../rule-policy.ts'
import { blueprintIssues } from '../validate.ts'
import type { ICommandContext, ICommandHandlers, ICommandOutcome } from './context.ts'
import { requireBlueprint } from './draft.ts'

/**
 * Blueprint commands over the project draft: list, read (draft or a version reference), create,
 * patch and check. Writes go through the same draft edit path as `draft.save`.
 */
export class BlueprintCommands {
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
      'blueprint.list': { run: (c, i: ICommandInput<'blueprint.list'>) => this.list(c, i) },
      'blueprint.get': { run: (c, i: ICommandInput<'blueprint.get'>) => this.get(c, i) },
      'blueprint.create': { run: (c, i: ICommandInput<'blueprint.create'>) => this.create(c, i) },
      'blueprint.patch': { run: (c, i: ICommandInput<'blueprint.patch'>) => this.patch(c, i) },
      'blueprint.check': { run: (c, i: ICommandInput<'blueprint.check'>) => this.check(c, i) }
    }
  }

  /** Work of one call. */
  #work(context: ICommandContext, project: string): ProjectWork {
    return new ProjectWork(this.#core, context, project, this.#hooks)
  }

  /** `blueprint.list`: draft blueprints in draft order, paged by id cursor. */
  async list(
    context: ICommandContext,
    input: ICommandInput<'blueprint.list'>
  ): Promise<ICommandOutcome> {
    /** Draft. */
    const draft = await this.#work(context, input.project).draft()
    /** Start index after the cursor. */
    const start =
      input.cursor === undefined
        ? 0
        : draft.blueprints.findIndex((entry) => entry.id === input.cursor) + 1
    /** Limit. */
    const limit = input.limit ?? 50
    /** Page. */
    const page = draft.blueprints.slice(start, start + limit)
    /** Items. */
    const items = []
    for (const entry of page)
      items.push({
        id: entry.id,
        version: entry.document.version,
        ...(typeof entry.document.title === 'string' ? { title: entry.document.title } : {}),
        hash: await blueprintHash(entry.document)
      })
    return {
      output:
        start + limit < draft.blueprints.length
          ? { items, next: (page.at(-1) as { id: string }).id }
          : { items }
    }
  }

  /** `blueprint.get`: from the draft, or from a version reference. */
  async get(
    context: ICommandContext,
    input: ICommandInput<'blueprint.get'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Content. */
    const content =
      input.ref === undefined
        ? await work.draft()
        : (await work.versions.resolve(input.ref, await work.state())).content
    /** Blueprint. */
    const blueprint = requireBlueprint(content, input.id)
    return { output: { blueprint, hash: await blueprintHash(blueprint) } }
  }

  /** Applies one blueprint artifact as a draft edit; rejected rules become input issues. */
  async #edit(
    context: ICommandContext,
    project: string,
    expectedVersion: number,
    artifact: IChangesetArtifact
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, project)
    /** Applied edit. */
    const applied = await work.apply(await work.draftAt(expectedVersion), [artifact])
    /** Artifact result. */
    const result = applied.result.artifacts[0]
    if (result?.status === 'conflict') throw new CatalogFailure(Code.versionConflict)
    return {
      output: {
        draftVersion: applied.draft.version,
        hash: result?.hash ?? '',
        issues: result?.issues ?? []
      },
      targets: applied.targets,
      audit: work.audit,
      afterCommit: work.after
    }
  }

  /** `blueprint.create`: a new blueprint, or a copy of `copyOf` under the new id. */
  async create(
    context: ICommandContext,
    input: ICommandInput<'blueprint.create'>
  ): Promise<ICommandOutcome> {
    /** Source document. */
    const document =
      input.copyOf === undefined
        ? input.blueprint
        : {
            ...requireBlueprint(await this.#work(context, input.project).draft(), input.copyOf),
            id: input.blueprint.id
          }
    /** Answer. */
    const outcome = await this.#edit(context, input.project, input.expectedVersion, {
      kind: 'blueprint',
      id: document.id,
      base: null,
      patch: [{ op: 'add', path: '', value: document }]
    })
    /** Output. */
    const output = outcome.output as { draftVersion: number; hash: string; issues: unknown[] }
    if (output.issues.length > 0)
      throw new CatalogFailure(Code.commandInputInvalid, { extra: { issues: output.issues } })
    return { ...outcome, output: { draftVersion: output.draftVersion, hash: output.hash } }
  }

  /** `blueprint.patch`: JSON Patch against a base hash. */
  patch(
    context: ICommandContext,
    input: ICommandInput<'blueprint.patch'>
  ): Promise<ICommandOutcome> {
    return this.#edit(context, input.project, input.expectedVersion, {
      kind: 'blueprint',
      id: input.id,
      base: input.base,
      patch: input.ops
    })
  }

  /** `blueprint.check`: rules on a draft blueprint or a given one, with workspace severities. */
  async check(
    context: ICommandContext,
    input: ICommandInput<'blueprint.check'>
  ): Promise<ICommandOutcome> {
    /** Work. */
    const work = this.#work(context, input.project)
    /** Draft. */
    const draft = await work.draft()
    /** Blueprint. */
    const blueprint = input.blueprint ?? requireBlueprint(draft, input.id ?? '')
    /** Issues. */
    const issues = applySeverity(
      blueprintIssues(
        blueprint,
        descriptorView([
          ...(await ruleDescriptors(context.tx, work.prefix, draft)),
          ...(await this.#hooks.descriptors(work))
        ])
      ),
      await severitiesOf(this.#core, context.tx, work.ref)
    )
    return { output: { issues } }
  }
}
