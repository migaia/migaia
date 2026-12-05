/**
 * Data section builders of the selected node: its list template (source, item key, empty state),
 * columns from its bound source, and the form builder (model, submit effect, fields the last form
 * skipped). Types come from the host's unit types, the same ones `partom graph sources` prints.
 */
import {
  arrayItemShape,
  bindingAtPath,
  bindingShape,
  bindingSourceLabel,
  defineDerive,
  isScalarShape,
  normalizeUiLocale,
  type IBinding
} from '@migaia/part-host'
import { UNSET } from '../helpers/selection-rows.ts'
import { locate } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPage, IState, IUnit } from '../types.ts'

/** One select option. */
type IOption = { readonly value: string; readonly label: string }

/** Unit label for a select: its localized title with its id, or the id alone. */
function unitLabel(unit: IUnit, locale: 'en' | 'zh'): string {
  /** Declared title. */
  const title = (unit.config as { title?: Record<string, string> } | undefined)?.title
  /** Title in the UI locale. */
  const shown = title?.[locale] ?? title?.en
  return shown === undefined ? unit.id : `${shown} · ${unit.id}`
}

/** Options of the units of `kind`, in project order. */
function unitOptions(state: IState, kind: string, locale: 'en' | 'zh'): IOption[] {
  return state.units
    .filter((unit) => unit.kind === kind)
    .map((unit) => ({ value: unit.id, label: unitLabel(unit, locale) }))
}

/** Scalar item field names of list source `rows`, in declaration order. */
function itemKeyOptions(state: IState, rows: IBinding | undefined): IOption[] {
  /** Item shape of the source. */
  const item =
    rows === undefined
      ? undefined
      : arrayItemShape(bindingShape({ unitTypes: state.unitTypes ?? {} }, rows))
  if (item?.kind !== 'object') return []
  return Object.keys(item.fields)
    .filter((field) => isScalarShape(item.fields[field] ?? item))
    .map((field) => ({ value: field, label: field }))
}

/** Data builders view model. */
export function computeDataBuilderView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: { readonly state: IState | undefined }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly formModel: string
    readonly formSubmitEffect: string
    readonly formSkipped: readonly string[]
  }
}) {
  /** UI locale. */
  const locale = normalizeUiLocale(stores.ui.locale)
  /** Texts of the section. */
  const text = studioMessages[locale]
  const { page, selected } = stores.draft
  /** Scanned project. */
  const state = stores.project.state
  /** Selected node. */
  const node =
    page === undefined || selected === undefined ? undefined : locate(page.root, selected)?.node
  if (state === undefined || node === undefined) return undefined
  /** Template rows source. */
  const rows = node.template?.rows as IBinding | undefined
  /** Bound rows of a table. */
  const tableRows = (node.bind?.rows ?? node.bind?.source) as IBinding | undefined
  /** Model options. */
  const models = unitOptions(state, 'model', locale)
  return {
    hasTemplate: rows !== undefined,
    templateSource: rows === undefined ? text.templateNoSource : bindingSourceLabel(rows),
    templateJson: JSON.stringify(node.template ?? {}),
    itemKey: node.template?.itemKey ?? '',
    itemKeyOptions: itemKeyOptions(state, rows),
    canEmpty: rows !== undefined && bindingAtPath(rows, 'length') !== undefined,
    emptyWhen: rows === undefined ? null : { $not: bindingAtPath(rows, 'length') ?? rows },
    canColumns: tableRows !== undefined,
    hasModels: models.length > 0,
    modelOptions: models,
    formModel: stores.ui.formModel || (models[0]?.value ?? ''),
    effectOptions: [
      { value: UNSET, label: text.formNoEffect },
      ...unitOptions(state, 'effect', locale)
    ],
    formSubmitEffect: stores.ui.formSubmitEffect || UNSET,
    hasSkipped: stores.ui.formSkipped.length > 0,
    skippedText: text.formSkipped.replace('{fields}', stores.ui.formSkipped.join(', '))
  }
}

export default defineDerive({
  reads: [
    'draft.page',
    'draft.selected',
    'project.state',
    'ui.locale',
    'ui.formModel',
    'ui.formSubmitEffect',
    'ui.formSkipped'
  ],
  compute: 'computeDataBuilderView'
})
