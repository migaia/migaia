/**
 * Read-only server-side cached project relationship map (`GET /t/:t/w/:w/p/:p/map`) and per-node
 * metadata inspector (`GET /t/:t/w/:w/p/:p/map/node?address=...`).
 *
 * Materializes the project's committed tree (and any referenced sibling workspace libraries) into
 * an isolated temp workspace, runs `@migaia/part-host` `scanProject` + `buildGraph` so node and
 * edge counts match `graph_overview` exactly, assigns deterministic O(n) layered 3D shell
 * coordinates cached by content hash, and overlays live rev, build, and environment pointers.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  buildGraph,
  collectProjectMessageTables,
  expandLocalizedMessageRef,
  extractUnitDescription,
  extractUnitTitle,
  scanProject,
  unitKey,
  type ILocalizedText,
  type ILocation,
  type IProject,
  type IProjectMessageTables
} from '@migaia/part-host'
import { DeliveryKey, type IBuildRecord, type IEnvDeliveryState } from './build/records.ts'
import { loadDraft } from './drafts.ts'
import { CatalogFailure, Code } from './failure.ts'
import { prefixOf, type IProjectRef } from './project-core.ts'
import { ProjectTreeStore } from './project-tree/index.ts'
import type { ICatalogKv } from './store.ts'
import { LIMITS } from './service-rules.ts'

/** Maximum cached host graph entries retained in memory (FIFO eviction). */
const MAX_CACHE_ENTRIES = LIMITS.map.cached

/** Known deployment environments checked when assembling the live map overlay. */
const ENVIRONMENTS = ['dev', 'staging', 'prod'] as const

/** Golden angle in radians used for deterministic O(n) Fibonacci-sphere 3D shell placement. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** Concentric 3D shell radius by metadata node kind (inner data core -> outer UI surface). */
const SHELL_RADIUS_BY_KIND: Readonly<Record<string, number>> = {
  store: 1.8,
  model: 2.0,
  context: 2.2,
  derive: 2.8,
  resource: 3.1,
  'resource-op': 3.5,
  effect: 3.8,
  errors: 4.1,
  'error-code': 4.3,
  messages: 4.4,
  theme: 4.5,
  style: 4.55,
  rules: 3.0,
  helper: 4.6,
  hook: 4.8,
  layout: 5.0,
  fragment: 5.2,
  slot: 5.4,
  part: 5.8,
  page: 6.4,
  node: 7.4
}

/** One node in the cached project map with deterministic 3D coordinates and metadata location. */
export type IProjectMapNode = {
  readonly id: string
  readonly kind: string
  readonly label: string
  readonly title?: ILocalizedText
  readonly path?: string
  readonly loc?: ILocation
  readonly material?: string
  readonly origin?: string
  readonly source?: string
  readonly description?: ILocalizedText
  readonly x: number
  readonly y: number
  readonly z: number
  readonly meta?: Readonly<Record<string, unknown>>
}

/** One directed relationship edge in the cached project map. */
export type IProjectMapEdge = {
  readonly from: string
  readonly to: string
  readonly kind: string
  readonly label?: string
}

/** One related node entry returned by `GET .../map/node`. */
export type IProjectMapRelationItem = {
  readonly id: string
  readonly kind: string
  readonly label: string
  readonly title?: ILocalizedText
  readonly path?: string
  readonly edgeLabel?: string
}

/** Grouped incoming or outgoing relations by edge kind for the node inspector. */
export type IProjectMapRelationGroup = {
  readonly kind: string
  readonly items: readonly IProjectMapRelationItem[]
}

/** Full per-node inspector payload returned by `GET .../map/node?address=...`. */
export type IProjectMapNodeDetail = {
  readonly node: IProjectMapNode
  readonly contract: Readonly<Record<string, unknown>> | null
  readonly incoming: readonly IProjectMapRelationGroup[]
  readonly outgoing: readonly IProjectMapRelationGroup[]
  readonly usedBy: readonly IProjectMapRelationItem[]
}

