/** The open organization: its workspaces, people, invitations and audit log. */
import { defineResource } from '@migaia/part-host'
import { TenantRole } from '@migaia/part-contract/commands'
import { WEEK_BUILDS_PAGE } from '../helpers/org-summary.ts'
import { fetchAllPages, listInTenant } from '../helpers/request-list.ts'
import { placeOf, placePath, type IPlaceParams } from '../helpers/request-place.ts'
import { postCommand } from '../helpers/request-send.ts'

/** Lists the workspaces of the organization (`org.listWorkspaces`). */
export function fetchWorkspaces(params?: IPlaceParams): Promise<readonly unknown[]> {
  return listInTenant(params, 'org.listWorkspaces')
}

/** Lists the deleted workspaces the caller may restore (`org.listDeletedWorkspaces`). */
export function fetchDeletedWorkspaces(params?: IPlaceParams): Promise<readonly unknown[]> {
  return listInTenant(params, 'org.listDeletedWorkspaces')
}

/** Counts what deleting a workspace takes along (`org.workspaceContents`). */
export function fetchWorkspaceContents(params: {
  readonly tenant: string
  readonly workspace: string
}): Promise<unknown> {
  return postCommand(`${placePath(params.tenant, params.workspace)}/cmd/org.workspaceContents`, {})
}

/**
 * Whether the service knows no such workspace for this user (deleted, never existed or not
 * visible); any other failure is not an answer and counts as present.
 */
export async function isWorkspaceMissing(place: {
  readonly tenant: string
  readonly workspace: string
}): Promise<boolean> {
  /** One-row project listing: the cheapest read every visitor of a workspace may make. */
  const res = (await postCommand(
    `${placePath(place.tenant, place.workspace)}/cmd/org.listProjects`,
    { limit: 1 }
  )) as { readonly error?: { readonly code?: string } } | undefined
  return res?.error?.code === 'SCOPE_NOT_FOUND'
}

/** Lists the people of the organization (`org.members`). */
export function fetchMembers(params?: IPlaceParams): Promise<readonly unknown[]> {
  return listInTenant(params, 'org.members')
}

/** Tenant roles that may read and manage invitations; the service refuses the others. */
const INVITE_MANAGER_ROLES: ReadonlySet<string> = new Set([TenantRole.owner, TenantRole.admin])

/** Whether `auth.me` answer `me` holds an owner or admin role in `tenant`. */
function managesTenant(me: unknown, tenant: string): boolean {
  /** Organizations the user belongs to. */
  const tenants = (me as { readonly output?: { readonly tenants?: unknown } })?.output?.tenants
  if (!Array.isArray(tenants)) return false
  return tenants.some(
    (t: { readonly id?: unknown; readonly role?: unknown }) =>
      t?.id === tenant && typeof t.role === 'string' && INVITE_MANAGER_ROLES.has(t.role)
  )
}

/**
 * Lists the pending invitations of the organization (`org.listInvites`), every page. Empty in an
 * organization the user cannot manage, which the service would refuse.
 */
export async function fetchInvites(params?: IPlaceParams): Promise<readonly unknown[]> {
  const { tenant } = placeOf(params)
  if (tenant === '') return []
  if (!managesTenant(await postCommand('/api/cmd/auth.me', {}), tenant)) return []
  return fetchAllPages(`${placePath(tenant)}/cmd/org.listInvites`, { status: 'pending' })
}

/** Lists the audit log (`audit.list`). */
export function fetchAudit(params?: IPlaceParams): Promise<readonly unknown[]> {
  return listInTenant(params, 'audit.list')
}

/** Length of the overview's week: seven days, in milliseconds. */
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Lists the build entries of the audit log of the last seven days, for the overview's builds count.
 * Build lists themselves are per project.
 */
export function fetchWeekBuilds(
  params?: IPlaceParams,
  now: number = Date.now()
): Promise<readonly unknown[]> {
  return listInTenant(params, 'audit.list', {
    command: 'delivery.build',
    from: new Date(now - WEEK_MS).toISOString(),
    limit: WEEK_BUILDS_PAGE
  })
}

/** Lists the audit log of the last seven days, for the overview's activity count. */
export function fetchWeekActivity(
  params?: IPlaceParams,
  now: number = Date.now()
): Promise<readonly unknown[]> {
  return listInTenant(params, 'audit.list', {
    from: new Date(now - WEEK_MS).toISOString(),
    limit: WEEK_BUILDS_PAGE
  })
}

export default defineResource({
  operations: {
    workspaces: 'fetchWorkspaces',
    deletedWorkspaces: 'fetchDeletedWorkspaces',
    workspaceContents: 'fetchWorkspaceContents',
    members: 'fetchMembers',
    invites: 'fetchInvites',
    audit: 'fetchAudit',
    weekBuilds: 'fetchWeekBuilds',
    weekActivity: 'fetchWeekActivity'
  },
  io: {
    workspaces: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    deletedWorkspaces: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    workspaceContents: { input: 'catalog-scope-query', output: 'catalog-mutation-result' },
    members: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    invites: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    audit: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    weekBuilds: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    weekActivity: { input: 'catalog-scope-query', output: 'catalog-list-result' }
  },
  reads: [
    'workspaces',
    'deletedWorkspaces',
    'members',
    'invites',
    'audit',
    'weekBuilds',
    'weekActivity'
  ],
  tags: {
    workspaces: ['service-data'],
    deletedWorkspaces: ['service-data'],
    members: ['service-data'],
    invites: ['service-data'],
    audit: ['service-data'],
    weekBuilds: ['service-data'],
    weekActivity: ['service-data']
  }
})
