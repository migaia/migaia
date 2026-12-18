import { hashBytes, readTsFailure, TsHeader } from '@migaia/part-contract'
import { presetScopePath } from '../helpers/scope-paths.ts'
import { TenantRole } from '@migaia/part-contract/commands'
import { defineResource } from '@migaia/part-host'
import type { IAgentPlace } from '../helpers/agent-handoff.ts'
import { navigateTo, readLastTenant } from '../helpers/nav.ts'
import { WEEK_BUILDS_PAGE } from '../helpers/org-summary.ts'
import { ProjectShelf } from '../helpers/project-shelf.ts'

/** Public auth endpoints whose 401 responses should stay on the auth form instead of redirecting. */
const PUBLIC_AUTH_ENDPOINTS: ReadonlySet<string> = new Set([
  '/api/cmd/auth.login',
  '/api/cmd/auth.signup',
  '/api/cmd/auth.requestPasswordReset',
  '/api/cmd/auth.resetPassword'
])

/** Auth error codes indicating an expired or missing browser session. */
const SESSION_EXPIRED_CODES: ReadonlySet<string> = new Set([
  'AUTH_REQUIRED',
  'SESSION_EXPIRED',
  'UNAUTHENTICATED',
  'UNAUTHORIZED',
  'HTTP_401'
])

/**
 * Whether refusal `errCode` of `path` means the browser session is gone (a 401 without a code reads
 * as `HTTP_401`). A 401 with another code, such as a wrong current password on the profile page,
 * refuses only that request.
 */
export function isSessionLoss(path: string, errCode: string): boolean {
  return !PUBLIC_AUTH_ENDPOINTS.has(path) && SESSION_EXPIRED_CODES.has(errCode)
}

/** Redirects protected console routes back to `/login` when the session is missing or expired. */
function redirectOnExpiredSession(path: string, errCode: string): void {
  if (!isSessionLoss(path, errCode)) return
  if (typeof globalThis.location !== 'object') return
  const p = globalThis.location.pathname
  if (
    p === '/login' ||
    p === '/signup' ||
    p === '/forgot-reset' ||
    p.startsWith('/invite/') ||
    p.startsWith('/reset/') ||
    p === '/dev/gallery'
  ) {
    return
  }
  navigateTo('/login')
}

/**
 * Catalog command names that require an `idempotencyKey` inside `{ input }`. Kept by hand so the
 * bundle does not carry every command schema; `test/keyed-commands.test.ts` checks it against the
 * contract.
 */
export const IDEMPOTENT_COMMANDS: ReadonlySet<string> = new Set([
  'auth.logout',
  'auth.updateProfile',
  'auth.requestEmailChange',
  'auth.changePassword',
  'auth.setDefaultTenant',
  'auth.revokeSession',
  'auth.revokeOtherSessions',
  'auth.revokePersonalToken',
  'org.createTenant',
  'org.renameTenant',
  'org.invite',
  'org.resendInvite',
  'org.revokeInvite',
  'org.acceptInvite',
  'org.setMemberRole',
  'org.removeMember',
  'org.grant',
  'org.revoke',
  'org.createWorkspace',
  'org.updateWorkspace',
  'org.restoreWorkspace',
  'org.createProject',
  'org.updateProject',
  'org.archiveProject',
  'org.unarchiveProject',
  'org.deleteProject',
  'org.restoreProject',
  'material.create',
  'draft.save',
  'release.publish',
  'release.promote',
  'release.rollback',
  'asset.delete',
  'draft.checkpoint',
  'draft.restore'
])

/** Extracts `/t/:tenant/w/:workspace/p/:project` coordinates from `window.location.pathname`. */
function routeCoords(): {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
} {
  /** Browser pathname when running in a browser context. */
  const pathname = typeof globalThis.location === 'object' ? globalThis.location.pathname : ''
  /** Route segment match. */
  const match = /^\/t\/([^/]+)(?:\/w\/([^/]+)(?:\/p\/([^/]+))?)?/.exec(pathname)
  if (match === null) {
    if (pathname.startsWith('/platform') || pathname === '/me') {
      const savedTenant = readLastTenant()
      return savedTenant !== '' ? { tenant: savedTenant } : {}
    }
    return {}
  }
  return {
    ...(match[1] ? { tenant: decodeURIComponent(match[1]) } : {}),
    ...(match[2] ? { workspace: decodeURIComponent(match[2]) } : {}),
    ...(match[3] ? { project: decodeURIComponent(match[3]) } : {})
  }
}

