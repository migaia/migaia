/**
 * Agent search index, catalog queries, and address resolution (`@migaia/part-host`):
 *
 * - O(n) scan-time search over unit ids, routes, labels, columns, editor descriptions, messages, and
 *   error codes (`findInProject`).
 * - Paginated part and unit catalog (`catalogParts`, `catalogUnits`).
 * - Canonical address resolution throwing `UNKNOWN_ADDRESS` with up to 5 bounded suggestions.
 */
import {
  createUnknownAddressError,
  formatAddress,
  parseAddress,
  rankSuggestions,
  type IAddressKind,
  type IParsedAddress
} from './address.ts'
import {
  extractUnitDescription,
  extractUnitTitle,
  isRule,
  resolveLocalizedText,
  type ILocalizedText,
  type IRuleGroup
} from './define.ts'
import type { IGraph } from './graph-types.ts'
import { toRepoRelativePath, type ILocation } from './loc.ts'
import { extractUnitMessageCatalogs } from './messages.ts'
import { fragmentTreePage, layoutTreePage } from './node-layout.ts'
import { ruleAddresses, ruleAt } from './rules-units.ts'
import type { IFragmentUnit } from './scan-types.ts'
import {
  columnsOf,
  unitKey,
  type IPage,
  type IPageNode,
  type IProject,
  type IUnit
} from './scan.ts'

/** One searchable entry in the O(n) project search index. */
export type ISearchEntry = {
  readonly address: string
  readonly kind: string
  readonly id: string
  /** Optional declared localized human title (`{ zh, en }`, `{ $t }`, or string). */
  readonly title?: ILocalizedText
  /** Optional declared localized human description (`{ zh, en }`, `{ $t }`, or string). */
  readonly description?: ILocalizedText
  readonly label: string
  readonly haystack: string
  readonly loc: ILocation
}

/** Flattens a string, `$t` key, or locale dictionary into space-separated searchable tokens. */
function localizedSearchTokens(value: ILocalizedText | undefined): string {
  if (value === undefined) return ''
  if (typeof value === 'string') return value
  if ('$t' in value && typeof value.$t === 'string') return value.$t
  return Object.values(value)
    .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
    .join(' ')
}

/** Paginated list response shared by `findInProject`, `catalogParts`, and `catalogUnits`. */
export type IPaginatedResult<T> = {
  readonly items: readonly T[]
  readonly total: number
  readonly nextCursor?: string
}

/** Query options accepted by `findInProject`. */
export type IFindOptions = {
  readonly query?: string
  readonly kind?: string
  readonly limit?: number
  readonly cursor?: string
}

/** Pagination options shared by catalog queries. */
export type ICatalogOptions = {
  readonly kind?: string
  readonly origin?: 'project' | 'library' | 'plugin'
  readonly limit?: number
  readonly cursor?: string
}

/** Default page size for paginated agent list responses. */
const DEFAULT_PAGE_LIMIT = 50
/** Maximum page size to keep progressive disclosure bounded. */
const MAX_PAGE_LIMIT = 200

/** Applies cursor + limit slicing to an array in O(limit) time. */
export function paginateItems<T>(
  all: readonly T[],
  limit?: number,
  cursor?: string
): IPaginatedResult<T> {
  /** Parsed numeric start offset from opaque cursor string. */
  const offset = cursor !== undefined ? Math.max(0, Number.parseInt(cursor, 10) || 0) : 0
  /** Clamped page size. */
  const pageSize = Math.max(1, Math.min(MAX_PAGE_LIMIT, limit ?? DEFAULT_PAGE_LIMIT))
  const items = all.slice(offset, offset + pageSize)
  const nextOffset = offset + items.length
  return {
    items,
    total: all.length,
    ...(nextOffset < all.length ? { nextCursor: String(nextOffset) } : {})
  }
}

