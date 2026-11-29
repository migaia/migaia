/**
 * Persisted three-tier governance asset service (`@migaia/part-catalog`).
 *
 * Stores Org, Workspace, and Project `defineXXX(...)` TypeScript assets in SQLite `ICatalogKv`,
 * validates and extracts structured metadata on the server via `@migaia/part-host`, computes
 * SHA-256 content digests, supports semver Ship releases (`staging` / `prod`), and resolves
 * inherited Org -> Workspace -> Project assets into real project file paths.
 */
import { createHash } from 'node:crypto'
import { buildDefineTemplate, extractDefineMetadata } from '@migaia/part-host'
import { CatalogFailure, Code } from './failure.ts'
import type { ICatalogKv } from './store.ts'

/** Allowed governance scopes in inheritance order (`org` -> `workspace` -> `project`). */
export const GovernanceScope = {
  org: 'org',
  workspace: 'workspace',
  project: 'project'
} as const
export type GovernanceScope = keyof typeof GovernanceScope

/** One persisted three-tier governance asset record in `ICatalogKv`. */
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
  readonly updatedAt: string
  readonly updatedBy: string
}

/** Input payload for `governance.upsert`. */
export type IGovernanceUpsertInput = {
  readonly id: string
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
  readonly channel: 'staging' | 'prod'
  readonly name?: string
  readonly fallbackVersion?: string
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

/** Encodes one key segment safely for prefix scans. */
function seg(value: string): string {
  return encodeURIComponent(value)
}

/** Prefix for all governance assets belonging to `tenant`. */
function tenantGovPrefix(tenant: string): string {
  return `t/${seg(tenant)}/gov/`
}

/** Builds the canonical storage key for one scoped governance asset. */
function govAssetKey(
  tenant: string,
  scope: GovernanceScope,
  workspace: string | undefined,
  project: string | undefined,
  kind: string,
  id: string
): string {
  /** Workspace qualifier (`-` when org-scoped). */
  const ws = scope === 'org' ? '-' : workspace && workspace.length > 0 ? workspace : '-'
  /** Project qualifier (`-` when org- or workspace-scoped). */
  const proj = scope === 'project' && project && project.length > 0 ? project : '-'
  return `${tenantGovPrefix(tenant)}${scope}/${seg(ws)}/${seg(proj)}/${seg(kind)}/${seg(id)}`
}

/** Computes a deterministic `sha256:<hex>` content digest of UTF-8 text. */
function sha256Text(text: string): string {
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16)}`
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

/** Canonical relative directory + extension for each metadata kind in a project tree. */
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
  layout: { dir: 'layouts', ext: '.ts' },
  errors: { dir: 'errors', ext: '.ts' },
  messages: { dir: 'messages', ext: '.ts' },
  part: { dir: 'parts', ext: '/index.tsx' }
}

/**
 * Maps a governance asset's `(kind, id)` to its canonical project tree path, or `null` for non-unit
 * kinds.
 */
export function projectPathForAsset(kind: string, id: string): string | null {
  /** Mapping entry for this metadata kind. */
  const spec = KIND_PATH_MAP[kind]
  if (spec === undefined) return null
  return `${spec.dir}/${id}${spec.ext}`
}

/** Scope specificity rank (`org < workspace < project`). */
const SCOPE_RANK: Readonly<Record<GovernanceScope, number>> = {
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
  if (scope === 'org') return {}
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

/** Persistent SQLite-backed service for three-tier governance assets. */
export class GovernanceService {
  /** Lists all persisted governance assets for `tenant` in O(n) key scan order. */
  async list(kv: ICatalogKv, tenant: string): Promise<readonly IGovernanceAssetRecord[]> {
    /** Raw scan entries under tenant governance prefix. */
    const entries = await kv.scan<IGovernanceAssetRecord>(tenantGovPrefix(tenant))
    return entries.map((entry) => entry.value)
  }

  /**
   * Validates `input.source` via `@migaia/part-host`'s `extractDefineMetadata`, derives `kind`,
   * computes its SHA-256 digest, and persists the governance asset record.
   */
  async upsert(
    kv: ICatalogKv,
    tenant: string,
    input: IGovernanceUpsertInput,
    actor: string,
    now: string
  ): Promise<IGovernanceAssetRecord> {
    /** Validated slug id. */
    const id = input.id.trim()
    if (id.length === 0 || !/^[a-z0-9][a-z0-9-_]*$/.test(id)) {
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: {
          issues: [{ path: 'id', message: 'asset slug must be lowercase alphanumeric/hyphen' }]
        }
      })
    }
    /** Validated scope qualifiers (`workspace` / `project`). */
    const target = validateScopeTarget(input.scope, input.workspace, input.project)
    /** Extracted metadata from `defineXXX(...)` TypeScript source. */
    const extracted = extractDefineMetadata(input.source)
    if (!extracted.valid) {
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'source', message: extracted.error }] }
      })
    }
    /** Storage key for the asset. */
    const key = govAssetKey(
      tenant,
      input.scope,
      target.workspace,
      target.project,
      extracted.kind,
      id
    )
    /** Persisted record payload. */
    const record: IGovernanceAssetRecord = {
      id,
      kind: extracted.kind,
      scope: input.scope,
      ...(target.workspace !== undefined ? { workspace: target.workspace } : {}),
      ...(target.project !== undefined ? { project: target.project } : {}),
      name: input.name.trim() || id,
      version: input.version?.trim() || '0.1.0',
      digest: sha256Text(input.source),
      source: input.source,
      defineCall: extracted.defineCall,
      exports: extracted.exports,
      extracted: extracted.metadata,
      ...(input.channel ? { channel: input.channel } : {}),
      updatedAt: now,
      updatedBy: actor
    }
    await kv.put(key, record)
    return record
  }

  /** Bumps semver and marks a release channel (`staging` / `prod`) for one persisted asset. */
  async ship(
    kv: ICatalogKv,
    tenant: string,
    input: IGovernanceShipInput,
    actor: string,
    now: string
  ): Promise<IGovernanceAssetRecord> {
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
    /** Existing record if previously persisted. */
    const existing = await kv.json<IGovernanceAssetRecord>(key)
    /** Source code (existing or canonical template fallback). */
    const source = existing?.source ?? buildDefineTemplate(input.kind, input.id)
    /** Extracted metadata for the source. */
    const extracted = extractDefineMetadata(source)
    /** Bumped semantic version. */
    const nextVersion = bumpSemver(
      existing?.version ?? input.fallbackVersion ?? '1.0.0',
      input.bump
    )
    /** Updated shipped record. */
    const shipped: IGovernanceAssetRecord = {
      id: input.id,
      kind: existing?.kind ?? (extracted.valid ? extracted.kind : input.kind),
      scope: input.scope,
      ...(target.workspace !== undefined ? { workspace: target.workspace } : {}),
      ...(target.project !== undefined ? { project: target.project } : {}),
      name: existing?.name ?? input.name ?? input.id,
      version: nextVersion,
      digest: sha256Text(`${source}@${nextVersion}:${input.channel}`),
      source,
      defineCall:
        existing?.defineCall ?? (extracted.valid ? extracted.defineCall : `define${input.kind}`),
      exports: existing?.exports ?? (extracted.valid ? extracted.exports : []),
      extracted:
        existing?.extracted ?? (extracted.valid ? extracted.metadata : { kind: input.kind }),
      channel: input.channel,
      updatedAt: now,
      updatedBy: actor
    }
    await kv.put(key, shipped)
    return shipped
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
    /** Materialized project files. */
    const files: IResolvedProjectAssetFile[] = []
    for (const asset of winners.values()) {
      const path = projectPathForAsset(asset.kind, asset.id)
      if (path !== null) files.push({ path, asset })
    }
    return files
  }
}