/**
 * Shared JSON POST helper targeting the stateless console `/api` relay; never masks HTTP/network
 * errors as success.
 */
async function postCommand(
  path: string,
  payload: Readonly<Record<string, unknown>>
): Promise<unknown> {
  /** Match `/cmd/<name>` routes that expect an `{ input }` envelope. */
  const cmdMatch = /\/cmd\/([^/]+)$/.exec(path)
  /** Request body formatted for command exits vs REST delivery endpoints. */
  let body: Record<string, unknown>
  if (cmdMatch !== null) {
    /** Extracted catalog command name. */
    const cmdName = cmdMatch[1] ?? ''
    /** Command input payload with automatic idempotencyKey for write commands. */
    const input =
      IDEMPOTENT_COMMANDS.has(cmdName) && payload.idempotencyKey === undefined
        ? { idempotencyKey: crypto.randomUUID(), ...payload }
        : payload
    body = { input }
  } else {
    body = { ...payload }
  }
  /** Response returned by the console relay. */
  let res: Response
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })
  } catch (err) {
    return networkFailure(err)
  }
  return readRelayAnswer(path, res)
}

/** Failure envelope of a request that never reached the relay. */
function networkFailure(err: unknown): unknown {
  return {
    ok: false,
    status: 0,
    error: {
      code: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : String(err)
    }
  }
}

/**
 * Reads a relay answer into the envelope effects expect: `{ ok, status, ...body }`, with the `TS-`
 * header failure code over the body's on errors; an expired session redirects to sign-in.
 */
async function readRelayAnswer(path: string, res: Response): Promise<unknown> {
  /** Parsed JSON response body when valid JSON is returned. */
  const parsed = (await res.json().catch(() => undefined)) as Record<string, unknown> | undefined
  if (!res.ok) {
    /** Failure named by the `TS-` headers; the code and fallback message a frontend reads first. */
    const named = readTsFailure(res.headers)
    /** Structured error object from the body, or a synthesized HTTP status error. */
    const bodyErr =
      parsed !== undefined && typeof parsed.error === 'object' && parsed.error !== null
        ? (parsed.error as Record<string, unknown>)
        : {
            code: typeof parsed?.code === 'string' ? parsed.code : `HTTP_${res.status}`,
            message:
              typeof parsed?.message === 'string' && parsed.message !== ''
                ? parsed.message
                : res.statusText || `HTTP ${res.status}`
          }
    /** Error object with the header code, and the header message when it has one, over the body. */
    const errObj =
      named === undefined
        ? bodyErr
        : {
            ...bodyErr,
            code: named.code,
            ...(named.message !== '' ? { message: named.message } : {})
          }
    const errCode = typeof errObj.code === 'string' ? errObj.code : `HTTP_${res.status}`
    redirectOnExpiredSession(path, errCode)
    return { ok: false, status: res.status, error: errObj }
  }
  if (parsed !== undefined && parsed.error !== undefined) {
    return { ok: false, status: res.status, ...parsed }
  }
  return parsed !== undefined
    ? { ok: true, status: res.status, ...parsed }
    : { ok: true, status: res.status }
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
    `/api/t/${encodeURIComponent(place.tenant)}/w/${encodeURIComponent(place.workspace)}/cmd/org.listProjects`,
    { limit: 1 }
  )) as { readonly error?: { readonly code?: string } } | undefined
  return res?.error?.code === 'SCOPE_NOT_FOUND'
}

/** Extracts an array field from a catalog command response, defaulting to `[]`. */
function unwrapArrayField(raw: unknown, field: string): readonly unknown[] {
  if (Array.isArray(raw)) return raw
  /** Candidate response object. */
  const obj = raw as { readonly output?: Record<string, unknown> } & Record<string, unknown>
  /** Nested field inside `output` or top-level response. */
  const nested = obj?.output?.[field] ?? obj?.[field]
  return Array.isArray(nested) ? nested : []
}

/** Reads authenticated user and tenant bindings (`auth.me`). */
export function fetchMe(): Promise<unknown> {
  return postCommand('/api/cmd/auth.me', {})
}

/** Lists workspaces for the active tenant (`org.listWorkspaces`). */
export async function fetchWorkspaces(params?: {
  readonly tenant?: string
}): Promise<readonly unknown[]> {
  /** Resolved tenant id from params or current URL. */
  const tenant = params?.tenant || routeCoords().tenant || ''
  if (tenant === '') return []
  return unwrapArrayField(
    await postCommand(`/api/t/${encodeURIComponent(tenant)}/cmd/org.listWorkspaces`, {}),
    'items'
  )
}

