/**
 * Persisted four-tier governance asset service (`@migaia/part-service`).
 *
 * Stores Platform, Org, Workspace, and Project metadata assets across all 19 governed kinds in
 * SQLite `ICatalogKv`, validates `defineXXX(...)` TypeScript or structured JSON payloads on the
 * server, computes SHA-256 content digests, supports semver Ship releases on the delivery channels
 * (`dev` / `staging` / `prod`) with a changelog and a diff against the previous release, resolves
 * inherited `platform -> org -> workspace -> project` assets into project file paths, and computes
 * O(n) org-level governance summaries.
 */
import { createHash } from 'node:crypto'
import {
  AssetKind,
  DEFAULT_PLATFORM_INTEGRATIONS,
  extractDefineMetadataWithOxc
} from '@migaia/part-host'
import { JSON_MATERIAL_KINDS } from '@migaia/part-contract/commands'
import { CatalogFailure, Code } from './failure.ts'
import { policyProblem } from './policy/options.ts'
import type { ICatalogKv } from './store.ts'
import type { IPresetCounts } from './presets/index.ts'
import { ENVIRONMENTS, OrgText, StoreKey } from './text.ts'
import { diffTextLines, type ITextDiffLine } from './text-diff.ts'
import { requireWorkspace } from './identity/workspaces.ts'
import type { IDeletedWorkspaceRecord } from './identity/types.ts'

/** Allowed governance scopes in inheritance order (`platform` -> `org` -> `workspace` -> `project`). */
export const GovernanceScope = {
  platform: 'platform',
  org: 'org',
  workspace: 'workspace',
  project: 'project'
} as const
export type GovernanceScope = keyof typeof GovernanceScope

/** Schema of a governed `policy` asset payload. */
export type IPolicyGovernanceConfig = {
  readonly allowedIntegrations?: readonly string[]
  readonly requiredChecks?: readonly string[]
  readonly requireShipApproval?: boolean
}

/** Release channel of a shipped asset: one of the delivery environment names. */
export type IGovernanceChannel = (typeof ENVIRONMENTS)[number]

/** Whether `value` names a release channel. */
export function isGovernanceChannel(value: unknown): value is IGovernanceChannel {
  return typeof value === 'string' && (ENVIRONMENTS as readonly string[]).includes(value)
}

/** One shipped release of a governance asset, kept on the asset in ship order. */
export type IGovernanceRelease = {
  readonly version: string
  readonly channel: IGovernanceChannel
  /** Note the shipper wrote for this release; empty when none was given. */
  readonly changelog: string
  readonly digest: string
  readonly shippedAt: string
  readonly shippedBy: string
}

/** One persisted four-tier governance asset record in `ICatalogKv`. */
export type IGovernanceAssetRecord = {
  readonly id: string
  readonly kind: string
  readonly scope: GovernanceScope
  readonly workspace?: string
  readonly project?: string
  readonly name: string
  readonly version: string
  readonly digest: string
  readonly source: string
  readonly defineCall: string
  readonly exports: readonly string[]
  readonly extracted: Readonly<Record<string, unknown>>
  readonly channel?: string
  readonly readOnly?: boolean
  readonly updatedAt: string
  readonly updatedBy: string
  /** Every release so far, oldest first; absent before the first ship. */
  readonly releases?: readonly IGovernanceRelease[]
  /** Source as of the latest release, the base of the next release diff. */
  readonly releasedSource?: string
}

/** Input payload for `governance.upsert`. */
export type IGovernanceUpsertInput = {
  readonly id: string
  readonly kind?: string
  readonly scope: GovernanceScope
  readonly workspace?: string
  readonly project?: string
  readonly name: string
  readonly version?: string
  readonly source: string
  readonly channel?: string
}

/** Input payload for `governance.ship`. */
export type IGovernanceShipInput = {
  readonly id: string
  readonly kind: string
  readonly scope: GovernanceScope
  readonly workspace?: string
  readonly project?: string
  readonly bump: 'patch' | 'minor' | 'major'
  readonly channel: IGovernanceChannel
  /** Release note recorded on the release. */
  readonly changelog?: string
  /** When true the release is computed and answered but not stored. */
  readonly dryRun?: boolean
}

