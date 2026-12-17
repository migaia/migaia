/**
 * Platform-level & project-level Integration Registry and derived `package.json` dependency closure
 * (`@migaia/part-host`).
 *
 * Single source of truth for exact third-party package versions (matching the repository lockfile),
 * project dependency derivation from enabled plugins' `plugin.json` `requires`, integration usage
 * referrer lookup (blocking disable while referenced), upgrade offers with `package.json` diff, and
 * the four registered integration checks (`UNDECLARED_DEPENDENCY`, `UNUSED_INTEGRATION`,
 * `INTEGRATION_NOT_APPROVED`, `INTEGRATION_VERSION_DRIFT`).
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { IFinding } from './check.ts'
import { HostErrorCode } from './error-code.ts'
import { buildGraph } from './graph.ts'
import {
  DEFAULT_PLATFORM_INTEGRATIONS,
  deriveRegistryPackageJson,
  indexRegistry,
  IntegrationStatus,
  type IDerivedPackageJson,
  type IIntegrationEntry
} from './integrations-registry.ts'
import { resolveProjectAlias, type IProjectAliases } from './project-aliases.ts'
import type { IProject } from './scan.ts'
import { hostErrorText } from './text.ts'

export {
  DEFAULT_PLATFORM_INTEGRATIONS,
  IntegrationStatus,
  type IDerivedPackageJson,
  type IIntegrationEntry
}

/** Upgrade offer produced when a platform integration version changes. */
export type IIntegrationUpgradeOffer = {
  readonly integrationId: string
  readonly fromPackages: Readonly<Record<string, string>>
  readonly toPackages: Readonly<Record<string, string>>
  readonly beforePackageJson: IDerivedPackageJson
  readonly afterPackageJson: IDerivedPackageJson
  readonly diffLines: readonly string[]
}

/** Options for `deriveProjectPackageJson` and `checkProjectIntegrations`. */
export type IIntegrationCheckOptions = {
  readonly registry?: readonly IIntegrationEntry[]
  readonly tenantId?: string
  /** Optional locked integration versions (`{ [integrationId]: version }`) for drift detection. */
  readonly lockedVersions?: Readonly<Record<string, string>>
  /** Project package name override for `deriveProjectPackageJson`. */
  readonly projectName?: string
}

/** Reads `requires` integration ids declared in a plugin's `plugin.json` (when present). */
function readPluginRequires(pluginRoot: string): readonly string[] {
  const manifestPath = join(pluginRoot, 'plugin.json')
  if (!existsSync(manifestPath)) return []
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      readonly requires?: Readonly<Record<string, string>>
    }
    const ids: string[] = []
    for (const val of Object.values(parsed.requires ?? {})) {
      if (typeof val === 'string' && val.startsWith('integration:')) {
        ids.push(val.slice('integration:'.length))
      }
    }
    return ids
  } catch {
    return []
  }
}

/**
 * Derives an app's `package.json` solely from `plugins` and the platform integration registry
 * (exact pinned versions, zero hardcoded caret ranges).
 */
export function derivePresetPackageJson(
  projectName: string,
  plugins: readonly string[],
  registry: readonly IIntegrationEntry[] = DEFAULT_PLATFORM_INTEGRATIONS,
  pluginRoots: readonly string[] = []
): IDerivedPackageJson {
  /** Extra integration ids required by plugin `plugin.json` manifests. */
  const extraIds: string[] = []
  for (const root of pluginRoots) {
    for (const reqId of readPluginRequires(root)) extraIds.push(reqId)
  }
  return deriveRegistryPackageJson(projectName, plugins, registry, extraIds)
}

/** Derives a scanned project's `package.json` from its enabled plugins and the platform registry. */
export function deriveProjectPackageJson(
  project: IProject,
  options?: IIntegrationCheckOptions
): IDerivedPackageJson {
  const registry = options?.registry ?? DEFAULT_PLATFORM_INTEGRATIONS
  const plugins = project.config.plugins ?? []
  const name = options?.projectName ?? project.info.project ?? 'tianshu-app'
  return derivePresetPackageJson(name, plugins, registry, project.pluginRoots)
}