/** Lists the projects of every workspace of `tenant`, each tagged with the id of its workspace. */
async function fetchTenantProjects(tenant: string): Promise<readonly unknown[]> {
  /** Workspace ids of the tenant. */
  const ids = (await fetchWorkspaces({ tenant }))
    .map((ws) => (ws as { readonly id?: unknown }).id)
    .filter((id): id is string => typeof id === 'string' && id !== '')
  /** Project pages of each workspace, in workspace order. */
  const lists = await Promise.all(ids.map((id) => fetchWorkspaceProjects(tenant, id)))
  return lists.flat()
}

/** Lists the projects of one workspace, each tagged with `workspace`. */
async function fetchWorkspaceProjects(
  tenant: string,
  workspace: string
): Promise<readonly unknown[]> {
  /** Untagged project records of the workspace. */
  const items = await fetchAllPages(
    `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/cmd/org.listProjects`,
    {}
  )
  return items.map((p) => ({ ...(p as Record<string, unknown>), workspace }))
}

/**
 * Lists projects in the active workspace (`org.listProjects`). On tenant home, where no workspace
 * is open, lists the projects of every workspace of the tenant, each tagged with its `workspace`,
 * so the organization overview counts all of them.
 */
export async function fetchProjects(params?: {
  readonly tenant?: string
  readonly workspace?: string
}): Promise<readonly unknown[]> {
  /** Fallback route coordinates. */
  const coords = routeCoords()
  /** Resolved tenant id. */
  const tenant = params?.tenant || coords.tenant || ''
  if (tenant === '') return []
  /** Open workspace id; empty on `/t/:tenant`. */
  const workspace = params?.workspace || coords.workspace || ''
  if (workspace === '') return fetchTenantProjects(tenant)
  return fetchAllPages(
    `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/cmd/org.listProjects`,
    {}
  )
}

/**
 * Lists the workspace's archived projects and its deleted projects waiting for purge
 * (`org.listProjects` with `includeArchived`, then with `deleted`), each tagged with its shelf.
 */
export async function fetchShelvedProjects(params?: {
  readonly tenant?: string
  readonly workspace?: string
}): Promise<readonly unknown[]> {
  /** Fallback route coordinates. */
  const coords = routeCoords()
  /** Resolved tenant and workspace ids. */
  const tenant = params?.tenant || coords.tenant || ''
  const workspace = params?.workspace || coords.workspace || ''
  if (tenant === '' || workspace === '') return []
  /** Relay path of the list command. */
  const path = `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/cmd/org.listProjects`
  /** Shelved projects in list order: archived first, then deleted. */
  const shelved: unknown[] = []
  for (const item of await fetchAllPages(path, { includeArchived: true }))
    if ((item as { readonly archived?: unknown }).archived === true)
      shelved.push({ ...(item as object), shelf: ProjectShelf.archived })
  for (const item of await fetchAllPages(path, { deleted: true }))
    shelved.push({ ...(item as object), shelf: ProjectShelf.deleted })
  return shelved
}

/** Lists the deleted workspaces the caller may restore (`org.listDeletedWorkspaces`). */
export async function fetchDeletedWorkspaces(params?: {
  readonly tenant?: string
}): Promise<readonly unknown[]> {
  /** Resolved tenant id. */
  const tenant = params?.tenant || routeCoords().tenant || ''
  if (tenant === '') return []
  return unwrapArrayField(
    await postCommand(`/api/t/${encodeURIComponent(tenant)}/cmd/org.listDeletedWorkspaces`, {}),
    'items'
  )
}

/** Counts what deleting a workspace takes along (`org.workspaceContents`). */
export function fetchWorkspaceContents(params: {
  readonly tenant: string
  readonly workspace: string
}): Promise<unknown> {
  return postCommand(
    `/api/t/${encodeURIComponent(params.tenant)}/w/${encodeURIComponent(params.workspace)}/cmd/org.workspaceContents`,
    {}
  )
}

