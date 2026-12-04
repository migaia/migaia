/**
 * Inspector prop rows projection: one row per editable prop of the selected node with its label,
 * binding choices and the control its type needs, the bilingual text typed into a text prop, and
 * the read-only lock.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { humanPropLabel, isMessageRefValue, type IPropFieldRow } from '@migaia/part-plugin-studio'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { buildPropRows, collectProjectMaterials, LITERAL } from '../helpers/selection-rows.ts'
import { locate, lookupPart } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPropTextDraft } from '../stores/ui.ts'
import type { IPage, IProjectSummary, IState } from '../types.ts'

/** One choice of a row select. */
type IPropChoice = { readonly value: string; readonly label: string }

/** Control a row shows, by prop type; `none` for a bound prop or a template row field. */
type IPropControl = 'text' | 'select' | 'switch' | 'number' | 'string' | 'other' | 'none'

/** Formats a prop value for a text input, never `[object Object]`. */
function displayText(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return JSON.stringify(value) ?? ''
}

/** Label of enum option `option` from the part's `optionLabels`, else the option itself. */
function optionLabel(option: string, row: IPropFieldRow, locale: 'en' | 'zh'): string {
  /** Declared label entry. */
  const entry = row.optionLabels?.[option]
  if (entry === undefined) return option
  if (typeof entry === 'string') return entry
  return entry[locale] ?? entry.en ?? entry.zh ?? option
}

/** Control `row` shows: the first of text, enum select, switch, number, string, other. */
function controlOf(row: IPropFieldRow): IPropControl {
  if (row.bound || row.isItem) return 'none'
  if (row.isTextProp === true || isMessageRefValue(row.rawValue)) return 'text'
  if (row.options) return 'select'
  if (row.type === 'boolean') return 'switch'
  if (row.type === 'number') return 'number'
  if (row.type === 'string') return 'string'
  return 'other'
}

/**
 * Bilingual text a text row shows: the text typed for it until it is committed, after a commit the
 * catalog text once known (the typed text while the catalog has not loaded it), else the catalog
 * text or the literal.
 */
function textValues(row: IPropFieldRow, draft: IPropTextDraft) {
  /** Literal shown while no catalog value is known. */
  const fallback = typeof row.rawValue === 'string' ? row.rawValue : undefined
  /** Chinese catalog text, else the literal. */
  const zh = row.i18nZh ?? fallback
  /** English catalog text, else the literal. */
  const en = row.i18nEn ?? fallback
  /** True when the draft belongs to this row. */
  const mine = draft.nodeId === row.nodeId && draft.name === row.name
  if (!mine) return { zh: zh ?? '', en: en ?? '', changed: false }
  if (draft.committed) return { zh: zh ?? draft.zh, en: en ?? draft.en, changed: false }
  return { zh: draft.zh, en: draft.en, changed: draft.zh !== (zh ?? '') || draft.en !== (en ?? '') }
}

/** View row of `row`. */
function viewRow(
  row: IPropFieldRow,
  locale: 'en' | 'zh',
  draft: IPropTextDraft,
  bindChoices: readonly IPropChoice[]
) {
  /** Control the row shows. */
  const control = controlOf(row)
  /** Bilingual text the text control shows. */
  const text = textValues(row, draft)
  /** Message key of a text prop: its catalog key, or the referenced key. */
  const textKey = row.i18nKey ?? (isMessageRefValue(row.rawValue) ? row.rawValue.$t : '')
  return {
    key: row.name,
    name: row.name,
    nodeId: row.nodeId ?? '',
    label: humanPropLabel(row.name, locale),
    inputId: `prop-input-${row.name}`,
    isItem: row.isItem,
    itemText: `$item.${row.itemField}`,
    showBind: !row.isItem,
    boundKey: row.boundKey,
    bindChoices,
    isText: control === 'text',
    isSelect: control === 'select',
    isSwitch: control === 'switch',
    isNumber: control === 'number',
    isString: control === 'string',
    isOther: control === 'other',
    zhValue: text.zh,
    enValue: text.en,
    textChanged: text.changed,
    textKey,
    hasRef: textKey !== '',
    refText: textKey === '' ? '' : `$t:${textKey}`,
    selectValue: displayText(row.rawValue ?? row.options?.[0]),
    selectChoices: (row.options ?? []).map((option) => ({
      value: option,
      label: optionLabel(option, row, locale)
    })),
    checked: Boolean(row.rawValue),
    inputValue: displayText(row.rawValue),
    otherText: `(${row.type})`
  }
}

/** Prop rows view model. */
export function computePropFieldView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: { readonly locale: 'en' | 'zh'; readonly propTextDraft: IPropTextDraft }
}) {
  /** Read-only lock of the opened project. */
  const readOnly = isProjectReadOnly(stores.project)
  const { page, selected } = stores.draft
  /** Scanned project state. */
  const state = stores.project.state
  if (!page || !state || !selected) return { rows: [], readOnly }
  /** Selected node. */
  const node = locate(page.root, selected)?.node
  if (!node) return { rows: [], readOnly }
  /** UI locale of labels. */
  const locale = normalizeUiLocale(stores.ui.locale)
  /** Part lookup and bindable sources in scope of the node. */
  const materials = collectProjectMaterials(state, page, selected)
  /** Binding choices: the fixed value first, then every bindable source in scope. */
  const bindChoices: IPropChoice[] = [
    { value: LITERAL, label: studioMessages[locale].fixedValue },
    ...materials.bindOptions.map((option) => ({ value: option.value, label: option.label }))
  ]
  /** Registered unit of the node's part. */
  const unit = lookupPart(materials.partLookup, node.part)
  /** Rows of the editable props. */
  const rows = buildPropRows(node, unit?.config, materials.bindOptions, state.units)
  return {
    rows: rows.map((row) => viewRow(row, locale, stores.ui.propTextDraft, bindChoices)),
    readOnly
  }
}

export default defineDerive({
  reads: [
    'draft.page',
    'draft.selected',
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.locale',
    'ui.propTextDraft'
  ],
  compute: 'computePropFieldView'
})
