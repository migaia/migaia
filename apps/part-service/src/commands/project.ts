import type { ICommandInput, IRuleSetting } from '@migaia/part-contract/commands'
import { workspaceMonorepoOf } from '../toolchain-input.ts'
import { emptyDraft } from '../drafts.ts'
import { CatalogFailure, Code } from '../failure.ts'
import { GovernanceService } from '../governance.ts'
import { findPreset, type IPresetRecord } from '../presets/index.ts'
import { buildStarterTreeChanges, isBuiltInPreset } from '../project-starter.ts'
import { ProjectTreeStore } from '../project-tree/index.ts'
import {
  factOf,
  prefixOf,
  projectRefOf,
  projectSummary,
  readProject,
  writeProject,
  type ICatalogCore,
  type IProjectRef
} from '../project-core.ts'
import type { IProjectRecord } from '../records.ts'
import { StoreKey, OrgText } from '../text.ts'
import type { ICommandContext, ICommandHandlers, ICommandOutcome } from './context.ts'

/**
 * Write commands exempt from the engine's "project writable" check: their target is the archived or
 * deleted project itself. Every other project write is refused on archived or deleted projects.
 */
export const WRITABLE_EXEMPT: ReadonlySet<string> = new Set([
  'org.unarchiveProject',
  'org.restoreProject',
  'org.deleteProject'
])

/** Days between a delete and the purge. */
const PURGE_DAYS = 30

/** Default number of kept `save` checkpoints. */
const DEFAULT_SAVE_RETENTION = 50

/** Project audit scope of a reference. */
function auditOf(ref: IProjectRef) {
  return { tenant: ref.tenant, workspace: ref.workspace, project: ref.project }
}

/** True when `raw` is an `https:` URL or a local `http://localhost` / `http://127.0.0.1` URL. */
function isSafeEnvironmentUrl(raw: string): boolean {
  /** Parsed URL. */
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.protocol === 'https:') return true
  return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
}

/**
 * Validates every `clientUrl` and `previewUrl` in `environments`; throws `COMMAND_INPUT_INVALID` on
 * violation.
 */
function validateEnvironments(environments: IProjectRecord['environments'] | undefined): void {
  if (environments === undefined) return
  /** Validation issues collected across all environment entries. */
  const issues: { path: string; message: string }[] = []
  for (const [env, entry] of Object.entries(environments)) {
    if (entry.clientUrl !== undefined && !isSafeEnvironmentUrl(entry.clientUrl))
      issues.push({ path: `environments.${env}.clientUrl`, message: OrgText.urlInvalid })
    if (entry.previewUrl !== undefined && !isSafeEnvironmentUrl(entry.previewUrl))
      issues.push({ path: `environments.${env}.previewUrl`, message: OrgText.urlInvalid })
  }
  if (issues.length > 0) throw new CatalogFailure(Code.commandInputInvalid, { extra: { issues } })
}

/**
 * Saved preset `presetId` of the project's workspace, tenant or platform a new project starts from;
 * undefined for no preset or a built-in starter. Throws `COMMAND_INPUT_INVALID` when the id names
 * neither, so a mistyped id never falls back to the admin starter.
 */
async function savedPreset(
  context: ICommandContext,
  ref: { readonly tenant: string; readonly workspace: string },
  presetId: string
): Promise<IPresetRecord | undefined> {
  if (presetId === '' || isBuiltInPreset(presetId)) return undefined
  /** Stored preset. */
  const found = await findPreset(context.tx, ref.tenant, ref.workspace, presetId)
  if (found !== undefined) return found
  throw new CatalogFailure(Code.commandInputInvalid, {
    extra: { issues: [{ path: 'preset', message: OrgText.presetUnknown }] }
  })
}

/**
 * Project record commands, project listing, rule severity and rule listing. Handlers are methods
 * reached through the table's forwarding arrows; they read and write only the project record, its
 * index entry, the run state, the draft and the purge queue in the command transaction.
 */
export class ProjectCommands {
  /** Shared collaborators. */
  readonly #core: ICatalogCore

  /** Binds the table to the shared collaborators. */
  constructor(core: ICatalogCore) {
    this.#core = core
  }

  /** Handler table. */
  table(): ICommandHandlers {
    return {
      'org.createProject': {
        run: (c, i: ICommandInput<'org.createProject'>) => this.create(c, i)
      },
      'org.updateProject': {
        run: (c, i: ICommandInput<'org.updateProject'>) => this.update(c, i)
      },
      'org.archiveProject': { run: (c, i: { project: string }) => this.archive(c, i, true) },
      'org.unarchiveProject': { run: (c, i: { project: string }) => this.archive(c, i, false) },
      'org.deleteProject': {
        run: (c, i: ICommandInput<'org.deleteProject'>) => this.remove(c, i)
      },
      'org.restoreProject': { run: (c, i: { project: string }) => this.restore(c, i) },
      'org.listProjects': {
        run: (c, i: ICommandInput<'org.listProjects'>) => this.list(c, i)
      },
      'org.setRuleSeverity': {
        run: (c, i: ICommandInput<'org.setRuleSeverity'>) => this.setSeverity(c, i)
      },
      'rules.list': { run: (c) => this.rules(c) }
    }
  }

