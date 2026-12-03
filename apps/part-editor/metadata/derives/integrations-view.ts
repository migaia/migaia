/**
 * Integrations tab projection: projects project Integrations cards and the localized derived
 * dependency manifest summary.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { studioMessages } from '../messages/studio.ts'
import type { IState } from '../types.ts'
import type { IProjectIntegrationItem } from '../types-ext.ts'

/** View model for one `shadcn:tianshu-integration-card` item in the Data panel. */
export type IIntegrationCardView = {
  readonly id: string
  readonly name: string
  readonly category: string
  readonly version: string
  readonly statusLabel: string
  readonly statusTone: string
  readonly packages: readonly { readonly name: string; readonly version: string }[]
  readonly usedByLabel: string
  readonly enabled: boolean
  readonly toggleLabel: string
  readonly disabled: boolean
  readonly disabledReason: string
}

/** Formats the derived package manifest into a clean localized text summary (no raw JSON dump). */
function formatDerivedManifestSummary(
  manifest: Record<string, unknown> | null | undefined,
  catalog: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  if (!manifest) return catalog.derivedManifestEmpty
  const lines: string[] = []
  const pkgName = typeof manifest.name === 'string' ? manifest.name : ''
  const pkgVersion = typeof manifest.version === 'string' ? manifest.version : ''
  if (pkgName.length > 0) {
    lines.push(`${catalog.derivedPkgName}: ${pkgName}${pkgVersion ? ` (${pkgVersion})` : ''}`)
  }
  const enabled = Array.isArray(manifest.enabledIntegrations)
    ? manifest.enabledIntegrations.filter((v): v is string => typeof v === 'string')
    : []
  if (enabled.length > 0) {
    lines.push(`${catalog.derivedPkgIntegrations}: ${enabled.join(', ')}`)
  }
  const deps =
    manifest.dependencies && typeof manifest.dependencies === 'object'
      ? Object.entries(manifest.dependencies as Record<string, unknown>)
      : []
  if (deps.length > 0) {
    lines.push(`${catalog.derivedPkgDeps} (${deps.length}):`)
    for (const [dep, ver] of deps) {
      lines.push(`  • ${dep} ${typeof ver === 'string' ? ver : ''}`.trimEnd())
    }
  }
  return lines.length > 0 ? lines.join('\n') : catalog.derivedManifestEmpty
}

/** Projects project integration cards and derived dependency manifest text. */
export function computeIntegrationsView(stores: {
  readonly project: {
    readonly state: IState | undefined
    readonly integrations?: readonly IProjectIntegrationItem[]
    readonly derivedPackageJson?: Record<string, unknown> | null
    readonly integrationsError?: string
  }
  readonly ui?: { readonly locale?: 'en' | 'zh' }
}) {
  const locale = normalizeUiLocale(stores.ui?.locale)
  const catalog = studioMessages[locale]
  const rawIntegrations = stores.project.integrations ?? []
  const readOnly = stores.project.state?.readOnly === true

  const integrations: IIntegrationCardView[] = rawIntegrations.map((item) => {
    const statusLabel =
      item.status === 'blocked'
        ? catalog.integrationBlocked
        : item.status === 'deprecated'
          ? catalog.integrationDeprecated
          : catalog.integrationApproved
    const statusTone =
      item.status === 'blocked' ? 'danger' : item.status === 'deprecated' ? 'warn' : 'ok'
    return {
      id: item.id,
      name: item.name,
      category: item.category,
      version: item.lockedVersion ?? item.version,
      statusLabel,
      statusTone,
      packages: item.packages,
      usedByLabel: item.referrers.length > 0 ? item.referrers.join(', ') : '',
      enabled: item.enabled,
      toggleLabel: item.enabled ? catalog.integrationDisable : catalog.integrationEnable,
      disabled: readOnly || (!item.enabled && item.status === 'blocked'),
      disabledReason: readOnly
        ? catalog.readOnlyBadge
        : !item.enabled && item.status === 'blocked'
          ? catalog.integrationBlocked
          : ''
    }
  })

  return {
    integrations,
    hasIntegrations: integrations.length > 0,
    derivedPackageJsonText: formatDerivedManifestSummary(
      stores.project.derivedPackageJson,
      catalog
    ),
    integrationsError: stores.project.integrationsError ?? ''
  }
}

export default defineDerive({
  reads: [
    'project.state',
    'project.integrations',
    'project.derivedPackageJson',
    'project.integrationsError',
    'ui.locale'
  ],
  compute: 'computeIntegrationsView'
})
