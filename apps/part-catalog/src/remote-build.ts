/**
 * Draft module validation boundary for `apps/part-catalog`.
 *
 * Runtime remote module bundles (`@migaia/part-plugin-remote` / `partom remote build`) are retired
 * in favor of build-time codegen (`partom codegen`). Path-traversal checks remain enforced and
 * draft-module build attempts return a deterministic `remote.build` issue without spawning any
 * removed remote subcommand.
 */
import { join, resolve, sep } from 'node:path'
import { isModuleName, type IIssue, type IRemoteModuleRef } from '@migaia/part-contract'
import { CatalogRule } from './text.ts'

export {
  dropRequestDir,
  partomCommand,
  requestDir,
  runPartom,
  type IChildRun
} from './partom-runner.ts'

/** Outcome of validating/building one draft module. */
export type IDraftBuild = {
  readonly module?: IRemoteModuleRef
  readonly bytes?: Uint8Array
  readonly issues: readonly IIssue[]
}

/** Issue reported when a draft module cannot be built. */
function buildIssue(name: string, rule: string, basis: string): IIssue {
  return {
    address: '',
    facet: 'module',
    path: name,
    code: rule,
    rule,
    messageKey: rule,
    severity: 'error',
    basis
  }
}

/**
 * Validates draft module naming and containment, then reports that runtime remote module builds are
 * retired in favor of build-time `partom codegen`.
 */
export async function buildDraftModule(
  projectDir: string,
  name: string,
  _source: string,
  _signal?: AbortSignal
): Promise<IDraftBuild> {
  if (!isModuleName(name)) return { issues: [buildIssue(name, CatalogRule.moduleName, name)] }
  /** Containment check root. */
  const root = resolve(projectDir, '.partom-tmp', 'drafts', 'src')
  /** Candidate resolved path, verified to stay inside `root`. */
  const file = resolve(root, name)
  if (!file.startsWith(`${root}${sep}`)) {
    return { issues: [buildIssue(name, CatalogRule.moduleName, name)] }
  }
  return {
    issues: [
      buildIssue(
        join(name),
        CatalogRule.remoteBuild,
        'runtime remote module bundles are retired; use build-time partom codegen'
      )
    ]
  }
}
