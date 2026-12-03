/**
 * Layout layer and grid checks for page and layout-tree nodes: every node's base `layout` layer is
 * validated key by key, the children of any `display: grid` container are checked for overlapping
 * and out-of-grid cells, and a layout tree may place each slot only once. The rules are generic
 * over parts; they read only the layout layer. Findings are coded and addressed to one region, with
 * the other region in `related`.
 */
import type { IFinding } from './check.ts'
import { HostErrorCode } from './error-code.ts'
import { NODE_LAYOUT_CELL_KEYS, nodeLayoutProblems } from './node-layout.ts'
import type { IPage, IPageNode } from './scan-types.ts'
import { hostErrorText } from './text.ts'

/** Grid cell of one child in whole grid lines, after validation. */
type IGridCell = {
  readonly colStart: number
  readonly colSpan: number
  readonly rowStart: number
  readonly rowSpan: number
}

/** Matches a whole column count (`'12'`); a CSS track list has no fixed count to check. */
const COLUMN_COUNT = /^\d+$/

/** Canonical address of `nodeId` inside `page` (a page or a `layout:<id>` tree). */
function nodeAddress(page: IPage, nodeId: string): string {
  return `node:${page.id}/${nodeId}`
}

/** Pushes one coded error finding addressed to `nodeId`. */
function pushCoded(
  findings: IFinding[],
  page: IPage,
  nodeId: string,
  code: string,
  message: string,
  related?: readonly string[]
): void {
  findings.push({
    level: 'error',
    path: page.path,
    code,
    address: nodeAddress(page, nodeId),
    message: `[${code}] ${message}`,
    ...(related === undefined ? {} : { related })
  })
}

/** Grid cell of `node`, or `undefined` when it has no valid start cell. */
function validCell(node: IPageNode): IGridCell | undefined {
  /** Base layout layer as a plain record. */
  const layout = node.layout as Readonly<Record<string, unknown>> | undefined
  if (layout === undefined || layout === null || typeof layout !== 'object') return undefined
  // Bounded by the four cell keys.
  for (const key of NODE_LAYOUT_CELL_KEYS) {
    /** Value of one cell key. */
    const value = layout[key]
    if (
      value !== undefined &&
      !(typeof value === 'number' && Number.isInteger(value) && value >= 1)
    ) {
      return undefined
    }
  }
  if (layout.colStart === undefined || layout.rowStart === undefined) return undefined
  return {
    colStart: layout.colStart as number,
    colSpan: (layout.colSpan as number | undefined) ?? 1,
    rowStart: layout.rowStart as number,
    rowSpan: (layout.rowSpan as number | undefined) ?? 1
  }
}

/** Reports each problem of the node's base `layout` layer as a `NODE_LAYOUT_INVALID` finding. */
export function checkNodeLayoutLayer(page: IPage, node: IPageNode, findings: IFinding[]): void {
  if (node.layout === undefined) return
  for (const problem of nodeLayoutProblems(node.layout, 'layout')) {
    pushCoded(
      findings,
      page,
      node.id,
      HostErrorCode.NODE_LAYOUT_INVALID,
      `node "${node.id}": ${problem}`
    )
  }
}

/**
 * Checks the cells of a `display: grid` container's children: a cell past the column count, and
 * cells shared by two children. An occupancy map of grid cells keeps the check linear in the cells
 * the children cover.
 */
export function checkGridCells(page: IPage, node: IPageNode, findings: IFinding[]): void {
  if (node.layout?.display !== 'grid') return
  /** Column count when the container declares a whole number of columns. */
  const columns =
    typeof node.layout.columns === 'string' && COLUMN_COUNT.test(node.layout.columns.trim())
      ? Number(node.layout.columns.trim())
      : undefined
  /** Child id owning each occupied `row:col` grid cell. */
  const owners = new Map<string, string>()
  for (const child of node.children ?? []) {
    if (child.slot !== undefined) continue
    /** Child cell, when valid. */
    const cell = validCell(child)
    if (cell === undefined) continue
    /** Last column the child covers. */
    const lastColumn = cell.colStart + cell.colSpan - 1
    if (columns !== undefined && lastColumn > columns) {
      pushCoded(
        findings,
        page,
        child.id,
        HostErrorCode.LAYOUT_CELL_OUT_OF_GRID,
        hostErrorText.layoutCellOutOfGrid(child.id, lastColumn, columns)
      )
    }
    /** Siblings this child already overlaps, so each pair is reported once. */
    const reported = new Set<string>()
    for (let row = cell.rowStart; row < cell.rowStart + cell.rowSpan; row += 1) {
      for (let col = cell.colStart; col <= lastColumn; col += 1) {
        /** Grid cell key. */
        const key = `${row}:${col}`
        /** Earlier child covering this grid cell. */
        const owner = owners.get(key)
        if (owner === undefined) owners.set(key, child.id)
        else if (!reported.has(owner)) {
          reported.add(owner)
          pushCoded(
            findings,
            page,
            child.id,
            HostErrorCode.LAYOUT_CELL_OVERLAP,
            hostErrorText.layoutCellOverlap(child.id, owner),
            [nodeAddress(page, owner)]
          )
        }
      }
    }
  }
}

/**
 * Reports a slot placeholder that a layout tree places twice. `firstHolder` maps each slot name to
 * the node holding its first placeholder; the walk is one pass over the tree.
 */
export function checkLayoutSlots(
  page: IPage,
  node: IPageNode,
  firstHolder: Map<string, string>,
  findings: IFinding[]
): void {
  for (const child of node.children ?? []) {
    if (child.slot === undefined) {
      checkLayoutSlots(page, child, firstHolder, findings)
      continue
    }
    /** Node that already holds this slot. */
    const first = firstHolder.get(child.slot)
    if (first === undefined) {
      firstHolder.set(child.slot, node.id)
      continue
    }
    pushCoded(
      findings,
      page,
      node.id,
      HostErrorCode.LAYOUT_SLOT_DUPLICATE,
      hostErrorText.layoutSlotDuplicate(child.slot, node.id, first),
      [nodeAddress(page, first)]
    )
  }
}
