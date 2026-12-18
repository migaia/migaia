/**
 * Paths of the open scope: the workspace's inside a workspace, else the organization's. Presets and
 * materials pages and commands follow the scope the user is in.
 */
import { defineHelper } from '@migaia/part-host'

/** Command base path of the presets of `workspace` in `tenant`, or of the tenant when blank. */
export function presetScopePath(tenant: string, workspace: string | undefined): string {
  /** Tenant path. */
  const base = `/api/t/${encodeURIComponent(tenant)}`
  return workspace ? `${base}/w/${encodeURIComponent(workspace)}/cmd` : `${base}/cmd`
}

/**
 * Console path of `page` (such as `governance`) in the open scope: under the workspace when
 * `workspace` is set, else under the tenant.
 */
export function scopePagePath(tenant: string, workspace: string, page: string): string {
  /** Tenant path. */
  const base = `/t/${encodeURIComponent(tenant)}`
  return workspace === '' ? `${base}/${page}` : `${base}/w/${encodeURIComponent(workspace)}/${page}`
}

/**
 * Page that manages materials of `kind` in the open scope. Presets have a page of their own, where
 * they are created and edited; every other kind is on the materials page.
 */
export function kindPagePath(tenant: string, workspace: string, kind: string): string {
  return scopePagePath(tenant, workspace, kind === 'preset' ? 'presets' : 'governance')
}

export default defineHelper({})