/** Summary of one build record included in the project map overlay. */
export type IProjectMapBuildSummary = {
  readonly id: string
  readonly rev: number
  readonly status: string
  readonly artifactHash?: string
}

/** Summary of one active environment pointer in the project map overlay. */
export type IProjectMapEnvPointer = {
  readonly buildId: string
  readonly artifactHash: string
  readonly seq: number
}

/** Live delivery overlay attached to every project map response. */
export type IProjectMapOverlay = {
  readonly rev: number
  readonly draftVersion: number
  readonly treeHash: string
  readonly builds: readonly IProjectMapBuildSummary[]
  readonly envs: Readonly<Record<string, IProjectMapEnvPointer>>
}

/** Full JSON payload returned by `GET /t/:tenant/w/:workspace/p/:project/map`. */
export type IProjectMapResponse = {
  readonly project: string
  readonly treeHash: string
  readonly cached: boolean
  readonly nodes: readonly IProjectMapNode[]
  readonly edges: readonly IProjectMapEdge[]
  readonly problems: readonly string[]
  readonly overlay: IProjectMapOverlay
}

/** Cached `@migaia/part-host` graph output with per-node contracts keyed by tree content hash. */
type ICachedHostGraph = {
  readonly nodes: readonly IProjectMapNode[]
  readonly edges: readonly IProjectMapEdge[]
  readonly problems: readonly string[]
  readonly nodeById: ReadonlyMap<string, IProjectMapNode>
  readonly contractById: ReadonlyMap<string, Readonly<Record<string, unknown>>>
}