/**
 * Extracts the bare npm package name from an import specifier (returns undefined for relative/node
 * specifiers and for specifiers a project tsconfig alias maps to a file).
 */
function barePackageName(
  specifier: string,
  aliases: IProjectAliases | undefined
): string | undefined {
  if (
    resolveProjectAlias(aliases, specifier) !== undefined ||
    specifier.startsWith('.') ||
    specifier.startsWith('/') ||
    specifier.startsWith('@/') ||
    specifier.startsWith('node:') ||
    specifier.startsWith('virtual:')
  )
    return undefined
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/')
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier
  }
  return specifier.split('/')[0]
}

/** Returns all node/unit canonical addresses in `project` referencing `integrationId`'s plugin. */
export function findIntegrationReferrers(
  project: IProject,
  integrationId: string,
  registry: readonly IIntegrationEntry[] = DEFAULT_PLATFORM_INTEGRATIONS
): readonly string[] {
  const { byId } = indexRegistry(registry)
  const entry = byId.get(integrationId)
  if (entry === undefined) return []
  const pluginName = entry.adapterPlugin
  const pkgSet = new Set(Object.keys(entry.packages))
  const referrers = new Set<string>()
  const graph = buildGraph(project)

  if (pluginName !== undefined) {
    const pluginUnitKeys = new Set<string>()
    for (const node of graph.nodes) {
      if (node.source === pluginName || node.id.startsWith(`${pluginName}:`)) {
        pluginUnitKeys.add(node.key)
      }
    }
    for (const edge of graph.edges) {
      if (pluginUnitKeys.has(edge.to)) referrers.add(edge.from)
    }
  }
  for (const unit of project.units.values()) {
    if (unit.origin !== 'project') continue
    for (const spec of unit.runtimeImports) {
      const pkg = barePackageName(spec, project.aliases)
      if (pkg !== undefined && pkgSet.has(pkg)) {
        referrers.add(`${unit.kind}:${unit.id}`)
      }
    }
  }
  return [...referrers]
}

/**
 * Computes a `package.json` upgrade offer when `integrationId` changes to `nextPackages` on the
 * platform registry.
 */
export function computeIntegrationUpgradeOffer(
  project: IProject,
  integrationId: string,
  nextPackages: Readonly<Record<string, string>>,
  registry: readonly IIntegrationEntry[] = DEFAULT_PLATFORM_INTEGRATIONS
): IIntegrationUpgradeOffer | undefined {
  const current = registry.find((r) => r.id === integrationId)
  if (current === undefined) return undefined
  const beforePackageJson = deriveProjectPackageJson(project, { registry })
  if (!beforePackageJson.enabledIntegrations.includes(integrationId)) return undefined
  const nextRegistry = registry.map((r) =>
    r.id === integrationId ? { ...r, packages: nextPackages } : r
  )
  const afterPackageJson = deriveProjectPackageJson(project, { registry: nextRegistry })
  const diffLines: string[] = []
  for (const [pkg, oldVer] of Object.entries(current.packages)) {
    const newVer = nextPackages[pkg]
    if (newVer !== oldVer) {
      diffLines.push(`- "${pkg}": "${oldVer}"`)
      if (newVer !== undefined) diffLines.push(`+ "${pkg}": "${newVer}"`)
    }
  }
  return {
    integrationId,
    fromPackages: current.packages,
    toPackages: nextPackages,
    beforePackageJson,
    afterPackageJson,
    diffLines
  }
}

/**
 * Runs the four integration checks on `project`:
 *
 * - `UNDECLARED_DEPENDENCY` (`error`)
 * - `UNUSED_INTEGRATION` (`warning`)
 * - `INTEGRATION_NOT_APPROVED` (`error`)
 * - `INTEGRATION_VERSION_DRIFT` (`warning`)
 */
