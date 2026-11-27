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
import type { IProject } from './scan.ts'
import { hostErrorText } from './text.ts'

/** Approval status of a platform integration entry. */
export const IntegrationStatus = {
  approved: 'approved',
  deprecated: 'deprecated',
  blocked: 'blocked'
} as const

/** Value union of `IntegrationStatus`. */
export type IntegrationStatus = keyof typeof IntegrationStatus

/** One platform-level third-party integration entry. */
export type IIntegrationEntry = {
  readonly id: string
  readonly name: string
  readonly category:
    | 'core'
    | 'toolchain'
    | 'ui-kit'
    | 'icons'
    | 'charts'
    | 'gpu-3d'
    | 'motion'
    | 'router'
    | 'query'
    | 'form'
    | 'store'
    | 'schema'
  /** Exact pinned npm package versions (`{ [pkgName]: exactVersion }`). */
  readonly packages: Readonly<Record<string, string>>
  /** Whether packages belong in `devDependencies` instead of `dependencies`. */
  readonly devOnly?: boolean
  /** Adapter plugin id exposing this integration to metadata (`part-plugin-*` short name). */
  readonly adapterPlugin?: string
  readonly peerRequirements?: readonly string[]
  readonly license: string
  readonly status: IntegrationStatus
  /** Tenants allowed to enable this integration (`'*'` means all tenants). */
  readonly allowedTenants: readonly string[] | '*'
  readonly releaseNotes?: string
}

