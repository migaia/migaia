/** Workspace of the new-project wizard: the one whose page the wizard is opened on. */
import { defineHelper } from '@migaia/part-host'

/** Workspace id in a console path (`/t/:tenant/w/:workspace/…`), or empty. */
export function routeWorkspaceOf(path: unknown): string {
  /** Path segments. */
  const parts = String(path ?? '').split('/')
  return parts[1] === 't' && parts[3] === 'w' ? decodeURIComponent(parts[4] ?? '') : ''
}

/** Monorepo summary of a workspace as `org.listWorkspaces` reports it. */
export type IWorkspaceMonorepoSummary = { readonly scope: string; readonly packageManager: string }

/**
 * Monorepo summary of the workspace the wizard is opened in, from the catalog's workspace list;
 * undefined when that workspace is not a monorepo root (or not loaded yet).
 */
export function openWorkspaceMonorepo(
  catalog: Readonly<Record<string, unknown>>
): IWorkspaceMonorepoSummary | undefined {
  /** Open workspace id. */
  const id = routeWorkspaceOf(catalog.currentPath)
  if (id === '' || !Array.isArray(catalog.workspaces)) return undefined
  /** Listed workspace. */
  const found = (catalog.workspaces as readonly Record<string, unknown>[]).find((w) => w.id === id)
  /** Its monorepo summary. */
  const monorepo = found?.monorepo as Partial<IWorkspaceMonorepoSummary> | undefined
  return typeof monorepo?.scope === 'string'
    ? { scope: monorepo.scope, packageManager: String(monorepo.packageManager ?? '') }
    : undefined
}

export default defineHelper({})