/** Resolves the primary exact `ILocation` for a scanned unit. */
export function locationOfUnit(project: IProject, unit: IUnit, fragment?: string): ILocation {
  /** Real repo-relative file path of `unit`. */
  const file = toRepoRelativePath(unit.file, project.root)
  if (fragment !== undefined) {
    const dot = fragment.indexOf('.')
    const keyName = dot > 0 ? fragment.slice(0, dot) : fragment
    const keyLoc = unit.configKeyLocs?.get(keyName) ?? unit.exportLocs?.get(fragment)
    if (keyLoc !== undefined) {
      return { file, line: keyLoc.line, column: keyLoc.column }
    }
  }
  const c = unit.config
  const matName =
    c.kind === 'effect'
      ? c.run
      : c.kind === 'derive'
        ? c.compute
        : c.kind === 'part' || c.kind === 'layout'
          ? c.component
          : c.kind === 'hook'
            ? c.use
            : undefined
  const pos = (matName !== undefined ? unit.exportLocs?.get(matName) : undefined) ?? unit.defineLoc
  return {
    file,
    line: pos?.line ?? 1,
    ...(pos?.column === undefined ? {} : { column: pos.column })
  }
}

/** Walks a page tree in O(nodes) appending node, event, binding, and column entries to `out`. */
function indexPageNodes(page: IPage, node: IPageNode, pointer: string, out: ISearchEntry[]): void {
  if (node.slot !== undefined) return
  const file = page.repoPath ?? page.path
  const ptrLoc = page.pointerLocs?.get(pointer)
  const baseLoc: ILocation = {
    file,
    line: ptrLoc?.line ?? 1,
    ...(ptrLoc?.column === undefined ? {} : { column: ptrLoc.column }),
    pointer
  }
  const nodeAddr = `node:${page.id}/${node.id}`
  const propText = node.props ? JSON.stringify(node.props) : ''
  out.push({
    address: nodeAddr,
    kind: 'node',
    id: `${page.id}/${node.id}`,
    label: `${node.id} (${node.part || node.fragment || 'node'})`,
    haystack:
      `${nodeAddr} ${node.id} ${node.part} ${node.fragment ?? ''} ${propText}`.toLowerCase(),
    loc: baseLoc
  })

  for (const ev of Object.keys(node.on ?? {})) {
    const evPtr = `${pointer}/on/${ev}`
    const evPos = page.pointerLocs?.get(evPtr) ?? ptrLoc
    out.push({
      address: `${nodeAddr}#on.${ev}`,
      kind: 'node',
      id: `${page.id}/${node.id}#on.${ev}`,
      label: `${node.id} on.${ev}`,
      haystack: `${nodeAddr}#on.${ev} ${ev} ${node.id}`.toLowerCase(),
      loc: {
        file,
        line: evPos?.line ?? 1,
        ...(evPos?.column === undefined ? {} : { column: evPos.column }),
        pointer: evPtr
      }
    })
  }

  for (const prop of Object.keys(node.bind ?? {})) {
    const bindPtr = `${pointer}/bind/${prop}`
    const bindPos = page.pointerLocs?.get(bindPtr) ?? ptrLoc
    out.push({
      address: `${nodeAddr}#bind.${prop}`,
      kind: 'node',
      id: `${page.id}/${node.id}#bind.${prop}`,
      label: `${node.id} bind.${prop}`,
      haystack: `${nodeAddr}#bind.${prop} ${prop} ${node.id}`.toLowerCase(),
      loc: {
        file,
        line: bindPos?.line ?? 1,
        ...(bindPos?.column === undefined ? {} : { column: bindPos.column }),
        pointer: bindPtr
      }
    })
  }

  const cols = columnsOf(node)
  for (let i = 0; i < cols.length; i += 1) {
    const col = cols[i]
    const colKey = col.field || String(i)
    const colPtr = `${pointer}/props/columns/${i}`
    const colPos = page.pointerLocs?.get(colPtr) ?? ptrLoc
    out.push({
      address: `${nodeAddr}#col.${colKey}`,
      kind: 'node',
      id: `${page.id}/${node.id}#col.${colKey}`,
      label: `${node.id} column ${col.header || colKey}`,
      haystack:
        `${nodeAddr}#col.${colKey} ${node.id} column ${col.field} ${col.header} ${col.cell ?? ''}`.toLowerCase(),
      loc: {
        file,
        line: colPos?.line ?? 1,
        ...(colPos?.column === undefined ? {} : { column: colPos.column }),
        pointer: colPtr
      }
    })
  }

  const children = node.children ?? []
  for (let i = 0; i < children.length; i += 1) {
    indexPageNodes(page, children[i], `${pointer}/children/${i}`, out)
  }
}

