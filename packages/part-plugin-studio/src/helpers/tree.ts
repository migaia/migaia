/**
 * Declared pure helper unit (`defineHelper`): O(n) tree traversal, snapping, part lookup, binding
 * formatting, and DataTable column inference helpers.
 */
import type {
  IBinding,
  IChain,
  IColumn,
  IItemBinding,
  ILocatedNode,
  INode,
  IUnit
} from './types.ts'

/** Grid size in px (the snap unit of free layout). */
export const GRID = 8
/** Text baseline step in px. */
export const BASELINE = 24
/** Distance in px within which a dragged edge snaps to a sibling edge. */
export const GUIDE_SNAP = 4
/** Style properties offered in the inspector (besides free-layout placement). */
export const STYLE_PROPS = [
  'color',
  'background',
  'padding',
  'margin',
  'fontSize',
  'fontWeight',
  'borderRadius',
  'width',
  'border'
] as const
/** Accessibility attributes offered when adding a row. */
export const ARIA_KEYS = [
  'label',
  'labelledby',
  'describedby',
  'live',
  'hidden',
  'pressed',
  'expanded',
  'current'
] as const
/** Column formats offered in the DataTable column editor. */
export const COLUMN_FORMATS = ['text', 'money', 'badge', 'date', 'button', 'custom'] as const
/** Free-layout placement axes edited in the Style section. */
export const FREE_AXES = ['x', 'y', 'w', 'h'] as const

/**
 * Dual-key lookup table resolving qualified (`shadcn:button`) and unqualified (`button`) part ids
 * in O(1).
 */
export type IPartLookup = {
  readonly byId: ReadonlyMap<string, IUnit>
  readonly byLocal: ReadonlyMap<string, IUnit>
}

/** Builds an O(1) part lookup index over scanned units (both canonical and unqualified local ids). */
export function buildPartLookup(units: readonly IUnit[] | undefined): IPartLookup {
  /** Exact canonical id -> part unit map. */
  const byId = new Map<string, IUnit>()
  /** Unqualified local id -> first matching part unit map. */
  const byLocal = new Map<string, IUnit>()
  for (const u of units ?? []) {
    if (u.kind !== 'part') continue
    byId.set(u.id, u)
    /** Part name after optional `<source>:` prefix. */
    const sep = u.id.indexOf(':')
    const local = sep >= 0 ? u.id.slice(sep + 1) : u.id
    if (!byLocal.has(local)) byLocal.set(local, u)
  }
  return { byId, byLocal }
}

/** Resolves a part reference from `lookup` in O(1). */
export function lookupPart(lookup: IPartLookup, ref: string): IUnit | undefined {
  return lookup.byId.get(ref) ?? lookup.byLocal.get(ref)
}

/** Deep-clones a JSON-serializable draft value. */
export function clone<T>(value: T): T {
  return structuredClone(value)
}

/** Snaps a coordinate to the editor grid unless `free` (Alt key) is active. */
export function snap(n: number, free: boolean): number {
  return free ? Math.round(n) : Math.round(n / GRID) * GRID
}

/** Normalizes an event wiring shorthand to a chain. */
export function chainOf(wiring: string | IChain): IChain {
  return typeof wiring === 'string' ? { steps: [{ effect: wiring }] } : wiring
}

/** True for a binding object in `bind` or `aria`. */
export function isBinding(value: unknown): value is IBinding {
  return (
    typeof value === 'object' &&
    value !== null &&
    ('store' in value ||
      'derive' in value ||
      'context' in value ||
      'resource' in value ||
      'hook' in value ||
      '$t' in value)
  )
}

/** True for a `{ "$item": "<field>" | true }` row binding inside a template column. */
export function isItemBinding(value: unknown): value is IItemBinding {
  return typeof value === 'object' && value !== null && '$item' in value
}

/** True for `{ "$event": true }` inside a set-store event step. */
export function isEventRef(value: unknown): boolean {
  return typeof value === 'object' && value !== null && '$event' in value
}

/** Human-readable label of a binding. */
export function bindingText(b: IBinding): string {
  if ('store' in b) return `store ${b.store}.${b.select}`
  if ('derive' in b) return b.select ? `derive ${b.derive}.${b.select}` : `derive ${b.derive}`
  if ('resource' in b)
    return b.select ? `resource ${b.resource}.${b.select}` : `resource ${b.resource}`
  if ('hook' in b) return b.field ? `hook ${b.hook}.${b.field}` : `hook ${b.hook}`
  if ('$t' in b) return `i18n ${b.$t}`
  return `context ${b.context}.${b.field}`
}

/**
 * Nodes held in the named slots of `node`. A slot value without an id is a `{ part, props }`
 * override, not a node, and is skipped.
 */