/** Pattern matching relative sibling library paths like `'../ui-lib'` in `part.config.ts`. */
const SIBLING_LIB_PATTERN = /['"]\.\.\/([a-zA-Z0-9._-]+)['"]/g

/** Extracts unique relative sibling project ids referenced from `part.config.ts` (when present). */
function extractSiblingLibIds(files: ReadonlyMap<string, Uint8Array>): readonly string[] {
  /** Raw bytes of `part.config.ts` when present. */
  const configBytes = files.get('part.config.ts')
  if (configBytes === undefined) return []
  /** Decoded config text. */
  const text = new TextDecoder().decode(configBytes)
  /** Unique sibling project ids in appearance order. */
  const ids = new Set<string>()
  for (const match of text.matchAll(SIBLING_LIB_PATTERN)) {
    const id = match[1]
    if (id !== undefined && id.length > 0 && id !== '.' && id !== '..') ids.add(id)
  }
  return [...ids]
}

/** Collects effective project tree bytes from `ProjectTreeStore` overlaid with any server draft. */
async function collectEffectiveFiles(
  kv: ICatalogKv,
  tree: ProjectTreeStore,
  prefix: string
): Promise<{
  readonly rev: number
  readonly draftVersion: number
  readonly files: ReadonlyMap<string, Uint8Array>
  readonly treeHash: string
}> {
  /** Committed tree head from `PUT .../tree`. */
  const head = await tree.readHead(kv, prefix)
  /** Server-mode working draft from `draft.save` / restore. */
  const draft = await loadDraft(kv, prefix)
  /** Effective file byte map keyed by project-relative POSIX path. */
  const files = new Map<string, Uint8Array>()
  /** Digest input lines (`path:sha256`) hashed in linear time without sorting. */
  const hashEntries: string[] = []

  for (const entry of Object.values(head.files)) {
    const blob = await tree.readBlob(kv, prefix, entry.hash)
    if (blob === null) continue
    files.set(entry.path, blob)
    hashEntries.push(`${entry.path}:${entry.hash}`)
  }

  /** UTF-8 encoder for overlaid server-mode draft files. */
  const encoder = new TextEncoder()
  for (const [relPath, text] of Object.entries(draft.files)) {
    const bytes = encoder.encode(text)
    const hash = createHash('sha256').update(bytes).digest('hex')
    files.set(relPath, bytes)
    hashEntries.push(`draft:${relPath}:${hash}`)
  }

  /** Content hash of the effective file set. */
  const treeHash = createHash('sha256')
    .update(`rev:${head.rev}|draft:${draft.version}|${hashEntries.join('|')}`)
    .digest('hex')
  return { rev: head.rev, draftVersion: draft.version, files, treeHash }
}

/** Computes deterministic O(n) layered 3D shell coordinates grouped by node kind. */
function computeLayered3DPositions(
  rawNodes: readonly { readonly key: string; readonly kind: string }[]
): ReadonlyMap<string, { readonly x: number; readonly y: number; readonly z: number }> {
  /** Node indices grouped by kind in insertion order. */
  const byKind = new Map<string, string[]>()
  for (const node of rawNodes) {
    let bucket = byKind.get(node.kind)
    if (bucket === undefined) {
      bucket = []
      byKind.set(node.kind, bucket)
    }
    bucket.push(node.key)
  }
  /** Computed 3D coordinates keyed by node address. */
  const positions = new Map<
    string,
    { readonly x: number; readonly y: number; readonly z: number }
  >()
  for (const [kind, keys] of byKind) {
    /** Shell radius for this metadata kind. */
    const radius = SHELL_RADIUS_BY_KIND[kind] ?? 6.8
    /** Total nodes on this shell. */
    const count = keys.length
    for (let i = 0; i < count; i += 1) {
      const yUnit = count === 1 ? 0 : 1 - (2 * (i + 0.5)) / count
      const radial = Math.sqrt(Math.max(0, 1 - yUnit * yUnit))
      const theta = GOLDEN_ANGLE * i
      positions.set(keys[i] as string, {
        x: Math.round(Math.cos(theta) * radial * radius * 1000) / 1000,
        y: Math.round(yUnit * radius * 1000) / 1000,
        z: Math.round(Math.sin(theta) * radial * radius * 1000) / 1000
      })
    }
  }
  return positions
}

/**
 * Sanitizes any path emitted by `@migaia/part-host` so host filesystem prefixes (`/Users/...`,
 * `/tmp/...`, `C:\...`) are NEVER leaked to browser clients.
 *
 * - Project units become project-relative POSIX paths (e.g. `parts/status-filter/index.tsx`).
 * - Plugin/library units become `library:<plugin>/<part-or-rel>` (e.g. `library:shadcn/button`).
 */
export function sanitizePublicPath(
  rawPath: string | undefined,
  options?: {
    readonly projectDir?: string
    readonly origin?: string
    readonly source?: string
  }
): string | undefined {
  if (rawPath === undefined || rawPath.length === 0) return rawPath
  const normalized = rawPath.replace(/\\/g, '/')
  if (options?.projectDir !== undefined && options.projectDir.length > 0) {
    const base = options.projectDir.replace(/\\/g, '/').replace(/\/+$/, '')
    if (normalized.startsWith(`${base}/`)) {
      return normalized.slice(base.length + 1)
    }
    const strippedPrivate = base.startsWith('/private/') ? base.slice('/private'.length) : base
    if (normalized.startsWith(`${strippedPrivate}/`)) {
      return normalized.slice(strippedPrivate.length + 1)
    }
  }
  const isAbsolute = normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized)
  if (!isAbsolute) return normalized

  const pkgPluginMatch = /\/packages\/part-(?:plugin-)?([^/]+)\/(.+)$/.exec(normalized)
  const localPluginMatch = /\/plugins\/([^/]+)\/(.+)$/.exec(normalized)
  if (
    options?.origin === 'plugin' ||
    options?.origin === 'library' ||
    pkgPluginMatch !== null ||
    localPluginMatch !== null
  ) {
    const matchedPlugin = pkgPluginMatch?.[1] ?? localPluginMatch?.[1]
    const matchedRest = pkgPluginMatch?.[2] ?? localPluginMatch?.[2] ?? ''
    const pluginName =
      options?.source !== undefined && options.source.length > 0
        ? options.source
        : (matchedPlugin ?? 'library')
    const partsIdx = matchedRest.indexOf('parts/')
    const rel =
      partsIdx >= 0
        ? matchedRest.slice(partsIdx + 'parts/'.length).replace(/\/index\.tsx?$/, '')
        : matchedRest.replace(/^(?:src|dist)\//, '') ||
          normalized.split('/').filter(Boolean).slice(-2).join('/')
    return `library:${pluginName}/${rel}`
  }

  const tempMatch = /\/part-service-(?:map|mc)-[^/]+\/[^/]+\/(.+)$/.exec(normalized)
  if (tempMatch?.[1]) return tempMatch[1]
  const segments = normalized.split('/').filter(Boolean)
  return segments.slice(-2).join('/')
}

/** Sanitizes an `ILocation` so `loc.file` never exposes an absolute host filesystem path. */
function sanitizeLocation(
  loc: ILocation | undefined,
  options?: {
    readonly projectDir?: string
    readonly origin?: string
    readonly source?: string
  }
): ILocation | undefined {
  if (loc === undefined) return undefined
  const cleanFile = sanitizePublicPath(loc.file, options)
  return cleanFile === undefined ? loc : { ...loc, file: cleanFile }
}

/** Extracts localized titles, descriptions, and contract snapshots for every scanned unit & page. */
function indexContractsAndDescriptions(
  project: IProject,
  projectDir: string,
  msgTables: IProjectMessageTables
): {
  readonly contracts: ReadonlyMap<string, Readonly<Record<string, unknown>>>
  readonly titles: ReadonlyMap<string, ILocalizedText>
  readonly descriptions: ReadonlyMap<string, ILocalizedText>
} {
  /** Contract snapshots keyed by canonical graph address. */
  const contracts = new Map<string, Readonly<Record<string, unknown>>>()
  /** Declared localized titles keyed by canonical graph address. */
  const titles = new Map<string, ILocalizedText>()
  /** Declared localized descriptions keyed by canonical graph address. */
  const descriptions = new Map<string, ILocalizedText>()

  for (const unit of project.units.values()) {
    const key = unitKey(unit.kind, unit.id)
    const cleanPath = sanitizePublicPath(unit.path, {
      projectDir,
      origin: unit.origin,
      source: unit.source
    })
    contracts.set(key, {
      kind: unit.kind,
      id: unit.id,
      path: cleanPath,
      origin: unit.origin,
      ...(unit.source === undefined ? {} : { source: unit.source }),
      config: unit.config
    })
    const unitTitle = expandLocalizedMessageRef(extractUnitTitle(unit.config), msgTables)
    if (unitTitle !== undefined) titles.set(key, unitTitle)
    const unitDesc = expandLocalizedMessageRef(extractUnitDescription(unit.config), msgTables)
    if (unitDesc !== undefined) descriptions.set(key, unitDesc)
  }
  for (const page of project.pages) {
    const key = `page:${page.id}`
    const rawPageTitle = (page as { readonly title?: ILocalizedText }).title
    const pageTitle = expandLocalizedMessageRef(rawPageTitle, msgTables)
    if (pageTitle !== undefined) titles.set(key, pageTitle)
    contracts.set(key, {
      kind: 'page',
      id: page.id,
      route: page.route,
      path: sanitizePublicPath(page.path, { projectDir, origin: 'project' }),
      ...(page.onMount === undefined ? {} : { onMount: page.onMount })
    })
  }
  for (const frag of project.fragments?.values() ?? []) {
    contracts.set(`fragment:${frag.id}`, {
      kind: 'fragment',
      id: frag.id,
      path: sanitizePublicPath(frag.path, { projectDir, origin: frag.origin }),
      slots: Object.keys(frag.definition.slots ?? {})
    })
  }
  return { contracts, titles, descriptions }
}

/**
 * Materializes `files` (and any referenced sibling workspace libraries) into a temporary workspace
 * directory and runs `@migaia/part-host` `scanProject` + `buildGraph`.
 */
async function compileHostGraph(
  ref: IProjectRef,
  files: ReadonlyMap<string, Uint8Array>,
  siblings: ReadonlyMap<string, ReadonlyMap<string, Uint8Array>>
): Promise<ICachedHostGraph> {
  /** Isolated temp workspace root holding `ref.project` and any sibling libraries. */
  const wsRoot = mkdtempSync(join(tmpdir(), 'part-service-map-'))
  /** Staged project directory inside `wsRoot`. */
  const dir = join(wsRoot, ref.project)
  try {
    mkdirSync(dir, { recursive: true })
    for (const [sibId, sibFiles] of siblings) {
      const sibDir = join(wsRoot, sibId)
      for (const [relPath, bytes] of sibFiles) {
        const target = join(sibDir, relPath)
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, bytes)
      }
    }
    for (const [relPath, bytes] of files) {
      const target = join(dir, relPath)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, bytes)
    }
    if (!files.has('part.project.json')) {
      writeFileSync(
        join(dir, 'part.project.json'),
        JSON.stringify({ org: ref.tenant, project: ref.project })
      )
    }
    /** Scanned project metadata units. */
    const project = await scanProject(dir)
    /** Static relationship graph built by `@migaia/part-host`. */
    const graph = buildGraph(project)
    /** Deterministic O(n) 3D shell coordinates. */
    const positions = computeLayered3DPositions(graph.nodes)
    /** Flattened project message tables for expanding `{ $t }` node metadata. */
    const msgTables = collectProjectMessageTables(project)
    /** Contract snapshots, titles, and descriptions indexed by node key. */
    const { contracts, titles, descriptions } = indexContractsAndDescriptions(
      project,
      dir,
      msgTables
    )
    /** Mapped graph nodes matching `buildGraph` / `graph_overview` 1:1. */
    const nodes: IProjectMapNode[] = []
    const nodeById = new Map<string, IProjectMapNode>()
    for (const node of graph.nodes) {
      const pos = positions.get(node.key) ?? { x: 0, y: 0, z: 0 }
      const title = expandLocalizedMessageRef(node.title, msgTables) ?? titles.get(node.key)
      const desc =
        expandLocalizedMessageRef(node.description, msgTables) ?? descriptions.get(node.key)
      const pathOpts = { projectDir: dir, origin: node.origin, source: node.source }
      const cleanPath = sanitizePublicPath(node.path, pathOpts)
      const cleanLoc = sanitizeLocation(node.loc, pathOpts)
      const mapped: IProjectMapNode = {
        id: node.key,
        kind: node.kind,
        label: node.id,
        ...(title === undefined ? {} : { title }),
        path: cleanPath,
        ...(cleanLoc === undefined ? {} : { loc: cleanLoc }),
        ...(node.material === undefined ? {} : { material: node.material }),
        ...(node.origin === undefined ? {} : { origin: node.origin }),
        ...(node.source === undefined ? {} : { source: node.source }),
        ...(desc === undefined ? {} : { description: desc }),
        x: pos.x,
        y: pos.y,
        z: pos.z
      }
      nodes.push(mapped)
      nodeById.set(mapped.id, mapped)
    }
    /** Mapped directed graph edges matching `buildGraph` / `graph_overview` 1:1. */
    const edges: IProjectMapEdge[] = []
    for (const edge of graph.edges) {
      edges.push({
        from: edge.from,
        to: edge.to,
        kind: edge.type,
        ...(edge.label === undefined ? {} : { label: edge.label })
      })
    }
    return { nodes, edges, problems: [...graph.problems], nodeById, contractById: contracts }
  } finally {
    rmSync(wsRoot, { recursive: true, force: true })
  }
}

