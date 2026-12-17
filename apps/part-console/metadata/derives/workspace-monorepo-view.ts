/**
 * Monorepo facts of the open workspace for its home page: the scope and package manager every
 * package shares, and the root files the service renders from the workspace settings.
 */
import { defineDerive } from '@migaia/part-host'
import { openWorkspaceMonorepo } from '../helpers/wizard-workspace.ts'

/** Root file as the monorepo route lists it. */
type IRootFile = { readonly path?: unknown }

/** Computes the badge text and the root file rows of the open workspace. */
export function computeWorkspaceMonorepoView(stores: {
  readonly catalog: Record<string, unknown>
}) {
  /** Monorepo summary of the open workspace, when it is a monorepo root. */
  const monorepo = openWorkspaceMonorepo(stores.catalog)
  /** Listed root files. */
  const files = Array.isArray(stores.catalog.monorepoFiles)
    ? (stores.catalog.monorepoFiles as readonly IRootFile[])
    : []
  return {
    isMonorepo: monorepo !== undefined,
    badgeText:
      monorepo === undefined
        ? ''
        : [`@${monorepo.scope}`, monorepo.packageManager].filter((part) => part !== '').join(' · '),
    files: monorepo === undefined ? [] : files.map((file) => ({ path: String(file.path ?? '') }))
  }
}

export default defineDerive({
  reads: ['catalog'],
  compute: 'computeWorkspaceMonorepoView'
})
