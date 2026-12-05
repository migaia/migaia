/**
 * Layout field edits of the inspector layout editor: each control sends one `{ field, value }`
 * edit, turned here into the layout patch `apply-layout` writes. The unset choice clears the
 * field.
 */
import { defineHelper } from '@migaia/part-host'
import type { ILayoutPatch } from './e4-ops.ts'

/** Select value of the unset choice; it clears the field. */
export const LAYOUT_UNSET = '__unset__'

/** How each editable field reads its value: text, a span count, or the visibility switch. */
const FIELD_KINDS = {
  direction: 'text',
  wrap: 'text',
  gap: 'text',
  align: 'text',
  justify: 'text',
  columns: 'text',
  padding: 'text',
  margin: 'text',
  colSpan: 'span',
  rowSpan: 'span',
  hidden: 'flag'
} as const

/** One layout field edit sent by a layout editor control. */
export type ILayoutFieldEdit = { readonly field: string; readonly value: unknown }

/** Layout patch of `edit`; undefined for a missing edit or a field the editor does not own. */
export function layoutFieldPatch(edit: ILayoutFieldEdit | undefined): ILayoutPatch | undefined {
  if (!edit || !Object.hasOwn(FIELD_KINDS, edit.field)) return undefined
  /** How the field reads its value. */
  const kind = FIELD_KINDS[edit.field as keyof typeof FIELD_KINDS]
  if (kind === 'flag') return { [edit.field]: edit.value === true } as ILayoutPatch
  /** Value sent; the unset choice clears it. */
  const raw = edit.value === LAYOUT_UNSET ? '' : String(edit.value ?? '')
  if (kind === 'span') return { [edit.field]: raw === '' ? 0 : Number(raw) } as ILayoutPatch
  // Justification has no cleared form: unset falls back to the start of the axis.
  if (edit.field === 'justify') return { justify: (raw || 'start') as ILayoutPatch['justify'] }
  return { [edit.field]: raw } as ILayoutPatch
}

export default defineHelper({})
