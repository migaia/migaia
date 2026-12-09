/**
 * Applies one Data tab row form edit to the config text typed for a model, context, errors or hook
 * unit.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { readJsonObject } from '../helpers/json-object.ts'
import { unitFormKindOf } from '../helpers/unit-form-kinds.ts'
import {
  applyUnitFormOp,
  type IUnitFormOp,
  type IUnitFormRefusal,
  type IUnitFormResult
} from '../helpers/unit-form-ops.ts'
import type { IUnitFormField } from '../helpers/unit-form-kinds.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'unitFormEdit',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/**
 * Row form edit: the unit, the config text the form showed, and the edit. A rename, and a set with
 * `typed`, carry the row `index` instead of the value; the value is the text typed into that cell.
 */
type IUnitFormEditDetail = (
  | IUnitFormOp
  | { readonly op: 'rename'; readonly key: string }
  | {
      readonly op: 'set'
      readonly key: string
      readonly field: IUnitFormField
      readonly typed: true
    }
) & {
  readonly kind: string
  readonly id: string
  readonly text: string
  readonly index?: number
}

/** True when `detail` writes text typed into a cell rather than a value it carries. */
function writesTypedText(detail: IUnitFormEditDetail): boolean {
  return detail.op === 'rename' || (detail.op === 'set' && 'typed' in detail && detail.typed)
}

/** Text typed into the cell `detail` names, or undefined when nothing was typed into it. */
function typedText(detail: IUnitFormEditDetail, ui: IUiState): string | undefined {
  /** Cell typed into. */
  const typed = ui.unitFormCellDraft
  /** Field the detail writes. */
  const field = detail.op === 'set' ? detail.field : 'name'
  if (
    typed.kind !== detail.kind ||
    typed.id !== detail.id ||
    typed.index !== detail.index ||
    typed.field !== field
  ) {
    return undefined
  }
  return typed.text
}

/** Edit to apply, or undefined for a typed-text edit of a cell nothing was typed into. */
function editOf(detail: IUnitFormEditDetail, ui: IUiState): IUnitFormOp | undefined {
  if (!writesTypedText(detail)) return detail as IUnitFormOp
  /** Text typed into the cell. */
  const text = typedText(detail, ui)
  if (text === undefined) return undefined
  if (detail.op === 'set') return { op: 'set', key: detail.key, field: detail.field, value: text }
  if (detail.op !== 'rename') return undefined
  return { op: 'rename', key: detail.key, value: text }
}

/**
 * True when the typed cell no longer belongs after `detail` applied: its text was written, or a row
 * was added or removed so row indexes may have moved.
 */
function dropsTypedCell(detail: IUnitFormEditDetail): boolean {
  return writesTypedText(detail) || detail.op === 'add' || detail.op === 'remove'
}

/** No typed cell. */
const NO_TYPED_CELL = { kind: '', id: '', index: -1, field: '', text: '' } as const

/** Message of refusal `refusal` in `catalog`. */
function refusalText(
  refusal: IUnitFormRefusal,
  catalog: (typeof studioMessages)[keyof typeof studioMessages]
): string {
  if (refusal === 'empty') return catalog.unitFormEmpty
  if (refusal === 'start') return catalog.unitFormStartStep
  return catalog.unitFormDuplicate
}

/**
 * UI state after `result`: the new text, no typed cell once its text is written or rows moved, no
 * stale save status; or, when refused, the reason for this unit, with a refused typed text dropped
 * so the row shows what is kept.
 */
function stateAfter(state: IUiState, detail: IUnitFormEditDetail, result: IUnitFormResult) {
  /** Texts in the UI language. */
  const catalog = studioMessages[normalizeUiLocale(state.locale)]
  /** Unit the edit is about. */
  const unit = { kind: detail.kind, id: detail.id }
  if (result.refusal !== '') {
    return {
      ...state,
      unitFormCellDraft: writesTypedText(detail) ? NO_TYPED_CELL : state.unitFormCellDraft,
      unitFormError: { ...unit, text: refusalText(result.refusal, catalog) }
    }
  }
  return {
    ...state,
    unitFormError: { ...unit, text: '' },
    unitConfigMsg: { ...unit, text: '' },
    unitFormCellDraft: dropsTypedCell(detail) ? NO_TYPED_CELL : state.unitFormCellDraft,
    unitConfigDraft: { ...unit, text: JSON.stringify(result.config, null, 2) }
  }
}

/**
 * Reads `detail.text`, applies the edit and stores the result as the text typed for that unit, so
 * the config text and the save button follow it. A refused edit leaves the text alone, drops the
 * typed cell and says why; text that does not read as an object is left to the config text's own
 * refusal.
 */
export async function unitFormEdit(ctx: IProjectEffectContext<'unit-form-edit'>): Promise<void> {
  /** Edit asked for. */
  const detail = ctx.detail as IUnitFormEditDetail | undefined
  if (!detail || !detail.id) return
  /** Current UI state, holding the typed cell and the open hook section. */
  const ui = ctx.stores.ui.get() as IUiState
  /** List the edit applies to. */
  const form = unitFormKindOf(detail.kind, ui.unitFormSection)
  if (form === undefined) return
  /** Shown text as read. */
  const reading = readJsonObject(detail.text)
  if (reading.value === undefined) return
  /** Edit to apply. */
  const op = editOf(detail, ui)
  if (op === undefined) return
  /** Config after the edit. */
  const result = applyUnitFormOp(form, reading.value, op)
  ctx.stores.ui.update((u) => stateAfter(u as IUiState, detail, result))
}
