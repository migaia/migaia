/**
 * Data tab unit config row form projection: for model, context and errors units, one row per named
 * entry of the shown config text, the column labels of the kind, and the last refused edit.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { readJsonObject } from '../helpers/json-object.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { chooseUnitConfig, unitTextFor } from '../helpers/unit-config-text.ts'
import { isUnitFormKind, type IUnitFormKind } from '../helpers/unit-form-kinds.ts'
import { unitFormRows, type IUnitFormRow } from '../helpers/unit-form.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IUnitConfigDraft, IUnitFormNameDraft, IUnitText } from '../stores/ui.ts'
import type { IProjectSummary, IState } from '../types.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Column labels of the form of `kind`. */
function columnLabels(kind: IUnitFormKind, catalog: ICatalog) {
  if (kind === 'model') {
    return {
      nameLabel: catalog.unitFormModelName,
      choiceLabel: catalog.unitFormModelChoice,
      textLabel: catalog.unitFormModelText,
      flagLabel: catalog.unitFormModelFlag
    }
  }
  if (kind === 'context') {
    return {
      nameLabel: catalog.unitFormContextName,
      choiceLabel: catalog.unitFormContextChoice,
      textLabel: catalog.unitFormContextText,
      flagLabel: ''
    }
  }
  return {
    nameLabel: catalog.unitFormErrorsName,
    choiceLabel: catalog.unitFormErrorsChoice,
    textLabel: catalog.unitFormErrorsText,
    flagLabel: catalog.unitFormErrorsFlag
  }
}

/** Row index and text of the name typed into a row of unit `kind`:`id`; index -1 when none is. */
function typedNameIndex(draft: IUnitFormNameDraft | undefined, kind: string, id: string) {
  if (draft === undefined || draft.kind !== kind || draft.id !== id) return { index: -1, text: '' }
  return { index: draft.index, text: draft.text }
}

/**
 * `rows` with the typed name shown in its row, and the column labels each row field names for
 * assistive technology.
 */
function labelledRows(
  rows: readonly IUnitFormRow[],
  labels: ReturnType<typeof columnLabels>,
  catalog: ICatalog,
  typed: { readonly index: number; readonly text: string },
  readOnly: boolean
) {
  return rows.map((row) => ({
    ...row,
    name: row.index === typed.index ? typed.text : row.name,
    nameLabel: `${labels.nameLabel} ${row.index + 1}`,
    namePlaceholder: labels.nameLabel,
    choiceLabel: labels.choiceLabel,
    textLabel: labels.textLabel,
    flagLabel: labels.flagLabel,
    extraLabel: catalog.unitFormModelExtra,
    extraDisabled: row.extraDisabled || readOnly,
    removeLabel: `${catalog.unitFormRemove} ${row.name}`
  }))
}

/** View fields while the chosen unit has no row form: no rows, no labels. */
const NO_FORM = {
  hasForm: false,
  rows: [],
  defaultStore: '',
  nameLabel: '',
  choiceLabel: '',
  textLabel: '',
  flagLabel: '',
  hasFlag: false,
  hasExtra: false,
  extraLabel: '',
  title: '',
  addLabel: '',
  removeLabel: '',
  errorText: '',
  hasError: false,
  readOnly: false
} as const

/** Unit config row form view model. */
export function computeUnitFormView(stores: {
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly unitConfigKind: string
    readonly unitConfigId: string
    readonly unitConfigDraft: IUnitConfigDraft
    readonly unitFormError?: IUnitText
    readonly unitFormNameDraft?: IUnitFormNameDraft
  }
}) {
  /** Texts in the UI language. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  /** Unit kind open in the editor. */
  const kind = stores.ui.unitConfigKind
  /** All scanned units of the project. */
  const allUnits = stores.project.state?.units ?? []
  /** Chosen unit and the config text shown for it. */
  const { unit, text } = chooseUnitConfig(
    allUnits,
    kind,
    stores.ui.unitConfigId,
    stores.ui.unitConfigDraft
  )
  /** Shown text as read; the form only edits text that reads as an object. */
  const reading = readJsonObject(text)
  if (!isUnitFormKind(kind) || unit === undefined || reading.value === undefined) {
    return { ...NO_FORM, kind, unitId: unit?.id ?? '', configText: text }
  }
  /** Store ids a context field may read from, in scan order. */
  const storeIds = allUnits.filter((u) => u.kind === 'store').map((u) => u.id)
  /** True when the opened project is read-only. */
  const readOnly = isProjectReadOnly(stores.project)
  /** Column labels of the kind. */
  const labels = columnLabels(kind, catalog)
  /** Last refused edit, as text. */
  const errorText = unitTextFor(stores.ui.unitFormError, kind, unit.id)
  return {
    hasForm: true,
    rows: labelledRows(
      unitFormRows(kind, reading.value, storeIds),
      labels,
      catalog,
      typedNameIndex(stores.ui.unitFormNameDraft, kind, unit.id),
      readOnly
    ),
    defaultStore: storeIds[0] ?? '',
    kind,
    unitId: unit.id,
    configText: text,
    ...labels,
    hasFlag: kind !== 'context',
    hasExtra: kind === 'model',
    extraLabel: catalog.unitFormModelExtra,
    title: catalog.unitFormTitle,
    addLabel: catalog.unitFormAdd,
    removeLabel: catalog.unitFormRemove,
    errorText,
    hasError: errorText !== '',
    readOnly
  }
}

export default defineDerive({
  reads: [
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.locale',
    'ui.unitConfigKind',
    'ui.unitConfigId',
    'ui.unitConfigDraft',
    'ui.unitFormError',
    'ui.unitFormNameDraft'
  ],
  compute: 'computeUnitFormView'
})
