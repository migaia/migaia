/**
 * Reactive derivation for the three-tier (`org -> workspace -> project`) 19-kind metadata asset
 * governance view, reusing `@migaia/part-host`'s canonical `resolveScopedAssets` engine.
 */
import {
  ASSET_DOMAINS,
  defineDerive,
  extractDefineMetadata,
  listAssetKindsByDomain,
  resolveScopedAssets,
  type AssetDomain,
  type AssetScope
} from '@migaia/part-host'
import type { ITianshuSegmentOption } from '@migaia/part-plugin-shadcn'
import { govKindLabel, govScopeLabel } from '../helpers/gov-labels.ts'
import { collectGovernanceRecords } from '../helpers/gov-records.ts'
import { tConsole } from '../messages/console.ts'

/** Validates an untrusted string into a canonical `AssetScope`. */
function toAssetScope(raw: unknown): AssetScope {
  return raw === 'org' || raw === 'workspace' || raw === 'project' ? raw : 'workspace'
}

/** Validates an untrusted string into a canonical `AssetDomain`. */
function toAssetDomain(raw: unknown): AssetDomain {
  if (
    raw === 'theme-preset' ||
    raw === 'state-logic' ||
    raw === 'ui-layout' ||
    raw === 'contract-i18n'
  )
    return raw
  return 'theme-preset'
}

/** Computes scope options, 4-domain tabs, active kind filters, and resolved asset rows. */
export function computeGovernanceView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
  const locale = s.locale === 'en' ? 'en' : 'zh'
  const targetScope = toAssetScope(u.assetScope)
  const activeDomain = toAssetDomain(u.assetDomain)
  const kindFilter = String(u.assetKindFilter ?? 'all')
  const query = String(u.assetSearch ?? '')
    .trim()
    .toLowerCase()

  const { orgRecords, workspaceRecords, projectRecords } = collectGovernanceRecords(c, locale)
  const allResolved = resolveScopedAssets({
    targetScope,
    org: orgRecords,
    workspace: workspaceRecords,
    project: projectRecords
  })
  const domainKinds = listAssetKindsByDomain(activeDomain)
  const visibleAssets = allResolved
    .filter((entry) => entry.domain === activeDomain)
    .filter((entry) => kindFilter === 'all' || entry.kind === kindFilter)
    .filter(
      (entry) =>
        query === '' ||
        entry.name.toLowerCase().includes(query) ||
        entry.id.toLowerCase().includes(query) ||
        entry.kind.toLowerCase().includes(query)
    )
    .map((entry) => {
      const scopeText = govScopeLabel(locale, entry.definedAt)
      const provenance =
        entry.overriddenFrom !== undefined
          ? `${scopeText} · ${tConsole(locale, 'gov.overridesLabel')} ${govScopeLabel(locale, entry.overriddenFrom)}`
          : scopeText
      const lockInfo =
        entry.upgradeAvailable !== undefined
          ? `${tConsole(locale, 'gov.lockedLabel')} ${entry.lockedVersion} → ${entry.upgradeAvailable}`
          : entry.version
      const kindLabel = govKindLabel(locale, entry.kind)
      return {
        key: entry.key,
        id: entry.id,
        kind: entry.kind,
        kindLabel,
        name: entry.name,
        provenance,
        versionText: lockInfo,
        definedAt: entry.definedAt,
        summary: `${entry.name} · ${kindLabel} · ${provenance} · ${lockInfo}`
      }
    })

  const scopeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'org', label: tConsole(locale, 'gov.scopeOrg') },
    { id: 'workspace', label: tConsole(locale, 'gov.scopeWorkspace') },
    { id: 'project', label: tConsole(locale, 'gov.scopeProject') }
  ]
  const domainLabels: Readonly<Record<AssetDomain, string>> = {
    'theme-preset': tConsole(locale, 'gov.domainThemePreset'),
    'state-logic': tConsole(locale, 'gov.domainStateLogic'),
    'ui-layout': tConsole(locale, 'gov.domainUiLayout'),
    'contract-i18n': tConsole(locale, 'gov.domainContractI18n')
  }
  const domainOptions: readonly ITianshuSegmentOption[] = ASSET_DOMAINS.map((d) => ({
    id: d,
    label: domainLabels[d]
  }))
  const kindOptions: readonly ITianshuSegmentOption[] = [
    { id: 'all', label: tConsole(locale, 'common.all') },
    ...domainKinds.map((k) => ({ id: k, label: govKindLabel(locale, k) }))
  ]
  const bumpOptions: readonly ITianshuSegmentOption[] = [
    { id: 'patch', label: tConsole(locale, 'gov.bumpPatch') },
    { id: 'minor', label: tConsole(locale, 'gov.bumpMinor') },
    { id: 'major', label: tConsole(locale, 'gov.bumpMajor') }
  ]
  const channelOptions: readonly ITianshuSegmentOption[] = [
    { id: 'dev', label: 'dev' },
    { id: 'staging', label: 'staging' },
    { id: 'prod', label: 'prod' }
  ]

  const draftCode = String(u.govDraftSpec ?? '')
  const draftExtracted = draftCode.trim() !== '' ? extractDefineMetadata(draftCode) : undefined
  const draftExtractedPreview =
    draftExtracted === undefined
      ? ''
      : draftExtracted.valid
        ? JSON.stringify(
            {
              defineCall: draftExtracted.defineCall,
              kind: draftExtracted.kind,
              exports: draftExtracted.exports,
              metadata: draftExtracted.metadata
            },
            null,
            2
          )
        : draftExtracted.error

  return {
    targetScope,
    activeDomain,
    scopeOptions,
    domainOptions,
    kindOptions,
    bumpOptions,
    channelOptions,
    draftExtractedPreview,
    resolvedAssets: visibleAssets,
    hasResolvedAssets: visibleAssets.length > 0,
    isEmptyResolvedAssets: visibleAssets.length === 0
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeGovernanceView'
})