export function slotNodesOf(node: INode): INode[] {
  /** Slot nodes in declaration order. */
  const out: INode[] = []
  for (const value of Object.values(node.slots ?? {}))
    if (typeof (value as { id?: unknown }).id === 'string') out.push(value)
  return out
}

/**
 * Locates a node by id inside a page tree, its slot nodes, or any DataTable column template
 * subtree.
 */
export function locate(
  root: INode,
  id: string,
  parent?: INode,
  ownerTable?: INode,
  columnIndex?: number
): ILocatedNode | undefined {
  if (root.id === id) return { node: root, parent, ownerTable, columnIndex }
  if (Array.isArray(root.props?.columns)) {
    /** Table columns checked for template roots. */
    const cols = root.props.columns as IColumn[]
    for (let i = 0; i < cols.length; i += 1) {
      const tpl = cols[i]?.template
      if (tpl) {
        const found = locate(tpl, id, undefined, root, i)
        if (found) return found
      }
    }
  }
  for (const slotNode of slotNodesOf(root)) {
    const found = locate(slotNode, id, root, ownerTable, columnIndex)
    if (found) return found
  }
  for (const child of root.children ?? []) {
    const found = locate(child, id, root, ownerTable, columnIndex)
    if (found) return found
  }
  return undefined
}

/** Collects every node id in a page tree (including slot nodes and template subtrees). */
export function collectIds(root: INode, out = new Set<string>()): Set<string> {
  out.add(root.id)
  if (Array.isArray(root.props?.columns)) {
    for (const col of root.props.columns as IColumn[]) {
      if (col?.template) collectIds(col.template, out)
    }
  }
  for (const slotNode of slotNodesOf(root)) collectIds(slotNode, out)
  for (const child of root.children ?? []) collectIds(child, out)
  return out
}

/** Generates a unique node id for a newly inserted part. */
export function freshId(root: INode, part: string): string {
  /** Existing node ids in `root`. */
  const taken = collectIds(root)
  /** Safe prefix stripped of namespace colons. */
  const prefix = part.includes(':') ? part.slice(part.indexOf(':') + 1) : part
  for (let n = 1; ; n += 1) {
    const candidate = `${prefix}-${n}`
    if (!taken.has(candidate)) return candidate
  }
}

/** Counts total nodes in a subtree (used to label template columns). */
export function countNodes(node: INode): number {
  /** Accumulated node count. */
  let total = 1
  for (const child of node.children ?? []) total += countNodes(child)
  return total
}

/** Collects context ids in scope for a target node. */
export function collectContextsInScope(
  root: INode,
  targetId: string,
  scope: readonly string[] = []
): string[] | undefined {
  /** Ancestor context list extended with `root.context` when present. */
  const nextScope = root.context ? [...scope, root.context] : [...scope]
  if (root.id === targetId) return nextScope
  if (Array.isArray(root.props?.columns)) {
    for (const col of root.props.columns as IColumn[]) {
      if (col?.template) {
        const found = collectContextsInScope(col.template, targetId, nextScope)
        if (found) return found
      }
    }
  }
  for (const child of root.children ?? []) {
    const found = collectContextsInScope(child, targetId, nextScope)
    if (found) return found
  }
  return undefined
}

/** Returns the first row of live data a DataTable node rendered with in the preview iframe. */
export function liveRow(node: INode): Record<string, unknown> | undefined {
  /** Preview iframe window reference stored by `useCanvasOverlay`. */
  const win = (window as unknown as { __canvas?: Record<string, any> }).__canvas
  /** Last recorded props for `node.id`. */
  const recorded = win?.__partProps?.[node.id] as Record<string, any> | undefined
  /** Candidate live rows array from recorded props. */
  const rows = recorded?.rows ?? recorded?.source?.data
  if (Array.isArray(rows) && rows.length > 0) return rows[0]
  /** Resource binding fallback on `source`. */
  const bound = node.bind?.source
  if (bound && 'resource' in bound) {
    const data = win?.__partReads?.[bound.resource]?.get()?.data
    if (Array.isArray(data) && data.length > 0) return data[0]
  }
  return undefined
}

/** Infers starter DataTable columns from a live sample row. */
export function inferColumns(row: Record<string, unknown>): IColumn[] {
  return Object.entries(row).map(([field, value]) => ({
    field,
    header: field[0].toUpperCase() + field.slice(1),
    ...(typeof value === 'number' && /amount|price|total/i.test(field)
      ? { format: 'money' as const, align: 'right' as const }
      : {}),
    ...(/status|state/i.test(field) ? { format: 'badge' as const } : {})
  }))
}