/** What one ship does: the asset as released, the version it replaces and the source diff. */
export type IGovernanceShipResult = {
  readonly asset: IGovernanceAssetRecord
  /** Version of the previous release; absent for the first release. */
  readonly fromVersion?: string
  /** Source lines changed since the previous release (all added for the first one). */
  readonly diff: readonly ITextDiffLine[]
  readonly dryRun: boolean
}

/** A project downstream of an asset that is offered its new release. */
export type IGovernanceConsumer = { readonly workspace: string; readonly project: string }

/** Head file hashes of one project, as the routes read them. */
export type IGovernanceProjectHead = {
  readonly workspace: string
  readonly project: string
  readonly fileHashes: ReadonlyMap<string, string>
}

/** Input payload for `governance.delete`. */
export type IGovernanceDeleteInput = {
  readonly id: string
  readonly kind: string
  readonly scope: GovernanceScope
  readonly workspace?: string
  readonly project?: string
}

/** Materialized project file emitted for an inherited governance asset. */
export type IResolvedProjectAssetFile = {
  readonly path: string
  readonly asset: IGovernanceAssetRecord
}

/** One row of the Org Overview material inheritance matrix. */
export type IGovernanceOrgMatrixRow = {
  readonly kind: string
  readonly platformCount: number
  readonly orgCount: number
  readonly wsOverrideCount: number
  readonly projOverrideCount: number
  readonly usingProjects: number
  readonly syncedProjects: number
}

/** Org-level governance summary returned by `governance.orgSummary`. */
export type IGovernanceOrgSummary = {
  readonly workspacesCount: number
  readonly projectsCount: number
  readonly pendingUpgrades: number
  readonly projectsBehindUpstream: number
  readonly buildsCount: number
  readonly matrix: readonly IGovernanceOrgMatrixRow[]
}

/** Encodes one key segment safely for prefix scans. */
function seg(value: string): string {
  return encodeURIComponent(value)
}

/** Prefix for all governance assets belonging to `tenant`. */
function tenantGovPrefix(tenant: string): string {
  return `t/${seg(tenant)}/gov/`
}

/** Prefix for shared platform-tier governance assets. */
const PLATFORM_GOV_PREFIX = 'platform/gov/'

/** Builds the canonical storage key for one scoped governance asset. */
function govAssetKey(
  tenant: string,
  scope: GovernanceScope,
  workspace: string | undefined,
  project: string | undefined,
  kind: string,
  id: string
): string {
  if (scope === 'platform') return `${PLATFORM_GOV_PREFIX}${seg(kind)}/${seg(id)}`
  /** Workspace qualifier (`-` when org-scoped). */
  const ws = scope === 'org' ? '-' : workspace && workspace.length > 0 ? workspace : '-'
  /** Project qualifier (`-` when org- or workspace-scoped). */
  const proj = scope === 'project' && project && project.length > 0 ? project : '-'
  return `${tenantGovPrefix(tenant)}${scope}/${seg(ws)}/${seg(proj)}/${seg(kind)}/${seg(id)}`
}

/** Policy assets that reach `project`: those of the platform, then each scope down to the project. */
export async function policyRecords(
  kv: ICatalogKv,
  tenant: string,
  workspace: string,
  project: string
): Promise<readonly IGovernanceAssetRecord[]> {
  /** Policies found so far, highest scope first. */
  const found: IGovernanceAssetRecord[] = []
  for (const scope of Object.values(GovernanceScope)) {
    /** Key of a policy without its id. */
    const prefix = govAssetKey(tenant, scope, workspace, project, 'policy', '')
    for (const row of await kv.scan<IGovernanceAssetRecord>(prefix)) found.push(row.value)
  }
  return found
}

