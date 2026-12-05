/** Reads the JSON cell props typed for a custom DataTable column. */
import { defineHelper } from '@migaia/part-host'
import type { IColumnCellDraft } from '../stores/ui.ts'
import type { IColumn } from '../types.ts'
import { readJsonObject, type IJsonObjectReading } from './json-object.ts'

/** What the cell props fields of a column row read besides the column. */
export type ICellPropsContext = {
  readonly node: { readonly id: string }
  /** Cell props typed into a column of some table. */
  readonly draft: IColumnCellDraft
  /** Refusal texts of the UI locale. */
  readonly catalog: {
    readonly columnCellPropsInvalid: string
    readonly columnCellPropsNotObject: string
  }
}

/**
 * Reads typed cell props: blank text clears them, a JSON object sets them, anything else is
 * refused.
 */
export function readCellProps(text: string): IJsonObjectReading {
  /** Text without surrounding spaces. */
  const trimmed = text.trim()
  return trimmed === '' ? { problem: 'none', value: undefined } : readJsonObject(trimmed)
}

/** Text a field shows for saved cell props `value`. */
export function cellPropsText(value: Readonly<Record<string, unknown>> | undefined): string {
  return value === undefined ? '' : JSON.stringify(value)
}

/** Cell props fields of column `index`: shown text, refusal and the patch that writes them. */
export function cellPropsFields(column: IColumn, index: number, context: ICellPropsContext) {
  /** Saved cell props. */
  const saved = column.cellProps
  /** True when the typed text belongs to this column. */
  const typing = context.draft.nodeId === context.node.id && context.draft.index === index
  if (!typing) {
    return {
      cellPropsText: cellPropsText(saved),
      hasCellPropsError: false,
      cellPropsError: '',
      cellPropsChanged: false,
      cellPropsPatch: { cellProps: saved }
    }
  }
  /** Typed text as read. */
  const reading = readCellProps(context.draft.text)
  /** Refusal text, empty when the text can be written. */
  const error =
    reading.problem === 'invalid'
      ? context.catalog.columnCellPropsInvalid
      : reading.problem === 'notObject'
        ? context.catalog.columnCellPropsNotObject
        : ''
  return {
    cellPropsText: context.draft.text,
    hasCellPropsError: error !== '',
    cellPropsError: error,
    cellPropsChanged: error === '' && cellPropsText(reading.value) !== cellPropsText(saved),
    cellPropsPatch: { cellProps: reading.value }
  }
}

export default defineHelper({})
