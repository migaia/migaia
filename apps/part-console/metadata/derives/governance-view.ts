/** Reactive derivation for the scoped Material Center, structured per-kind editors, and Ship diff. */
import {
  ASSET_DOMAINS,
  defineDerive,
  listAssetKindsByDomain,
  resolveScopedAssets,
  type AssetDomain,
  type AssetScope
} from '@migaia/part-host'
import type { ITianshuSegmentOption } from '@migaia/part-plugin-shadcn'
import { govKindLabel, govScopeLabel } from '../helpers/gov-labels.ts'
import { collectGovernanceRecords } from '../helpers/gov-records.ts'
import { buildGovStructuredModel } from '../helpers/gov-structured.ts'
import { tConsole } from '../messages/console.ts'

/** Computes scoped Material Center rows, structured per-kind editor tables, and Ship diff/upgrade. */
export function computeGovernanceView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
  const locale = s.locale === 'en' ? 'en' : 'zh'
  const targetScope: AssetScope =
    String(s.activeProject ?? '') !== ''
      ? 'project'
      : String(s.activeWorkspace ?? '') !== ''
        ? 'workspace'
        : 'org'
  const rawDom = u.assetDomain
  const activeDomain: AssetDomain =
    rawDom === 'state-logic' || rawDom === 'ui-layout' || rawDom === 'contract-i18n'
      ? rawDom
      : 'theme-preset'
  const kindFilter = String(u.assetKindFilter ?? 'all')
  const query = String(u.assetSearch ?? '')
    .trim()
    .toLowerCase()

  const { orgRecords, workspaceRecords, projectRecords } = collectGovernanceRecords(c)
  const allResolved = resolveScopedAssets({
    targetScope,
    org: orgRecords,
    workspace: workspaceRecords,
    project: projectRecords
  })
  const domainKinds = listAssetKindsByDomain(activeDomain)
  const visibleAssets = allResolved
    .filter(
      (entry) =>
        entry.domain === activeDomain &&
        (kindFilter === 'all' || entry.kind === kindFilter) &&
        !entry.id.toLowerCase().includes('tianshu-') &&
        !entry.name.toLowerCase().includes('tianshu-')
    )
    .filter(
      (entry) =>
        query === '' ||
        entry.name.toLowerCase().includes(query) ||
        entry.id.toLowerCase().includes(query) ||
        entry.kind.toLowerCase().includes(query)
    )
    .map((entry) => {
      const inherited = entry.definedAt !== targetScope
      const scopeText = govScopeLabel(locale, entry.definedAt)
      const provenance = inherited
        ? `${tConsole(locale, 'gov.inheritedFrom')} · ${scopeText}`
        : entry.overriddenFrom !== undefined
          ? `${scopeText} · ${tConsole(locale, 'gov.overridesLabel')} ${govScopeLabel(locale, entry.overriddenFrom)}`
          : scopeText
      const rawVer =
        entry.upgradeAvailable !== undefined
          ? `${tConsole(locale, 'gov.lockedLabel')} ${entry.lockedVersion} → ${entry.upgradeAvailable}`
          : entry.version
      const lockInfo =
        locale === 'zh'
          ? rawVer.replace(/\s*\(prod\)/gi, '（生产）').replace(/\s*\(staging\)/gi, '（预发）').replace(/\s*\(dev\)/gi, '（开发）')
          : rawVer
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
        inherited,
        canEditOwn: !inherited,
        actionLabel: inherited
          ? tConsole(locale, 'gov.overrideBtn')
          : tConsole(locale, 'gov.editBtn'),
        summary: `${entry.name} · ${kindLabel} · ${provenance} · ${lockInfo}`
      }
    })

  const domainLabels: Readonly<Record<AssetDomain, string>> = {
    'theme-preset': tConsole(locale, 'gov.domainThemePreset'),
    'state-logic': tConsole(locale, 'gov.domainStateLogic'),
    'ui-layout': tConsole(locale, 'gov.domainUiLayout'),
    'contract-i18n': tConsole(locale, 'gov.domainContractI18n')
  }
  const detailTab = u.govDetailTab === 'source' ? 'source' : 'structured'
  const detailTabOptions: readonly ITianshuSegmentOption[] = [
    { id: 'structured', label: tConsole(locale, 'gov.tabStructured') },
    { id: 'source', label: tConsole(locale, 'gov.tabSource') }
  ]
  const structured = buildGovStructuredModel(
    String(u.govDraftKind ?? 'theme'),
    String(u.govActiveAssetName ?? u.govDraftName ?? ''),
    String(u.govActiveAssetMeta ?? u.govDraftVersion ?? '0.1.0'),
    String(u.govShipBump ?? 'patch'),
    String(u.govShipChannel ?? 'staging'),
    String(u.govShipChangelog ?? ''),
    locale
  )
  const rootMe = c.me as ({ readonly output?: Record<string, unknown> } & Record<string, unknown>) | undefined
  const tenants = (rootMe?.output?.tenants ?? rootMe?.tenants ?? []) as readonly Record<string, unknown>[]
  const tid = String(s.activeTenant ?? '')
  const mt = tenants.find((t) => t.id === tid)
  const canWrite = !(mt?.name === 'Demo' || tid === 'demo' || mt?.role === 'viewer' || mt?.role === 'member')
  const draftCode = String(u.govDraftSpec ?? '')

  return {
    ...structured,
    canWrite,
    targetScope,
    scopeBadgeLabel: govScopeLabel(locale, targetScope),
    activeDomain,
    detailTab,
    detailTabOptions,
    isStructuredTab: detailTab === 'structured',
    isSourceTab: detailTab === 'source',
    domainOptions: ASSET_DOMAINS.map((d) => ({ id: d, label: domainLabels[d] })),
    kindOptions: [{ id: 'all', label: tConsole(locale, 'common.all') }, ...domainKinds.map((k) => ({ id: k, label: govKindLabel(locale, k) }))],
    bumpOptions: [
      { id: 'patch', label: tConsole(locale, 'gov.bumpPatch') },
      { id: 'minor', label: tConsole(locale, 'gov.bumpMinor') },
      { id: 'major', label: tConsole(locale, 'gov.bumpMajor') }
    ],
    channelOptions: [{ id: 'dev', label: 'dev' }, { id: 'staging', label: 'staging' }, { id: 'prod', label: 'prod' }],
    draftExtractedPreview: draftCode.trim() === '' ? '' : JSON.stringify({ kind: String(u.govDraftKind ?? 'theme'), name: String(u.govDraftName ?? ''), version: String(u.govDraftVersion ?? '0.1.0') }, null, 2),
    resolvedAssets: visibleAssets,
    hasResolvedAssets: visibleAssets.length > 0,
    isEmptyResolvedAssets: visibleAssets.length === 0
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeGovernanceView'
})
