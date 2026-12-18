/**
 * Node layout layer (`node.layout` and `responsive[bp].layout`): validation of its keys and values,
 * and its translation into static utility classes. Container keys become `grid`/`flex` classes,
 * cell keys become `col-*`/`row-*` placement classes, so a generated layout positions its regions
 * with CSS grid alone (no inline style, no script). Pure and browser-safe.
 */
import type { ILayoutConfig } from './define.ts'
import { childNodesOf } from './page-tree.ts'
import type {
  IFragmentUnit,
  INodeResponsiveLayoutSpec,
  INodeResponsiveSpec,
  IPage,
  IPageNode,
  IUnit
} from './scan-types.ts'

/** Prefix of the page id a layout tree is addressed by (`layout:<id>`). */
export const LAYOUT_PAGE_PREFIX = 'layout:'

/**
 * The metadata tree of a layout unit seen as a page addressed `layout:<id>`, so graph, check, find
 * and edits treat its nodes like page nodes. `undefined` when the unit is not a layout with a
 * tree.
 */
export function layoutTreePage(unit: IUnit): IPage | undefined {
  if (unit.config.kind !== 'layout' || unit.config.root === undefined) return undefined
  return {
    id: `${LAYOUT_PAGE_PREFIX}${unit.id}`,
    path: unit.path,
    repoPath: unit.repoPath ?? unit.path,
    root: unit.config.root as unknown as IPageNode,
    ...(unit.treeLocs === undefined ? {} : { pointerLocs: unit.treeLocs })
  }
}

/** A fragment's tree as a page whose id is `fragment:<id>`; undefined when it has no tree. */
export function fragmentTreePage(fragment: IFragmentUnit): IPage | undefined {
  if (fragment.definition.root === undefined) return undefined
  return {
    id: `fragment:${fragment.id}`,
    path: fragment.path,
    repoPath: fragment.path,
    root: fragment.definition.root,
    ...(fragment.pointerLocs === undefined ? {} : { pointerLocs: fragment.pointerLocs })
  }
}

/**
 * Slot of a layout that receives the page root: `content`, else `default`, else the first declared
 * slot (`content` when none is declared). Codegen and the graph place the page root there.
 */
export function layoutPrimarySlot(config: ILayoutConfig): string {
  /** Declared slot names. */
  const names = Array.isArray(config.slots)
    ? config.slots
    : config.slots !== undefined
      ? Object.keys(config.slots)
      : []
  if (names.includes('content')) return 'content'
  if (names.includes('default')) return 'default'
  return names[0] ?? 'content'
}

/**
 * Records in `out`, for each slot placeholder under `node`, the contexts provided on its ancestors
 * (`scope` plus every `context` from `node` down to the slot). Page content placed in a slot sees
 * these contexts at run time, so the graph starts its walk with them. Linear in the tree size.
 */
export function collectSlotContexts(
  node: IPageNode,
  scope: ReadonlySet<string>,
  out: Map<string, ReadonlySet<string>>
): void {
  /** Contexts in scope below `node`. */
  const here = node.context === undefined ? scope : new Set([...scope, node.context])
  if (node.slot !== undefined) {
    out.set(node.slot, here)
    return
  }
  for (const child of childNodesOf(node)) collectSlotContexts(child, here, out)
}

/** Every key the layout layer accepts (fixed by `INodeResponsiveLayoutSpec`). */
export const NODE_LAYOUT_KEYS: ReadonlySet<string> = new Set([
  'display',
  'direction',
  'wrap',
  'gap',
  'align',
  'justify',
  'columns',
  'rowHeight',
  'colStart',
  'colSpan',
  'rowStart',
  'rowSpan',
  'padding',
  'margin'
])

/** Cell keys: they place a node inside its grid parent and must be positive whole numbers. */
export const NODE_LAYOUT_CELL_KEYS = ['colStart', 'colSpan', 'rowStart', 'rowSpan'] as const

/** Layout keys whose value is free text (a token or a CSS value). */
const TEXT_KEYS = ['gap', 'align', 'justify', 'columns', 'rowHeight', 'padding', 'margin'] as const

/** Allowed values for `layout.display`. */
const ALLOWED_DISPLAY: ReadonlySet<string> = new Set(['flex', 'grid', 'block'])
/** Allowed values for `layout.direction`. */
const ALLOWED_DIRECTION: ReadonlySet<string> = new Set(['row', 'column'])
/** Allowed values for `layout.wrap`. */
const ALLOWED_WRAP: ReadonlySet<string> = new Set(['nowrap', 'wrap'])