/** Appends a fragment, its declared slots and the nodes of its tree to `out` in O(nodes). */
function indexFragment(project: IProject, fragment: IFragmentUnit, out: ISearchEntry[]): void {
  const address = `fragment:${fragment.id}`
  const loc: ILocation = { file: toRepoRelativePath(fragment.file, project.root), line: 1 }
  const props = Object.keys(fragment.definition.props ?? {}).join(' ')
  out.push({
    address,
    kind: 'fragment',
    id: fragment.id,
    label: fragment.id,
    haystack: `${address} ${fragment.path} ${props}`.toLowerCase(),
    loc
  })
  for (const [name, spec] of Object.entries(fragment.definition.slots ?? {})) {
    const slot = `slot:${fragment.id}#${name}`
    out.push({
      address: slot,
      kind: 'slot',
      id: `${fragment.id}#${name}`,
      label: spec.description ? `${name} — ${spec.description}` : name,
      haystack: `${slot} ${spec.description ?? ''}`.toLowerCase(),
      loc
    })
  }
  const page = fragmentTreePage(fragment)
  if (page !== undefined) indexPageNodes(page, page.root, '/root', out)
}

/** Appends every rule of `group`, found by its path, its title in any language or its value. */
function indexRules(
  unit: IUnit,
  group: IRuleGroup,
  prefix: string,
  loc: ILocation,
  out: ISearchEntry[]
): void {
  for (const [name, entry] of Object.entries(group)) {
    /** Dotted path of the entry. */
    const path = `${prefix}${name}`
    if (!isRule(entry)) {
      indexRules(unit, entry, `${path}.`, loc, out)
      continue
    }
    const id = `${unit.id}#${path}`
    const value = JSON.stringify(entry.value)
    out.push({
      address: `rules:${id}`,
      kind: 'rules',
      id,
      title: entry.title,
      ...(entry.description === undefined ? {} : { description: entry.description }),
      label: `${path} = ${value} — ${resolveLocalizedText(entry.title, 'en')}`,
      haystack:
        `rules:${id} ${localizedSearchTokens(entry.title)} ${localizedSearchTokens(entry.description)} ${value} ${entry.unit ?? ''}`.toLowerCase(),
      loc
    })
  }
}

/**
 * How closely `entry` matches `query`: 0 when its id is the query, 1 when its id starts with it, 2
 * otherwise. The id counts without its library, page or owner prefix.
 */
function matchRank(entry: ISearchEntry, query: string): 0 | 1 | 2 {
  const id = entry.id.toLowerCase()
  const name = id.slice(Math.max(id.lastIndexOf(':'), id.lastIndexOf('/')) + 1)
  if (id === query || name === query) return 0
  return name.startsWith(query) ? 1 : 2
}