/** Lists tenant members and pending invites (`org.members`). */
export async function fetchMembers(params?: {
  readonly tenant?: string
}): Promise<readonly unknown[]> {
  /** Resolved tenant id. */
  const tenant = params?.tenant || routeCoords().tenant || ''
  if (tenant === '') return []
  return unwrapArrayField(
    await postCommand(`/api/t/${encodeURIComponent(tenant)}/cmd/org.members`, {}),
    'items'
  )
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
 * Lists the pending invitations of the tenant (`org.listInvites`), every page. Empty in an
 * organization the user cannot manage, which the service would refuse.
 */
export async function fetchInvites(params?: {
  readonly tenant?: string
}): Promise<readonly unknown[]> {
  /** Resolved tenant id. */
  const tenant = params?.tenant || routeCoords().tenant || ''
  if (tenant === '') return []
  if (!managesTenant(await fetchMe(), tenant)) return []
  return fetchAllPages(`/api/t/${encodeURIComponent(tenant)}/cmd/org.listInvites`, {
    status: 'pending'
  })
}

/**
 * Lists versioned presets visible in the open scope: inside a workspace its own presets with the
 * organization's and platform's, else the organization's and platform's.
 */
export async function fetchPresets(params?: {
  readonly tenant?: string
  readonly workspace?: string
}): Promise<readonly unknown[]> {
  /** Route coordinates. */
  const coords = routeCoords()
  /** Resolved tenant id. */
  const tenant = params?.tenant || coords.tenant || ''
  if (tenant === '') return []
  return unwrapArrayField(
    await postCommand(
      `${presetScopePath(tenant, params?.workspace ?? coords.workspace)}/preset.list`,
      {}
    ),
    'presets'
  )
}

/**
 * Fetches org-level governance inheritance summary (`governance.orgSummary`), returning `null` if
 * unavailable.
 */
/** Fetches active local dev-server sessions for a project (`GET .../dev-sessions`). */
export async function fetchDevSessions(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}): Promise<unknown> {
  const coords = routeCoords()
  const tenant = params?.tenant || coords.tenant || ''
  const workspace = params?.workspace || coords.workspace || ''
  const project = params?.project || coords.project || ''
  if (tenant === '' || workspace === '' || project === '') return null
  try {
    const res = await fetch(
      `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/dev-sessions`,
      { credentials: 'same-origin' }
    )
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function fetchOrgSummary(params?: { readonly tenant?: string }): Promise<unknown> {
  const tenant = params?.tenant || routeCoords().tenant || ''
  if (tenant === '') return null
  try {
    const res = (await postCommand(
      `/api/t/${encodeURIComponent(tenant)}/cmd/governance.orgSummary`,
      {}
    )) as { readonly ok?: boolean; readonly output?: unknown } | undefined
    if (res?.ok === false) return null
    return res?.output ?? res ?? null
  } catch {
    return null
  }
}

/** Lists persisted three-tier governance assets (`governance.list`). */
export async function fetchGovernanceAssets(params?: {
  readonly tenant?: string
}): Promise<readonly unknown[]> {
  /** Resolved tenant id. */
  const tenant = params?.tenant || routeCoords().tenant || ''
  if (tenant === '') return []
  return unwrapArrayField(
    await postCommand(`/api/t/${encodeURIComponent(tenant)}/cmd/governance.list`, {}),
    'items'
  )
}

/**
 * Root files of the open workspace when it is a monorepo root (`GET …/w/:workspace/monorepo`),
 * rendered by the service from the workspace settings; empty for a plain workspace.
 */
export async function fetchMonorepoFiles(params?: {
  readonly tenant?: string
  readonly workspace?: string
}): Promise<readonly unknown[]> {
  /** Fallback route coordinates. */
  const coords = routeCoords()
  /** Resolved tenant and workspace ids. */
  const tenant = params?.tenant || coords.tenant || ''
  const workspace = params?.workspace || coords.workspace || ''
  if (tenant === '' || workspace === '') return []
  /** Service answer. */
  const res = await fetch(
    `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/monorepo`,
    { method: 'GET', headers: { accept: 'application/json' } }
  ).catch(() => undefined)
  if (res === undefined || !res.ok) return []
  return unwrapArrayField(await res.json().catch(() => undefined), 'files')
}

/** Lists materials and shared libraries grouped by scope (`material.list`). */
export async function fetchMaterials(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}): Promise<readonly unknown[]> {
  /** Fallback route coordinates. */
  const coords = routeCoords()
  /** Resolved tenant, workspace, and project ids. */
  const tenant = params?.tenant || coords.tenant || ''
  const workspace = params?.workspace || coords.workspace || ''
  const project = params?.project || coords.project || ''
  if (tenant === '' || workspace === '') return []
  return unwrapArrayField(
    await postCommand(
      `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/cmd/material.list`,
      project === '' ? {} : { project }
    ),
    'items'
  )
}

/** Lists isolated builds and environment delivery pointers (`delivery.listBuilds`). */
export async function fetchBuilds(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}): Promise<readonly unknown[]> {
  /** Fallback route coordinates. */
  const coords = routeCoords()
  /** Resolved tenant, workspace, and project ids. */
  const tenant = params?.tenant || coords.tenant || ''
  const workspace = params?.workspace || coords.workspace || ''
  const project = params?.project || coords.project || ''
  if (tenant === '' || workspace === '' || project === '') return []
  return tagBuildEnvs(
    await postCommand(
      `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/cmd/delivery.listBuilds`,
      { project }
    )
  )
}

