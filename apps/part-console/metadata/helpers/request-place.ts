/**
 * Where a request goes: the organization, workspace and project a caller names, else those of the
 * open page, and the service path of that place.
 */
import { defineHelper } from '@migaia/part-host'
import { readLastTenant } from './nav.ts'

/** Organization, workspace and project of a request; an absent one falls back to the open page. */
export type IPlaceParams = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}

/** Extracts `/t/:tenant/w/:workspace/p/:project` coordinates from `window.location.pathname`. */
export function routeCoords(): IPlaceParams {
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

/** The place a request names, with the open page for what it leaves out; empty text for none. */
export function placeOf(params: IPlaceParams | undefined): Required<IPlaceParams> {
  /** Place of the open page. */
  const open = routeCoords()
  return {
    tenant: params?.tenant || open.tenant || '',
    workspace: params?.workspace || open.workspace || '',
    project: params?.project || open.project || ''
  }
}

/** Service path of an organization, workspace or project. */
export function placePath(tenant: string, workspace?: string, project?: string): string {
  /** Path of the organization. */
  let path = `/api/t/${encodeURIComponent(tenant)}`
  if (workspace !== undefined) path += `/w/${encodeURIComponent(workspace)}`
  if (project !== undefined) path += `/p/${encodeURIComponent(project)}`
  return path
}

/** Service path of the project a request names; undefined when no project is open or named. */
export function projectPath(params: IPlaceParams | undefined): string | undefined {
  const { tenant, workspace, project } = placeOf(params)
  return tenant === '' || workspace === '' || project === ''
    ? undefined
    : placePath(tenant, workspace, project)
}

export default defineHelper({})