export function checkProjectIntegrations(
  project: IProject,
  options?: IIntegrationCheckOptions
): IFinding[] {
  const registry = options?.registry ?? DEFAULT_PLATFORM_INTEGRATIONS
  const { byId } = indexRegistry(registry)
  const derived = deriveProjectPackageJson(project, { registry })
  const allowedPkgs = new Set<string>([
    ...Object.keys(derived.dependencies),
    ...Object.keys(derived.devDependencies)
  ])
  const findings: IFinding[] = []

  // 1. UNDECLARED_DEPENDENCY: project unit imports a bare package not in derived closure.
  for (const unit of project.units.values()) {
    if (unit.origin !== 'project') continue
    for (const spec of unit.runtimeImports) {
      const pkg = barePackageName(spec, project.aliases)
      if (pkg === undefined || pkg.startsWith('@migaia/')) continue
      if (!allowedPkgs.has(pkg)) {
        findings.push({
          level: 'error',
          path: unit.path,
          code: HostErrorCode.UNDECLARED_DEPENDENCY,
          address: `${unit.kind}:${unit.id}`,
          message: `[${HostErrorCode.UNDECLARED_DEPENDENCY}] ${hostErrorText.undeclaredDependency(unit.path, pkg)}`
        })
      }
    }
  }

  // 2. INTEGRATION_NOT_APPROVED & 3. INTEGRATION_VERSION_DRIFT & 4. UNUSED_INTEGRATION.
  for (const id of derived.enabledIntegrations) {
    const entry = byId.get(id)
    if (entry === undefined) continue
    if (entry.status === IntegrationStatus.blocked) {
      findings.push({
        level: 'error',
        path: 'part.config.ts',
        code: HostErrorCode.INTEGRATION_NOT_APPROVED,
        message: `[${HostErrorCode.INTEGRATION_NOT_APPROVED}] ${hostErrorText.integrationNotApproved(id, 'status is blocked')}`
      })
    } else if (
      entry.allowedTenants !== '*' &&
      options?.tenantId !== undefined &&
      !entry.allowedTenants.includes(options.tenantId)
    ) {
      findings.push({
        level: 'error',
        path: 'part.config.ts',
        code: HostErrorCode.INTEGRATION_NOT_APPROVED,
        message: `[${HostErrorCode.INTEGRATION_NOT_APPROVED}] ${hostErrorText.integrationNotApproved(id, `tenant "${options.tenantId}" is not allowed`)}`
      })
    }

    const lockedVer = options?.lockedVersions?.[id]
    const primaryRegistryVer = Object.values(entry.packages)[0]
    if (
      lockedVer !== undefined &&
      primaryRegistryVer !== undefined &&
      lockedVer !== primaryRegistryVer
    ) {
      findings.push({
        level: 'warning',
        path: 'part.libs.lock.json',
        code: HostErrorCode.INTEGRATION_VERSION_DRIFT,
        message: `[${HostErrorCode.INTEGRATION_VERSION_DRIFT}] ${hostErrorText.integrationVersionDrift(id, lockedVer, primaryRegistryVer)}`
      })
    }

    if (
      entry.adapterPlugin !== undefined &&
      (project.config.plugins ?? []).includes(entry.adapterPlugin) &&
      entry.category !== 'core' &&
      entry.category !== 'toolchain'
    ) {
      const refs = findIntegrationReferrers(project, id, registry)
      if (refs.length === 0) {
        findings.push({
          level: 'warning',
          path: 'part.config.ts',
          code: HostErrorCode.UNUSED_INTEGRATION,
          message: `[${HostErrorCode.UNUSED_INTEGRATION}] ${hostErrorText.unusedIntegration(id, entry.adapterPlugin)}`
        })
      }
    }
  }

  return findings
}
