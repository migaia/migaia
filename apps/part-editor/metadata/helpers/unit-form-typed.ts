/** The row form cell the user is typing into, and the text each row cell shows meanwhile. */
import { defineHelper } from '@migaia/part-host'
import type { IUnitFormCellDraft } from '../stores/ui.ts'

/** Typed cell of unit `kind`:`id`: its row index, field and text; index -1 when none is typed. */
export type IUnitFormTypedCell = {
  readonly index: number
  readonly field: string
  readonly text: string
}

/** Cell typed into a row of unit `kind`:`id`; index -1 when none is. */
export function typedCell(
  draft: IUnitFormCellDraft | undefined,
  kind: string,
  id: string
): IUnitFormTypedCell {
  if (draft === undefined || draft.kind !== kind || draft.id !== id) {
    return { index: -1, field: '', text: '' }
  }
  return { index: draft.index, field: draft.field, text: draft.text }
}

/** Text `row` shows in `field`: the typed text when that cell is the one typed into, else `stored`. */
export function shownText(typed: IUnitFormTypedCell, index: number, field: string, stored: string) {
  return typed.index === index && typed.field === field ? typed.text : stored
}

export default defineHelper({})
