/**
 * Reactive derivation for the three-tier (`org -> workspace -> project`) 19-kind metadata asset
 * governance view, reusing `@migaia/part-host`'s canonical `resolveScopedAssets` engine.
 */
import {
  ASSET_DOMAINS,
  AssetKind,
  defineDerive,
  extractDefineMetadata,
  listAssetKindsByDomain,
  resolveScopedAssets,
  type AssetDomain,
  type AssetScope,
  type IScopedAssetRecord
} from '@migaia/part-host'
import type { ITianshuSegmentOption } from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

/** Converts an unknown list into typed record array. */
function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Validates an untrusted string into a canonical `AssetScope`. */
function toAssetScope(raw: unknown): AssetScope {
  if (raw === 'org' || raw === 'workspace' || raw === 'project') return raw
  return 'workspace'
}

/** Validates an untrusted string into a canonical `AssetDomain`. */
function toAssetDomain(raw: unknown): AssetDomain {
  if (
    raw === 'theme-preset' ||
    raw === 'state-logic' ||
    raw === 'ui-layout' ||
    raw === 'contract-i18n'
  ) {
    return raw
  }
  return 'theme-preset'
}

/** Maps a raw projectMap node kind into a governed `AssetKind` when applicable. */
function toGovernedKind(raw: unknown): AssetKind | undefined {
  if (typeof raw !== 'string') return undefined
  if (raw in AssetKind) return raw as AssetKind
  return undefined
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

  /** Org-level governed assets (presets, global theme/policy defaults, shared libraries). */
  const orgRecords: IScopedAssetRecord[] = [
    {
      id: 'tianshu-default',
      kind: 'theme',
      name: tConsole(locale, 'gov.builtin.theme'),
      version: '1.0.0',
      digest: 'sha256:org-theme-tianshu'
    },
    {
      id: 'org-security-overrides',
      kind: 'policy',
      name: tConsole(locale, 'gov.builtin.policy'),
      version: '1.0.0',
      digest: 'sha256:org-policy-sec'
    },
    {
      id: 'core-errors',
      kind: 'errors',
      name: tConsole(locale, 'gov.builtin.errors'),
      version: '1.0.0',
      digest: 'sha256:org-errors'
    },
    {
      id: 'core-messages',
      kind: 'messages',
      name: tConsole(locale, 'gov.builtin.messages'),
      version: '1.0.0',
      digest: 'sha256:org-messages'
    }
  ]

  for (const p of asRecords(c.presets)) {
    const id = typeof p.id === 'string' ? p.id : ''
    if (id === '') continue
    orgRecords.push({
      id,
      kind: 'preset',
      name: typeof p.name === 'string' && p.name !== '' ? p.name : id,
      version: typeof p.version === 'string' ? p.version : '1.0.0',
      digest: `sha256:preset-${id}`
    })
  }

  /** Workspace-level governed assets (materials, shared parts/layouts/contexts/stores). */
  const workspaceRecords: IScopedAssetRecord[] = [
    {
      id: 'workspace-shell',
      kind: 'layout',
      name: tConsole(locale, 'gov.builtin.layout'),
      version: '1.0.0',
      digest: 'sha256:ws-shell'
    },
    {
      id: 'workspace-context',
      kind: 'context',
      name: tConsole(locale, 'gov.builtin.context'),
      version: '1.0.0',
      digest: 'sha256:ws-ctx'
    },
    {
      id: 'shadcn-kit',
      kind: 'plugin',
      name: '@migaia/part-plugin-shadcn',
      version: '1.0.0',
      digest: 'sha256:ws-shadcn'
    }
  ]
  for (const m of asRecords(c.materials)) {
    const id = typeof m.id === 'string' ? m.id : ''
    if (id === '') continue
    workspaceRecords.push({
      id,
      kind: 'part',
      name: typeof m.name === 'string' && m.name !== '' ? m.name : id,
      version: typeof m.version === 'string' ? m.version : '0.1.0',
      digest: `sha256:mat-${id}`
    })
  }

  /** Project-level governed assets projected from `catalog.projectMap`. */
  const projectRecords: IScopedAssetRecord[] = []
  const rawMap = c.projectMap as
    | { readonly nodes?: readonly Record<string, unknown>[] }
    | null
    | undefined
  for (const node of Array.isArray(rawMap?.nodes) ? rawMap.nodes : []) {
    const kind = toGovernedKind(node.kind)
    const id = typeof node.id === 'string' ? node.id : ''
    if (kind === undefined || id === '') continue
    projectRecords.push({
      id,
      kind,
      name: typeof node.label === 'string' && node.label !== '' ? node.label : id,
      version: 'local',
      digest: `local:${kind}:${id}`,
      ...(typeof node.path === 'string' ? { path: node.path } : {})
    })
  }

  /** Merge persisted three-tier governance assets from `catalog.governance` (SQLite-backed `part-catalog`). */
  for (const raw of asRecords(c.governance)) {
    const kind = toGovernedKind(raw.kind)
    const id = typeof raw.id === 'string' ? raw.id : ''
    if (kind === undefined || id === '') continue
    const baseVer = typeof raw.version === 'string' ? raw.version : '0.1.0'
    const channel = typeof raw.channel === 'string' && raw.channel !== '' ? ` (${raw.channel})` : ''
    const rec: IScopedAssetRecord = {
      id,
      kind,
      name: typeof raw.name === 'string' && raw.name !== '' ? raw.name : id,
      version: `${baseVer}${channel}`,
      digest: typeof raw.digest === 'string' ? raw.digest : `gov:${kind}:${id}`
    }
    if (raw.scope === 'org') orgRecords.push(rec)
    else if (raw.scope === 'workspace') workspaceRecords.push(rec)
    else projectRecords.push(rec)
  }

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
      const scopeText = tConsole(locale, `gov.scopeShort.${entry.definedAt}`)
      const provenance =
        entry.overriddenFrom !== undefined
          ? `${scopeText} · ${tConsole(locale, 'gov.overridesLabel')} ${tConsole(locale, `gov.scopeShort.${entry.overriddenFrom}`)}`
          : scopeText
      const lockInfo =
        entry.upgradeAvailable !== undefined
          ? `${tConsole(locale, 'gov.lockedLabel')} ${entry.lockedVersion} → ${entry.upgradeAvailable}`
          : entry.version
      const kindLabel = tConsole(locale, `gov.kind.${entry.kind}`)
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
    ...domainKinds.map((k) => ({ id: k, label: tConsole(locale, `gov.kind.${k}`) }))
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