/** Builds an O(n) search index across all units, pages, nodes, columns, error codes, and messages. */
export function buildSearchIndex(project: IProject): readonly ISearchEntry[] {
  /** Collected search entries in deterministic scan order. */
  const out: ISearchEntry[] = []
  for (const unit of project.units.values()) {
    const address = unitKey(unit.kind, unit.id)
    const loc = locationOfUnit(project, unit)
    /** Declared localized title on the unit config, if any. */
    const title = extractUnitTitle(unit.config as unknown as Readonly<Record<string, unknown>>)
    /** Declared localized description on the unit config, if any. */
    const description = extractUnitDescription(
      unit.config as unknown as Readonly<Record<string, unknown>>
    )
    /** Flattened multilingual search tokens for title and description. */
    const titleTokens = localizedSearchTokens(title)
    const descTokens = localizedSearchTokens(description)
    /** Single-locale description text used for backward-compatible search labels. */
    const descLabel = resolveLocalizedText(description, 'en')
    out.push({
      address,
      kind: unit.kind,
      id: unit.id,
      ...(title === undefined ? {} : { title }),
      ...(description === undefined ? {} : { description }),
      label: descLabel ? `${unit.id} — ${descLabel}` : unit.id,
      haystack:
        `${address} ${unit.id} ${unit.localId} ${unit.path} ${titleTokens} ${descTokens}`.toLowerCase(),
      loc
    })
    if (unit.config.kind === 'rules')
      indexRules(unit, unit.config.rules, '', locationOfUnit(project, unit, 'rules'), out)
    if (unit.config.kind === 'errors') {
      for (const [code, spec] of Object.entries(unit.config.codes)) {
        const errAddr = `${address}#${code}`
        out.push({
          address: errAddr,
          kind: 'errors',
          id: `${unit.id}#${code}`,
          label: `${code}: ${spec.message}`,
          haystack: `${errAddr} ${code} ${spec.message}`.toLowerCase(),
          loc: locationOfUnit(project, unit, 'codes')
        })
      }
    }
    /** Layout tree as a page, so its regions are found as `node:layout:<id>/<nodeId>`. */
    const layoutPage = layoutTreePage(unit)
    if (layoutPage !== undefined) indexPageNodes(layoutPage, layoutPage.root, '/root', out)
    if (unit.config.kind === 'messages') {
      /** Extracted locale-to-key message catalog tables for this `messages` unit. */
      const catalogs = extractUnitMessageCatalogs(unit)
      if (catalogs !== undefined) {
        for (const [locale, dict] of Object.entries(catalogs)) {
          for (const [msgKey, msgText] of Object.entries(dict)) {
            const msgAddr = `${address}#${msgKey}`
            out.push({
              address: msgAddr,
              kind: 'messages',
              id: `${unit.id}#${msgKey}`,
              label: `${msgKey} (${locale}): ${msgText}`,
              haystack: `${msgAddr} ${msgKey} ${msgText}`.toLowerCase(),
              loc: locationOfUnit(project, unit, unit.config.catalogs)
            })
          }
        }
      }
    }
  }
  for (const fragment of project.fragments.values()) indexFragment(project, fragment, out)
  for (const page of project.pages) {
    const pageAddr = `page:${page.id}`
    const route = page.route ?? `/${page.id}`
    out.push({
      address: pageAddr,
      kind: 'page',
      id: page.id,
      label: `${page.id} (${route})`,
      haystack: `${pageAddr} ${page.id} ${route} ${page.title ?? ''}`.toLowerCase(),
      loc: { file: page.repoPath ?? page.path, line: 1, pointer: '/' }
    })
    indexPageNodes(page, page.root, '/root', out)
  }
  return out
}

