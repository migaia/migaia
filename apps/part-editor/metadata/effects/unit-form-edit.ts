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
  type IUnitFormResult
} from '../helpers/unit-form-ops.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'unitFormEdit',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/**
 * Row form edit: the unit, the config text the form showed, and the edit. A rename carries the row
 * `index` instead of the new name; the name is the one typed into that row.
 */
type IUnitFormEditDetail = (IUnitFormOp | { readonly op: 'rename'; readonly key: string }) & {
  readonly kind: string
  readonly id: string
  readonly text: string
  readonly index?: number
}

/** Edit to apply, or undefined for a rename of a row nothing was typed into. */
function editOf(detail: IUnitFormEditDetail, ui: IUiState): IUnitFormOp | undefined {
  if (detail.op !== 'rename') return detail
  /** Name typed into a row of this unit. */
  const typed = ui.unitFormNameDraft
  if (typed.kind !== detail.kind || typed.id !== detail.id || typed.index !== detail.index) {
    return undefined
  }
  return { op: 'rename', key: detail.key, value: typed.text }
}

/** No typed entry name. */
const NO_TYPED_NAME = { kind: '', id: '', index: -1, text: '' } as const

/**
 * UI state after `result`: the new text, no typed name and no stale save status; or, when refused,
 * the reason for this unit, with the typed name dropped so the row shows the name that is kept.
 */
function stateAfter(state: IUiState, detail: IUnitFormEditDetail, result: IUnitFormResult) {
  /** Texts in the UI language. */
  const catalog = studioMessages[normalizeUiLocale(state.locale)]
  /** Unit the edit is about. */
  const unit = { kind: detail.kind, id: detail.id }
  if (result.refusal !== '') {
    return {
      ...state,
      unitFormNameDraft: NO_TYPED_NAME,
      unitFormError: {
        ...unit,
        text: result.refusal === 'empty' ? catalog.unitFormEmpty : catalog.unitFormDuplicate
      }
    }
  }
  return {
    ...state,
    unitFormError: { ...unit, text: '' },
    unitConfigMsg: { ...unit, text: '' },
    unitFormNameDraft: detail.op === 'rename' ? NO_TYPED_NAME : state.unitFormNameDraft,
    unitConfigDraft: { ...unit, text: JSON.stringify(result.config, null, 2) }
  }
}

/**
 * Reads `detail.text`, applies the edit and stores the result as the text typed for that unit, so
 * the config text and the save button follow it. A refused rename leaves the text and the typed
 * name alone and says why; text that does not read as an object is left to the config text's own
 * refusal.
 */
export async function unitFormEdit(ctx: IProjectEffectContext<'unit-form-edit'>): Promise<void> {
  const detail = ctx.detail as IUnitFormEditDetail | undefined
  if (!detail || !detail.id) return
  /** Current UI state, holding a typed entry name and the open hook section. */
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