/** Variant applied to the default narrow-screen layout (one column, placements reset). */
export const NARROW_LAYOUT_VARIANT = 'max-md:'

/** Matches a theme spacing step (`4`, `2.5`); other values are emitted as arbitrary values. */
const SPACING_TOKEN = /^\d+(?:\.5)?$/

/** Matches a theme token name (`--s4`): a CSS custom property the project theme defines. */
const THEME_TOKEN = /^--[a-z0-9-]+$/i

/** Matches a whole column count (`12`). */
const COLUMN_COUNT = /^\d+$/

/** `align` shorthand to its `items-*` utility suffix. */
const ALIGN_CLASS: Readonly<Record<string, string>> = {
  start: 'start',
  center: 'center',
  end: 'end',
  stretch: 'stretch',
  baseline: 'baseline'
}

/** `justify` shorthand to its `justify-*` utility suffix. */
const JUSTIFY_CLASS: Readonly<Record<string, string>> = {
  start: 'start',
  center: 'center',
  end: 'end',
  between: 'between',
  around: 'around',
  evenly: 'evenly',
  stretch: 'stretch'
}

/** True when `value` is a whole number of at least 1. */
function isPositiveWhole(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

/**
 * Lists the problems of one layout layer value. `path` names the layer in messages (`layout` or
 * `responsive.md.layout`); each message names the offending key.
 */
export function nodeLayoutProblems(spec: unknown, path: string): string[] {
  if (spec === null || typeof spec !== 'object' || Array.isArray(spec)) {
    return [`${path} must be an object`]
  }
  /** Problems found, one per key. */
  const problems: string[] = []
  /** Layer as a plain record. */
  const layer = spec as Readonly<Record<string, unknown>>
  for (const key of Object.keys(layer)) {
    if (!NODE_LAYOUT_KEYS.has(key)) problems.push(`${path} has unknown key "${key}"`)
  }
  if (layer.display !== undefined && !ALLOWED_DISPLAY.has(String(layer.display))) {
    problems.push(`${path}.display "${String(layer.display)}" must be flex, grid, or block`)
  }
  if (layer.direction !== undefined && !ALLOWED_DIRECTION.has(String(layer.direction))) {
    problems.push(`${path}.direction "${String(layer.direction)}" must be row or column`)
  }
  if (layer.wrap !== undefined && !ALLOWED_WRAP.has(String(layer.wrap))) {
    problems.push(`${path}.wrap "${String(layer.wrap)}" must be nowrap or wrap`)
  }
  // Bounded by the fixed key lists above.
  for (const key of NODE_LAYOUT_CELL_KEYS) {
    if (layer[key] !== undefined && !isPositiveWhole(layer[key])) {
      problems.push(`${path}.${key} must be a positive integer`)
    }
  }
  for (const key of TEXT_KEYS) {
    /** Value of a text key. */
    const value = layer[key]
    if (value !== undefined && (typeof value !== 'string' || value.trim().length === 0)) {
      problems.push(`${path}.${key} must be a non-empty string`)
    }
  }
  return problems
}

/** Arbitrary-value form of a CSS value inside a utility class (spaces become `_`). */
function arbitrary(value: string): string {
  return `[${value.trim().replace(/\s+/g, '_')}]`
}

/**
 * Utility for a spacing-valued key: a Tailwind step (`gap-4`), a theme spacing token read as its
 * variable (`--s4` becomes `gap-(--s4)`), or an arbitrary value.
 */
function spacingClass(prefix: string, value: string): string {
  if (SPACING_TOKEN.test(value)) return `${prefix}-${value}`
  if (THEME_TOKEN.test(value)) return `${prefix}-(${value})`
  return `${prefix}-${arbitrary(value)}`
}

/** Placement utilities of the cell keys present in `layout`, with `variant` prepended. */
export function nodeLayoutCellClasses(
  layout: INodeResponsiveLayoutSpec | undefined,
  variant = ''
): string[] {
  if (layout === undefined) return []
  /** Placement tokens. */
  const out: string[] = []
  if (isPositiveWhole(layout.colStart)) out.push(`${variant}col-start-${layout.colStart}`)
  if (isPositiveWhole(layout.colSpan)) out.push(`${variant}col-span-${layout.colSpan}`)
  if (isPositiveWhole(layout.rowStart)) out.push(`${variant}row-start-${layout.rowStart}`)
  if (isPositiveWhole(layout.rowSpan)) out.push(`${variant}row-span-${layout.rowSpan}`)
  return out
}

/** Container and cell utilities of a base layout layer (no variant). */
export function nodeLayoutClasses(layout: INodeResponsiveLayoutSpec | undefined): string[] {
  if (layout === undefined || layout === null || typeof layout !== 'object') return []
  /** Utility tokens in a stable order. */
  const out: string[] = []
  if (layout.display !== undefined && ALLOWED_DISPLAY.has(layout.display)) out.push(layout.display)
  if (layout.direction === 'column') out.push('flex-col')
  if (layout.direction === 'row') out.push('flex-row')
  if (layout.wrap === 'wrap') out.push('flex-wrap')
  if (layout.wrap === 'nowrap') out.push('flex-nowrap')
  if (typeof layout.columns === 'string' && layout.columns.trim().length > 0) {
    /** Trimmed column setting. */
    const columns = layout.columns.trim()
    out.push(
      COLUMN_COUNT.test(columns) ? `grid-cols-${columns}` : `grid-cols-${arbitrary(columns)}`
    )
  }
  if (typeof layout.rowHeight === 'string' && layout.rowHeight.trim().length > 0) {
    out.push(`auto-rows-${arbitrary(layout.rowHeight)}`)
  }
  if (typeof layout.gap === 'string' && layout.gap.trim().length > 0) {
    out.push(spacingClass('gap', layout.gap.trim()))
  }
  if (typeof layout.align === 'string' && ALIGN_CLASS[layout.align] !== undefined) {
    out.push(`items-${ALIGN_CLASS[layout.align]}`)
  }
  if (typeof layout.justify === 'string' && JUSTIFY_CLASS[layout.justify] !== undefined) {
    out.push(`justify-${JUSTIFY_CLASS[layout.justify]}`)
  }
  if (typeof layout.padding === 'string' && layout.padding.trim().length > 0) {
    out.push(spacingClass('p', layout.padding.trim()))
  }
  if (typeof layout.margin === 'string' && layout.margin.trim().length > 0) {
    out.push(spacingClass('m', layout.margin.trim()))
  }
  for (const token of nodeLayoutCellClasses(layout)) out.push(token)
  return out
}

/** True when any breakpoint of `responsive` sets a cell key. */
export function hasResponsiveCells(
  responsive: Readonly<Record<string, INodeResponsiveSpec | undefined>> | undefined
): boolean {
  if (responsive === undefined || responsive === null || typeof responsive !== 'object') {
    return false
  }
  for (const spec of Object.values(responsive)) {
    if (nodeLayoutCellClasses(spec?.layout).length > 0) return true
  }
  return false
}

/** Node fields the narrow-screen classes depend on. */
type ILayoutClassNode = {
  readonly layout?: INodeResponsiveLayoutSpec
}

/**
 * Default narrow-screen utilities: a grid container gets one column, and a node with a cell resets
 * its placement, so regions stack in DOM order (`readingOrder`). Breakpoint cells of the user still
 * apply: `max-sm:` cells sort after `max-md:` and win on the narrowest screens.
 */
export function narrowLayoutClasses(node: ILayoutClassNode): string[] {
  /** Narrow-screen tokens. */
  const out: string[] = []
  /** Base layout layer. */
  const layout = node.layout
  if (layout === undefined || layout === null || typeof layout !== 'object') return out
  if (layout.display === 'grid' && typeof layout.columns === 'string') {
    out.push(`${NARROW_LAYOUT_VARIANT}grid-cols-1`)
  }
  // Stacked regions take the height of their content; the designed row height is for wide screens.
  if (
    layout.display === 'grid' &&
    typeof layout.rowHeight === 'string' &&
    layout.rowHeight.trim()
  ) {
    out.push(`${NARROW_LAYOUT_VARIANT}auto-rows-auto`)
  }
  if (nodeLayoutCellClasses(layout).length > 0) {
    out.push(`${NARROW_LAYOUT_VARIANT}col-start-auto`, `${NARROW_LAYOUT_VARIANT}col-span-full`)
    out.push(`${NARROW_LAYOUT_VARIANT}row-start-auto`)
  }
  return out
}

/** Node fields the grid helpers read. */
type IGridChild = {
  readonly id?: string
  readonly layout?: INodeResponsiveLayoutSpec
  readonly responsive?: Readonly<Record<string, INodeResponsiveSpec | undefined>>
  readonly props?: Readonly<Record<string, unknown>>
}

/** Start row and column of a child with a valid start cell, or `undefined`. */
function startCell(child: IGridChild): { readonly row: number; readonly col: number } | undefined {
  /** Base layout layer. */
  const layout = child.layout
  if (layout === undefined || layout === null || typeof layout !== 'object') return undefined
  if (!isPositiveWhole(layout.rowStart) || !isPositiveWhole(layout.colStart)) return undefined
  return { row: layout.rowStart as number, col: layout.colStart as number }
}

/**
 * Children of a grid container in reading order (by row, then column), so the narrow one-column
 * layout reads like the wide one. Explicit placement keeps the wide layout unchanged. Returns
 * `children` as is unless every child has a start cell (auto-placed children follow DOM order).
 * Bucketing by row and column keeps the work linear in the children and the rows and columns they
 * start in.
 */
export function readingOrder<T extends IGridChild>(children: readonly T[]): readonly T[] {
  /** Children grouped by start row, then by start column. */
  const rows = new Map<number, Map<number, T[]>>()
  /** Lowest and highest start row. */
  let minRow = Number.POSITIVE_INFINITY
  let maxRow = 0
  for (const child of children) {
    /** Start cell of the child. */
    const cell = startCell(child)
    if (cell === undefined) return children
    minRow = Math.min(minRow, cell.row)
    maxRow = Math.max(maxRow, cell.row)
    /** Columns of the child's row. */
    const cols = rows.get(cell.row) ?? new Map<number, T[]>()
    rows.set(cell.row, cols)
    /** Children starting in the same cell. */
    const same = cols.get(cell.col)
    if (same === undefined) cols.set(cell.col, [child])
    else same.push(child)
  }
  /** Children in reading order. */
  const ordered: T[] = []
  for (let row = minRow; row <= maxRow; row += 1) {
    /** Columns of this row. */
    const cols = rows.get(row)
    if (cols !== undefined) appendRow(cols, ordered)
  }
  return ordered
}

/** Appends one row's children to `out`, by start column. */
function appendRow<T>(cols: ReadonlyMap<number, readonly T[]>, out: T[]): void {
  /** Lowest and highest start column of the row. */
  let minCol = Number.POSITIVE_INFINITY
  let maxCol = 0
  for (const col of cols.keys()) {
    minCol = Math.min(minCol, col)
    maxCol = Math.max(maxCol, col)
  }
  for (let col = minCol; col <= maxCol; col += 1) {
    for (const child of cols.get(col) ?? []) out.push(child)
  }
}

/** One resizable region placed on the track template of its grid container. */
export type IGridTrackRegion = {
  /** CSS custom property the region writes its tracks to. */
  readonly trackVar: string
  /** `start` when the region is docked to the grid's far side (its separator faces inwards). */
  readonly edge?: 'start'
}

/** Track template of a grid container and the resizable regions placed on it. */
export type IGridTrackPlan = {
  /** Track template classes of the container (`md:grid-cols-[…]`, `md:grid-rows-[…]`). */
  readonly containerClasses: readonly string[]
  /** Region placement by child id. */
  readonly regions: ReadonlyMap<string, IGridTrackRegion>
}

/** Track span of one region along an axis. */
type ITrackSpan = {
  readonly id: string
  /** Name of the region's tracks (its CSS custom property is `--track-<name>`). */
  readonly name: string
  readonly start: number
  readonly span: number
}

/** Variant the track template applies at: the wide layout (below it the grid is one column). */
const TRACK_TEMPLATE_VARIANT = 'md:'

/**
 * Track template that lets the neighbours of resizable regions give way. Each region along `x` (or
 * `y`) owns a CSS custom property its tracks follow; the property defaults to the same tracks as
 * the rest of the grid until the user resizes the region. Columns need a column count, rows a row
 * height. A region with breakpoint cells, an invalid cell, or tracks shared with an earlier region
 * keeps sizing itself. `undefined` when `node` is not such a grid.
 */
export function gridTrackPlan<T extends IGridChild>(
  node: { readonly layout?: INodeResponsiveLayoutSpec; readonly children?: readonly T[] },
  isResizable: (child: T) => boolean,
  trackName: (child: T) => string = (child) => child.id ?? ''
): IGridTrackPlan | undefined {
  /** Base layout layer of the container. */
  const layout = node.layout
  if (layout?.display !== 'grid') return undefined
  /** Container classes. */
  const containerClasses: string[] = []
  /** Region placements. */
  const regions = new Map<string, IGridTrackRegion>()
  /** Column count, when the container declares one. */
  const columns =
    typeof layout.columns === 'string' && COLUMN_COUNT.test(layout.columns.trim())
      ? Number(layout.columns.trim())
      : undefined
  /** Number of rows the children reach. */
  let rowCount = 0
  for (const child of node.children ?? []) {
    /** Child cell. */
    const cell = child.layout
    if (cell !== undefined && isPositiveWhole(cell.rowStart)) {
      rowCount = Math.max(rowCount, (cell.rowStart as number) + spanOf(cell.rowSpan) - 1)
    }
  }
  if (columns !== undefined) {
    /** Column regions. */
    const spans = trackSpans(node.children ?? [], 'x', columns, isResizable, trackName)
    if (spans.length > 0) {
      containerClasses.push(
        `${TRACK_TEMPLATE_VARIANT}grid-cols-[${trackTemplate(spans, columns, 'minmax(0,1fr)')}]`
      )
      addRegions(spans, columns, regions)
    }
  }
  if (typeof layout.rowHeight === 'string' && layout.rowHeight.trim().length > 0) {
    /** Row regions. */
    const spans = trackSpans(node.children ?? [], 'y', rowCount, isResizable, trackName)
    /** Row height as an arbitrary-value fragment. */
    const height = layout.rowHeight.trim().replace(/\s+/g, '_')
    if (spans.length > 0) {
      containerClasses.push(
        `${TRACK_TEMPLATE_VARIANT}grid-rows-[${trackTemplate(spans, rowCount, height)}]`
      )
      addRegions(spans, rowCount, regions)
    }
  }
  return containerClasses.length === 0 ? undefined : { containerClasses, regions }
}

/** Span of a cell key, defaulting to one track. */
function spanOf(span: number | undefined): number {
  return isPositiveWhole(span) ? (span as number) : 1
}

/**
 * Resizable regions along `axis` whose tracks fit in `count` and do not overlap an earlier region,
 * in start order. A track occupancy table keeps this linear in the children and tracks.
 */
function trackSpans<T extends IGridChild>(
  children: readonly T[],
  axis: 'x' | 'y',
  count: number,
  isResizable: (child: T) => boolean,
  trackName: (child: T) => string
): ITrackSpan[] {
  /** Tracks already owned by a region (index 1..count). */
  const owned = Array.from({ length: count + 1 }, () => false)
  /** Region spans by start track. */
  const byStart = new Map<number, ITrackSpan>()
  for (const child of children) {
    if (typeof child.id !== 'string' || !isResizable(child)) continue
    if ((child.props?.axis ?? 'x') !== axis || hasResponsiveCells(child.responsive)) continue
    /** Child cell. */
    const cell = child.layout
    /** Start track. */
    const start = axis === 'x' ? cell?.colStart : cell?.rowStart
    if (!isPositiveWhole(start)) continue
    /** Track span. */
    const span = spanOf(axis === 'x' ? cell?.colSpan : cell?.rowSpan)
    if ((start as number) + span - 1 > count) continue
    /** True when a track is already owned. */
    let taken = false
    for (let t = start as number; t < (start as number) + span; t += 1) taken ||= owned[t]
    if (taken) continue
    for (let t = start as number; t < (start as number) + span; t += 1) owned[t] = true
    byStart.set(start as number, {
      id: child.id,
      name: trackName(child),
      start: start as number,
      span
    })
  }
  /** Spans in track order. */
  const spans: ITrackSpan[] = []
  for (let t = 1; t <= count; t += 1) {
    /** Region starting at this track. */
    const span = byStart.get(t)
    if (span !== undefined) spans.push(span)
  }
  return spans
}

/** CSS custom property of a region's tracks. */
function trackVarOf(name: string): string {
  return `--track-${name}`
}

/**
 * Track list of `count` tracks of size `track`, where each region's span follows its custom
 * property, as an arbitrary-value class body (`_` for spaces).
 */
function trackTemplate(spans: readonly ITrackSpan[], count: number, track: string): string {
  /** Template segments. */
  const parts: string[] = []
  /** Next track to describe. */
  let next = 1
  for (const span of spans) {
    if (span.start > next) parts.push(`repeat(${span.start - next},${track})`)
    parts.push(`var(${trackVarOf(span.name)},repeat(${span.span},${track}))`)
    next = span.start + span.span
  }
  if (next <= count) parts.push(`repeat(${count - next + 1},${track})`)
  return parts.join('_')
}

/** Records the placement of each span; a span ending on the last track is docked to the far side. */
function addRegions(
  spans: readonly ITrackSpan[],
  count: number,
  regions: Map<string, IGridTrackRegion>
): void {
  for (const span of spans) {
    /** True when the region ends on the last track and has a neighbour before it. */
    const docked = span.start > 1 && span.start + span.span - 1 === count
    regions.set(span.id, { trackVar: trackVarOf(span.name), ...(docked ? { edge: 'start' } : {}) })
  }
}
