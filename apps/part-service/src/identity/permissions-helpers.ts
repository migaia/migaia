/**
 * Shared constants, allowlists, and pure scope/holder helper functions split from
 * `identity/permissions.ts`.
 */
import { isPlatformId, isScopedMaterialId } from '@migaia/part-contract'
import { Commands, GrantAccess } from '@migaia/part-contract/commands'
import type { IPartCatalogErrorCode } from '../error-code.ts'
import type { IGrantHolder } from './grants.ts'
import type { IPermissionResult, IResolvedPrincipal, IScopeShape } from './types.ts'

/** Passing permission check result. */
export const OK: IPermissionResult = { ok: true }

/** Refusal of one coded permission error. */
export function no(code: IPartCatalogErrorCode): IPermissionResult {
  return { ok: false, code }
}

/** Every access value; the full set tenant owners and admins hold. */
export const ALL_ACCESS: readonly GrantAccess[] = Object.values(GrantAccess)

/** Byte route ids an editor session may call (bound project reads/pushes + sibling library reads). */
export const EDITOR_BYTE_ROUTES: ReadonlySet<string> = new Set([
  'assetRead',
  'treeRead',
  'treeBlobRead',
  'treePush',
  'projectMap',
  'projectMapNode',
  'platformIntegrationsList',
  'projectIntegrationsList',
  'materialCenterList',
  'materialCenterDetail',
  'buildsList',
  'buildEnqueueCmd',
  'deliveryListBuildsCmd',
  'libraryRead',
  // Presence of the bound project: the person points its agent and follows its calls.
  'agentFocusRead',
  'agentFocusSet',
  'agentActivityRead',
  'agentViewingSet',
  'previewProblemReport',
  'previewProblemsRead',
  // Who changed the bound project, and taking one change back (a write, like a push).
  'treeChanges',
  'treeUndo'
])

/** Byte routes where an editor session may also read sibling library projects in `bound.workspace`. */
export const EDITOR_SIBLING_READS: ReadonlySet<string> = new Set(['treeRead', 'treeBlobRead'])

/** Service commands an editor session may call. */
export const EDITOR_SERVICE: ReadonlySet<string> = new Set(['auth.me', 'auth.logout'])

/** Byte route ids that read (all others write). */
export const BYTE_READS: ReadonlySet<string> = new Set([
  'assetRead',
  'envArtifactRead',
  'envSiteRead',
  'envSiteAssetRead',
  'avatarRead',
  'treeRead',
  'treeBlobRead',
  'projectMap',
  'projectMapNode',
  'platformIntegrationsList',
  'projectIntegrationsList',
  'materialCenterList',
  'materialCenterDetail',
  'projectMcp',
  // Presence changes no project content: pointing the agent is a read-level action.
  'agentFocusRead',
  'agentFocusSet',
  'agentActivityRead',
  'agentViewingSet',
  'previewProblemReport',
  'previewProblemsRead',
  'treeChanges',
  'buildsList',
  'libraryRead',
  'presetList',
  'presetListCmd',
  'presetPluginsCmd',
  'policyOptionsCmd',
  'workspacePresetList',
  'workspaceMonorepoRead',
  'workspacePresetListCmd',
  'deliveryListBuildsCmd',
  'governanceListCmd',
  'governanceOrgSummaryCmd',
  'governanceInspectSourceCmd',
  'devSessionList'
])

/** True for a string that matches the id syntax (anything else is "not visible"). */
export function isId(value: unknown): value is string {
  return typeof value === 'string' && isPlatformId(value)
}

/** True when a command (or byte route) writes. */
export function isWrite(command: string | undefined): boolean {
  if (command === undefined) return false
  /** Definition, for commands. */
  const definition = (Commands as Readonly<Record<string, { kind: string } | undefined>>)[command]
  if (definition !== undefined) return definition.kind === 'write'
  return !BYTE_READS.has(command)
}

/** Grant holder of a principal (users and agents hold grants). */
export function holderOf(principal: IResolvedPrincipal): {
  readonly kind: IGrantHolder
  readonly id: string
} {
  return { kind: principal.sort === 'agent' ? 'agent' : 'user', id: principal.id }
}

/** Token narrowing scope of the caller, when its credential is a narrowed token. */
export function tokenScopeOf(principal: IResolvedPrincipal): IScopeShape | undefined {
  return principal.agentToken?.scope ?? principal.personalToken?.scope
}

/** Tenant of the caller's token, when its credential is a token. */
export function tokenTenantOf(principal: IResolvedPrincipal): string | undefined {
  return principal.agentToken?.tenant ?? principal.personalToken?.tenant
}

/** True when a target lies inside a token's narrowing scope. */
export function insideTokenScope(
  scope: IScopeShape | undefined,
  workspace: string,
  project?: string
): boolean {
  if (scope === undefined) return true
  if (scope.workspace !== workspace) return false
  return scope.project === undefined || project === undefined || scope.project === project
}

/** Scope level of a material id's prefix letter; a fixed table of three. */
const MATERIAL_LEVEL = { t: 'tenant', w: 'workspace', p: 'project' } as const

/**
 * Material scope an input names: an explicit scope reference, the material id/root, the project, or
 * the route workspace.
 */
export function materialTarget(input: Readonly<Record<string, unknown>>): {
  readonly level: 'tenant' | 'workspace' | 'project'
  readonly id?: string
} {
  /** Explicit scope reference (`material.create`). */
  const ref = input.scope as { level?: unknown; id?: unknown } | undefined
  if (typeof ref === 'object' && ref !== null && typeof ref.level === 'string')
    return {
      level: ref.level as 'tenant' | 'workspace' | 'project',
      ...(typeof ref.id === 'string' ? { id: ref.id } : {})
    }
  /** Scoped material id from `input.id` or `input.root`. */
  const scoped =
    typeof input.id === 'string' && isScopedMaterialId(input.id)
      ? input.id
      : typeof input.root === 'string' && isScopedMaterialId(input.root)
        ? input.root
        : undefined
  if (scoped !== undefined)
    return {
      level: MATERIAL_LEVEL[scoped[0] as keyof typeof MATERIAL_LEVEL],
      id: scoped.slice(2, scoped.indexOf('.'))
    }
  if (input.project !== undefined)
    return { level: 'project', ...(typeof input.project === 'string' ? { id: input.project } : {}) }
  return { level: 'workspace' }
}