/** Groups relation items by edge kind in insertion order in O(E) time. */
function groupRelations(
  items: readonly { readonly edgeKind: string; readonly item: IProjectMapRelationItem }[]
): IProjectMapRelationGroup[] {
  const byKind = new Map<string, IProjectMapRelationItem[]>()
  for (const entry of items) {
    let list = byKind.get(entry.edgeKind)
    if (list === undefined) {
      list = []
      byKind.set(entry.edgeKind, list)
    }
    list.push(entry.item)
  }
  const groups: IProjectMapRelationGroup[] = []
  for (const [kind, list] of byKind) {
    groups.push({ kind, items: list })
  }
  return groups
}

/**
 * Server-side read-only project map builder with content-hash caching and per-node inspector.
 *
 * Repeated reads for an unchanged project tree hit `#cache` in O(1); any change to tree files or
 * server draft alters `treeHash` and automatically triggers a fresh `@migaia/part-host` build.
 */
export class ProjectMapService {
  /** Shared project tree reader. */
  readonly #tree = new ProjectTreeStore()
  /** Bounded FIFO cache from `<prefix>:<treeHash>` to compiled host graph. */
  readonly #cache = new Map<string, ICachedHostGraph>()
  /** Cumulative count of cache-miss host graph compilations (observability & tests). */
  #rebuildCount = 0

