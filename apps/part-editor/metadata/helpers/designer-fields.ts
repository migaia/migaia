/**
 * Typed-field rows of the layout designer: the layout names and grid settings, and the selected
 * region's cell, id and scale sizes. A row shows the text being typed into it, else the stored
 * value; the field key names that text in `designer.fields` and the commit that applies it.
 */
import { defineHelper } from '@migaia/part-host'
import type { ILayoutDesignerRegion } from '@migaia/part-plugin-studio'
import type { ICatalog, ITextKey } from './canvas-tool-specs.ts'

/** Keys of the designer fields, one per committed value. */
export const DesignerField = {
  nameZh: 'nameZh',
  nameEn: 'nameEn',
  columns: 'columns',
  count: 'count',
  gap: 'gap',
  regionId: 'regionId',
  x: 'x',
  y: 'y',
  w: 'w',
  h: 'h',
  minWidth: 'minWidth',
  minHeight: 'minHeight'
} as const

export type DesignerField = keyof typeof DesignerField

/** Test id, label and input type of one field. */
type IFieldSpec = readonly [testId: string, label: ITextKey, type: 'text' | 'number']

/** Spec of every field. */
const FIELD_SPECS: Readonly<Record<DesignerField, IFieldSpec>> = {
  nameZh: ['layout-name-zh', 'layoutNameZh', 'text'],
  nameEn: ['layout-name-en', 'layoutNameEn', 'text'],
  columns: ['layout-columns', 'layoutColumns', 'number'],
  count: ['layout-region-count', 'layoutRegionCount', 'number'],
  gap: ['layout-gap', 'layoutGapPx', 'number'],
  regionId: ['region-id', 'regionId', 'text'],
  x: ['region-x', 'regionX', 'number'],
  y: ['region-y', 'regionY', 'number'],
  w: ['region-w', 'regionW', 'number'],
  h: ['region-h', 'regionH', 'number'],
  minWidth: ['scale-min-width', 'scaleMinWidth', 'number'],
  minHeight: ['scale-min-height', 'scaleMinHeight', 'number']
}

/** One field row: the field key, its test id, label, input type and shown text. */
export type IDesignerFieldRow = {
  readonly key: DesignerField
  readonly testId: string
  readonly label: string
  readonly type: 'text' | 'number'
  readonly value: string
}

/** Rows of the fields in `stored` (key to stored text), each showing its typed text first. */
export function fieldRows(
  stored: Readonly<Partial<Record<DesignerField, string>>>,
  catalog: ICatalog,
  typed: Readonly<Record<string, string>>
): IDesignerFieldRow[] {
  /** Rows in the order of `stored`. */
  const rows: IDesignerFieldRow[] = []
  // Bounded: `stored` holds at most the twelve `DesignerField` keys.
  for (const [key, text] of Object.entries(stored) as [DesignerField, string][]) {
    const [testId, label, type] = FIELD_SPECS[key]
    rows.push({ key, testId, label: catalog[label], type, value: typed[key] ?? text })
  }
  return rows
}

/** Stored text of the selected region's cell fields: 0-based column and row, then spans. */
export function cellTexts(region: ILayoutDesignerRegion): Record<'x' | 'y' | 'w' | 'h', string> {
  return {
    x: String(region.cell.colStart - 1),
    y: String(region.cell.rowStart - 1),
    w: String(region.cell.colSpan),
    h: String(region.cell.rowSpan)
  }
}

export default defineHelper({})