/** Searches the project index by tokenized text query and optional kind, with cursor pagination. */
export function findInProject(
  project: IProject,
  options: IFindOptions = {}
): IPaginatedResult<Omit<ISearchEntry, 'haystack'>> {
  const index = buildSearchIndex(project)
  const rawQuery = (options.query ?? '').trim().toLowerCase()
  const tokens = rawQuery.length === 0 ? [] : rawQuery.split(/\s+/).filter(Boolean)
  /** Entries matching the optional `kind` and every query token, grouped by `matchRank`. */
  const matched: Omit<ISearchEntry, 'haystack'>[][] = [[], [], []]
  for (const entry of index) {
    if (options.kind !== undefined && options.kind.length > 0 && entry.kind !== options.kind) {
      continue
    }
    let allMatch = true
    for (const tok of tokens) {
      if (!entry.haystack.includes(tok)) {
        allMatch = false
        break
      }
    }
    if (!allMatch) continue
    matched[matchRank(entry, rawQuery)].push({
      address: entry.address,
      kind: entry.kind,
      id: entry.id,
      ...(entry.title === undefined ? {} : { title: entry.title }),
      ...(entry.description === undefined ? {} : { description: entry.description }),
      label: entry.label,
      loc: entry.loc
    })
  }
  return paginateItems(matched.flat(), options.limit, options.cursor)
}

/** Returns a paginated catalog of all parts available to the project with typed props/events/slots. */
export function catalogParts(project: IProject, options: ICatalogOptions = {}) {
  const parts: Record<string, unknown>[] = []
  for (const unit of project.units.values()) {
    if (unit.config.kind !== 'part') continue
    if (options.origin !== undefined && unit.origin !== options.origin) continue
    /** Declared localized title and description extracted from `editor.*` or top-level config. */
    const title = extractUnitTitle(unit.config as unknown as Readonly<Record<string, unknown>>)
    const description = extractUnitDescription(
      unit.config as unknown as Readonly<Record<string, unknown>>
    )
    parts.push({
      address: `part:${unit.id}`,
      id: unit.id,
      localId: unit.localId,
      ...(title === undefined ? {} : { title }),
      origin: unit.origin,
      ...(unit.source === undefined ? {} : { source: unit.source }),
      component: unit.config.component,
      ...(description === undefined ? {} : { description }),
      ...(unit.config.examples === undefined ? {} : { examples: unit.config.examples }),
      container: unit.config.container === true,
      ...(unit.config.role === undefined ? {} : { role: unit.config.role }),
      props: unit.config.props,
      events: unit.config.events,
      ...(unit.config.eventPayloads === undefined
        ? {}
        : { eventPayloads: unit.config.eventPayloads }),
      ...(unit.config.slots === undefined ? {} : { slots: unit.config.slots }),
      ...(unit.config.allowedParents === undefined
        ? {}
        : { allowedParents: unit.config.allowedParents }),
      ...(unit.config.allowedChildren === undefined
        ? {}
        : { allowedChildren: unit.config.allowedChildren }),
      loc: locationOfUnit(project, unit)
    })
  }
  return paginateItems(parts, options.limit, options.cursor)
}

/** Returns a paginated catalog of project units with concise contract summaries. */
export function catalogUnits(project: IProject, options: ICatalogOptions = {}) {
  const items: Record<string, unknown>[] = []
  for (const unit of project.units.values()) {
    if (options.kind !== undefined && options.kind.length > 0 && unit.kind !== options.kind) {
      continue
    }
    if (options.origin !== undefined && unit.origin !== options.origin) continue
    /** Declared localized title and description for this unit, if any. */
    const title = extractUnitTitle(unit.config as unknown as Readonly<Record<string, unknown>>)
    const description = extractUnitDescription(
      unit.config as unknown as Readonly<Record<string, unknown>>
    )
    items.push({
      address: unitKey(unit.kind, unit.id),
      kind: unit.kind,
      id: unit.id,
      ...(title === undefined ? {} : { title }),
      ...(description === undefined ? {} : { description }),
      origin: unit.origin,
      ...(unit.source === undefined ? {} : { source: unit.source }),
      exports: [...unit.exports],
      loc: locationOfUnit(project, unit)
    })
  }
  return paginateItems(items, options.limit, options.cursor)
}

/** Most addresses an unknown address answer suggests. */
const SUGGESTION_LIMIT = 5

