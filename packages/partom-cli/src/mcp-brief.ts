/**
 * Brief answers for agents: the default shape of every reading tool. A graph item shrinks to its
 * address, title and place in the source; long lists are cut and `omitted` says how many entries
 * are missing; a tried edit comes back as changed lines. `detail: 'full'` skips all of this.
 */
import { MAX_TREE_NODES } from '@migaia/part-host'
import { lineDiff } from './line-diff.ts'

/** List entries a brief answer keeps per list unless the agent passes `limit`. */
export const BRIEF_LIST_LIMIT = 20
/** Project units per kind the brief overview names. */
const OVERVIEW_LIMIT = 60
/** Units a brief catalog or search page holds, as many as a page tree may have nodes. */
export const BRIEF_PAGE_LIMIT = MAX_TREE_NODES

/** Plain answer object. */
type IAnswer = Readonly<Record<string, unknown>>

/** True for a JSON object that is not an array. */
function isAnswer(value: unknown): value is IAnswer {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** `file:line` of a location, or undefined without one. */
function placeOf(loc: unknown): string | undefined {
  if (!isAnswer(loc) || typeof loc.file !== 'string') return undefined
  return typeof loc.line === 'number' ? `${loc.file}:${loc.line}` : loc.file
}

/** True when `value` describes a graph item (`{ key, kind, id, path, … }`). */
function isGraphItem(value: IAnswer): boolean {
  return (
    typeof value.key === 'string' && typeof value.kind === 'string' && typeof value.id === 'string'
  )
}

/** Address, id, title and place of a described graph item. */
function briefItem(item: IAnswer): IAnswer {
  return {
    key: item.key,
    id: item.id,
    ...(item.title === undefined ? {} : { title: item.title }),
    at: placeOf(item.loc) ?? item.path
  }
}

/** Shortens every graph item and list inside `value`, keeping `limit` entries per list. */
export function briefAnswer(value: unknown, limit: number): unknown {
  if (Array.isArray(value)) return value.slice(0, limit).map((entry) => briefAnswer(entry, limit))
  if (!isAnswer(value)) return value
  if (isGraphItem(value)) return briefItem(value)
  return briefFields(value, limit)
}

/** Shortens each field of `value`; `omitted` counts the entries cut per list. */
function briefFields(value: IAnswer, limit: number): IAnswer {
  const out: Record<string, unknown> = {}
  /** Entries cut per list field. */
  const omitted: Record<string, number> = {}
  for (const [name, field] of Object.entries(value)) {
    out[name] = briefAnswer(field, limit)
    if (Array.isArray(field) && field.length > limit) omitted[name] = field.length - limit
  }
  return Object.keys(omitted).length === 0 ? out : { ...out, omitted }
}

/** Count of `items` per result of `groupOf`. */
function countBy<T>(items: readonly T[], groupOf: (item: T) => string): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const item of items) {
    const group = groupOf(item)
    counts[group] = (counts[group] ?? 0) + 1
  }
  return counts
}

/** Page id, or `fragment:<id>` / `layout:<id>`, of a node address (`node:<tree>/<node>`). */
function treeOfNode(key: string): string {
  const path = key.slice(key.indexOf(':') + 1)
  return path.slice(0, path.lastIndexOf('/'))
}

/** Kind of an address. */
function kindOfKey(key: string): string {
  return key.slice(0, key.indexOf(':'))
}

/**
 * Brief trace: effects and stores, then which pages show a reaction and how many nodes react per
 * tree.
 */
export function briefTrace(trace: IAnswer, limit: number): IAnswer {
  const nodes = trace.affectedNodes as readonly { readonly node: { readonly key: string } }[]
  return {
    ...briefFields(trace, limit),
    affectedNodesIn: countBy(nodes, (entry) => treeOfNode(entry.node.key))
  }
}

/** Brief impact: direct users grouped per unit once, and the indirect ones counted per kind. */
export function briefImpact(impact: IAnswer, limit: number): IAnswer {
  const { direct: _direct, transitive, ...rest } = impact
  return {
    ...briefFields(rest, limit),
    transitiveByKind: countBy(
      transitive as readonly { readonly unit: { readonly key: string } }[],
      (entry) => kindOfKey(entry.unit.key)
    )
  }
}

/** One unit of the full overview. */
type IOverviewPoint = { readonly id: string; readonly title?: unknown; readonly origin?: string }

/** Brief overview: the project's own units by id, and how many each library adds per kind. */
export function briefOverview(overview: IAnswer): IAnswer {
  const points: Record<string, readonly IAnswer[]> = {}
  /** Units from libraries and plugins per kind. */
  const library: Record<string, number> = {}
  /** Project units not listed per kind. */
  const omitted: Record<string, number> = {}
  for (const [kind, units] of Object.entries(
    overview.points as Readonly<Record<string, readonly IOverviewPoint[]>>
  )) {
    if (kind === 'page') continue
    const own = units.filter((unit) => unit.origin === undefined || unit.origin === 'project')
    if (own.length > 0)
      points[kind] = own
        .slice(0, OVERVIEW_LIMIT)
        .map(({ id, title }) => (title === undefined ? { id } : { id, title }))
    if (own.length > OVERVIEW_LIMIT) omitted[kind] = own.length - OVERVIEW_LIMIT
    if (units.length > own.length) library[kind] = units.length - own.length
  }
  return {
    ...overview,
    points,
    library,
    ...(Object.keys(omitted).length === 0 ? {} : { omitted })
  }
}

/** Brief search or catalog page: each entry without what its address already says. */
export function briefPage(page: IAnswer): IAnswer {
  return { ...page, items: (page.items as readonly IAnswer[]).map(briefEntry) }
}

/** One search or catalog entry; a part lists its prop names, and `contract_get` gives their types. */
function briefEntry(entry: IAnswer): IAnswer {
  const {
    kind: _kind,
    id: _id,
    localId: _localId,
    loc,
    props,
    examples: _examples,
    ...rest
  } = entry
  return {
    ...rest,
    ...(isAnswer(props) ? { props: Object.keys(props) } : {}),
    loc
  }
}

/** One changed file of a tried edit. */
type IFileChange = {
  readonly file: string
  readonly status: string
  readonly before?: string
  readonly after?: string
}

/** Brief tried edit: changed lines per file, and only check findings that are errors. */
export function briefDryRun(tried: IAnswer): IAnswer {
  const check = tried.check as {
    readonly ok: boolean
    readonly problems: readonly unknown[]
    readonly findings: readonly { readonly level: string }[]
  }
  const errors = check.findings.filter((finding) => finding.level === 'error')
  return {
    ...tried,
    diffs: (tried.diffs as readonly IFileChange[]).map(({ file, status, before, after }) => ({
      file,
      status,
      diff: lineDiff(before ?? '', after ?? '')
    })),
    check: { ...check, findings: errors, warnings: check.findings.length - errors.length }
  }
}
