/**
 * Studio custom DataTable column cell editor helpers (`form/columns.ts`): Validates `role: 'cell'`
 * part selection, updates a column to `format: 'custom'` with `cell` and `cellProps`, and filters
 * available cell parts in O(N).
 */
import type { IColumn, IPage, IPageNode, IPartConfig } from '@migaia/part-host'
import { createStudioError, PartStudioErrorCode } from '../error-code.ts'
import { studioErrorText } from '../text.ts'

/** Catalog entry for one part available to the column editor. */
export type ICellPartOption = {
  readonly id: string
  readonly config: Pick<IPartConfig, 'role' | 'props'>
}

/** Filters `parts` down to parts explicitly declaring `role === 'cell'`. */
export function listCellParts(parts: readonly ICellPartOption[]): readonly ICellPartOption[] {
  /** Collected `role: 'cell'` options in declaration order. */
  const out: ICellPartOption[] = []
  for (const part of parts) {
    if (part.config.role === 'cell') out.push(part)
  }
  return out
}

/** Recursively replaces the `columns` prop on `tableNodeId` with `nextColumns`. */
function updateTableColumns(
  node: IPageNode,
  tableNodeId: string,
  columnIndex: number,
  cellPartId: string,
  cellProps?: Readonly<Record<string, unknown>>
): { readonly node: IPageNode; readonly updated: boolean } {
  if (node.id === tableNodeId) {
    /** Existing columns array configured on the DataTable node. */
    const rawCols = node.props?.columns
    const cols = Array.isArray(rawCols) ? (rawCols as readonly IColumn[]) : []
    if (columnIndex < 0 || columnIndex >= cols.length) {
      throw createStudioError(
        PartStudioErrorCode.structureInvalid,
        studioErrorText.structureInvalid(`column index ${columnIndex} out of range`),
        undefined,
        { tableNodeId, columnIndex }
      )
    }
    /** Updated column entry with `format: 'custom'`, `cell`, and optional `cellProps`. */
    const nextCol: IColumn = {
      ...cols[columnIndex],
      format: 'custom',
      cell: cellPartId,
      ...(cellProps !== undefined ? { cellProps: { ...cellProps } } : {})
    }
    /** New columns array preserving all sibling columns. */
    const nextCols = cols.map((col, idx) => (idx === columnIndex ? nextCol : col))
    return {
      node: {
        ...node,
        props: { ...node.props, columns: nextCols }
      },
      updated: true
    }
  }
  if (!node.children || node.children.length === 0) return { node, updated: false }
  let updated = false
  const nextChildren: IPageNode[] = []
  for (const child of node.children) {
    const res = updateTableColumns(child, tableNodeId, columnIndex, cellPartId, cellProps)
    if (res.updated) updated = true
    nextChildren.push(res.node)
  }
  return updated
    ? { node: { ...node, children: nextChildren }, updated: true }
    : { node, updated: false }
}

/**
 * Sets column `columnIndex` of `tableNodeId` to `format: 'custom'` using a verified `role: 'cell'`
 * part and optional `cellProps`.
 */
export function setColumnCustomCell(params: {
  readonly page: IPage
  readonly tableNodeId: string
  readonly columnIndex: number
  readonly cellPartId: string
  readonly catalog: readonly ICellPartOption[]
  readonly cellProps?: Readonly<Record<string, unknown>>
}): IPage {
  /** Matched catalog entry for `cellPartId`. */
  let chosen: ICellPartOption | undefined
  for (const item of params.catalog) {
    if (item.id === params.cellPartId) {
      chosen = item
      break
    }
  }
  if (chosen === undefined || chosen.config.role !== 'cell') {
    throw createStudioError(
      PartStudioErrorCode.patchRejected,
      studioErrorText.structureInvalid(`part "${params.cellPartId}" is not a role:"cell" part`),
      undefined,
      { cellPartId: params.cellPartId }
    )
  }
  /** Result of updating `tableNodeId`'s columns prop. */
  const res = updateTableColumns(
    params.page.root,
    params.tableNodeId,
    params.columnIndex,
    params.cellPartId,
    params.cellProps
  )
  if (!res.updated) {
    throw createStudioError(
      PartStudioErrorCode.addressUnknown,
      studioErrorText.addressUnknown(params.tableNodeId),
      undefined,
      { nodeId: params.tableNodeId }
    )
  }
  return { ...params.page, root: res.node }
}