/**
 * Builds of a `delivery.listBuilds` answer, newest first (the service lists them in key order,
 * oldest first), each with `envs`: the environments whose pointer names it. One pass over the
 * pointers, one over the builds.
 */
function tagBuildEnvs(raw: unknown): readonly unknown[] {
  /** Environment pointers by name. */
  const pointers = ((raw as { readonly output?: { readonly envs?: unknown } } | undefined)?.output
    ?.envs ?? {}) as Readonly<Record<string, { readonly buildId?: unknown } | undefined>>
  /** Environments of each build id. */
  const envsOf = new Map<string, string[]>()
  for (const [env, pointer] of Object.entries(pointers)) {
    if (typeof pointer?.buildId !== 'string') continue
    /** Environments found so far for this build. */
    const list = envsOf.get(pointer.buildId)
    if (list === undefined) envsOf.set(pointer.buildId, [env])
    else list.push(env)
  }
  return [...unwrapArrayField(raw, 'builds')].reverse().map((b) => ({
    ...(b as Record<string, unknown>),
    envs: envsOf.get(String((b as { readonly id?: unknown }).id)) ?? []
  }))
}

/** Lists dev outbox emails (`dev.outbox`). */
export async function fetchOutbox(): Promise<readonly unknown[]> {
  return unwrapArrayField(await postCommand('/api/cmd/dev.outbox', {}), 'items')
}

/** Whether the browser is on the profile page, the only page that shows account sessions and tokens. */
function onProfilePage(): boolean {
  return typeof globalThis.location === 'object' && globalThis.location.pathname === '/me'
}

/** Lists the signed-in user's live sessions (`auth.listSessions`); empty off the profile page. */
export async function fetchSessions(): Promise<readonly unknown[]> {
  if (!onProfilePage()) return []
  return unwrapArrayField(await postCommand('/api/cmd/auth.listSessions', {}), 'items')
}

/**
 * Lists the signed-in user's personal tokens in the organization the profile page issues them in
 * (`auth.listPersonalTokens`); empty off the profile page or without an organization.
 */
export async function fetchPersonalTokens(): Promise<readonly unknown[]> {
  if (!onProfilePage()) return []
  /** Organization the tokens belong to. */
  const tenant = readLastTenant()
  if (tenant === '') return []
  return unwrapArrayField(
    await postCommand(`/api/t/${encodeURIComponent(tenant)}/cmd/auth.listPersonalTokens`, {}),
    'items'
  )
}

/** Lists tenant/project audit entries (`audit.list`). */
export async function fetchAudit(params?: {
  readonly tenant?: string
}): Promise<readonly unknown[]> {
  /** Resolved tenant id. */
  const tenant = params?.tenant || routeCoords().tenant || ''
  if (tenant === '') return []
  return unwrapArrayField(
    await postCommand(`/api/t/${encodeURIComponent(tenant)}/cmd/audit.list`, {}),
    'items'
  )
}

/** Length of the overview's "builds this week" window: seven days, in milliseconds. */
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Lists the organization's build audit entries of the last seven days (`audit.list` filtered by
 * `delivery.build`), for the overview's builds stat. Build lists themselves are per project.
 */
export async function fetchWeekBuilds(
  params?: { readonly tenant?: string },
  now: number = Date.now()
): Promise<readonly unknown[]> {
  /** Resolved tenant id. */
  const tenant = params?.tenant || routeCoords().tenant || ''
  if (tenant === '') return []
  return unwrapArrayField(
    await postCommand(`/api/t/${encodeURIComponent(tenant)}/cmd/audit.list`, {
      command: 'delivery.build',
      from: new Date(now - WEEK_MS).toISOString(),
      limit: WEEK_BUILDS_PAGE
    }),
    'items'
  )
}

