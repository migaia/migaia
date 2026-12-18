/**
 * Three-tier (`org -> workspace -> project`) metadata asset taxonomy and O(n) scoped inheritance
 * resolver (`@migaia/part-host`). Shared by console views, catalog queries, and CLI sync.
 */

/** Governance scope layer for a metadata asset. */
export const AssetScope = {
  platform: 'platform',
  org: 'org',
  workspace: 'workspace',
  project: 'project'
} as const
export type AssetScope = keyof typeof AssetScope

/** Four semantic navigation domains grouping all 21 Tianshu metadata asset kinds. */
export const AssetDomain = {
  'theme-preset': 'theme-preset',
  'state-logic': 'state-logic',
  'ui-layout': 'ui-layout',
  'contract-i18n': 'contract-i18n'
} as const
export type AssetDomain = keyof typeof AssetDomain

/** Ordered tuple of the 4 semantic navigation domains. */
export const ASSET_DOMAINS: readonly AssetDomain[] = [
  'theme-preset',
  'state-logic',
  'ui-layout',
  'contract-i18n'
]

/** All 21 governed metadata asset kinds across Org, Workspace, and Project layers. */
export const AssetKind = {
  preset: 'preset',
  theme: 'theme',
  style: 'style',
  rules: 'rules',
  asset: 'asset',
  model: 'model',
  store: 'store',
  derive: 'derive',
  context: 'context',
  resource: 'resource',
  effect: 'effect',
  hook: 'hook',
  helper: 'helper',
  part: 'part',
  layout: 'layout',
  fragment: 'fragment',
  page: 'page',
  errors: 'errors',
  messages: 'messages',
  plugin: 'plugin',
  policy: 'policy'
} as const
export type AssetKind = keyof typeof AssetKind

/** Canonical mapping from each of the 21 asset kinds to its owning semantic navigation domain. */
export const ASSET_KIND_DOMAIN: Readonly<Record<AssetKind, AssetDomain>> = {
  preset: 'theme-preset',
  theme: 'theme-preset',
  style: 'theme-preset',
  rules: 'state-logic',
  asset: 'theme-preset',
  model: 'state-logic',
  store: 'state-logic',
  derive: 'state-logic',
  context: 'state-logic',
  resource: 'state-logic',
  effect: 'state-logic',
  hook: 'state-logic',
  helper: 'state-logic',
  part: 'ui-layout',
  layout: 'ui-layout',
  fragment: 'ui-layout',
  page: 'ui-layout',
  errors: 'contract-i18n',
  messages: 'contract-i18n',
  plugin: 'contract-i18n',
  policy: 'contract-i18n'
}

/** Precomputed immutable lookup of asset kinds grouped by semantic domain. */
const DOMAIN_KINDS_MAP: Readonly<Record<AssetDomain, readonly AssetKind[]>> = {
  'theme-preset': ['preset', 'theme', 'style', 'asset'],
  'state-logic': [
    'model',
    'store',
    'derive',
    'context',
    'resource',
    'effect',
    'hook',
    'helper',
    'rules'
  ],
  'ui-layout': ['part', 'layout', 'fragment', 'page'],
  'contract-i18n': ['errors', 'messages', 'plugin', 'policy']
}

/** Returns the ordered list of asset kinds belonging to `domain`. */
export function listAssetKindsByDomain(domain: AssetDomain): readonly AssetKind[] {
  return DOMAIN_KINDS_MAP[domain]
}

/** One raw asset record declared at a single governance scope layer. */
export type IScopedAssetRecord = {
  readonly id: string
  readonly kind: AssetKind
  readonly name: string
  readonly version: string
  readonly digest: string
  readonly description?: string
  readonly path?: string
}

/** Downstream version lock pinned by a consuming scope (keyed by `${kind}:${id}`). */
export type IAssetVersionLock = {
  readonly version: string
  readonly digest: string
}

/** Effective asset entry resolved for a target scope with inheritance and lock metadata. */
export type IResolvedAssetEntry = {
  readonly key: string
  readonly id: string
  readonly kind: AssetKind
  readonly domain: AssetDomain
  readonly name: string
  readonly description?: string
  readonly path?: string
  readonly definedAt: AssetScope
  readonly effectiveScope: AssetScope
  readonly overriddenFrom?: AssetScope
  readonly version: string
  readonly digest: string
  readonly lockedVersion?: string
  readonly upgradeAvailable?: string
}

/** Input payload for `resolveScopedAssets`. */
export type IResolveScopedAssetsInput = {
  readonly targetScope: AssetScope
  readonly platform?: readonly IScopedAssetRecord[]
  readonly org?: readonly IScopedAssetRecord[]
  readonly workspace?: readonly IScopedAssetRecord[]
  readonly project?: readonly IScopedAssetRecord[]
  readonly locks?: Readonly<Record<string, IAssetVersionLock>>
}

/** Applies one scope layer into the O(n) resolution map, recording override provenance. */
function applyScopeLayer(
  map: Map<string, IResolvedAssetEntry>,
  records: readonly IScopedAssetRecord[] | undefined,
  layer: AssetScope,
  effectiveScope: AssetScope
): void {
  if (records === undefined) return
  for (const rec of records) {
    /** Composite unique asset key across kind and id. */
    const key = `${rec.kind}:${rec.id}`
    /** Existing upstream entry if this record overrides a higher scope. */
    const prev = map.get(key)
    map.set(key, {
      key,
      id: rec.id,
      kind: rec.kind,
      domain: ASSET_KIND_DOMAIN[rec.kind],
      name: rec.name,
      ...(rec.description !== undefined ? { description: rec.description } : {}),
      ...(rec.path !== undefined ? { path: rec.path } : {}),
      definedAt: layer,
      effectiveScope,
      ...(prev !== undefined ? { overriddenFrom: prev.definedAt } : {}),
      version: rec.version,
      digest: rec.digest
    })
  }
}

/**
 * Resolves effective metadata assets for `targetScope` using single-pass O(n) inheritance
 * (`platform -> org -> workspace -> project`) and attaches downstream version-lock / upgrade
 * status.
 */
export function resolveScopedAssets(
  input: IResolveScopedAssetsInput
): readonly IResolvedAssetEntry[] {
  /** Insertion-ordered map preserving deterministic output in O(n) total work. */
  const merged = new Map<string, IResolvedAssetEntry>()
  applyScopeLayer(merged, input.platform, 'platform', input.targetScope)
  if (input.targetScope !== 'platform') {
    applyScopeLayer(merged, input.org, 'org', input.targetScope)
  }
  if (input.targetScope === 'workspace' || input.targetScope === 'project') {
    applyScopeLayer(merged, input.workspace, 'workspace', input.targetScope)
  }
  if (input.targetScope === 'project') {
    applyScopeLayer(merged, input.project, 'project', input.targetScope)
  }

  /** Lock lookup map when provided by the consuming scope. */
  const locks = input.locks
  if (locks === undefined) return [...merged.values()]

  /** Final entries enriched with version-lock and upstream upgrade metadata. */
  const result: IResolvedAssetEntry[] = []
  for (const entry of merged.values()) {
    const lock = locks[entry.key]
    if (lock === undefined) {
      result.push(entry)
      continue
    }
    const hasUpgrade = lock.version !== entry.version || lock.digest !== entry.digest
    result.push({
      ...entry,
      lockedVersion: lock.version,
      ...(hasUpgrade ? { upgradeAvailable: entry.version } : {})
    })
  }
  return result
}
