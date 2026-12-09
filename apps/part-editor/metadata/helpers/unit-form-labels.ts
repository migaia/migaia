/** Labels of the Data tab row form: column names per list, and each row's accessible names. */
import { defineHelper } from '@migaia/part-host'
import { studioMessages } from '../messages/studio.ts'
import { isHookFormKind, type IUnitFormKind } from './unit-form-kinds.ts'
import type { IUnitFormRow } from './unit-form.ts'
import { shownText, type IUnitFormTypedCell } from './unit-form-typed.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Column labels of the form of `kind`; `extraLabel` names the list column. */
export function columnLabels(kind: IUnitFormKind, catalog: ICatalog) {
  /** List column label of the kinds that have one. */
  const extraLabel = catalog.unitFormModelExtra
  if (kind === 'model') {
    return {
      nameLabel: catalog.unitFormModelName,
      choiceLabel: catalog.unitFormModelChoice,
      textLabel: catalog.unitFormModelText,
      flagLabel: catalog.unitFormModelFlag,
      extraLabel
    }
  }
  if (kind === 'flow') {
    return {
      nameLabel: catalog.unitFormFlowStep,
      choiceLabel: '',
      textLabel: catalog.unitFormFlowNext,
      flagLabel: '',
      extraLabel: catalog.unitFormFlowFeatures
    }
  }
  if (isHookFormKind(kind)) {
    return {
      nameLabel: kind === 'hookArgs' ? catalog.unitFormHookArg : catalog.unitFormHookValue,
      choiceLabel: catalog.unitFormHookType,
      textLabel: '',
      flagLabel: '',
      extraLabel
    }
  }
  if (kind === 'context') {
    return {
      nameLabel: catalog.unitFormContextName,
      choiceLabel: catalog.unitFormContextChoice,
      textLabel: catalog.unitFormContextText,
      flagLabel: '',
      extraLabel
    }
  }
  return {
    nameLabel: catalog.unitFormErrorsName,
    choiceLabel: catalog.unitFormErrorsChoice,
    textLabel: catalog.unitFormErrorsText,
    flagLabel: catalog.unitFormErrorsFlag,
    extraLabel
  }
}

/**
 * `rows` with the typed cell text shown in its row, and the column labels each row field names for
 * assistive technology.
 */
export function labelledRows(
  rows: readonly IUnitFormRow[],
  labels: ReturnType<typeof columnLabels>,
  catalog: ICatalog,
  typed: IUnitFormTypedCell,
  readOnly: boolean
) {
  return rows.map((row) => ({
    ...row,
    name: shownText(typed, row.index, 'name', row.name),
    text: shownText(typed, row.index, 'text', row.text),
    extra: shownText(typed, row.index, 'extra', row.extra),
    nameLabel: `${labels.nameLabel} ${row.index + 1}`,
    namePlaceholder: labels.nameLabel,
    choiceLabel: labels.choiceLabel,
    textLabel: labels.textLabel,
    flagLabel: labels.flagLabel,
    extraLabel: labels.extraLabel,
    extraDisabled: row.extraDisabled || readOnly,
    removeLabel: `${catalog.unitFormRemove} ${row.name}`
  }))
}

export default defineHelper({})