/**
 * Lists the organization's audit entries of the last seven days (`audit.list` from a week ago), for
 * the overview's activity stat; the recent-activity feed reads `fetchAudit`.
 */
export async function fetchWeekActivity(
  params?: { readonly tenant?: string },
  now: number = Date.now()
): Promise<readonly unknown[]> {
  /** Resolved tenant id. */
  const tenant = params?.tenant || routeCoords().tenant || ''
  if (tenant === '') return []
  return unwrapArrayField(
    await postCommand(`/api/t/${encodeURIComponent(tenant)}/cmd/audit.list`, {
      from: new Date(now - WEEK_MS).toISOString(),
      limit: WEEK_BUILDS_PAGE
    }),
    'items'
  )
}

/** Fetches the server-side cached project metadata graph (`GET /t/:t/w/:w/p/:p/map`). */
export async function fetchProjectMap(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}): Promise<unknown> {
  /** Fallback route coordinates. */
  const coords = routeCoords()
  /** Resolved tenant, workspace, and project ids. */
  const tenant = params?.tenant || coords.tenant || ''
  const workspace = params?.workspace || coords.workspace || ''
  const project = params?.project || coords.project || ''
  if (tenant === '' || workspace === '' || project === '') return undefined
  /** Response returned by the catalog project map endpoint. */
  const res = await fetch(
    `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/map`,
    { method: 'GET', headers: { accept: 'application/json' } }
  )
  if (!res.ok) return undefined
  /** Decoded map JSON containing `{ nodes, edges, overlay }`. */
  const body = (await res.json().catch(() => undefined)) as
    | { readonly nodes?: readonly unknown[]; readonly edges?: readonly unknown[] }
    | undefined
  if (body === undefined || !Array.isArray(body.nodes) || !Array.isArray(body.edges))
    return undefined
  return { nodes: body.nodes, edges: body.edges }
}

/**
 * Fetches contract, file location, and relation details for one 3D graph node (`GET
 * .../map/node?address=...`).
 */
export async function fetchMapNode(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
  readonly id?: string
}): Promise<unknown> {
  const coords = routeCoords()
  const tenant = params?.tenant || coords.tenant || ''
  const workspace = params?.workspace || coords.workspace || ''
  const project = params?.project || coords.project || ''
  const id = params?.id ?? ''
  if (tenant === '' || workspace === '' || project === '' || id === '') return undefined
  const res = await fetch(
    `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/map/node?address=${encodeURIComponent(id)}`,
    { method: 'GET', headers: { accept: 'application/json' } }
  )
  if (!res.ok) return undefined
  return res.json().catch(() => undefined)
}

/** Fetches the 27-kind Material Management Center index (`GET .../material-center`). */
export async function fetchMaterialCenter(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}): Promise<unknown> {
  const coords = routeCoords()
  const tenant = params?.tenant || coords.tenant || ''
  const workspace = params?.workspace || coords.workspace || ''
  const project = params?.project || coords.project || ''
  if (tenant === '' || workspace === '' || project === '') return undefined
  const res = await fetch(
    `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/material-center`,
    { method: 'GET', headers: { accept: 'application/json' } }
  )
  if (!res.ok) return undefined
  return res.json().catch(() => undefined)
}

/** Fetches Project Integrations & derived `package.json` (`GET .../integrations`). */
export async function fetchProjectIntegrations(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}): Promise<unknown> {
  const coords = routeCoords()
  const tenant = params?.tenant || coords.tenant || ''
  const workspace = params?.workspace || coords.workspace || ''
  const project = params?.project || coords.project || ''
  if (tenant === '' || workspace === '' || project === '') return undefined
  const res = await fetch(
    `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/integrations`,
    { method: 'GET', headers: { accept: 'application/json' } }
  )
  if (!res.ok) return undefined
  return res.json().catch(() => undefined)
}

/** Fetches Platform Integration Registry (`GET /platform/integrations`). */
export async function fetchPlatformIntegrations(): Promise<unknown> {
  const res = await fetch('/api/platform/integrations', {
    method: 'GET',
    headers: { accept: 'application/json' }
  })
  if (!res.ok) return undefined
  return res.json().catch(() => undefined)
}

/**
 * Reads every page of a paged project list command (`{ items, next }` answers), following `next`
 * until the service stops returning one; a failed page ends the list with what was read.
 */
