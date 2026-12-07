/**
 * Unified Material Management Center service (`@migaia/part-service`).
 *
 * Exposes all 26 code-derived metadata kinds (`METADATA_TAXONOMY`) across all 4 scopes (`project`,
 * `workspace`, `tenant`, `platform`) with per-item detail (`contract_get` + read-only source +
 * grouped relations/used-by linking directly to the 3D map).
 */
import { existsSync, readFileSync } from 'node:fs'
import {
  buildGraph,
  collectProjectMessageTables,
  expandLocalizedMessageRef,
  extractUnitDescription,
  extractUnitMessageCatalogs,
  extractUnitTitle,
  materialMajors,
  METADATA_TAXONOMY,
  scanProject,
  unitKey,
  type ILocalizedText,
  type IMetadataTaxonomyEntry
} from '@migaia/part-host'
import { prefixOf, type IProjectRef } from './project-core.ts'
import { sanitizePublicPath, type ProjectMapService } from './project-map.ts'
import { dropStage, stageProject } from './project-stage.ts'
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
  readonly title?: ILocalizedText
  readonly summary?: string
  readonly description?: ILocalizedText
  readonly version?: string
  /** Current major of a part or hook. */
  readonly major?: number
  /** Usages of a part or hook written for an older major; `partom migrate` rewrites them. */
  readonly outdatedUsages?: number
}

/** One theme colour token row extracted from a project's `themes/*.ts` unit. */
export type IMaterialThemeTokenRow = {
  readonly name: string
  readonly dark: string
  readonly light: string
}

/** One bilingual message entry extracted from a project's `messages/*.ts` unit. */
export type IMaterialMessageRow = {
  readonly key: string
  readonly zh: string
  readonly en: string
}

