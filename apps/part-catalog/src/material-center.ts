/**
 * Unified Material Management Center service (`@migaia/part-catalog`).
 *
 * Exposes all 25 code-derived metadata kinds (`METADATA_TAXONOMY`) across all 4 scopes (`project`,
 * `workspace`, `tenant`, `platform`) with per-item detail (`contract_get` + read-only source +
 * grouped relations/used-by linking directly to the 3D map).
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  buildGraph,
  METADATA_TAXONOMY,
  scanProject,
  unitKey,
  type IMetadataTaxonomyEntry
} from '@migaia/part-host'
import { prefixOf, type IProjectRef } from './project-core.ts'
import { sanitizePublicPath, type ProjectMapService } from './project-map.ts'
import { ProjectTreeStore } from './project-tree/index.ts'
import type { ICatalogKv } from './store.ts'

/** One item listed in the Material Management Center. */
export type IMaterialCenterItem = {
  readonly address: string
  readonly id: string
  readonly kind: string
  readonly scope: 'project' | 'workspace' | 'tenant' | 'platform'
  readonly path: string
  readonly source?: string
  readonly usedByCount: number
  readonly summary?: string
}

/** Material Management Center list & detail service. */
export class MaterialCenterService {
  /** Shared project tree store. */
  readonly #tree = new ProjectTreeStore()

  /** Lists all metadata items for `ref` alongside the 25-kind code-derived `METADATA_TAXONOMY`. */
  async list(
    kv: ICatalogKv,
    ref: IProjectRef,
    filters?: { readonly kind?: string; readonly scope?: string; readonly q?: string }
  ): Promise<{
    readonly taxonomy: readonly IMetadataTaxonomyEntry[]
    readonly items: readonly IMaterialCenterItem[]
  }> {
    const prefix = prefixOf(ref)
    const head = await this.#tree.readHead(kv, prefix)
    const dir = mkdtempSync(join(tmpdir(), 'part-catalog-mc-'))
    try {
      for (const entry of Object.values(head.files)) {
        const blob = await this.#tree.readBlob(kv, prefix, entry.hash)
        if (blob === null) continue
        const target = join(dir, entry.path)
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, blob)
      }
      if (!('part.project.json' in head.files)) {
        writeFileSync(
          join(dir, 'part.project.json'),
          JSON.stringify({ org: ref.tenant, project: ref.project })
        )
      }
      const project = await scanProject(dir)
      const graph = buildGraph(project)
      /** Incoming reference counts per node address in O(E). */
      const usedByCounts = new Map<string, number>()
      for (const edge of graph.edges) {
        usedByCounts.set(edge.to, (usedByCounts.get(edge.to) ?? 0) + 1)
      }

      const items: IMaterialCenterItem[] = []
      for (const unit of project.units.values()) {
        const scope: IMaterialCenterItem['scope'] =
          unit.origin === 'plugin'
            ? 'platform'
            : unit.origin === 'library'
              ? 'workspace'
              : 'project'
        const addr = unitKey(unit.kind, unit.id)
        items.push({
          address: addr,
          id: unit.id,
          kind: unit.kind,
          scope,
          path:
            sanitizePublicPath(unit.path, {
              projectDir: dir,
              origin: unit.origin,
              source: unit.source
            }) ?? unit.path,
          ...(unit.source === undefined ? {} : { source: unit.source }),
          usedByCount: usedByCounts.get(addr) ?? 0
        })
      }
      for (const page of project.pages) {
        const addr = `page:${page.id}`
        items.push({
          address: addr,
          id: page.id,
          kind: 'page',
          scope: 'project',
          path: sanitizePublicPath(page.path, { projectDir: dir, origin: 'project' }) ?? page.path,
          usedByCount: usedByCounts.get(addr) ?? 0,
          summary: page.route
        })
      }
      for (const frag of project.fragments?.values() ?? []) {
        const addr = `fragment:${frag.id}`
        items.push({
          address: addr,
          id: frag.id,
          kind: 'fragment',
          scope: frag.origin === 'plugin' ? 'platform' : 'project',
          path:
            sanitizePublicPath(frag.path, { projectDir: dir, origin: frag.origin }) ?? frag.path,
          usedByCount: usedByCounts.get(addr) ?? 0
        })
      }

      const q = filters?.q?.trim().toLowerCase() ?? ''
      const filtered = items.filter(
        (item) =>
          (filters?.kind === undefined || filters.kind === '' || item.kind === filters.kind) &&
          (filters?.scope === undefined || filters.scope === '' || item.scope === filters.scope) &&
          (q.length === 0 ||
            item.id.toLowerCase().includes(q) ||
            item.address.toLowerCase().includes(q) ||
            item.path.toLowerCase().includes(q))
      )
      return { taxonomy: METADATA_TAXONOMY, items: filtered }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  /** Returns full detail for one material address (inspector + read-only source + taxonomy entry). */
  async detail(kv: ICatalogKv, maps: ProjectMapService, ref: IProjectRef, address: string) {
    const nodeDetail = await maps.readNode(kv, ref, address)
    const prefix = prefixOf(ref)
    const head = await this.#tree.readHead(kv, prefix)
    let source: string | null = null
    const path = nodeDetail.node.path
    if (path !== undefined) {
      const fileEntry = head.files[path]
      if (fileEntry !== undefined) {
        const blob = await this.#tree.readBlob(kv, prefix, fileEntry.hash)
        if (blob !== null) source = new TextDecoder().decode(blob)
      } else if (existsSync(path)) {
        source = readFileSync(path, 'utf8')
      }
    }
    const taxonomyEntry = METADATA_TAXONOMY.find((t) => t.id === nodeDetail.node.kind) ?? null
    return {
      ...nodeDetail,
      source,
      taxonomyEntry
    }
  }
}