async function fetchAllPages(
  path: string,
  payload: Readonly<Record<string, unknown>>
): Promise<readonly unknown[]> {
  /** Items of all pages read so far. */
  const items: unknown[] = []
  /** Cursor of the next page, or `undefined` for the first. */
  let cursor: string | undefined
  do {
    /** One page answer. */
    const page = (await postCommand(
      path,
      cursor === undefined ? payload : { ...payload, cursor }
    )) as {
      readonly output?: { readonly items?: readonly unknown[]; readonly next?: string }
    }
    for (const item of page.output?.items ?? []) items.push(item)
    cursor =
      typeof page.output?.next === 'string' && page.output.next !== ''
        ? page.output.next
        : undefined
  } while (cursor !== undefined)
  return items
}

/** Lists the project's assets (`asset.list`). */
export async function fetchAssets(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}): Promise<readonly unknown[]> {
  /** Fallback route coordinates. */
  const coords = routeCoords()
  /** Resolved tenant, workspace, and project ids. */
  const tenant = params?.tenant || coords.tenant || ''
  const workspace = params?.workspace || coords.workspace || ''
  const project = params?.project || coords.project || ''
  if (tenant === '' || workspace === '' || project === '') return []
  return fetchAllPages(
    `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/cmd/asset.list`,
    { project }
  )
}

/** Lists the project timeline: named versions, releases and restores (`draft.history`). */
export async function fetchHistory(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}): Promise<readonly unknown[]> {
  /** Fallback route coordinates. */
  const coords = routeCoords()
  /** Resolved tenant, workspace, and project ids. */
  const tenant = params?.tenant || coords.tenant || ''
  const workspace = params?.workspace || coords.workspace || ''
  const project = params?.project || coords.project || ''
  if (tenant === '' || workspace === '' || project === '') return []
  return fetchAllPages(
    `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/cmd/draft.history`,
    { project }
  )
}

/**
 * Reads the project's current draft version (`draft.get`), which versioned draft commands must
 * name; a failed read answers the command envelope instead of `{ version }`.
 */
export async function fetchDraftVersion(params: {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
}): Promise<unknown> {
  /** Command answer. */
  const res = (await postCommand(
    `/api/t/${encodeURIComponent(params.tenant)}/w/${encodeURIComponent(params.workspace)}/cmd/draft.get`,
    { project: params.project }
  )) as {
    readonly ok?: boolean
    readonly output?: { readonly draft?: { readonly version?: number } }
  }
  /** Draft version, when the read succeeded. */
  const version = res.output?.draft?.version
  return res.ok === true && typeof version === 'number' ? { version } : res
}

/**
 * Uploads a file as a project asset: the bytes go to `<base>/<content hash>` with the file's type
 * and the asset name in the `ts-asset-name` header. The service refuses a type the bytes do not
 * have; the answer is the same envelope as a command.
 */
export async function uploadAssetFile(args: {
  readonly base: string
  readonly name: string
  readonly file: Blob
}): Promise<unknown> {
  /** File content. */
  const bytes = new Uint8Array(await args.file.arrayBuffer())
  /** Upload path named by the content hash. */
  const path = `${args.base}/${await hashBytes(bytes)}`
  /** Relay response. */
  let res: Response
  try {
    res = await fetch(path, {
      method: 'PUT',
      headers: {
        'content-type': args.file.type || 'application/octet-stream',
        [TsHeader.assetName]: encodeURIComponent(args.name)
      },
      body: bytes
    })
  } catch (err) {
    return networkFailure(err)
  }
  return readRelayAnswer(path, res)
}

/** Path of the project's agent endpoint `name`. */
function agentPath(place: IAgentPlace, name: 'focus' | 'activity'): string {
  return `/api/t/${encodeURIComponent(place.tenant)}/w/${encodeURIComponent(place.workspace)}/p/${encodeURIComponent(place.project)}/agent/${name}`
}

/** Sends one request to the agent endpoint at `path` and reads its answer. */
async function askAgentEndpoint(path: string, init?: RequestInit): Promise<unknown> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch (err) {
    return networkFailure(err)
  }
  return readRelayAnswer(path, res)
}

/** Reads the assignment of the project's agent and the address it connects to. */
export function fetchAgentFocus(place: IAgentPlace): Promise<unknown> {
  return askAgentEndpoint(agentPath(place, 'focus'))
}

