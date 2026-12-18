/** Reactive derivation for the scoped Material Center ledger and domain/kind filters. */
import {
  ASSET_DOMAINS,
  defineDerive,
  listAssetKindsByDomain,
  resolveScopedAssets,
  type AssetDomain,
  type AssetScope,
  normalizeUiLocale
} from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { govKindLabel, govScopeLabel } from '../helpers/gov-labels.ts'
import { canWriteTenant } from '../helpers/gov-permission.ts'
import { collectGovernanceRecords } from '../helpers/gov-records.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Environment token replacements localized inside Chinese version/lock labels. */
const ZH_ENV_SUFFIXES: readonly (readonly [string, IConsoleMessageKey])[] = [
  ['(prod)', 'builds.envProd'],
  ['(staging)', 'builds.envStaging'],
  ['(dev)', 'builds.envDev']
]

/** Localizes environment suffixes inside lock strings when rendering in `zh`. */
function localizeLockInfo(rawVer: string, locale: string): string {
  if (locale !== 'zh') return rawVer
  let lockInfo = rawVer
  for (const [tok, key] of ZH_ENV_SUFFIXES) {
    const idx = lockInfo.toLowerCase().indexOf(tok)
    if (idx !== -1) {
      lockInfo = `${lockInfo.slice(0, idx).trimEnd()}（${tConsole(locale, key)}）${lockInfo.slice(idx + tok.length)}`
    }
  }
  return lockInfo
}

/** Computes scoped Material Center asset rows, scope/domain/kind selectors, and write permissions. */
export function computeGovernanceView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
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
  const { orgRecords, workspaceRecords, projectRecords, governanceKeys } = collectGovernanceRecords(
    c,
    locale,
    {
      workspace: String(s.activeWorkspace ?? ''),
      project: String(s.activeProject ?? '')
    }
  )
  /** Whether the signed-in member may change materials of this tenant. */
  const canWrite = canWriteTenant(s, c)
  const allResolved = resolveScopedAssets({
    targetScope,
    org: orgRecords,
    workspace: workspaceRecords,
    project: projectRecords
  })
  /** Kinds managed here; presets have their own page. */
  const domainKinds = listAssetKindsByDomain(activeDomain).filter((k) => k !== 'preset')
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
      const lockInfo = localizeLockInfo(rawVer, locale)
      const kindLabel = govKindLabel(locale, entry.kind)
      return {
        key: entry.key,
        id: entry.id,
        kind: entry.kind,
        kindLabel,
        name: entry.name,
        nameVariant: entry.name === entry.id ? 'mono' : 'body',
        provenance,
        versionText: lockInfo,
        previewMeta: `${kindLabel} · ${provenance} · ${lockInfo}`,
        definedAt: entry.definedAt,
        inherited,
        canChangeOwn:
          canWrite &&
          !inherited &&
          governanceKeys.has(`${entry.definedAt}:${entry.kind}:${entry.id}`),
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
  return {
    canWrite,
    targetScope,
    activeDomain,
    domainOptions: ASSET_DOMAINS.map((d) => ({ id: d, label: domainLabels[d] })),
    kindOptions: [
      { id: 'all', label: tConsole(locale, 'common.all') },
      ...domainKinds.map((k) => ({ id: k, label: govKindLabel(locale, k) }))
    ],
    resolvedAssets: visibleAssets,
    hasResolvedAssets: visibleAssets.length > 0,
    isEmptyResolvedAssets: visibleAssets.length === 0
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeGovernanceView'
})