/** Addresses of the nodes called `nodeId` in any page, fragment or layout. */
function nodesNamed(graph: IGraph, nodeId: string): readonly string[] {
  return graph.nodes
    .filter((node) => node.kind === 'node' && parseAddress(node.key).nodeId === nodeId)
    .map((node) => node.key)
}

/** Collects all canonical addresses of `kind` present in `project` and `graph` in O(V). */
function candidatesOfKind(project: IProject, graph: IGraph, kind: IAddressKind): readonly string[] {
  const out: string[] = []
  if (kind === 'page') {
    for (const p of project.pages) out.push(`page:${p.id}`)
    return out
  }
  if (kind === 'fragment') {
    for (const f of project.fragments.values()) out.push(`fragment:${f.id}`)
    return out
  }
  if (kind === 'node' || kind === 'slot') {
    for (const n of graph.nodes) {
      if (n.kind === kind) out.push(n.key)
    }
    return out
  }
  for (const u of project.units.values()) {
    if (u.kind === kind) out.push(unitKey(u.kind, u.id))
  }
  return out
}

/**
 * Validates that `rawAddress` exists in `project`/`graph` and returns its parsed form and exact
 * `ILocation`. Throws coded `UNKNOWN_ADDRESS` with up to 5 same-kind suggestions when missing.
 */
export function resolveAddressOrThrow(
  project: IProject,
  graph: IGraph,
  rawAddress: string
): { readonly parsed: IParsedAddress; readonly canonical: string; readonly loc: ILocation } {
  const parsed = parseAddress(rawAddress)
  /** Graph key: the whole address of a slot, the address before `#` of anything else. */
  const baseKey = formatAddress(
    parsed.kind === 'slot' ? parsed : { ...parsed, fragment: undefined }
  )

  if (parsed.kind === 'page') {
    const page = project.pages.find((p) => p.id === parsed.id)
    if (page !== undefined) {
      return {
        parsed,
        canonical: formatAddress(parsed),
        loc: { file: page.repoPath ?? page.path, line: 1, pointer: '/' }
      }
    }
  } else if (parsed.kind === 'fragment') {
    const frag = project.fragments.get(parsed.id)
    if (frag !== undefined) {
      return {
        parsed,
        canonical: formatAddress(parsed),
        loc: { file: toRepoRelativePath(frag.file, project.root), line: 1 }
      }
    }
  } else if (parsed.kind === 'node' || parsed.kind === 'slot') {
    const found = graph.nodes.find((n) => n.key === baseKey)
    if (found !== undefined) {
      return {
        parsed,
        canonical: formatAddress(parsed),
        loc: found.loc ?? { file: found.path, line: 1 }
      }
    }
  } else {
    const unit = project.units.get(baseKey)
    if (unit?.config.kind === 'rules' && parsed.fragment !== undefined) {
      // Agents ask for one rule of a large unit, so a wrong path is answered with the right ones.
      if (ruleAt(unit.config, parsed.fragment) === undefined)
        throw createUnknownAddressError(
          rawAddress,
          rankSuggestions(
            formatAddress(parsed),
            ruleAddresses(unit.id, unit.config),
            SUGGESTION_LIMIT
          )
        )
    }
    if (unit !== undefined) {
      return {
        parsed,
        canonical: formatAddress(parsed),
        loc: locationOfUnit(project, unit, parsed.fragment)
      }
    }
  }

  /** Same node id in another page or fragment: where a moved node lives now. */
  const moved =
    parsed.nodeId === undefined ? [] : nodesNamed(graph, parsed.nodeId).slice(0, SUGGESTION_LIMIT)
  const close = rankSuggestions(
    baseKey,
    candidatesOfKind(project, graph, parsed.kind),
    SUGGESTION_LIMIT
  )
  const suggestions = [...new Set([...moved, ...close])].slice(0, SUGGESTION_LIMIT)
  throw createUnknownAddressError(rawAddress, suggestions)
}
