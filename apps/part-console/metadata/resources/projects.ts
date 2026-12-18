/** The projects of the open place, and the map, parts and integrations of the open project. */
import { defineResource } from '@migaia/part-host'
import { ProjectShelf } from '../helpers/project-shelf.ts'
import { fetchAllPages, listInTenant } from '../helpers/request-list.ts'
import { placeOf, placePath, projectPath, type IPlaceParams } from '../helpers/request-place.ts'
import { readJson } from '../helpers/request-send.ts'

/** Lists the projects of every workspace of `tenant`, each tagged with the id of its workspace. */
async function fetchTenantProjects(tenant: string): Promise<readonly unknown[]> {
  /** Workspace ids of the organization. */
  const ids = (await listInTenant({ tenant }, 'org.listWorkspaces'))
    .map((ws) => (ws as { readonly id?: unknown }).id)
    .filter((id): id is string => typeof id === 'string' && id !== '')
  /** Projects of each workspace, in workspace order. */
  const lists = await Promise.all(ids.map((id) => fetchWorkspaceProjects(tenant, id)))
  return lists.flat()
}

/** Lists the projects of one workspace, each tagged with `workspace`. */
async function fetchWorkspaceProjects(
  tenant: string,
  workspace: string
): Promise<readonly unknown[]> {
  /** Untagged project records of the workspace. */
  const items = await fetchAllPages(`${placePath(tenant, workspace)}/cmd/org.listProjects`, {})
  return items.map((p) => ({ ...(p as Record<string, unknown>), workspace }))
}

/**
 * Lists the projects of the open workspace (`org.listProjects`). On the organization's home, where
 * no workspace is open, lists those of every workspace, each tagged with its `workspace`, so the
 * overview counts all of them.
 */
export async function fetchProjects(params?: IPlaceParams): Promise<readonly unknown[]> {
  const { tenant, workspace } = placeOf(params)
  if (tenant === '') return []
  if (workspace === '') return fetchTenantProjects(tenant)
  return fetchAllPages(`${placePath(tenant, workspace)}/cmd/org.listProjects`, {})
}

/**
 * Lists the workspace's archived projects and its deleted projects waiting for purge
 * (`org.listProjects` with `includeArchived`, then with `deleted`), each tagged with its shelf.
 */
export async function fetchShelvedProjects(params?: IPlaceParams): Promise<readonly unknown[]> {
  const { tenant, workspace } = placeOf(params)
  if (tenant === '' || workspace === '') return []
  /** Relay path of the list command. */
  const path = `${placePath(tenant, workspace)}/cmd/org.listProjects`
  /** Shelved projects in list order: archived first, then deleted. */
  const shelved: unknown[] = []
  for (const item of await fetchAllPages(path, { includeArchived: true }))
    if ((item as { readonly archived?: unknown }).archived === true)
      shelved.push({ ...(item as object), shelf: ProjectShelf.archived })
  for (const item of await fetchAllPages(path, { deleted: true }))
    shelved.push({ ...(item as object), shelf: ProjectShelf.deleted })
  return shelved
}

/** Reads the relation map of the open project; undefined when the answer holds no map. */
export async function fetchProjectMap(params?: IPlaceParams): Promise<unknown> {
  const path = projectPath(params)
  if (path === undefined) return undefined
  /** Map answer: nodes, edges and what only the service needs. */
  const body = (await readJson(`${path}/map`)) as
    | { readonly nodes?: readonly unknown[]; readonly edges?: readonly unknown[] }
    | undefined
  if (body === undefined || !Array.isArray(body.nodes) || !Array.isArray(body.edges))
    return undefined
  return { nodes: body.nodes, edges: body.edges }
}

/** Reads the contract, file and relations of one map node. */
export async function fetchMapNode(
  params?: IPlaceParams & { readonly id?: string }
): Promise<unknown> {
  const path = projectPath(params)
  const id = params?.id ?? ''
  if (path === undefined || id === '') return undefined
  return readJson(`${path}/map/node?address=${encodeURIComponent(id)}`)
}

/** Reads the project's material index, every kind of unit it has. */
export async function fetchMaterialCenter(params?: IPlaceParams): Promise<unknown> {
  const path = projectPath(params)
  return path === undefined ? undefined : readJson(`${path}/material-center`)
}

/** Reads the project's integrations and the `package.json` they lead to. */
export async function fetchProjectIntegrations(params?: IPlaceParams): Promise<unknown> {
  const path = projectPath(params)
  return path === undefined ? undefined : readJson(`${path}/integrations`)
}

/** Reads the local development servers running for the project; null when there is no answer. */
export async function fetchDevSessions(params?: IPlaceParams): Promise<unknown> {
  const path = projectPath(params)
  if (path === undefined) return null
  try {
    return (await readJson(`${path}/dev-sessions`)) ?? null
  } catch {
    return null
  }
}

export default defineResource({
  operations: {
    projects: 'fetchProjects',
    shelvedProjects: 'fetchShelvedProjects',
    projectMap: 'fetchProjectMap'
  },
  io: {
    projects: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    shelvedProjects: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    projectMap: { input: 'catalog-scope-query', output: 'catalog-map-result' }
  },
  reads: ['projects', 'shelvedProjects', 'projectMap'],
  tags: {
    projects: ['service-data'],
    shelvedProjects: ['service-data'],
    projectMap: ['service-data']
  }
})