  /** Summary output of a record. */
  async #output(
    context: ICommandContext,
    ref: IProjectRef,
    record: IProjectRecord
  ): Promise<ICommandOutcome> {
    return {
      output: {
        project: await projectSummary(
          this.#core,
          context.tx,
          context.principal,
          ref,
          record,
          context.now()
        )
      },
      audit: auditOf(ref)
    }
  }

  /** `org.createProject`: record, index entry, empty run state and draft. */
  async create(
    context: ICommandContext,
    input: ICommandInput<'org.createProject'>
  ): Promise<ICommandOutcome> {
    /** Project reference. */
    const ref = projectRefOf(context, { project: input.id })
    /** Existing record. */
    const existing = await context.tx.json<IProjectRecord>(StoreKey.p.record(prefixOf(ref)))
    if (existing !== undefined) {
      /** Caller's flags on it. */
      const can = await this.#core.identity.checker.projectCan(
        context.tx,
        context.principal,
        ref.tenant,
        ref.workspace,
        factOf(existing)
      )
      /** Whether the caller may see it. */
      const visible = existing.deletedAt === undefined || can.delete
      throw new CatalogFailure(
        Code.projectExists,
        visible
          ? {
              extra: {
                project: await projectSummary(
                  this.#core,
                  context.tx,
                  context.principal,
                  ref,
                  existing,
                  context.now()
                )
              }
            }
          : {}
      )
    }
    validateEnvironments(input.environments)
    /** Chosen preset id, when one is named. */
    const presetId = input.preset?.trim() ?? ''
    /** Saved preset the project starts from, when the id is not a built-in starter. */
    const saved = await savedPreset(context, ref, presetId)
    /** New record. */
    const record: IProjectRecord = {
      id: input.id,
      title: input.title,
      ...(input.description === undefined ? {} : { description: input.description }),
      environments: input.environments ?? {},
      settings: { saveRetention: DEFAULT_SAVE_RETENTION },
      createdBy: context.principal.id,
      createdAt: context.now(),
      version: 1,
      ...(saved === undefined ? {} : { preset: { id: saved.id, version: saved.version } })
    }
    await writeProject(context.tx, ref, record)
    await context.tx.put(StoreKey.p.state(prefixOf(ref)), { envs: {}, publicRead: {} })
    await context.tx.put(StoreKey.p.draft(prefixOf(ref)), emptyDraft())
    if (presetId.length > 0) {
      /**
       * Starter tree store used to seed initial rev 1 from the chosen preset + inherited governance
       * assets.
       */
      const tree = new ProjectTreeStore()
      const governance = new GovernanceService()
      const inherited = await governance.resolveProjectFiles(
        context.tx,
        ref.tenant,
        ref.workspace,
        ref.project
      )
      await tree.putTree(context.tx, prefixOf(ref), {
        base: 0,
        changes: buildStarterTreeChanges(
          ref,
          input.title,
          presetId,
          inherited,
          saved === undefined
            ? undefined
            : {
                plugins: saved.defaultPlugins,
                lightVars: saved.tailwind.lightVars,
                darkVars: saved.tailwind.darkVars
              },
          (await workspaceMonorepoOf(context.tx, ref.tenant, ref.workspace))?.scope
        ),
        actor: context.principal.actor,
        now: context.now(),
        reason: `preset:${presetId}`
      })
    }
    return this.#output(context, ref, record)
  }

  /** `org.updateProject`: given fields only, optimistic version. */
  async update(
    context: ICommandContext,
    input: ICommandInput<'org.updateProject'>
  ): Promise<ICommandOutcome> {
    validateEnvironments(input.environments)
    /** Reference. */
    const ref = projectRefOf(context, input)
    /** Record. */
    const record = await readProject(context.tx, prefixOf(ref))
    if (record.version !== input.expectedVersion) throw new CatalogFailure(Code.versionConflict)
    /** Updated record. */
    const next: IProjectRecord = {
      ...record,
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.description === undefined ? {} : { description: input.description }),
      ...(input.environments === undefined
        ? {}
        : { environments: { ...record.environments, ...input.environments } }),
      settings: {
        saveRetention: input.settings?.saveRetention ?? record.settings.saveRetention
      },
      version: record.version + 1
    }
    await writeProject(context.tx, ref, next)
    return this.#output(context, ref, next)
  }

  /** `org.archiveProject` / `org.unarchiveProject` (unarchive of an active project is a no-op). */
  async archive(
    context: ICommandContext,
    input: { readonly project: string },
    archived: boolean
  ): Promise<ICommandOutcome> {
    /** Reference. */
    const ref = projectRefOf(context, input)
    /** Record. */
    const record = await readProject(context.tx, prefixOf(ref))
    if ((record.archived === true) === archived) return this.#output(context, ref, record)
    /** Updated record. */
    const { archived: _old, ...rest } = record
    /** Next record. */
    const next: IProjectRecord = {
      ...rest,
      ...(archived ? { archived: true } : {}),
      version: record.version + 1
    }
    await writeProject(context.tx, ref, next)
    return this.#output(context, ref, next)
  }

  /** `org.deleteProject`: delete marks, purge queue key and the project's editor sessions. */
  async remove(
    context: ICommandContext,
    input: ICommandInput<'org.deleteProject'>
  ): Promise<ICommandOutcome> {
    if (input.confirm !== input.project)
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'confirm', message: OrgText.confirmMismatch }] }
      })
    /** Reference. */
    const ref = projectRefOf(context, input)
    /** Record. */
    let record = await readProject(context.tx, prefixOf(ref))
    if (record.deletedAt === undefined) {
      /** Purge time. */
      const purgeAt = new Date(Date.parse(context.now()) + PURGE_DAYS * 86400000).toISOString()
      record = {
        ...record,
        deletedAt: context.now(),
        deletedBy: context.principal.id,
        purgeAt,
        version: record.version + 1
      }
      await writeProject(context.tx, ref, record)
      await context.tx.put(StoreKey.purgeQueue(purgeAt, ref.tenant, ref.workspace, ref.project), {})
      await this.#core.identity.sessions.revokeProject(
        context.tx,
        ref.tenant,
        ref.workspace,
        ref.project
      )
    }
    /** Summary. */
    const outcome = await this.#output(context, ref, record)
    return {
      ...outcome,
      output: {
        ...(outcome.output as object),
        purgeInSeconds: PURGE_DAYS * 86400
      }
    }
  }

  /** `org.restoreProject`: removes the delete marks and the queue key; no-op when not deleted. */
  async restore(
    context: ICommandContext,
    input: { readonly project: string }
  ): Promise<ICommandOutcome> {
    /** Reference. */
    const ref = projectRefOf(context, input)
    /** Record. */
    const record = await readProject(context.tx, prefixOf(ref))
    if (record.deletedAt === undefined) return this.#output(context, ref, record)
    /** Record without delete marks. */
    const { deletedAt: _at, deletedBy: _by, purgeAt, ...rest } = record
    /** Restored record. */
    const next: IProjectRecord = { ...rest, version: record.version + 1 }
    await writeProject(context.tx, ref, next)
    await context.tx.remove(
      StoreKey.purgeQueue(purgeAt as string, ref.tenant, ref.workspace, ref.project)
    )
    return this.#output(context, ref, next)
  }

  /** `org.listProjects`: identity's visibility page, archived ones only on request. */
  async list(
    context: ICommandContext,
    input: ICommandInput<'org.listProjects'>
  ): Promise<ICommandOutcome> {
    /** Tenant and workspace. */
    const tenant = context.scope.tenant as string
    const workspace = context.scope.workspace as string
    /** Visible page. */
    const page = await this.#core.identity.checker.listVisibleProjects(
      context.tx,
      context.principal,
      tenant,
      workspace,
      {
        deleted: input.deleted === true,
        limit: input.limit ?? 50,
        ...(input.cursor === undefined ? {} : { cursor: input.cursor })
      }
    )
    /** Summaries. */
    const items = []
    for (const row of page.items) {
      if (row.fact.state === 'archived' && input.includeArchived !== true) continue
      /** Reference. */
      const ref = { tenant, workspace, project: row.fact.id }
      items.push(
        await projectSummary(
          this.#core,
          context.tx,
          context.principal,
          ref,
          await readProject(context.tx, prefixOf(ref)),
          context.now()
        )
      )
    }
    return { output: page.cursor === undefined ? { items } : { items, next: page.cursor } }
  }

  /** `org.setRuleSeverity`: writes a workspace-scoped rule severity override. */
  async setSeverity(
    context: ICommandContext,
    input: ICommandInput<'org.setRuleSeverity'>
  ): Promise<ICommandOutcome> {
    if (!input.rule.startsWith('a11y.') && !input.rule.startsWith('style.'))
      throw new CatalogFailure(Code.ruleLocked, {
        extra: { issues: [{ path: 'rule', message: input.rule }] }
      })
    await this.#core.identity.workspaces.setRuleSeverity(
      context.tx,
      context.scope.tenant as string,
      context.scope.workspace as string,
      input.rule,
      input.severity
    )
    return { output: { rule: input.rule, severity: input.severity } }
  }

  /** `rules.list`: workspace rule severity overrides in key order. */
  async rules(context: ICommandContext): Promise<ICommandOutcome> {
    /** Workspace record carrying rule overrides. */
    const workspace = await this.#core.identity.workspaces.get(
      context.tx,
      context.scope.tenant as string,
      context.scope.workspace as string
    )
    /** Workspace severity overrides. */
    const overrides = workspace?.ruleSeverity ?? {}
    /** Formatted rule settings. */
    const rules: IRuleSetting[] = Object.entries(overrides).map(([id, severity]) => ({
      id,
      category: id.startsWith('a11y.') ? 'a11y' : 'style',
      defaultSeverity: 'warning',
      severity,
      adjustable: true
    }))
    return { output: { rules } }
  }
}