/** Matches CSS colour values suitable for swatch display in `TianshuTokenSwatches`. */
const COLOR_VALUE_PATTERN =
  /^(?:oklch|oklab|rgb|rgba|hsl|hsla|hwb|lab|lch|color|color-mix)\(|^#[0-9a-f]{3,8}$/i

/** Returns true when `title` contains the lower-cased search query `q` in any locale. */
function titleMatchesQuery(title: ILocalizedText | undefined, q: string): boolean {
  if (title === undefined) return false
  if (typeof title === 'string') return title.toLowerCase().includes(q)
  if ('$t' in title && typeof title.$t === 'string') return title.$t.toLowerCase().includes(q)
  for (const val of Object.values(title)) {
    if (typeof val === 'string' && val.toLowerCase().includes(q)) return true
  }
  return false
}

/** Extracts a unit's declared version when present on its config. */
function extractUnitVersion(config: unknown): string | undefined {
  if (typeof config !== 'object' || config === null) return undefined
  const rec = config as Record<string, unknown>
  return typeof rec.version === 'string' && rec.version.trim() !== ''
    ? rec.version.trim()
    : undefined
}

/** Material Management Center list & detail service. */
export class MaterialCenterService {
  /** Shared project tree store. */
  readonly #tree = new ProjectTreeStore()

  /** Lists all metadata items for `ref` alongside the 26-kind code-derived `METADATA_TAXONOMY`. */
  async list(
    kv: ICatalogKv,
    ref: IProjectRef,
    filters?: { readonly kind?: string; readonly scope?: string; readonly q?: string }
  ): Promise<{
    readonly taxonomy: readonly IMetadataTaxonomyEntry[]
    readonly items: readonly IMaterialCenterItem[]
    readonly themeTokens: readonly IMaterialThemeTokenRow[]
    readonly messages: readonly IMaterialMessageRow[]
  }> {
    /** The project staged with the workspace libraries it names. */
    const staged = await stageProject(kv, ref, true)
    try {
      const project = await scanProject(staged.dir)
      const graph = buildGraph(project)
      /** Flattened project message tables used to expand `{ $t }` titles/descriptions. */
      const msgTables = collectProjectMessageTables(project)
      /** Current majors and outdated usage counts of part and hook units. */
      const majors = materialMajors(project)
      /** Incoming reference counts per node address in O(E). */
      const usedByCounts = new Map<string, number>()
      for (const edge of graph.edges) {
        usedByCounts.set(edge.to, (usedByCounts.get(edge.to) ?? 0) + 1)
      }

      const items: IMaterialCenterItem[] = []
      const themeTokens: IMaterialThemeTokenRow[] = []
      const seenTokens = new Set<string>()
      const messages: IMaterialMessageRow[] = []
      const seenMessages = new Set<string>()

      for (const unit of project.units.values()) {
        const scope: IMaterialCenterItem['scope'] =
          unit.origin === 'plugin'
            ? 'platform'
            : unit.origin === 'library'
              ? 'workspace'
              : 'project'
        const addr = unitKey(unit.kind, unit.id)
        const title = expandLocalizedMessageRef(extractUnitTitle(unit.config), msgTables)
        const description = expandLocalizedMessageRef(
          extractUnitDescription(unit.config),
          msgTables
        )
        const version = extractUnitVersion(unit.config)
        /** Major of a part or hook unit. */
        const major = majors.get(addr)
        items.push({
          address: addr,
          id: unit.id,
          kind: unit.kind,
          scope,
          path:
            sanitizePublicPath(unit.path, {
              projectDir: staged.dir,
              origin: unit.origin,
              source: unit.source
            }) ?? unit.path,
          ...(unit.source === undefined ? {} : { source: unit.source }),
          usedByCount: usedByCounts.get(addr) ?? 0,
          ...(title === undefined ? {} : { title }),
          ...(description === undefined ? {} : { description }),
          ...(version === undefined ? {} : { version }),
          ...(major === undefined ? {} : major)
        })

        if (unit.origin === 'project' && unit.config.kind === 'theme') {
          const darkTokens = unit.config.tokens.dark ?? {}
          const lightTokens = unit.config.tokens.light ?? {}
          const allNames = new Set([...Object.keys(darkTokens), ...Object.keys(lightTokens)])
          for (const tokenName of allNames) {
            if (seenTokens.has(tokenName)) continue
            const darkVal = darkTokens[tokenName] ?? ''
            const lightVal = lightTokens[tokenName] ?? ''
            if (!COLOR_VALUE_PATTERN.test(darkVal) && !COLOR_VALUE_PATTERN.test(lightVal)) continue
            seenTokens.add(tokenName)
            themeTokens.push({ name: tokenName, dark: darkVal, light: lightVal })
          }
        }

        if (unit.origin === 'project' && unit.config.kind === 'messages') {
          const catalogs = extractUnitMessageCatalogs(unit)
          if (catalogs !== undefined) {
            const zhMap = catalogs.zh ?? {}
            const enMap = catalogs.en ?? {}
            const allKeys = new Set([...Object.keys(zhMap), ...Object.keys(enMap)])
            for (const msgKey of allKeys) {
              if (seenMessages.has(msgKey)) continue
              seenMessages.add(msgKey)
              messages.push({
                key: msgKey,
                zh: zhMap[msgKey] ?? '',
                en: enMap[msgKey] ?? ''
              })
            }
          }
        }
      }
      for (const page of project.pages) {
        const addr = `page:${page.id}`
        const rawPageTitle = (page as { readonly title?: ILocalizedText }).title
        const title = expandLocalizedMessageRef(rawPageTitle, msgTables)
        items.push({
          address: addr,
          id: page.id,
          kind: 'page',
          scope: 'project',
          path:
            sanitizePublicPath(page.path, { projectDir: staged.dir, origin: 'project' }) ??
            page.path,
          usedByCount: usedByCounts.get(addr) ?? 0,
          ...(title === undefined ? {} : { title }),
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
            sanitizePublicPath(frag.path, { projectDir: staged.dir, origin: frag.origin }) ??
            frag.path,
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
            item.path.toLowerCase().includes(q) ||
            titleMatchesQuery(item.title, q))
      )
      return { taxonomy: METADATA_TAXONOMY, items: filtered, themeTokens, messages }
    } finally {
      dropStage(staged)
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