  /** Total number of `@migaia/part-host` graph compilations performed by this instance. */
  get rebuildCount(): number {
    return this.#rebuildCount
  }

  /** Resolves or compiles the cached host graph for `ref`. */
  async #getCompiled(
    kv: ICatalogKv,
    ref: IProjectRef
  ): Promise<{
    readonly prefix: string
    readonly rev: number
    readonly draftVersion: number
    readonly treeHash: string
    readonly cached: boolean
    readonly compiled: ICachedHostGraph
  }> {
    /** Tenant-scoped project storage prefix. */
    const prefix = prefixOf(ref)
    /** Effective file set and content hash. */
    const effective = await collectEffectiveFiles(kv, this.#tree, prefix)
    /** Referenced sibling workspace libraries materialized alongside this project. */
    const siblingIds = extractSiblingLibIds(effective.files)
    const siblings = new Map<string, ReadonlyMap<string, Uint8Array>>()
    const cacheKeyParts = [`${prefix}:${effective.treeHash}`]
    for (const sibId of siblingIds) {
      if (sibId === ref.project) continue
      const sibEffective = await collectEffectiveFiles(
        kv,
        this.#tree,
        prefixOf({ tenant: ref.tenant, workspace: ref.workspace, project: sibId })
      )
      if (sibEffective.files.size > 0) {
        siblings.set(sibId, sibEffective.files)
        cacheKeyParts.push(`${sibId}:${sibEffective.treeHash}`)
      }
    }
    /** Scoped cache key tying tree content hash (and sibling libraries) to this project. */
    const cacheKey = cacheKeyParts.join('|')
    /** Cached host graph when present. */
    let compiled = this.#cache.get(cacheKey)
    /** Whether this read was served from the content-hash cache. */
    const cached = compiled !== undefined
    if (compiled === undefined) {
      compiled = await compileHostGraph(ref, effective.files, siblings)
      this.#rebuildCount += 1
      if (this.#cache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = this.#cache.keys().next().value
        if (oldestKey !== undefined) this.#cache.delete(oldestKey)
      }
      this.#cache.set(cacheKey, compiled)
    }
    return {
      prefix,
      rev: effective.rev,
      draftVersion: effective.draftVersion,
      treeHash: effective.treeHash,
      cached,
      compiled
    }
  }

  /**
   * Reads the cached relationship graph for `ref` (matching `buildGraph`/`graph_overview` 1:1) and
   * overlays live version, build, and env pointers.
   */
  async readMap(kv: ICatalogKv, ref: IProjectRef): Promise<IProjectMapResponse> {
    const { prefix, rev, draftVersion, treeHash, cached, compiled } = await this.#getCompiled(
      kv,
      ref
    )
    /** Stored build records for this project. */
    const buildRows = await kv.scan<IBuildRecord>(DeliveryKey.buildPrefix(prefix))
    /** Stored environment delivery state for this project. */
    const envState = await kv.json<IEnvDeliveryState>(DeliveryKey.envs(prefix))
    /** Compact build summaries for the overlay payload. */
    const builds: IProjectMapBuildSummary[] = []
    for (const row of buildRows) {
      const record = row.value
      builds.push({
        id: record.id,
        rev: record.rev,
        status: record.status,
        ...(record.artifactHash === undefined ? {} : { artifactHash: record.artifactHash })
      })
    }
    /** Active environment pointers keyed by environment name. */
    const envs: Record<string, IProjectMapEnvPointer> = {}
    // Bounded compile-time constant (`ENVIRONMENTS` has 3 entries: dev, staging, prod).
    for (const env of ENVIRONMENTS) {
      const ptr = envState?.pointers[env]
      if (ptr === undefined) continue
      envs[env] = { buildId: ptr.buildId, artifactHash: ptr.artifactHash, seq: ptr.seq }
    }

    return {
      project: ref.project,
      treeHash,
      cached,
      nodes: compiled.nodes,
      edges: compiled.edges,
      problems: compiled.problems,
      overlay: {
        rev,
        draftVersion,
        treeHash,
        builds,
        envs
      }
    }
  }

  /**
   * Reads full per-node inspector details (contract, grouped incoming/outgoing relations, used-by)
   * for `address` from the cached host graph. Throws `SCOPE_NOT_FOUND` when absent.
   */
  async readNode(
    kv: ICatalogKv,
    ref: IProjectRef,
    address: string
  ): Promise<IProjectMapNodeDetail> {
    const { compiled } = await this.#getCompiled(kv, ref)
    const node = compiled.nodeById.get(address)
    if (node === undefined) throw new CatalogFailure(Code.scopeNotFound)
    const incomingRaw: { readonly edgeKind: string; readonly item: IProjectMapRelationItem }[] = []
    const outgoingRaw: { readonly edgeKind: string; readonly item: IProjectMapRelationItem }[] = []
    const usedBy: IProjectMapRelationItem[] = []
    const seenUsedBy = new Set<string>()

    for (const edge of compiled.edges) {
      if (edge.to === address) {
        const peer = compiled.nodeById.get(edge.from)
        const item: IProjectMapRelationItem = {
          id: edge.from,
          kind: peer?.kind ?? edge.from.split(':')[0] ?? 'unit',
          label: peer?.label ?? edge.from,
          ...(peer?.title === undefined ? {} : { title: peer.title }),
          ...(peer?.path === undefined ? {} : { path: peer.path }),
          ...(edge.label === undefined ? {} : { edgeLabel: edge.label })
        }
        incomingRaw.push({ edgeKind: edge.kind, item })
        if (!seenUsedBy.has(edge.from)) {
          seenUsedBy.add(edge.from)
          usedBy.push(item)
        }
      }
      if (edge.from === address) {
        const peer = compiled.nodeById.get(edge.to)
        outgoingRaw.push({
          edgeKind: edge.kind,
          item: {
            id: edge.to,
            kind: peer?.kind ?? edge.to.split(':')[0] ?? 'unit',
            label: peer?.label ?? edge.to,
            ...(peer?.title === undefined ? {} : { title: peer.title }),
            ...(peer?.path === undefined ? {} : { path: peer.path }),
            ...(edge.label === undefined ? {} : { edgeLabel: edge.label })
          }
        })
      }
    }

    return {
      node,
      contract: compiled.contractById.get(address) ?? null,
      incoming: groupRelations(incomingRaw),
      outgoing: groupRelations(outgoingRaw),
      usedBy
    }
  }
}
