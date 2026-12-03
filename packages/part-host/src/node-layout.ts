/**
 * Node layout layer (`node.layout` and `responsive[bp].layout`): validation of its keys and values,
 * and its translation into static utility classes. Container keys become `grid`/`flex` classes,
 * cell keys become `col-*`/`row-*` placement classes, so a generated layout positions its regions
 * with CSS grid alone (no inline style, no script). Pure and browser-safe.
 */
import type {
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

/** Utility for a spacing-valued key: a theme step (`gap-4`) or an arbitrary value. */
function spacingClass(prefix: string, value: string): string {
  return SPACING_TOKEN.test(value) ? `${prefix}-${value}` : `${prefix}-${arbitrary(value)}`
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

/** Node fields the layout classes depend on. */
type ILayoutClassNode = {
  readonly layout?: INodeResponsiveLayoutSpec
  readonly responsive?: Readonly<Record<string, INodeResponsiveSpec | undefined>>
  readonly children?: readonly ILayoutClassNode[]
}

/**
 * Default narrow-screen utilities: a grid container with a column count gets one column, and a node
 * with a cell resets its placement, unless breakpoint cells were set (then those decide).
 */
export function narrowLayoutClasses(node: ILayoutClassNode): string[] {
  /** Narrow-screen tokens. */
  const out: string[] = []
  /** Base layout layer. */
  const layout = node.layout
  if (layout === undefined || layout === null || typeof layout !== 'object') return out
  if (layout.display === 'grid' && typeof layout.columns === 'string') {
    /** True when a child region declares its own breakpoint cells. */
    let childCells = false
    for (const child of node.children ?? []) {
      if (hasResponsiveCells(child.responsive)) childCells = true
    }
    if (!childCells) out.push(`${NARROW_LAYOUT_VARIANT}grid-cols-1`)
  }
  if (nodeLayoutCellClasses(layout).length > 0 && !hasResponsiveCells(node.responsive)) {
    out.push(`${NARROW_LAYOUT_VARIANT}col-start-auto`, `${NARROW_LAYOUT_VARIANT}col-span-full`)
    out.push(`${NARROW_LAYOUT_VARIANT}row-start-auto`)
  }
  return out
}