/** Hands `address` to the project's agent; without an address the assignment is taken back. */
export function pointProjectAgent(
  input: IAgentPlace & { readonly address?: string; readonly note?: string }
): Promise<unknown> {
  return askAgentEndpoint(agentPath(input, 'focus'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address: input.address, note: input.note })
  })
}

/** Reads the calls the project's agent made after cursor `after`. */
export function fetchAgentActivity(
  query: IAgentPlace & { readonly after: number }
): Promise<unknown> {
  return askAgentEndpoint(`${agentPath(query, 'activity')}?after=${query.after}`)
}

/** Executes any catalog mutation command through `/api`. */
export function runCatalogMutation(args: {
  readonly path: string
  readonly payload: Readonly<Record<string, unknown>>
}): Promise<unknown> {
  return postCommand(args.path, args.payload)
}

/** Ends the active session (`auth.logout`) without invalidating authenticated tenant reads. */
export function runCatalogLogout(): Promise<unknown> {
  return postCommand('/api/cmd/auth.logout', {})
}

export default defineResource({
  operations: {
    me: 'fetchMe',
    workspaces: 'fetchWorkspaces',
    deletedWorkspaces: 'fetchDeletedWorkspaces',
    workspaceContents: 'fetchWorkspaceContents',
    projects: 'fetchProjects',
    shelvedProjects: 'fetchShelvedProjects',
    members: 'fetchMembers',
    invites: 'fetchInvites',
    presets: 'fetchPresets',
    governance: 'fetchGovernanceAssets',
    materials: 'fetchMaterials',
    monorepoFiles: 'fetchMonorepoFiles',
    builds: 'fetchBuilds',
    outbox: 'fetchOutbox',
    sessions: 'fetchSessions',
    personalTokens: 'fetchPersonalTokens',
    audit: 'fetchAudit',
    weekBuilds: 'fetchWeekBuilds',
    weekActivity: 'fetchWeekActivity',
    projectMap: 'fetchProjectMap',
    assets: 'fetchAssets',
    history: 'fetchHistory',
    draftVersion: 'fetchDraftVersion',
    upload: 'uploadAssetFile',
    agentFocus: 'fetchAgentFocus',
    pointAgent: 'pointProjectAgent',
    agentActivity: 'fetchAgentActivity',
    mutate: 'runCatalogMutation',
    logout: 'runCatalogLogout'
  },
  io: {
    me: { input: 'catalog-scope-query', output: 'catalog-me-result' },
    workspaces: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    deletedWorkspaces: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    workspaceContents: { input: 'catalog-scope-query', output: 'catalog-mutation-result' },
    projects: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    shelvedProjects: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    members: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    invites: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    presets: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    governance: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    materials: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    monorepoFiles: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    builds: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    outbox: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    sessions: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    personalTokens: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    audit: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    weekBuilds: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    weekActivity: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    projectMap: { input: 'catalog-scope-query', output: 'catalog-map-result' },
    assets: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    history: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    draftVersion: { input: 'catalog-scope-query', output: 'catalog-draft-version-result' },
    upload: { input: 'catalog-upload-input', output: 'catalog-mutation-result' },
    agentFocus: { input: 'catalog-scope-query', output: 'agent-focus-result' },
    pointAgent: { input: 'agent-focus-input', output: 'agent-focus-result' },
    agentActivity: { input: 'agent-activity-query', output: 'agent-activity-result' },
    mutate: { input: 'catalog-mutation-input', output: 'catalog-mutation-result' },
    logout: { input: 'catalog-scope-query', output: 'catalog-mutation-result' }
  },
  reads: [
    'me',
    'workspaces',
    'deletedWorkspaces',
    'projects',
    'shelvedProjects',
    'members',
    'invites',
    'presets',
    'governance',
    'materials',
    'monorepoFiles',
    'builds',
    'outbox',
    'sessions',
    'personalTokens',
    'audit',
    'weekBuilds',
    'weekActivity',
    'projectMap',
    'assets',
    'history'
  ],
  invalidates: {
    upload: ['assets'],
    mutate: [
      'me',
      'workspaces',
      'deletedWorkspaces',
      'projects',
      'shelvedProjects',
      'members',
      'invites',
      'presets',
      'materials',
      'builds',
      'outbox',
      'sessions',
      'personalTokens',
      'audit',
      'weekBuilds',
      'weekActivity',
      'projectMap',
      'assets',
      'history'
    ]
  }
})
