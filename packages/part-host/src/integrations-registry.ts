/**
 * Browser-safe Platform Integration Registry data and pure `package.json` dependency derivation
 * (`@migaia/part-host`). Contains zero Node-only or native parser imports so browser bundles
 * (`src/define.ts`, Vite) can derive exact pinned `package.json` manifests cleanly.
 */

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

/**
 * Platform runtime packages always included in derived app `dependencies` (real workspace
 * versions).
 */
export const PLATFORM_RUNTIME_DEPS: Readonly<Record<string, string>> = {
  '@migaia/part-runtime': '0.0.1',
  '@migaia/part-host': '0.0.1'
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
export function indexRegistry(registry: readonly IIntegrationEntry[]): {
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

/**
 * Pure browser-safe derivation of an app's `package.json` from `plugins`, optional extra required
 * integration ids, and the platform integration registry (exact pinned versions).
 */
export function deriveRegistryPackageJson(
  projectName: string,
  plugins: readonly string[],
  registry: readonly IIntegrationEntry[] = DEFAULT_PLATFORM_INTEGRATIONS,
  extraIntegrationIds: readonly string[] = []
): IDerivedPackageJson {
  const { byId, byPlugin } = indexRegistry(registry)
  const enabled = new Set<string>(['react', 'vite', 'tailwindcss'])

  for (const pluginName of plugins) {
    const entries = byPlugin.get(pluginName) ?? []
    for (const entry of entries) enabled.add(entry.id)
    if (byId.has(pluginName)) enabled.add(pluginName)
  }
  for (const reqId of extraIntegrationIds) {
    if (byId.has(reqId)) enabled.add(reqId)
  }
  for (const id of enabled) {
    const entry = byId.get(id)
    for (const peer of entry?.peerRequirements ?? []) {
      if (byId.has(peer)) enabled.add(peer)
    }
  }

  const enabledIds = [...enabled]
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
