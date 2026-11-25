import type { IDescriptor } from '@migaia/part-contract'
import type { EnvironmentName, IProjectSummary } from '@migaia/part-contract/commands'
import type { AuditTrail } from './audit.ts'
import type { ICommandContext } from './commands/context.ts'
import { snapshotOf } from './drafts.ts'
import type { IdentityServices } from './identity/services.ts'
import type { IProjectFact, IResolvedPrincipal } from './identity/types.ts'
import type {
  IDraftRecord,
  IManifestFile,
  IProjectCatalogState,
  IProjectRecord
} from './records.ts'
import type { IRuleSeverities } from './rule-policy.ts'
import type { ICatalogKv } from './store.ts'
import { ENVIRONMENTS, StoreKey } from './text.ts'

/** Tenant, workspace and project of one project-level call. */
export type IProjectRef = {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
}

/**
 * Where remote builds of a project run: a directory registered for `<t>/<w>/<p>`, else the default
 * directory, else none (module artifacts are then refused).
 */
export type IProjectDirs = {
  readonly byProject: ReadonlyMap<string, string>
  readonly fallback?: string
}

/** Collaborators every catalog-org handler table shares; long-lived, built once per service. */
export type ICatalogCore = {
  readonly identity: IdentityServices
  readonly audit: AuditTrail
  readonly dirs: IProjectDirs
  /** Public base address of published assets and snapshot asset URLs. */
  readonly publicBase: string
  readonly log: (message: string, fields: Readonly<Record<string, unknown>>) => void
}

/** Remote build directory of a project, or undefined. */
export function projectDirOf(dirs: IProjectDirs, ref: IProjectRef): string | undefined {
  return dirs.byProject.get(`${ref.tenant}/${ref.workspace}/${ref.project}`) ?? dirs.fallback
}

/** Project of a project-level call: the route tenant and workspace plus `input.project`. */
export function projectRefOf(
  context: ICommandContext,
  input: { readonly project: string }
): IProjectRef {
  return {
    tenant: context.scope.tenant as string,
    workspace: context.scope.workspace as string,
    project: input.project
  }
}

/** Key prefix of a project. */
export function prefixOf(ref: IProjectRef): string {
  return StoreKey.projectScope(ref.tenant, ref.workspace, ref.project)
}

/** Empty run state of a new project. */
export function emptyState(): IProjectCatalogState {
  return { envs: {}, publicRead: {} }
}

/** Run state of a project. */
export async function readState(kv: ICatalogKv, prefix: string): Promise<IProjectCatalogState> {
  return (await kv.json<IProjectCatalogState>(StoreKey.p.state(prefix))) ?? emptyState()
}

/** Project record (the caller already passed the permission check, so it exists). */
export async function readProject(kv: ICatalogKv, prefix: string): Promise<IProjectRecord> {
  return (await kv.json<IProjectRecord>(StoreKey.p.record(prefix))) as IProjectRecord
}

/** Fact of a project record, as the project index stores it. */
export function factOf(record: IProjectRecord): IProjectFact {
  return {
    id: record.id,
    createdBy: record.createdBy,
    state:
      record.deletedAt !== undefined ? 'deleted' : record.archived === true ? 'archived' : 'active'
  }
}

/** Writes a project record and its index entry in the caller's transaction. */
export async function writeProject(
  kv: ICatalogKv,
  ref: IProjectRef,
  record: IProjectRecord
): Promise<void> {
  await kv.put(StoreKey.p.record(prefixOf(ref)), record)
  /** Index fact. */
  const fact = factOf(record)
  await kv.put(StoreKey.projectIndex(ref.tenant, ref.workspace, ref.project), {
    createdBy: fact.createdBy,
    state: fact.state
  })
}

/** Seconds until a purge time (never negative). */
export function secondsUntil(at: string, now: string): number {
  return Math.max(0, Math.round((Date.parse(at) - Date.parse(now)) / 1000))
}

/** Summary of a project with the caller's permission flags. */
export async function projectSummary(
  core: ICatalogCore,
  kv: ICatalogKv,
  principal: IResolvedPrincipal,
  ref: IProjectRef,
  record: IProjectRecord,
  now: string
): Promise<IProjectSummary> {
  /** Run state. */
  const state = await readState(kv, prefixOf(ref))
  /** Environments with public read flags (fixed list of three). */
  const environments = {} as Record<
    EnvironmentName,
    { clientUrl?: string; previewUrl?: string; publicRead: boolean }
  >
  for (const env of ENVIRONMENTS)
    environments[env] = { ...record.environments[env], publicRead: state.publicRead[env] === true }
  return {
    id: record.id,
    title: record.title,
    ...(record.description === undefined ? {} : { description: record.description }),
    environments,
    settings: record.settings,
    createdBy: record.createdBy,
    archived: record.archived === true,
    deleted: record.deletedAt !== undefined,
    ...(record.purgeAt === undefined ? {} : { purgeInSeconds: secondsUntil(record.purgeAt, now) }),
    version: record.version,
    can: await core.identity.checker.projectCan(
      kv,
      principal,
      ref.tenant,
      ref.workspace,
      factOf(record)
    )
  } as IProjectSummary
}

/** Latest uploaded manifest of a project, or undefined. */
export async function latestManifest(
  kv: ICatalogKv,
  prefix: string
): Promise<{ readonly hash: string; readonly file: IManifestFile } | undefined> {
  /** Latest hash. */
  const hash = await kv.json<string>(StoreKey.p.manifestLatest(prefix))
  if (hash === undefined) return undefined
  return {
    hash,
    file: (await kv.json<IManifestFile>(StoreKey.p.manifest(prefix, hash))) as IManifestFile
  }
}

/**
 * Descriptors the rules of a project see: the latest manifest's descriptors, then the draft base
 * snapshot's descriptors not already present (one Map, linear in both lists).
 */
export async function ruleDescriptors(
  kv: ICatalogKv,
  prefix: string,
  draft: IDraftRecord
): Promise<IDescriptor[]> {
  /** Descriptors by id. */
  const byId = new Map<string, IDescriptor>()
  for (const descriptor of (await latestManifest(kv, prefix))?.file.descriptors ?? [])
    byId.set(descriptor.id, descriptor)
  if (draft.base !== undefined)
    for (const descriptor of (await snapshotOf(kv, prefix, draft.base.snapshot))?.descriptors ?? [])
      if (!byId.has(descriptor.id)) byId.set(descriptor.id, descriptor)
  return [...byId.values()]
}

/** Rule severity overrides of a workspace, read from identity's workspace record once. */
export async function severitiesOf(
  core: ICatalogCore,
  kv: ICatalogKv,
  ref: { readonly tenant: string; readonly workspace: string }
): Promise<IRuleSeverities> {
  return (await core.identity.workspaces.get(kv, ref.tenant, ref.workspace))?.ruleSeverity ?? {}
}