/** Derived `package.json` payload computed from enabled plugins and the platform registry. */
export type IDerivedPackageJson = {
  readonly name: string
  readonly private: true
  readonly type: 'module'
  readonly scripts: Readonly<Record<string, string>>
  readonly dependencies: Readonly<Record<string, string>>
  readonly devDependencies: Readonly<Record<string, string>>
  readonly enabledIntegrations: readonly string[]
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

/** Platform runtime packages always included in derived app `dependencies`. */
const PLATFORM_RUNTIME_DEPS: Readonly<Record<string, string>> = {
  '@migaia/part-runtime': 'workspace:*',
  '@migaia/part-host': 'workspace:*'
}

/** Canonical platform integration registry seeded with exact repository `pnpm-lock.yaml` versions. */
export const DEFAULT_PLATFORM_INTEGRATIONS: readonly IIntegrationEntry[] = [
  {
    id: 'react',
    name: 'React',
    category: 'core',
    packages: { react: '19.2.7', 'react-dom': '19.2.7' },
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*',
    releaseNotes: 'React 19.2.7 runtime.'
  },
  {
    id: 'vite',
    name: 'Vite',
    category: 'toolchain',
    packages: { vite: '8.3.8', typescript: '7.0.2' },
    devOnly: true,
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*',
    releaseNotes: 'Vite 8.3.8 + TypeScript 7.0.2 toolchain.'
  },
  {
    id: 'tailwindcss',
    name: 'Tailwind CSS',
    category: 'toolchain',
    packages: { tailwindcss: '4.3.5', '@tailwindcss/vite': '4.3.5' },
    devOnly: true,
    adapterPlugin: 'shadcn',
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*',
    releaseNotes: 'Tailwind CSS v4.3.5 with Vite plugin.'
  },
  {
    id: 'radix',
    name: 'Radix Primitives',
    category: 'ui-kit',
    packages: { '@radix-ui/react-dialog': '1.3.1', '@radix-ui/react-slot': '1.5.0' },
    adapterPlugin: 'shadcn',
    peerRequirements: ['react'],
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'lucide-react',
    name: 'Lucide Icons',
    category: 'icons',
    packages: { 'lucide-react': '1.74.0' },
    adapterPlugin: 'shadcn',
    peerRequirements: ['react'],
    license: 'ISC',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'cva',
    name: 'Class Variance Authority',
    category: 'ui-kit',
    packages: { 'class-variance-authority': '0.7.1' },
    adapterPlugin: 'shadcn',
    license: 'Apache-2.0',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'clsx',
    name: 'clsx',
    category: 'ui-kit',
    packages: { clsx: '2.1.1' },
    adapterPlugin: 'shadcn',
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'tailwind-merge',
    name: 'tailwind-merge',
    category: 'ui-kit',
    packages: { 'tailwind-merge': '3.7.1' },
    adapterPlugin: 'shadcn',
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'tw-animate-css',
    name: 'tw-animate-css',
    category: 'ui-kit',
    packages: { 'tw-animate-css': '1.4.0' },
    adapterPlugin: 'shadcn',
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'echarts',
    name: 'Apache ECharts',
    category: 'charts',
    packages: { echarts: '6.1.0' },
    adapterPlugin: 'chart-echarts',
    license: 'Apache-2.0',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'recharts',
    name: 'Recharts',
    category: 'charts',
    packages: { recharts: '3.11.0' },
    adapterPlugin: 'chart-recharts',
    peerRequirements: ['react'],
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'vega',
    name: 'Vega & Vega-Lite',
    category: 'charts',
    packages: { vega: '6.4.0', 'vega-lite': '6.5.0', 'vega-embed': '7.4.0' },
    adapterPlugin: 'chart-vega',
    license: 'BSD-3-Clause',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'lightweight-charts',
    name: 'TradingView Lightweight Charts',
    category: 'charts',
    packages: { 'lightweight-charts': '5.3.0' },
    adapterPlugin: 'chart-lightweight',
    license: 'Apache-2.0',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'three',
    name: 'Three.js',
    category: 'gpu-3d',
    packages: { three: '0.187.0' },
    adapterPlugin: 'graphics',
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'gsap',
    name: 'GSAP Motion',
    category: 'motion',
    packages: { gsap: '3.13.0' },
    adapterPlugin: 'motion',
    license: 'Standard-No-Charge',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'react-router',
    name: 'React Router',
    category: 'router',
    packages: { 'react-router': '8.5.2' },
    adapterPlugin: 'router',
    peerRequirements: ['react'],
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'tanstack-router',
    name: 'TanStack Router',
    category: 'router',
    packages: { '@tanstack/react-router': '1.170.46' },
    adapterPlugin: 'router-tanstack',
    peerRequirements: ['react'],
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'tanstack-query',
    name: 'TanStack Query',
    category: 'query',
    packages: { '@tanstack/react-query': '5.108.2' },
    adapterPlugin: 'query-tanstack',
    peerRequirements: ['react'],
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'ahooks',
    name: 'ahooks',
    category: 'query',
    packages: { ahooks: '3.11.0' },
    adapterPlugin: 'query-ahooks',
    peerRequirements: ['react'],
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'react-hook-form',
    name: 'React Hook Form',
    category: 'form',
    packages: { 'react-hook-form': '7.92.0' },
    adapterPlugin: 'form-rhf',
    peerRequirements: ['react'],
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'valibot',
    name: 'Valibot',
    category: 'schema',
    packages: { valibot: '1.5.0' },
    adapterPlugin: 'form-rhf',
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'jotai',
    name: 'Jotai',
    category: 'store',
    packages: { jotai: '3.0.2' },
    adapterPlugin: 'store-jotai',
    peerRequirements: ['react'],
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  },
  {
    id: 'zustand',
    name: 'Zustand',
    category: 'store',
    packages: { zustand: '5.0.15' },
    adapterPlugin: 'store-zustand',
    license: 'MIT',
    status: IntegrationStatus.approved,
    allowedTenants: '*'
  }
]

/** Builds O(1) lookup maps over a registry array. */
function indexRegistry(registry: readonly IIntegrationEntry[]): {
  readonly byId: ReadonlyMap<string, IIntegrationEntry>
  readonly byPlugin: ReadonlyMap<string, readonly IIntegrationEntry[]>
} {
  const byId = new Map<string, IIntegrationEntry>()
  const byPluginMut = new Map<string, IIntegrationEntry[]>()
  for (const entry of registry) {
    byId.set(entry.id, entry)
    if (entry.adapterPlugin !== undefined) {
      let list = byPluginMut.get(entry.adapterPlugin)
      if (list === undefined) {
        list = []
        byPluginMut.set(entry.adapterPlugin, list)
      }
      list.push(entry)
    }
  }
  return { byId, byPlugin: byPluginMut }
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

/** Resolves the enabled integration ids for a set of plugin names and optional plugin roots. */
function resolveEnabledIntegrationIds(
  plugins: readonly string[],
  pluginRoots: readonly string[],
  registry: readonly IIntegrationEntry[]
): readonly string[] {
  const { byId, byPlugin } = indexRegistry(registry)
  const enabled = new Set<string>(['react', 'vite', 'tailwindcss'])

  for (const pluginName of plugins) {
    const entries = byPlugin.get(pluginName) ?? []
    for (const entry of entries) enabled.add(entry.id)
    if (byId.has(pluginName)) enabled.add(pluginName)
  }
  for (const root of pluginRoots) {
    for (const reqId of readPluginRequires(root)) {
      if (byId.has(reqId)) enabled.add(reqId)
    }
  }
  // Expand peerRequirements transitively in bounded passes.
  for (const id of enabled) {
    const entry = byId.get(id)
    for (const peer of entry?.peerRequirements ?? []) {
      if (byId.has(peer)) enabled.add(peer)
    }
  }
  return [...enabled]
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
  const { byId } = indexRegistry(registry)
  const enabledIds = resolveEnabledIntegrationIds(plugins, pluginRoots, registry)
  const dependencies: Record<string, string> = { ...PLATFORM_RUNTIME_DEPS }
  const devDependencies: Record<string, string> = {}

  for (const id of enabledIds) {
    const entry = byId.get(id)
    if (entry === undefined) continue
    const target = entry.devOnly === true ? devDependencies : dependencies
    for (const [pkg, ver] of Object.entries(entry.packages)) {
      target[pkg] = ver
    }
  }

  return {
    name: projectName,
    private: true,
    type: 'module',
    scripts: {
      dev: 'vite',
      build: 'vite build',
      typecheck: 'tsc --noEmit'
    },
    dependencies,
    devDependencies,
    enabledIntegrations: enabledIds
  }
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
 * Extracts the bare npm package name from an import specifier (returns undefined for
 * relative/node).
 */
function barePackageName(specifier: string): string | undefined {
  if (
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
      const pkg = barePackageName(spec)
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
      const pkg = barePackageName(spec)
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
