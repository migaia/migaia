/**
 * Data tab unit config row form projection: for model, context, errors and hook units, one row per
 * named entry of the shown config text, the column labels of the kind, the hook section switch, and
 * the last refused edit.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { readJsonObject } from '../helpers/json-object.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { chooseUnitConfig, unitTextFor } from '../helpers/unit-config-text.ts'
import { isHookFormKind, unitFormKindOf, UnitFormSection } from '../helpers/unit-form-kinds.ts'
import { columnLabels, labelledRows } from '../helpers/unit-form-labels.ts'
import { typedCell } from '../helpers/unit-form-typed.ts'
import { unitFormRows } from '../helpers/unit-form.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IUnitConfigDraft, IUnitFormCellDraft, IUnitText } from '../stores/ui.ts'
import type { IProjectSummary, IState } from '../types.ts'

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
  hasChoice: false,
  hasExtra: false,
  hasText: false,
  hasSections: false,
  section: '',
  sectionOptions: [],
  sectionLabel: '',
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
    readonly unitFormCellDraft?: IUnitFormCellDraft
    readonly unitFormSection?: string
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
  /** List the rows show. */
  const form = unitFormKindOf(kind, stores.ui.unitFormSection)
  if (form === undefined || unit === undefined || reading.value === undefined) {
    return { ...NO_FORM, kind, unitId: unit?.id ?? '', configText: text }
  }
  /** Store ids a context field may read from, in scan order. */
  const storeIds = allUnits.filter((u) => u.kind === 'store').map((u) => u.id)
  /** True when the opened project is read-only. */
  const readOnly = isProjectReadOnly(stores.project)
  /** Column labels of the kind. */
  const labels = columnLabels(form, catalog)
  /** Last refused edit, as text. */
  const errorText = unitTextFor(stores.ui.unitFormError, kind, unit.id)
  return {
    hasForm: true,
    rows: labelledRows(
      unitFormRows(form, reading.value, storeIds),
      labels,
      catalog,
      typedCell(stores.ui.unitFormCellDraft, kind, unit.id),
      readOnly
    ),
    defaultStore: storeIds[0] ?? '',
    kind,
    unitId: unit.id,
    configText: text,
    ...labels,
    hasFlag: form === 'model' || form === 'errors',
    hasChoice: form !== 'flow',
    hasExtra: form === 'model' || form === 'flow' || isHookFormKind(form),
    hasText: !isHookFormKind(form),
    hasSections: kind === 'hook',
    section: form === 'hookResult' ? UnitFormSection.result : UnitFormSection.args,
    sectionOptions: [
      { value: UnitFormSection.args, label: catalog.unitFormHookArgs },
      { value: UnitFormSection.result, label: catalog.unitFormHookResult }
    ],
    sectionLabel: catalog.unitFormHookSection,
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
    'ui.unitFormCellDraft',
    'ui.unitFormSection'
  ],
  compute: 'computeUnitFormView'
})
