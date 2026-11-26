/**
 * Server-side read-only cached project relationship map (`GET /t/:t/w/:w/p/:p/map`).
 *
 * Builds the project graph via `@migaia/part-host` (`scanProject` + `buildGraph`), caches the
 * compiled graph by deterministic tree content hash (automatically invalidating on any tree push,
 * draft save, or checkpoint restore), and overlays live version, build, and environment pointers.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { buildGraph, scanProject } from '@migaia/part-host'
import { DeliveryKey, type IBuildRecord, type IEnvDeliveryState } from './build/index.ts'
import { loadDraft } from './drafts.ts'
import { prefixOf, type IProjectRef } from './project-core.ts'
import { ProjectTreeStore, sha256Bytes } from './project-tree/index.ts'
import type { ICatalogKv } from './store.ts'
import { ENVIRONMENTS } from './text.ts'

/** Maximum number of cached compiled host graphs retained in memory (FIFO eviction). */
const MAX_CACHE_ENTRIES = 64

/** Shared UTF-8 encoder for tree file hashing and draft materialization. */
const ENCODER = new TextEncoder()

/** One node in the read-only project relationship map response. */
export type IProjectMapNode = {
  readonly id: string
  readonly kind: string
  readonly label: string
  readonly path?: string
  readonly meta?: Readonly<Record<string, unknown>>
}

/** One directed edge in the read-only project relationship map response. */
export type IProjectMapEdge = {
  readonly from: string
  readonly to: string
  readonly kind: string
  readonly label?: string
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

/** Cached `@migaia/part-host` graph output keyed by tree content hash. */
type ICachedHostGraph = {
  readonly nodes: readonly IProjectMapNode[]
  readonly edges: readonly IProjectMapEdge[]
  readonly problems: readonly string[]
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
    if (blob !== null) {
      files.set(entry.path, blob)
      hashEntries.push(`${entry.path}:${entry.hash}`)
    }
  }

  for (const [path, content] of Object.entries(draft.files)) {
    const bytes = ENCODER.encode(content)
    files.set(path, bytes)
    hashEntries.push(`draft:${path}:${sha256Bytes(bytes)}`)
  }

  /** Effective revision across tree head and server draft. */
  const rev = Math.max(head.rev, draft.baseRev)
  /** Content hash uniquely identifying the effective file set. */
  const treeHash = sha256Bytes(ENCODER.encode(JSON.stringify(hashEntries)))
  return { rev, draftVersion: draft.version, files, treeHash }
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
  const wsRoot = mkdtempSync(join(tmpdir(), 'part-catalog-map-'))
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
    /** Mapped graph nodes compatible with `GraphicsGraphMap`. */
    const nodes: IProjectMapNode[] = []
    for (const node of graph.nodes.values()) {
      nodes.push({
        id: node.key,
        kind: node.kind,
        label: node.id,
        path: node.path
      })
    }
    /** Mapped directed graph edges compatible with `GraphicsGraphMap`. */
    const edges: IProjectMapEdge[] = []
    for (const edge of graph.edges) {
      edges.push({
        from: edge.from,
        to: edge.to,
        kind: edge.type,
        ...(edge.label === undefined ? {} : { label: edge.label })
      })
    }
    return { nodes, edges, problems: [...graph.problems] }
  } finally {
    rmSync(wsRoot, { recursive: true, force: true })
  }
}

/**
 * Server-side read-only project map builder with content-hash caching.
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

  /**
   * Reads the cached relationship graph for `ref` and overlays live version, build, and env
   * pointers.
   */
  async readMap(kv: ICatalogKv, ref: IProjectRef): Promise<IProjectMapResponse> {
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

    /** Stored build records for this project. */
    const buildRows = await kv.scan<IBuildRecord>(DeliveryKey.buildPrefix(prefix))
    /** Stored environment delivery state for this project. */
    const envState = await kv.json<IEnvDeliveryState>(DeliveryKey.envs(prefix))
    /** Root project node identifier. */
    const rootId = `project:${ref.project}`
    /** Active version node identifier. */
    const versionId = `version:rev-${effective.rev}`
    /** Combined node list starting with the root project and version overlay. */
    const nodes: IProjectMapNode[] = [
      { id: rootId, kind: 'project', label: ref.project },
      { id: versionId, kind: 'version', label: `rev ${effective.rev}` },
      ...compiled.nodes
    ]
    /** Combined edge list starting with project -> version and project -> page edges. */
    const edges: IProjectMapEdge[] = [
      { from: rootId, to: versionId, kind: 'version' },
      ...compiled.edges
    ]
    for (const node of compiled.nodes) {
      if (node.kind === 'page') {
        edges.push({ from: rootId, to: node.id, kind: 'contains' })
      }
    }

    /** Compact build summaries for the overlay payload. */
    const builds: IProjectMapBuildSummary[] = []
    /** Known build node ids so env pointers only link to present build nodes. */
    const buildNodeIds = new Set<string>()
    for (const row of buildRows) {
      const record = row.value
      builds.push({
        id: record.id,
        rev: record.rev,
        status: record.status,
        ...(record.artifactHash === undefined ? {} : { artifactHash: record.artifactHash })
      })
      const buildNodeId = `build:${record.id}`
      buildNodeIds.add(buildNodeId)
      nodes.push({
        id: buildNodeId,
        kind: 'build',
        label: `${record.id} (${record.status})`,
        meta: { rev: record.rev, status: record.status }
      })
      edges.push({ from: versionId, to: buildNodeId, kind: 'builds' })
    }

    /** Active environment pointers keyed by environment name. */
    const envs: Record<string, IProjectMapEnvPointer> = {}
    // Bounded compile-time constant (`ENVIRONMENTS` has 3 entries: dev, staging, prod).
    for (const env of ENVIRONMENTS) {
      const ptr = envState?.pointers[env]
      if (ptr === undefined) continue
      envs[env] = { buildId: ptr.buildId, artifactHash: ptr.artifactHash, seq: ptr.seq }
      const envNodeId = `env:${env}`
      nodes.push({
        id: envNodeId,
        kind: 'env',
        label: `env:${env}`,
        meta: { buildId: ptr.buildId, artifactHash: ptr.artifactHash, seq: ptr.seq }
      })
      const targetId = `build:${ptr.buildId}`
      edges.push({
        from: buildNodeIds.has(targetId) ? targetId : versionId,
        to: envNodeId,
        kind: 'deploys'
      })
    }

    return {
      project: ref.project,
      treeHash: effective.treeHash,
      cached,
      nodes,
      edges,
      problems: compiled.problems,
      overlay: {
        rev: effective.rev,
        draftVersion: effective.draftVersion,
        treeHash: effective.treeHash,
        builds,
        envs
      }
    }
  }
}
