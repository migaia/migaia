import { defineResource } from '@migaia/part-host'

/** Sends a JSON command to the same-origin `/api` console relay (`CatalogRelay`). */
async function postCommand(path: string, body: unknown): Promise<unknown> {
  /** Same-origin response with HttpOnly `part_console_sid` cookie. */
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  })
  return res.json()
}

/** Fetches current signed-in user & visible tenants (`auth.me`). */
export function fetchMe(): Promise<unknown> {
  return postCommand('/api/cmd/auth.me', {})
}

/** Lists workspaces in the active tenant (`org.listWorkspaces`). */
export function fetchWorkspaces(params?: { readonly tenant?: string }): Promise<unknown> {
  return postCommand(
    `/api/t/${encodeURIComponent(params?.tenant ?? '')}/cmd/org.listWorkspaces`,
    {}
  )
}

/** Lists projects in the active workspace (`org.listProjects`). */
export function fetchProjects(params?: {
  readonly tenant?: string
  readonly workspace?: string
}): Promise<unknown> {
  return postCommand(
    `/api/t/${encodeURIComponent(params?.tenant ?? '')}/w/${encodeURIComponent(params?.workspace ?? '')}/cmd/org.listProjects`,
    {}
  )
}

/** Lists tenant members and pending invites (`org.members`). */
export function fetchMembers(params?: { readonly tenant?: string }): Promise<unknown> {
  return postCommand(`/api/t/${encodeURIComponent(params?.tenant ?? '')}/cmd/org.members`, {})
}

/** Lists versioned presets visible to the active tenant (`codegen-delivery` R11). */
export function fetchPresets(params?: { readonly tenant?: string }): Promise<unknown> {
  return postCommand(`/api/t/${encodeURIComponent(params?.tenant ?? '')}/cmd/preset.list`, {})
}

/** Lists materials & shared libraries grouped by scope (`material.list`, R12). */
export function fetchMaterials(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}): Promise<unknown> {
  return postCommand(
    `/api/t/${encodeURIComponent(params?.tenant ?? '')}/w/${encodeURIComponent(params?.workspace ?? '')}/cmd/material.list`,
    { project: params?.project }
  )
}

/** Lists isolated builds & environment delivery pointers (`delivery.listBuilds`, R5/R6). */
export function fetchBuilds(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}): Promise<unknown> {
  return postCommand(
    `/api/t/${encodeURIComponent(params?.tenant ?? '')}/w/${encodeURIComponent(params?.workspace ?? '')}/cmd/delivery.listBuilds`,
    { project: params?.project }
  )
}

/** Lists dev outbox emails (`dev.outbox`, CN31). */
export function fetchOutbox(): Promise<unknown> {
  return postCommand('/api/cmd/dev.outbox', {})
}

/** Lists tenant/project audit entries (`audit.list`). */
export function fetchAudit(params?: { readonly tenant?: string }): Promise<unknown> {
  return postCommand(`/api/t/${encodeURIComponent(params?.tenant ?? '')}/cmd/audit.list`, {})
}

/** Executes any catalog mutation command through `/api`. */
export function runCatalogMutation(args: {
  readonly path: string
  readonly payload: Readonly<Record<string, unknown>>
}): Promise<unknown> {
  return postCommand(args.path, args.payload)
}

export default defineResource({
  operations: {
    me: 'fetchMe',
    workspaces: 'fetchWorkspaces',
    projects: 'fetchProjects',
    members: 'fetchMembers',
    presets: 'fetchPresets',
    materials: 'fetchMaterials',
    builds: 'fetchBuilds',
    outbox: 'fetchOutbox',
    audit: 'fetchAudit',
    mutate: 'runCatalogMutation'
  },
  reads: [
    'me',
    'workspaces',
    'projects',
    'members',
    'presets',
    'materials',
    'builds',
    'outbox',
    'audit'
  ],
  queries: {
    overview: ['me', 'workspaces', 'projects'],
    governance: ['materials', 'builds']
  },
  invalidates: {
    mutate: [
      'me',
      'workspaces',
      'projects',
      'members',
      'presets',
      'materials',
      'builds',
      'outbox',
      'audit'
    ]
  },
  transport: 'fetch'
})