/** Removes the governance assets of `workspace` and of every project in it. */
export async function removeWorkspaceAssets(
  kv: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<void> {
  for (const scope of ['workspace', 'project'])
    await kv.removePrefix(`${tenantGovPrefix(tenant)}${scope}/${seg(workspace)}/`)
}

/** Number of governance assets stored by a workspace itself. */
export async function countWorkspaceAssets(
  kv: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<number> {
  return (await kv.scan(`${tenantGovPrefix(tenant)}workspace/${seg(workspace)}/`)).length
}

/** Computes a deterministic `sha256:<hex>` content digest of UTF-8 text. */
function sha256Text(text: string): string {
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16)}`
}

/**
 * Hash a project tree stores for the file materialized from `source`: SHA-256 hex of the source
 * with one trailing newline, as `governance.sync` writes it.
 */
export function projectFileHash(source: string): string {
  return createHash('sha256').update(`${source.trimEnd()}\n`, 'utf8').digest('hex')
}

/** Increments a `major.minor.patch` semver string. */
function bumpSemver(raw: string, bump: 'patch' | 'minor' | 'major'): string {
  /** Base numeric part before any channel/prerelease suffix. */
  const base = raw.split(/[\s+-]/)[0] ?? '0.1.0'
  /** Parsed semver triple. */
  const parts = base.split('.').map((part) => Number.parseInt(part, 10) || 0)
  const major = parts[0] ?? 0
  const minor = parts[1] ?? 1
  const patch = parts[2] ?? 0
  if (bump === 'major') return `${major + 1}.0.0`
  if (bump === 'minor') return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

/** Canonical relative directory + extension for all 19 governed metadata kinds in a project tree. */
const KIND_PATH_MAP: Readonly<Record<string, { readonly dir: string; readonly ext: string }>> = {
  model: { dir: 'models', ext: '.ts' },
  store: { dir: 'stores', ext: '.ts' },
  derive: { dir: 'derives', ext: '.ts' },
  context: { dir: 'contexts', ext: '.ts' },
  resource: { dir: 'resources', ext: '.ts' },
  effect: { dir: 'effects', ext: '.ts' },
  hook: { dir: 'hooks', ext: '.ts' },
  helper: { dir: 'helpers', ext: '.ts' },
  theme: { dir: 'themes', ext: '.ts' },
  style: { dir: 'styles', ext: '.ts' },
  rules: { dir: 'rules', ext: '.ts' },
  layout: { dir: 'layouts', ext: '.ts' },
  errors: { dir: 'errors', ext: '.ts' },
  messages: { dir: 'messages', ext: '.ts' },
  part: { dir: 'parts', ext: '/index.tsx' },
  page: { dir: 'pages', ext: '.json' },
  fragment: { dir: 'fragments', ext: '.json' },
  preset: { dir: 'presets', ext: '.json' },
  asset: { dir: 'assets', ext: '.json' },
  plugin: { dir: 'plugins', ext: '.json' },
  policy: { dir: 'policies', ext: '.json' }
}

/** Asset kinds whose canonical payload is structured JSON rather than `defineXXX(...)` TypeScript. */
const JSON_ASSET_KINDS: ReadonlySet<string> = new Set(JSON_MATERIAL_KINDS)

/**
 * Maps a governance asset's `(kind, id)` to its canonical project tree path, or `null` for unknown
 * kinds. Supports `*.api.json` HTTP API descriptors governed under `resource`.
 */
export function projectPathForAsset(kind: string, id: string, source?: string): string | null {
  if (
    kind === 'resource' &&
    (id.endsWith('.api') || source?.trimStart().startsWith('{') === true)
  ) {
    return `resources/${id.endsWith('.api') ? id : `${id}.api`}.json`
  }
  /** Mapping entry for this metadata kind. */
  const spec = KIND_PATH_MAP[kind]
  if (spec === undefined) return null
  return `${spec.dir}/${id}${spec.ext}`
}

/** Scope specificity rank (`platform < org < workspace < project`). */
const SCOPE_RANK: Readonly<Record<GovernanceScope, number>> = {
  platform: 0,
  org: 1,
  workspace: 2,
  project: 3
}

/** Validates and normalizes `workspace`/`project` qualifiers required by `scope`. */
function validateScopeTarget(
  scope: GovernanceScope,
  workspace: string | undefined,
  project: string | undefined
): { readonly workspace?: string; readonly project?: string } {
  if (scope === 'platform' || scope === 'org') return {}
  /** Trimmed workspace qualifier. */
  const ws = workspace?.trim() ?? ''
  if (ws.length === 0) {
    throw new CatalogFailure(Code.commandInputInvalid, {
      extra: {
        issues: [{ path: 'workspace', message: `workspace is required for ${scope} scope` }]
      }
    })
  }
  if (scope === 'workspace') return { workspace: ws }
  /** Trimmed project qualifier. */
  const proj = project?.trim() ?? ''
  if (proj.length === 0) {
    throw new CatalogFailure(Code.commandInputInvalid, {
      extra: {
        issues: [{ path: 'project', message: 'project is required for project scope' }]
      }
    })
  }
  return { workspace: ws, project: proj }
}

/** Validates a JSON governance asset payload (including `policy` schema checks). */
function parseJsonGovernanceSource(
  kind: string,
  source: string
): Readonly<Record<string, unknown>> {
  let parsed: unknown
  try {
    parsed = JSON.parse(source)
  } catch {
    throw new CatalogFailure(Code.commandInputInvalid, {
      extra: { issues: [{ path: 'source', message: `${kind} asset source must be valid JSON` }] }
    })
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new CatalogFailure(Code.commandInputInvalid, {
      extra: { issues: [{ path: 'source', message: `${kind} asset JSON must be an object` }] }
    })
  }
  /** Record view of the parsed JSON object. */
  const record = parsed as Record<string, unknown>
  if (kind === 'policy') {
    if (
      record.allowedIntegrations !== undefined &&
      (!Array.isArray(record.allowedIntegrations) ||
        record.allowedIntegrations.some((v) => typeof v !== 'string'))
    ) {
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: {
          issues: [{ path: 'source.allowedIntegrations', message: 'must be a string array' }]
        }
      })
    }
    if (
      record.requiredChecks !== undefined &&
      (!Array.isArray(record.requiredChecks) ||
        record.requiredChecks.some((v) => typeof v !== 'string'))
    ) {
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'source.requiredChecks', message: 'must be a string array' }] }
      })
    }
    if (
      record.requireShipApproval !== undefined &&
      typeof record.requireShipApproval !== 'boolean'
    ) {
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'source.requireShipApproval', message: 'must be a boolean' }] }
      })
    }
    /** Value nothing could enforce. */
    const problem = policyProblem(record as IPolicyGovernanceConfig)
    if (problem !== undefined) {
      throw new CatalogFailure(Code.commandInputInvalid, { extra: { issues: [problem] } })
    }
  }
  return record
}

/** Builds default read-only platform-tier governance records (integration plugins, preset, theme). */
function buildBuiltinPlatformRecords(): readonly IGovernanceAssetRecord[] {
  /** Built-in platform records derived from the canonical integration registry and defaults. */
  const records: IGovernanceAssetRecord[] = []
  for (const entry of DEFAULT_PLATFORM_INTEGRATIONS) {
    const source = `${JSON.stringify(entry, null, 2)}\n`
    const primaryVersion = Object.values(entry.packages)[0] ?? '1.0.0'
    records.push({
      id: entry.id,
      kind: 'plugin',
      scope: 'platform',
      name: entry.name,
      version: primaryVersion,
      digest: sha256Text(source),
      source,
      defineCall: 'pluginJson',
      exports: [],
      extracted: entry as unknown as Readonly<Record<string, unknown>>,
      channel: 'prod',
      readOnly: true,
      updatedAt: '2026-11-30T00:00:00.000Z',
      updatedBy: 'platform'
    })
  }
  /** Default platform preset specification. */
  const presetPayload = {
    id: 'tianshu-web',
    name: 'Tianshu Web',
    plugins: [
      'shadcn',
      'layout',
      'motion',
      'graphics',
      'router',
      'shell',
      'devtools',
      'context-react'
    ],
    router: 'react-router',
    http: 'xhr'
  }
  const presetSource = `${JSON.stringify(presetPayload, null, 2)}\n`
  records.push({
    id: 'tianshu-web',
    kind: 'preset',
    scope: 'platform',
    name: 'Tianshu Web Preset',
    version: '1.0.0',
    digest: sha256Text(presetSource),
    source: presetSource,
    defineCall: 'presetJson',
    exports: [],
    extracted: presetPayload,
    channel: 'prod',
    readOnly: true,
    updatedAt: '2026-11-30T00:00:00.000Z',
    updatedBy: 'platform'
  })
  /** Default platform theme definition. */
  const themeSource = [
    "import { defineTheme } from '@migaia/part-host'",
    'export default defineTheme({',
    "  default: 'dark',",
    '  system: true,',
    '  tokens: {',
    "    dark: { '--bg': 'oklch(0.165 0.018 262)', '--text': 'oklch(0.95 0.008 85)' },",
    "    light: { '--bg': 'oklch(0.985 0.004 250)', '--text': 'oklch(0.20 0.02 262)' }",
    '  }',
    '})',
    ''
  ].join('\n')
  const themeExtracted = extractDefineMetadataWithOxc(themeSource)
  records.push({
    id: 'tianshu-default',
    kind: 'theme',
    scope: 'platform',
    name: 'Tianshu Platform Theme',
    version: '1.0.0',
    digest: sha256Text(themeSource),
    source: themeSource,
    defineCall: themeExtracted.valid ? themeExtracted.defineCall : 'defineTheme',
    exports: themeExtracted.valid ? themeExtracted.exports : [],
    extracted: themeExtracted.valid ? themeExtracted.metadata : {},
    channel: 'prod',
    readOnly: true,
    updatedAt: '2026-11-30T00:00:00.000Z',
    updatedBy: 'platform'
  })
  return records
}

/** Cached built-in platform governance records. */
const BUILTIN_PLATFORM_RECORDS: readonly IGovernanceAssetRecord[] = buildBuiltinPlatformRecords()

/** Ordered list of all 19 governed asset kinds for summary matrix reporting. */
const ALL_GOVERNED_KINDS: readonly string[] = Object.values(AssetKind)

/** Persistent SQLite-backed service for four-tier governance assets. */
export class GovernanceService {
  /**
   * Lists all persisted tenant governance assets (optionally including platform-tier records);
   * assets of deleted workspaces are left out.
   */
  async list(
    kv: ICatalogKv,
    tenant: string,
    options?: { readonly includePlatform?: boolean }
  ): Promise<readonly IGovernanceAssetRecord[]> {
    /** Raw scan entries under tenant governance prefix. */
    const stored = await kv.scan<IGovernanceAssetRecord>(tenantGovPrefix(tenant))
    /** Workspaces hidden until they are restored or purged. */
    const hidden = new Set(
      (await kv.scan<IDeletedWorkspaceRecord>(StoreKey.tenant.deletedWorkspacePrefix(tenant))).map(
        (entry) => entry.value.id
      )
    )
    /** Entries in view. */
    const tenantEntries =
      hidden.size === 0
        ? stored
        : stored.filter((entry) => !hidden.has(entry.value.workspace ?? ''))
    if (options?.includePlatform !== true) {
      return tenantEntries.map((entry) => entry.value)
    }
    /** Platform-tier records keyed by `kind:id` so persisted platform entries override built-ins. */
    const platformMap = new Map<string, IGovernanceAssetRecord>()
    for (const builtin of BUILTIN_PLATFORM_RECORDS) {
      platformMap.set(`${builtin.kind}:${builtin.id}`, builtin)
    }
    const platformEntries = await kv.scan<IGovernanceAssetRecord>(PLATFORM_GOV_PREFIX)
    for (const entry of platformEntries) {
      platformMap.set(`${entry.value.kind}:${entry.value.id}`, { ...entry.value, readOnly: true })
    }
    return [...platformMap.values(), ...tenantEntries.map((entry) => entry.value)]
  }

  /**
   * Validates `input.source` via `@migaia/part-host`'s `extractDefineMetadata` (or JSON schema
   * validation for JSON kinds and `*.api.json` resources), computes its SHA-256 digest, and
   * persists the governance asset record.
   */
  async upsert(
    kv: ICatalogKv,
    tenant: string,
    input: IGovernanceUpsertInput,
    actor: string,
    now: string
  ): Promise<IGovernanceAssetRecord> {
    /** Validated slug id (allows `.api` suffix for HTTP API resource descriptors). */
    const id = input.id.trim()
    if (id.length === 0 || !/^[a-z0-9][a-z0-9._-]*$/.test(id)) {
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: {
          issues: [{ path: 'id', message: 'asset slug must be lowercase alphanumeric/hyphen' }]
        }
      })
    }
    /** Validated scope qualifiers (`workspace` / `project`). */
    const target = validateScopeTarget(input.scope, input.workspace, input.project)
    if (target.workspace !== undefined) await requireWorkspace(kv, tenant, target.workspace)
    /** Explicit kind when supplied by caller. */
    const declaredKind = input.kind?.trim()
    // A preset material would look saved while no project ever reads it.
    if (declaredKind === AssetKind.preset) {
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'kind', message: OrgText.presetNotMaterial }] }
      })
    }
    /** Whether this payload should be validated as structured JSON rather than `defineXXX(...)`. */
    const isJsonKind =
      (declaredKind !== undefined && JSON_ASSET_KINDS.has(declaredKind)) ||
      (declaredKind === 'resource' && input.source.trimStart().startsWith('{'))

    let resolvedKind: string
    let defineCall: string
    let exportsList: readonly string[]
    let extractedMeta: Readonly<Record<string, unknown>>

    if (isJsonKind && declaredKind !== undefined) {
      resolvedKind = declaredKind
      defineCall = `${declaredKind}Json`
      exportsList = []
      extractedMeta = parseJsonGovernanceSource(declaredKind, input.source)
    } else {
      /** Extracted metadata from `defineXXX(...)` TypeScript source via `oxc-parser`. */
      const extracted = extractDefineMetadataWithOxc(input.source)
      if (!extracted.valid) {
        throw new CatalogFailure(Code.commandInputInvalid, {
          extra: { issues: [{ path: 'source', message: extracted.error }] }
        })
      }
      resolvedKind = extracted.kind
      defineCall = extracted.defineCall
      exportsList = extracted.exports
      extractedMeta = extracted.metadata
    }

    /** Storage key for the asset. */
    const key = govAssetKey(tenant, input.scope, target.workspace, target.project, resolvedKind, id)
    /** Stored record, whose release history an edit keeps. */
    const previous = await kv.json<IGovernanceAssetRecord>(key)
    /** Persisted record payload. */
    const record: IGovernanceAssetRecord = {
      id,
      kind: resolvedKind,
      scope: input.scope,
      ...(target.workspace !== undefined ? { workspace: target.workspace } : {}),
      ...(target.project !== undefined ? { project: target.project } : {}),
      name: input.name.trim() || id,
      version: input.version?.trim() || previous?.version || '0.1.0',
      digest: sha256Text(input.source),
      source: input.source,
      defineCall,
      exports: exportsList,
      extracted: extractedMeta,
      ...(input.channel ? { channel: input.channel } : {}),
      ...(input.scope === 'platform' ? { readOnly: true } : {}),
      updatedAt: now,
      updatedBy: actor,
      ...(previous?.releases !== undefined ? { releases: previous.releases } : {}),
      ...(previous?.releasedSource !== undefined ? { releasedSource: previous.releasedSource } : {})
    }
    await kv.put(key, record)
    return record
  }

  /**
   * Ships one asset: bumps its version, sets its channel and appends a release carrying the
   * changelog note. The answer holds the released asset, the version it replaces and the source
   * diff against that release. With `dryRun` nothing is stored, so the shipper sees the same answer
   * before deciding.
   */
  async ship(
    kv: ICatalogKv,
    tenant: string,
    input: IGovernanceShipInput,
    actor: string,
    now: string
  ): Promise<IGovernanceShipResult> {
    /** Validated scope qualifiers (`workspace` / `project`). */
    const target = validateScopeTarget(input.scope, input.workspace, input.project)
    /** Canonical storage key. */
    const key = govAssetKey(
      tenant,
      input.scope,
      target.workspace,
      target.project,
      input.kind,
      input.id
    )
    /** Stored record; only a saved asset can be shipped. */
    const existing = await kv.json<IGovernanceAssetRecord>(key)
    if (existing === undefined) throw new CatalogFailure(Code.assetNotFound)
    /** Source being released. */
    const source = existing.source
    /** Bumped semantic version. */
    const nextVersion = bumpSemver(existing.version, input.bump)
    /** Content digest of this release. */
    const digest = sha256Text(`${source}@${nextVersion}:${input.channel}`)
    /** Releases before this one. */
    const earlier = existing.releases ?? []
    /** The release being shipped. */
    const release: IGovernanceRelease = {
      version: nextVersion,
      channel: input.channel,
      changelog: input.changelog?.trim() ?? '',
      digest,
      shippedAt: now,
      shippedBy: actor
    }
    /** Updated shipped record. */
    const shipped: IGovernanceAssetRecord = {
      ...existing,
      version: nextVersion,
      digest,
      channel: input.channel,
      updatedAt: now,
      updatedBy: actor,
      releases: [...earlier, release],
      releasedSource: source
    }
    /** Version of the previous release, when there was one. */
    const fromVersion = earlier.at(-1)?.version
    /** Whether only the answer is wanted. */
    const dryRun = input.dryRun === true
    if (!dryRun) await kv.put(key, shipped)
    return {
      asset: shipped,
      ...(fromVersion !== undefined ? { fromVersion } : {}),
      diff: diffTextLines(existing.releasedSource ?? '', source),
      dryRun
    }
  }

  /**
   * Projects offered the new release of `asset`: those inside the asset's scope whose tree holds
   * the asset's file with other content, unless a narrower scope overrides the asset for them. A
   * project without the file is not a consumer yet; sync adds it there. One pass over the records
   * and one over the projects.
   */
  async consumersOf(
    kv: ICatalogKv,
    tenant: string,
    asset: IGovernanceAssetRecord,
    projects: readonly IGovernanceProjectHead[]
  ): Promise<readonly IGovernanceConsumer[]> {
    /** Project file path of the asset; an asset without one has no consumers. */
    const path = projectPathForAsset(asset.kind, asset.id, asset.source)
    if (path === null) return []
    /** Hash a project holds once it has the release. */
    const releasedHash = projectFileHash(asset.source)
    /** Workspaces (`ws`) and projects (`ws/p`) that override the asset in a narrower scope. */
    const overrides = new Set<string>()
    for (const record of await this.list(kv, tenant)) {
      if (record.kind !== asset.kind || record.id !== asset.id) continue
      if (SCOPE_RANK[record.scope] <= SCOPE_RANK[asset.scope]) continue
      if (record.scope === 'workspace') overrides.add(record.workspace ?? '')
      if (record.scope === 'project') overrides.add(`${record.workspace}/${record.project}`)
    }
    /** Consumers in project order. */
    const consumers: IGovernanceConsumer[] = []
    for (const head of projects) {
      if (asset.workspace !== undefined && head.workspace !== asset.workspace) continue
      if (asset.project !== undefined && head.project !== asset.project) continue
      if (overrides.has(head.workspace) || overrides.has(`${head.workspace}/${head.project}`)) {
        continue
      }
      /** The project's copy of the file. */
      const held = head.fileHashes.get(path)
      if (held === undefined || held === releasedHash) continue
      consumers.push({ workspace: head.workspace, project: head.project })
    }
    return consumers
  }

  /** Deletes one persisted governance asset; returns whether a record was found and removed. */
  async remove(
    kv: ICatalogKv,
    tenant: string,
    input: IGovernanceDeleteInput
  ): Promise<{ readonly removed: boolean }> {
    /** Validated scope qualifiers (`workspace` / `project`). */
    const target = validateScopeTarget(input.scope, input.workspace, input.project)
    /** Canonical storage key. */
    const key = govAssetKey(
      tenant,
      input.scope,
      target.workspace,
      target.project,
      input.kind,
      input.id
    )
    /** Existing record check. */
    const existing = await kv.json<IGovernanceAssetRecord>(key)
    if (existing === undefined) return { removed: false }
    await kv.remove(key)
    return { removed: true }
  }

  /**
   * Resolves effective inherited Org -> Workspace -> Project assets for one project in O(n) and
   * returns the project-relative source files to materialize into the project tree.
   */
  async resolveProjectFiles(
    kv: ICatalogKv,
    tenant: string,
    workspace: string,
    project: string
  ): Promise<readonly IResolvedProjectAssetFile[]> {
    /** All persisted governance assets for the tenant. */
    const all = await this.list(kv, tenant)
    /** Effective winning asset per `kind:id` key. */
    const winners = new Map<string, IGovernanceAssetRecord>()
    for (const asset of all) {
      if (asset.scope === 'platform') continue
      if (asset.scope === 'workspace' && asset.workspace !== workspace) continue
      if (
        asset.scope === 'project' &&
        (asset.workspace !== workspace || asset.project !== project)
      ) {
        continue
      }
      const key = `${asset.kind}:${asset.id}`
      const prev = winners.get(key)
      if (prev === undefined || SCOPE_RANK[asset.scope] >= SCOPE_RANK[prev.scope]) {
        winners.set(key, asset)
      }
    }
    /** Materialized project files for every winning asset with a canonical project path. */
    const files: IResolvedProjectAssetFile[] = []
    for (const asset of winners.values()) {
      const path = projectPathForAsset(asset.kind, asset.id, asset.source)
      if (path !== null) files.push({ path, asset })
    }
    return files
  }

  /**
   * Computes real org-level governance metrics and the 19-kind material inheritance matrix in O(n)
   * from persisted governance records and project tree heads.
   */
  async orgSummary(
    kv: ICatalogKv,
    tenant: string,
    workspacesCount: number,
    projects: readonly {
      readonly workspace: string
      readonly project: string
      readonly fileHashes: ReadonlyMap<string, string>
    }[],
    buildsCount: number,
    presets: IPresetCounts
  ): Promise<IGovernanceOrgSummary> {
    /** All governance records including platform tier. */
    const all = await this.list(kv, tenant, { includePlatform: true })
    /** Per-kind counters indexed by kind name. */
    const counts = new Map<
      string,
      {
        platformCount: number
        orgCount: number
        wsOverrideCount: number
        projOverrideCount: number
        orgAssets: IGovernanceAssetRecord[]
      }
    >()
    for (const kind of ALL_GOVERNED_KINDS) {
      counts.set(kind, {
        platformCount: 0,
        orgCount: 0,
        wsOverrideCount: 0,
        projOverrideCount: 0,
        orgAssets: []
      })
    }
    for (const asset of all) {
      const bucket = counts.get(asset.kind)
      if (bucket === undefined) continue
      if (asset.scope === 'platform') bucket.platformCount += 1
      else if (asset.scope === 'org') {
        bucket.orgCount += 1
        bucket.orgAssets.push(asset)
      } else if (asset.scope === 'workspace') bucket.wsOverrideCount += 1
      else if (asset.scope === 'project') bucket.projOverrideCount += 1
    }

    /** Presets are kept apart from the materials; their row counts the presets themselves. */
    const presetBucket = counts.get(AssetKind.preset)!
    presetBucket.orgCount = presets.org
    presetBucket.wsOverrideCount = presets.workspace

    /** Total pending file upgrades across all projects. */
    let pendingUpgrades = 0
    /** Count of projects with at least one out-of-date upstream org asset. */
    const behindProjects = new Set<string>()
    /** Per-kind usage and sync counters across projects. */
    const matrix: IGovernanceOrgMatrixRow[] = []

    for (const kind of ALL_GOVERNED_KINDS) {
      const bucket = counts.get(kind)!
      let usingProjects = 0
      let syncedProjects = 0
      if (bucket.orgAssets.length > 0 && projects.length > 0) {
        /** Precomputed expected SHA-256 hex digest per org asset path. */
        const expected = bucket.orgAssets
          .map((asset) => {
            const path = projectPathForAsset(asset.kind, asset.id, asset.source)
            if (path === null) return null
            return { path, hash: projectFileHash(asset.source) }
          })
          .filter((item): item is { readonly path: string; readonly hash: string } => item !== null)

        for (const proj of projects) {
          let usesKind = false
          let allSynced = true
          for (const exp of expected) {
            const actual = proj.fileHashes.get(exp.path)
            if (actual !== undefined) usesKind = true
            if (actual !== exp.hash) {
              allSynced = false
              pendingUpgrades += 1
              behindProjects.add(`${proj.workspace}/${proj.project}`)
            }
          }
          if (usesKind) usingProjects += 1
          if (allSynced) syncedProjects += 1
        }
      }
      matrix.push({
        kind,
        platformCount: bucket.platformCount,
        orgCount: bucket.orgCount,
        wsOverrideCount: bucket.wsOverrideCount,
        projOverrideCount: bucket.projOverrideCount,
        usingProjects,
        syncedProjects
      })
    }

    return {
      workspacesCount,
      projectsCount: projects.length,
      pendingUpgrades,
      projectsBehindUpstream: behindProjects.size,
      buildsCount,
      matrix
    }
  }
}
